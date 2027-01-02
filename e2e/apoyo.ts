import { execFileSync } from 'node:child_process'
import { userInfo } from 'node:os'
import { expect, test as base, type Locator, type Page } from '@playwright/test'
import type { Bloqueo, Reserva, ReservaDetalle, TipoHabitacion } from '../src/api/tipos.ts'
import { readFileSync } from 'node:fs'
import { crearSimulado } from './simulado/simulado.ts'
import { sumarDias } from '../src/lib/fechas.ts'

export const API = process.env.HOTEL_API_URL ?? 'http://127.0.0.1:8092'
export const ARCHIVO_TOKEN = 'e2e/.sesion/token.txt'

/** Cliente directo de la API, para preparar cada escena sin pasar por la pantalla. */
export class Api {
  readonly token: string
  hoy = ''
  fecha = ''
  constructor(token: string) {
    this.token = token
  }
  async crudo(metodo: string, ruta: string, cuerpo?: unknown): Promise<{ estado: number; cuerpo: unknown }> {
    const r = await fetch(API + ruta, {
      method: metodo,
      headers: { Authorization: `Bearer ${this.token}`, ...(cuerpo !== undefined && { 'Content-Type': 'application/json' }) },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    })
    const t = await r.text()
    return { estado: r.status, cuerpo: t ? JSON.parse(t) : undefined }
  }
  async pedir<T = void>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
    const r = await this.crudo(metodo, ruta, cuerpo)
    if (r.estado >= 400) throw new Error(`${metodo} ${ruta} → ${r.estado} ${JSON.stringify(r.cuerpo)}`)
    return r.cuerpo as T
  }
  dia = (n: number) => sumarDias(this.hoy, n)

  /** Deja una habitación vacía, limpia y en servicio. Cada prueba usa las suyas, así no dependen entre sí. */
  async vaciar(...habitaciones: string[]) {
    const { reservas } = await this.pedir<{ reservas: Reserva[] }>('GET', '/api/reservas')
    const { bloqueos } = await this.pedir<{ bloqueos: Bloqueo[] }>('GET', '/api/bloqueos')
    for (const h of habitaciones) {
      for (const r of reservas.filter((x) => x.habitacion === h)) await this.pedir('POST', `/api/reservas/${r.id}/${r.estado === 'alojado' ? 'checkout' : 'cancelar'}`)
      for (const b of bloqueos.filter((x) => x.habitacion === h)) await this.pedir('DELETE', `/api/bloqueos/${b.id}`)
      await this.pedir('PATCH', `/api/habitaciones/${h}`, { activa: true })
      await this.pedir('POST', `/api/limpieza/${h}/lista`)
    }
  }
  reservar = (d: { habitacion: string; nombre: string; entrada?: string; salida?: string; monto?: number } & Record<string, unknown>) =>
    this.pedir<ReservaDetalle>('POST', '/api/reservas', { entrada: this.hoy, salida: this.dia(2), monto: 100_000, ...d })
  tipos = async () => (await this.pedir<{ tipos: TipoHabitacion[] }>('GET', '/api/tipos')).tipos
  crearTipo = (nombre: string, personas?: number) => this.pedir<TipoHabitacion>('POST', '/api/tipos', { nombre, ...(personas && { personas }) })
  ponerTipo = (habitacion: string, tipo: string) => this.pedir('PATCH', `/api/habitaciones/${habitacion}`, { tipo })
  accion = (id: number, a: string) => this.pedir<ReservaDetalle>('POST', `/api/reservas/${id}/${a}`)
  ver = (id: number) => this.pedir<ReservaDetalle>('GET', `/api/reservas/${id}`)

  /**
   * Corre una estadía un día hacia atrás, como si hubiera entrado ayer. La API no permite fabricar el pasado
   * (y está bien), así que se toca la base de pruebas.
   * Si otra prueba ya dejó en esa habitación una estadía terminada de ayer, se la saca del medio.
   */
  async retroceder(id: number) {
    if (process.env.HOTEL_E2E === 'simulado') return void (await fetch(`${API}/_prueba/retroceder/${id}`, { method: 'POST' }))
    const servidor = process.env.HOTEL_PG ?? `postgres://${userInfo().username}@127.0.0.1:5432`
    execFileSync('psql', [`${servidor}/${process.env.HOTEL_BASE_E2E ?? 'hotel_e2e'}`, '-qv', 'ON_ERROR_STOP=1', '-c', `update tramo v set activo = false from tramo t where t.reserva_id = ${Number(id)} and v.habitacion_id = t.habitacion_id and v.reserva_id <> t.reserva_id and v.liberada_el is not null and v.entrada < t.salida - 1 and v.salida > t.entrada - 1; update tramo set entrada = entrada - 1, salida = salida - 1, ocupada_el = ocupada_el - interval '1 day' where reserva_id = ${Number(id)}`])
  }

  /** Un huésped que entró ayer y se va hoy. */
  async saleHoy(habitacion: string, nombre: string, extra: Record<string, unknown> = {}) {
    const r = await this.reservar({ habitacion, nombre, salida: this.dia(1), ...extra })
    await this.accion(r.id, 'checkin')
    await this.retroceder(r.id)
    return this.ver(r.id)
  }
}

/** Sufijo para que los nombres no se repitan entre corridas. */
export const unico = (nombre: string) => `${nombre} ${Math.random().toString(36).slice(2, 7)}`

/** Un tipo designado en alguna reserva no se puede borrar. */
async function sinDesignar(api: Api, tipo: string) {
  const { reservas } = await api.pedir<{ reservas: Reserva[] }>('GET', '/api/exportar')
  for (const r of reservas.filter((x) => x.designacion === tipo)) await api.crudo('PATCH', `/api/reservas/${r.id}`, { designacion: null })
}

export const test = base.extend<{ api: Api; tipoUnico: (nombre: string) => string; permitidos: RegExp[]; vigia: void }>({
  api: async ({}, usar) => {
    const api = new Api(readFileSync(ARCHIVO_TOKEN, 'utf8'))
    const { hoy, fecha = hoy } = await api.pedir<{ hoy: string; fecha?: string }>('GET', '/api/sesion')
    Object.assign(api, { hoy, fecha })
    await usar(api)
  },
  /** Nombres de tipo que no se repiten entre corridas. Al terminar, aun si falló, se borran los que hayan quedado. */
  tipoUnico: async ({ api }, usar) => {
    const usados: string[] = []
    await usar((nombre) => {
      const n = unico(nombre)
      usados.push(n)
      return n
    })
    for (const t of (await api.tipos()).filter((x) => usados.includes(x.nombre))) {
      for (const h of t.habitaciones) await api.ponerTipo(h, 'Sin definir')
      await sinDesignar(api, t.nombre)
      await api.pedir('DELETE', `/api/tipos/${t.id}`)
    }
  },
  /** Errores de consola que la prueba provoca a propósito. */
  permitidos: async ({}, usar) => usar([]),
  vigia: [
    async ({ page, permitidos }, usar) => {
      const errores: string[] = []
      // El recordatorio de medialunas sale según la hora real: acá estaría a veces sí y a veces no, tapando botones.
      await page.addInitScript(() => localStorage.setItem('hotel-medialunas-cerrado', '9999'))
      page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errores.push(`${m.text()} (${m.location().url})`))
      page.on('pageerror', (e) => errores.push(e.message))
      await usar()
      expect(errores.filter((e) => !permitidos.some((p) => p.test(e))), 'errores inesperados en la consola').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

/** El ancho que tiene la ventana del diálogo: sin la barra de desplazamiento de la página, que en Windows y Linux ocupa lugar y en una Mac no. */
export const anchoUtil = (p: Page) => p.locator('dialog.mdl').first().evaluate((d) => d.clientWidth)
export const dialogo = (p: Page) => p.getByRole('dialog')
export const aviso = (p: Page, texto: string | RegExp) => expect(p.locator('.toast').getByText(texto)).toBeVisible()
export const habitacionAlta = (p: Page) => dialogo(p).getByLabel('Habitación', { exact: true })

/** La habitación por su número, en la lista de opciones. */
export const hab = (n: string) => new RegExp(`^${n} · `)

/** Abre el selector y elige por el texto que se lee. Con pantalla táctil es el desplegable del teléfono. */
export async function elegir(campo: Locator, texto: string | RegExp) {
  if (await campo.evaluate((e) => e.tagName === 'SELECT')) {
    const opcion = campo.locator('option').filter({ hasText: typeof texto === 'string' ? new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) : texto })
    await campo.selectOption({ index: await opcion.evaluate((o: HTMLOptionElement) => o.index) })
    return
  }
  await campo.click()
  const lista = campo.page().getByRole('listbox')
  await lista.getByRole('option', { name: texto, exact: true }).click()
  await expect(lista).toHaveCount(0)
}

/** Con la lista abierta: lo que se compruebe de ella, y se cierra con Escape, sin elegir. */
export async function conLaLista(campo: Locator, mirar: (lista: Locator) => Promise<void>) {
  await campo.click()
  const lista = campo.page().getByRole('listbox')
  await mirar(lista)
  await campo.page().keyboard.press('Escape')
  await expect(lista).toHaveCount(0)
}

export const comprobante = (p: Page) => p.getByRole('dialog', { name: /^Comprobante/ })
/** Al guardar un alta se cierra la ventana y no aparece nada más. */
export const altaCerrada = (p: Page) => expect(dialogo(p)).toHaveCount(0)

export async function abrirReserva(p: Page, nombre: string, estado?: string) {
  await p.goto('/#/reservas')
  if (estado) await elegir(p.getByLabel('Filtrar por estado'), estado)
  await p.getByLabel('Buscar reservas').fill(nombre)
  await p.getByRole('button', { name: `Abrir la reserva de ${nombre}` }).click()
  await expect(dialogo(p).getByText('Huésped', { exact: true })).toBeVisible()
}

/** Cerrar con algo cargado pregunta antes. */
export const descartar = (p: Page) => p.getByRole('button', { name: 'Descartar' }).click()

/** Abre una pestaña del Tablero y da su lista. */
export async function pestana(page: Page, nombre: 'Faltan entrar' | 'Faltan salir' | 'Alojados ahora' | 'Avisos') {
  const boton = page.getByRole('tab', { name: new RegExp(`^${nombre}`) })
  await boton.click()
  await expect(boton).toHaveAttribute('aria-selected', 'true')
  return page.getByRole('tabpanel')
}

/**
 * Una API en memoria sólo para esta pantalla: se le puede mover el reloj y nadie más le toca los datos,
 * también cuando el resto de las pruebas corre contra la real.
 */
export async function conReloj(page: Page, inicio: string) {
  const reloj = { ahora: inicio }
  const api = crearSimulado({ momento: () => new Date(`${reloj.ahora}-03:00`) })
  const { token } = api.atender('POST', '/api/sesion', { clave: '12345' }).cuerpo as { token: string }
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }
  await page.route((u) => u.pathname.startsWith('/api/'), async (r) => {
    const p = r.request()
    if (p.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': 'authorization, content-type' } })
    const u = new URL(p.url())
    const x = api.atender(p.method(), u.pathname + u.search, p.postDataJSON() ?? undefined, token)
    return r.fulfill({ status: x.estado, headers: cors, ...(x.cuerpo !== undefined && { json: x.cuerpo }) })
  })
  const pedir = <T = { id: number }>(metodo: string, ruta: string, cuerpo?: unknown): T => {
    const x = api.atender(metodo, `/api/${ruta}`, cuerpo, token)
    if (x.estado >= 400) throw new Error(JSON.stringify(x.cuerpo))
    return x.cuerpo as T
  }
  return {
    reloj, pedir, token, panaderia: api.panaderia,
    reservar: (habitacion: string, nombre: string, entrada: string, salida: string) => pedir('POST', 'reservas', { habitacion, nombre, entrada, salida, monto: 90_000, sena: 30_000, medio_sena: 'efectivo' }).id,
    accion: (id: number, a: string) => pedir('POST', `reservas/${id}/${a}`),
  }
}
