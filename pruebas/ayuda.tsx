import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, vi } from 'vitest'
import { crearSimulado } from '../e2e/simulado/simulado.ts'
import { App } from '../src/App.tsx'
import { sesion } from '../src/api/cliente.ts'
import { CLAVE_RECORDATORIO, olvidarCerrado } from '../src/lib/recordatorio.ts'
import { olvidarCobro } from '../src/api/cobrosPendientes.ts'

export const HOY = '2027-01-10'

/** Al guardar un alta se abre su comprobante. */
export async function cerrarComprobante(t: { usuario: ReturnType<typeof userEvent.setup> }) {
  const d = await screen.findByRole('dialog', { name: /^Comprobante/ })
  await t.usuario.click(within(d).getByRole('button', { name: 'Cerrar' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}

type Usuario = ReturnType<typeof userEvent.setup>

/** Abre el selector y elige por el texto que se lee. */
export async function elegir(usuario: Usuario, campo: HTMLElement, texto: string | RegExp) {
  await usuario.click(campo)
  await usuario.click(within(await screen.findByRole('listbox')).getByRole('option', { name: texto }))
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
}

/** Con la lista abierta: lo que se compruebe de las opciones, y se cierra sin elegir. */
export async function conLaLista<T>(usuario: Usuario, campo: HTMLElement, mirar: (opciones: HTMLElement[]) => T): Promise<T> {
  await usuario.click(campo)
  const lista = await screen.findByRole('listbox')
  const r = mirar(within(lista).getAllByRole('option'))
  await usuario.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
  return r
}

/** La habitación por su número, en la lista de opciones. */
export const hab = (n: string) => new RegExp(`^${n} · `)

interface Interceptado { estado: number; cuerpo?: unknown }

/** La aplicación entera contra la API simulada, sin red. */
export function montar({ ruta = '#/tablero', ingresado = true, recordatorio = false } = {}) {
  const reloj = {
    momento: `${HOY}T15:00:00`,
    ms: 0,
    /** A media tarde, cuando el día del hotel y el del calendario coinciden. */
    set hoy(dia: string) {
      this.momento = `${dia}T15:00:00`
    },
  }
  const api = crearSimulado({ momento: () => new Date(`${reloj.momento}-03:00`), ahora: () => reloj.ms })
  const pedidos: { metodo: string; ruta: string; cuerpo: unknown }[] = []
  const control: { interceptar: ((metodo: string, ruta: string) => Interceptado | Promise<Interceptado> | undefined) | undefined } = { interceptar: undefined }

  vi.stubGlobal('fetch', async (url: string, op: RequestInit) => {
    const metodo = op.method ?? 'GET'
    const camino = url.replace('http://api.prueba', '')
    const cuerpo: unknown = typeof op.body === 'string' ? JSON.parse(op.body) : undefined
    const token = new Headers(op.headers).get('Authorization')?.replace('Bearer ', '') ?? null
    pedidos.push({ metodo, ruta: camino, cuerpo })
    const r = (await control.interceptar?.(metodo, camino)) ?? api.atender(metodo, camino, cuerpo, token)
    return new Response(r.estado === 204 ? null : JSON.stringify(r.cuerpo), { status: r.estado })
  })

  const { token } = api.atender('POST', '/api/sesion', { clave: '12345' }).cuerpo as { token: string }
  const llamar = <T,>(metodo: string, camino: string, cuerpo?: unknown): T => {
    const r = api.atender(metodo, camino, cuerpo, token)
    if (r.estado >= 400) throw new Error(JSON.stringify(r.cuerpo))
    return r.cuerpo as T
  }
  const reservar = (d: object) => llamar<{ id: number }>('POST', '/api/reservas', { nombre: 'Ana Prueba', entrada: HOY, salida: '2027-01-12', habitacion: '4', monto: 50000, ...d })

  const usuario = userEvent.setup()

  return {
    api, reloj, pedidos, control, llamar, reservar, token,
    usuario,
    /** El segundo toque de una acción de riesgo, que recién vale pasado un momento. */
    async confirmar(nombre: RegExp) {
      const boton = await screen.findByRole('button', { name: nombre })
      await waitFor(() => expect(boton).not.toHaveAttribute('aria-disabled', 'true'))
      await usuario.click(boton)
    },
    abrir() {
      localStorage.clear()
      olvidarCerrado()
      // El cartel depende de la hora real: salvo en sus pruebas, está cerrado para siempre.
      if (!recordatorio) localStorage.setItem(CLAVE_RECORDATORIO, '9999')
      for (let id = 1; id < 20; id++) olvidarCobro(id)
      sesion.poner(null)
      if (ingresado) sesion.poner(token)
      location.hash = ruta
      return render(<App />)
    },
  }
}
