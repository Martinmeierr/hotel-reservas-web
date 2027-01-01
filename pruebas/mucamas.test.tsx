import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { HistorialLimpieza, Mucama } from '../src/api/tiposOperacion.ts'
import type { Tarea } from '../src/api/tipos.ts'
import { elegir, montar } from './ayuda.tsx'

type T = ReturnType<typeof montar>
const RUTA = { ruta: '#/limpieza' }
const dialogo = () => within(screen.getByRole('dialog'))
const tarjeta = (n: string) => within(screen.getByRole('article', { name: `Habitación ${n}` }))
const mucama = (t: T, nombre: string) => t.llamar<Mucama>('POST', '/api/mucamas', { nombre })
const marcas = (t: T) => t.pedidos.filter((p) => p.metodo === 'POST' && p.ruta.endsWith('/lista'))
/** Entra y sale: queda para limpiar. */
function sucia(t: T, habitacion: string) {
  const { id } = t.reservar({ habitacion, nombre: `Prueba ${habitacion}` })
  t.llamar('POST', `/api/reservas/${id}/checkin`)
  t.llamar('POST', `/api/reservas/${id}/checkout`)
}
const marcar = async (t: T, n: string) => t.usuario.click(await waitFor(() => tarjeta(n).getByRole('button', { name: 'Marcar lista' })))

describe('marcar lista', () => {
  it('sin mucamas cargadas es un solo toque, sin cuerpo, como siempre', async () => {
    const t = montar(RUTA)
    sucia(t, '4')
    t.abrir()
    await screen.findByRole('article', { name: 'Habitación 4' })
    await waitFor(() => expect(tarjeta('4').getByRole('button', { name: 'Marcar lista' })).toBeEnabled())
    await marcar(t, '4')
    expect(await waitFor(() => tarjeta('4').getByText('Lista · 15:00'))).toBeVisible()
    expect(marcas(t).map((p) => p.cuerpo)).toEqual([undefined])
  })

  it('mientras la lista de mucamas no llega, espera; cuando llega, pregunta', async () => {
    const t = montar(RUTA)
    mucama(t, 'Rosa Prueba')
    sucia(t, '4')
    let soltar = () => {}
    const espera = new Promise<void>((r) => (soltar = r))
    t.control.interceptar = (_, r) => (r === '/api/mucamas' ? espera.then(() => ({ estado: 200, cuerpo: t.llamar('GET', '/api/mucamas') })) : undefined)
    t.abrir()
    await screen.findByRole('article', { name: 'Habitación 4' })
    const boton = tarjeta('4').getByRole('button', { name: 'Marcar lista' })
    expect(boton).toBeDisabled()
    await t.usuario.click(boton)
    expect(marcas(t)).toHaveLength(0)
    soltar()
    await waitFor(() => expect(boton).toBeEnabled())
    await t.usuario.click(boton)
    expect(tarjeta('4').getByRole('group', { name: '¿Quién la limpió?' })).toBeVisible()
    expect(marcas(t)).toHaveLength(0)
  })

  it('si la lista de mucamas no se puede traer, marca igual y avisa que no quedó quién', async () => {
    const t = montar(RUTA)
    sucia(t, '4')
    t.control.interceptar = (_, r) => (r === '/api/mucamas' ? { estado: 404, cuerpo: { error: 'no_existe', mensaje: 'x' } } : undefined)
    t.abrir()
    await screen.findByRole('article', { name: 'Habitación 4' })
    await waitFor(() => expect(tarjeta('4').getByRole('button', { name: 'Marcar lista' })).toBeEnabled())
    await marcar(t, '4')
    expect(await screen.findByText('La 4 quedó lista, sin registrar quién la limpió')).toBeInTheDocument()
    expect(marcas(t).map((p) => p.cuerpo)).toEqual([undefined])
  })

  it('si la lista de mucamas falla y reintenta, no traba la limpieza', async () => {
    const t = montar(RUTA)
    sucia(t, '4')
    let veces = 0
    t.control.interceptar = (_, r) => (r !== '/api/mucamas' ? undefined : ++veces === 1 ? { estado: 503, cuerpo: { error: 'x', mensaje: 'x' } } : new Promise<never>(() => undefined))
    t.abrir()
    await screen.findByRole('article', { name: 'Habitación 4' })
    await waitFor(() => expect(veces).toBe(2), { timeout: 3000 })
    expect(tarjeta('4').getByRole('button', { name: 'Marcar lista' })).toBeEnabled()
  })

  it('pregunta quién, marca con un toque y el doble toque no marca dos veces', async () => {
    const t = montar(RUTA)
    const rosa = mucama(t, 'Rosa Prueba')
    const baja = mucama(t, 'Baja Prueba')
    t.llamar('PATCH', `/api/mucamas/${baja.id}`, { activa: false })
    sucia(t, '4')
    t.abrir()
    await screen.findByRole('article', { name: 'Habitación 4' })
    await waitFor(() => expect(tarjeta('4').getByRole('button', { name: 'Marcar lista' })).toHaveAttribute('aria-expanded', 'false'))
    await t.usuario.dblClick(tarjeta('4').getByRole('button', { name: 'Marcar lista' }))
    const quien = within(tarjeta('4').getByRole('group', { name: '¿Quién la limpió?' }))
    expect(quien.getAllByRole('button').map((b) => b.textContent)).toEqual(['Rosa Prueba', 'Sin registrar', 'Cancelar'])
    expect(marcas(t)).toHaveLength(0)
    const boton = quien.getByRole('button', { name: 'Rosa Prueba' })
    fireEvent.click(boton)
    fireEvent.click(boton)
    expect(await waitFor(() => tarjeta('4').getByText('Lista · Rosa Prueba, 15:00'))).toBeVisible()
    expect(marcas(t).map((p) => p.cuerpo)).toEqual([{ mucama_id: rosa.id }])
  })

  it('la última elegida queda resaltada y con el foco; deshacer borra quién; «Sin registrar» no manda cuerpo', async () => {
    const t = montar(RUTA)
    mucama(t, 'Ana Prueba')
    mucama(t, 'Rosa Prueba')
    sucia(t, '4')
    sucia(t, '5')
    t.abrir()
    await screen.findByRole('article', { name: 'Habitación 4' })
    await waitFor(() => expect(tarjeta('4').getByRole('button', { name: 'Marcar lista' })).toHaveAttribute('aria-expanded', 'false'))
    await marcar(t, '4')
    await t.usuario.click(tarjeta('4').getByRole('button', { name: 'Rosa Prueba' }))
    await waitFor(() => tarjeta('4').getByRole('button', { name: 'Deshacer' }))
    await marcar(t, '5')
    const ultima = tarjeta('5').getByRole('button', { name: /^Rosa Prueba.*la última elegida/ })
    expect(ultima).toHaveClass('ultima')
    expect(ultima).toHaveFocus()
    await t.usuario.click(tarjeta('5').getByRole('button', { name: 'Sin registrar' }))
    expect(await waitFor(() => tarjeta('5').getByText('Lista · 15:00'))).toBeVisible()
    expect(marcas(t).at(-1)?.cuerpo).toBeUndefined()
    await t.usuario.click(tarjeta('4').getByRole('button', { name: 'Deshacer' }))
    await waitFor(() => tarjeta('4').getByRole('button', { name: 'Marcar lista' }))
    expect(t.llamar<HistorialLimpieza>('GET', '/api/limpieza/historial').limpiezas.map((l) => l.habitacion)).toEqual(['5'])
  })

  it('si la dieron de baja mientras tanto, lo dice y no marca', async () => {
    const t = montar(RUTA)
    const rosa = mucama(t, 'Rosa Prueba')
    mucama(t, 'Ana Prueba')
    sucia(t, '4')
    t.abrir()
    await screen.findByRole('article', { name: 'Habitación 4' })
    await waitFor(() => expect(tarjeta('4').getByRole('button', { name: 'Marcar lista' })).toHaveAttribute('aria-expanded', 'false'))
    await marcar(t, '4')
    t.llamar('PATCH', `/api/mucamas/${rosa.id}`, { activa: false })
    await t.usuario.click(tarjeta('4').getByRole('button', { name: 'Rosa Prueba' }))
    expect(await screen.findByText('Esa mucama no está disponible.')).toBeInTheDocument()
    await waitFor(() => expect(tarjeta('4').queryByRole('button', { name: 'Rosa Prueba' })).toBeNull())
    expect(t.llamar<{ tareas: Tarea[] }>('GET', '/api/limpieza').tareas[0]?.estado).toBe('limpiar')
  })
})

describe('la lista de mucamas', () => {
  it('alta, repetida, cambio de nombre, baja con segundo toque y vuelta', async () => {
    const t = montar(RUTA)
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: 'Mucamas' }))
    const campo = await dialogo().findByLabelText('Mucama nueva')
    await t.usuario.type(campo, '  Rosa   Pérez {Enter}')
    expect(await dialogo().findByRole('listitem', { name: 'Rosa Pérez' })).toBeInTheDocument()
    expect(campo).toHaveValue('')
    await t.usuario.type(campo, 'rosaperez{Enter}')
    expect(await dialogo().findByText('Ya está cargada Rosa Pérez.')).toBeVisible()
    expect(campo).toHaveValue('Rosaperez')
    await t.usuario.clear(campo)

    const fila = (n: string) => within(dialogo().getByRole('listitem', { name: n }))
    await t.usuario.click(fila('Rosa Pérez').getByRole('button', { name: /^Cambiar nombre/ }))
    const nuevo = dialogo().getByLabelText('Nombre nuevo de Rosa Pérez')
    await t.usuario.clear(nuevo)
    await t.usuario.type(nuevo, 'Rosa Gómez{Enter}')
    await waitFor(() => fila('Rosa Gómez'))

    await t.usuario.click(fila('Rosa Gómez').getByRole('button', { name: /^Dar de baja/ }))
    expect(fila('Rosa Gómez').queryByText('De baja')).toBeNull()
    await t.confirmar(/Tocá de nuevo/)
    expect(await waitFor(() => fila('Rosa Gómez').getByText('De baja'))).toBeVisible()
    await t.usuario.type(campo, 'Rosa Gomez{Enter}')
    expect(await dialogo().findByText(/dada de baja: volvé a darla de alta/)).toBeVisible()
    await t.usuario.clear(campo)
    await t.usuario.click(fila('Rosa Gómez').getByRole('button', { name: /^Dar de alta/ }))
    await waitFor(() => expect(fila('Rosa Gómez').queryByText('De baja')).toBeNull())
  })
})

describe('historial de limpieza', () => {
  it('últimos siete días, con cada filtro', async () => {
    const t = montar(RUTA)
    const rosa = mucama(t, 'Rosa Prueba')
    t.reloj.hoy = '2027-01-01'
    t.llamar('POST', '/api/limpieza/8/lista')
    t.reloj.hoy = '2027-01-08'
    t.llamar('POST', '/api/limpieza/4/lista', { mucama_id: rosa.id })
    t.reloj.hoy = '2027-01-10'
    t.llamar('POST', '/api/limpieza/5/lista')
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: 'Historial' }))
    const filas = () => within(dialogo().getByRole('table', { name: 'Limpiezas' })).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent).join('|'))
    const DE_ROSA = 'vie 8/1|4|A fondo|Rosa Prueba|15:00'
    const SIN = 'dom 10/1|5|A fondo|Sin registrar|15:00'
    await waitFor(() => expect(filas()).toEqual([DE_ROSA, SIN]))
    expect(dialogo().getByLabelText('Desde')).toHaveValue('2027-01-04')

    await elegir(t.usuario, dialogo().getByLabelText('Habitación'), '5')
    await waitFor(() => expect(filas()).toEqual([SIN]))
    await elegir(t.usuario, dialogo().getByLabelText('Habitación'), 'Todas')
    await elegir(t.usuario, dialogo().getByLabelText('Persona'), 'Rosa Prueba')
    await waitFor(() => expect(filas()).toEqual([DE_ROSA]))
    await elegir(t.usuario, dialogo().getByLabelText('Persona'), 'Sin registrar')
    await waitFor(() => expect(filas()).toEqual([SIN]))
    await elegir(t.usuario, dialogo().getByLabelText('Persona'), 'Todas')
    fireEvent.change(dialogo().getByLabelText('Desde'), { target: { value: '2027-01-01' } })
    await waitFor(() => expect(filas()).toHaveLength(3))
    fireEvent.change(dialogo().getByLabelText('Hasta'), { target: { value: '2026-12-31' } })
    expect(dialogo().getByRole('alert')).toHaveTextContent('«Hasta» no puede ser anterior a «Desde».')
    expect(dialogo().queryByRole('table')).toBeNull()
  })
})
