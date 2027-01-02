import { act, screen, waitFor, within } from '@testing-library/react'
import * as fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { crearSimulado, fechasDe } from '../e2e/simulado/simulado.ts'
import type { Barra, Cobros, Habitacion, Planilla, Reserva, ReservaDetalle, Tablero, Tarea } from '../src/api/tipos.ts'
import { sumarDias } from '../src/lib/fechas.ts'
import { entraEn } from '../src/lib/planilla.ts'
import { tituloBarra } from '../src/lib/textos.ts'
import { montar } from './ayuda.tsx'

const en = (s: string) => fechasDe(new Date(`${s}-03:00`))

/** El calendario del navegador que acompaña a la fecha escrita. */
const calendario = (campo: HTMLElement) => campo.parentElement?.querySelector('input[type=date]')

describe('las dos fechas', () => {
  it.each([
    ['2027-01-05T00:00:00', '2027-01-04', '2027-01-05'],
    ['2027-01-05T09:59:59.999', '2027-01-04', '2027-01-05'],
    ['2027-01-05T10:00:00', '2027-01-05', '2027-01-05'],
    ['2027-01-05T23:59:59', '2027-01-05', '2027-01-05'],
    ['2027-02-01T09:00:00', '2027-01-31', '2027-02-01'],
    ['2027-01-01T09:59:59', '2026-12-31', '2027-01-01'],
    ['2028-02-29T09:59:59', '2028-02-28', '2028-02-29'],
    ['2028-03-01T09:59:59', '2028-02-29', '2028-03-01'],
  ])('%s: hoy %s, fecha %s', (m, hoy, fecha) => expect(en(m)).toEqual({ hoy, fecha }))

  it('hoy es la fecha desde las 10, y la anterior hasta entonces', () =>
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 36_000 }), fc.integer({ min: 0, max: 86_399 }), (d, s) => {
        const dia = sumarDias('2000-01-01', d)
        expect(en(`${dia}T${new Date(s * 1000).toISOString().slice(11, 19)}`)).toEqual({ fecha: dia, hoy: s >= 36_000 ? dia : sumarDias(dia, -1) })
      }),
      { numRuns: 500 },
    ))
})

/** La API simulada con el reloj en la mano. */
function escena(inicio: string) {
  let m = inicio
  const api = crearSimulado({ momento: () => new Date(`${m}-03:00`) })
  const { token } = api.atender('POST', '/api/sesion', { clave: '12345' }).cuerpo as { token: string }
  const crudo = (metodo: string, ruta: string, cuerpo?: unknown) => api.atender(metodo, `/api/${ruta}`, cuerpo, token)
  const pedir = <T,>(metodo: string, ruta: string, cuerpo?: unknown): T => {
    const r = crudo(metodo, ruta, cuerpo)
    if (r.estado >= 400) throw new Error(JSON.stringify(r.cuerpo))
    return r.cuerpo as T
  }
  return {
    a: (nuevo: string) => (m = nuevo), crudo, pedir,
    reservar: (entrada: string, salida: string, extra: object = {}) => pedir<ReservaDetalle>('POST', 'reservas', { habitacion: '4', nombre: 'Ana Prueba', entrada, salida, monto: 1000, ...extra }).id,
    accion: (id: number, a: string) => pedir<ReservaDetalle>('POST', `reservas/${id}/${a}`),
    tablero: () => pedir<Tablero>('GET', 'tablero'),
    tarea: () => pedir<{ tareas: Tarea[] }>('GET', 'limpieza').tareas.find((t) => t.habitacion === '4'),
    habitacion: () => pedir<{ habitaciones: Habitacion[] }>('GET', 'habitaciones').habitaciones.find((h) => h.numero === '4')?.estado,
  }
}

describe('escenarios del día hotelero en la API simulada', () => {
  it('1. a las 2 de la mañana entra quien tenía la entrada del día anterior', () => {
    const e = escena('2027-01-05T02:00:00')
    const id = e.reservar('2027-01-04', '2027-01-06')
    expect(e.tablero().llegadas.map((r) => [r.id, r.atrasada])).toEqual([[id, false]])
    expect(e.accion(id, 'checkin').estado).toBe('alojado')
  })

  it.each([['2027-01-05', '2027-01-05'], ['2027-01-07', '2027-01-05']])('2 a 4. se va a las 8 con salida %s: queda %s, se limpia y a las 10 sigue hecha', (salida, queda) => {
    const e = escena('2027-01-03T15:00:00')
    const id = e.reservar('2027-01-03', salida)
    e.accion(id, 'checkin')
    e.a('2027-01-05T08:00:00')
    expect(e.accion(id, 'checkout')).toMatchObject({ salida: queda, noches: 2 })
    expect(e.habitacion()).toBe('para_limpiar')
    expect(e.tarea()).toMatchObject({ tipo: 'a_fondo', estado: 'limpiar', sale: 'Ana Prueba' })
    const nueva = e.reservar('2027-01-05', '2027-01-06', { nombre: 'Beto Prueba' })
    e.a('2027-01-05T10:01:00')
    expect(e.tarea(), 'sin limpiar sigue pendiente').toMatchObject({ estado: 'limpiar', sale: 'Ana Prueba', entra: 'Beto Prueba', urgente: true })
    expect(e.tablero().salidas.map((r) => [r.id, r.estado])).toEqual([[id, 'finalizada']])
    e.a('2027-01-05T09:00:00')
    e.pedir('POST', 'limpieza/4/lista')
    e.a('2027-01-05T10:01:00')
    expect(e.tarea()).toMatchObject({ estado: 'lista', sale: 'Ana Prueba' })
    expect(e.tablero().avance).toMatchObject({ limpieza: 1, limpieza_hecha: 1 })
    expect(e.accion(nueva, 'checkin').estado).toBe('alojado')
    e.a('2027-01-06T10:00:00')
    expect(e.tarea()).toMatchObject({ estado: 'espera' })
  })

  it('a las 2 de la mañana, la salida anticipada también queda con la fecha del calendario', () => {
    const e = escena('2027-01-04T15:00:00')
    const id = e.reservar('2027-01-04', '2027-01-07')
    e.accion(id, 'checkin')
    e.a('2027-01-05T02:00:00')
    expect(e.accion(id, 'checkout').salida).toBe('2027-01-05')
  })

  it('5. el check-in se habilita a la medianoche del día de entrada', () => {
    const e = escena('2027-01-04T23:59:59')
    const id = e.reservar('2027-01-05', '2027-01-06')
    const puede = () => e.pedir<ReservaDetalle>('GET', `reservas/${id}`).puede_checkin
    expect([puede(), e.crudo('POST', `reservas/${id}/checkin`).estado]).toEqual([false, 409])
    e.a('2027-01-05T00:00:00')
    expect([puede(), e.accion(id, 'checkin').estado]).toEqual([true, 'alojado'])
  })

  it('el check-in temprano exige lo mismo que cualquiera', () => {
    const e = escena('2027-01-04T15:00:00')
    const sale = e.reservar('2027-01-04', '2027-01-05')
    e.accion(sale, 'checkin')
    const id = e.reservar('2027-01-05', '2027-01-07', { nombre: 'Beto Prueba' })
    const motivo = () => e.pedir<ReservaDetalle>('GET', `reservas/${id}`).motivo_no_checkin
    e.a('2027-01-05T08:00:00')
    expect(motivo()).toMatch(/Falta que salga Ana Prueba/)
    e.accion(sale, 'checkout')
    expect(motivo()).toMatch(/limpia/)
    e.pedir('POST', 'limpieza/4/lista')
    expect(motivo()).toBeNull()
  })

  it('quien entró temprano: no suma en el día que termina, y a las 10 es una entrada hecha, sin repaso', () => {
    const e = escena('2027-01-05T08:00:00')
    const id = e.reservar('2027-01-05', '2027-01-07')
    expect(e.tablero().proximas?.map((r) => [r.id, r.estado])).toEqual([[id, 'reservada']])
    expect(e.accion(id, 'checkin')).toMatchObject({ entrada: '2027-01-05', salida: '2027-01-07', noches: 2, monto: 1000, atrasada: false })
    expect(e.tablero()).toMatchObject({ llegadas: [], proximas: [{ id, estado: 'alojado' }], avance: { llegadas: 0, llegadas_hechas: 0, ocupadas: 1 } })
    expect([e.habitacion(), e.tarea()]).toEqual(['ocupada', undefined])
    e.a('2027-01-05T10:00:00')
    expect(e.tablero()).toMatchObject({ llegadas: [{ id, atrasada: false }], proximas: [], avance: { llegadas: 1, llegadas_hechas: 1 } })
    expect([e.habitacion(), e.tarea()]).toEqual(['ocupada', undefined])
    e.a('2027-01-06T10:00:00')
    expect(e.tarea()).toMatchObject({ tipo: 'repaso', estado: 'limpiar' })
  })

  it('un check-in hecho por error se deshace, salvo que el huésped ya haya cambiado de habitación', () => {
    const e = escena('2027-01-05T15:00:00')
    const id = e.reservar('2027-01-05', '2027-01-08')
    expect(e.crudo('POST', `reservas/${id}/deshacer-checkin`).estado, 'sin check-in no hay nada que deshacer').toBe(409)
    e.accion(id, 'checkin')
    expect(e.accion(id, 'deshacer-checkin')).toMatchObject({ estado: 'reservada', puede_checkin: true })
    expect(e.habitacion(), 'no quedó para limpiar').not.toBe('para_limpiar')
    expect(e.accion(id, 'checkin').estado).toBe('alojado')
    e.pedir('POST', `reservas/${id}/cambio`, { habitacion: '5', desde: '2027-01-05' })
    expect(e.crudo('POST', `reservas/${id}/deshacer-checkin`)).toMatchObject({ estado: 409, cuerpo: { error: 'ya_se_mudo' } })
  })

  it('quien entró temprano se puede ir, editar, cobrar y cambiar de habitación antes de las 10', () => {
    const e = escena('2027-01-05T08:00:00')
    const id = e.reservar('2027-01-05', '2027-01-08')
    e.accion(id, 'checkin')
    e.pedir('POST', `reservas/${id}/pagos`, { importe: 100, medio: 'efectivo' })
    expect(e.pedir<Reserva>('PATCH', `reservas/${id}`, { salida: '2027-01-09' }).salida).toBe('2027-01-09')
    expect(e.pedir<Reserva>('POST', `reservas/${id}/cambio`, { habitacion: '5', desde: '2027-01-05' })).toMatchObject({ habitacion: '5', entrada: '2027-01-05' })
    expect(e.habitacion(), 'la que dejó').toBe('para_limpiar')
    expect(e.accion(id, 'checkout')).toMatchObject({ estado: 'finalizada', salida: '2027-01-06', noches: 1 })
  })

  it('6. la plata va por calendario', () => {
    const e = escena('2027-02-01T09:00:00')
    const id = e.reservar('2027-02-03', '2027-02-04', { sena: 100 })
    const r = e.pedir<ReservaDetalle>('POST', `reservas/${id}/pagos`, { importe: 200, medio: 'efectivo' })
    expect(r.pagos.map((p) => p.fecha)).toEqual(['2027-02-01', '2027-02-01'])
    expect(e.pedir<Cobros>('GET', 'cobros').cobrado_mes).toBe(300)
    e.a('2027-01-31T23:59:00')
    expect(e.pedir<Cobros>('GET', 'cobros').cobrado_mes).toBe(0)
    expect(e.crudo('POST', `reservas/${id}/pagos`, { importe: 1, medio: 'efectivo', fecha: '2027-02-01' }).estado).toBe(400)
  })

  it('7. la mudanza prevista se puede hacer desde las 10', () => {
    const e = escena('2027-01-04T15:00:00')
    const id = e.reservar('2027-01-04', '2027-01-07')
    e.accion(id, 'checkin')
    e.pedir('POST', `reservas/${id}/cambio`, { habitacion: '5', desde: '2027-01-05' })
    e.a('2027-01-05T09:59:00')
    expect([e.tablero().mudanzas.length, e.crudo('POST', `reservas/${id}/mudar`).estado]).toEqual([0, 409])
    e.a('2027-01-05T10:00:00')
    expect([e.tablero().mudanzas.length, e.accion(id, 'mudar').habitacion]).toEqual([1, '5'])
  })

  it('8. la salida se espera desde las 10 y se atrasa a las 10 del día siguiente', () => {
    const e = escena('2027-01-04T15:00:00')
    const id = e.reservar('2027-01-04', '2027-01-05')
    e.accion(id, 'checkin')
    const salidas = () => e.tablero().salidas.map((r) => [r.id, r.atrasada])
    e.a('2027-01-05T09:59:00')
    expect([salidas(), e.habitacion()]).toEqual([[], 'ocupada'])
    e.a('2027-01-05T10:00:00')
    expect([salidas(), e.habitacion()]).toEqual([[[id, false]], 'sale_hoy'])
    e.a('2027-01-06T10:00:00')
    expect(salidas()).toEqual([[id, true]])
  })

  it.each([['2027-02-01', '2027-01-31'], ['2027-01-01', '2026-12-31'], ['2028-02-29', '2028-02-28'], ['2028-03-01', '2028-02-29']])('9. el %s a la mañana la planilla sigue en %s', (fecha, hoy) => {
    const e = escena(`${fecha}T09:59:59`)
    expect(e.pedir<Planilla>('GET', 'planilla')).toMatchObject({ hoy, desde: sumarDias(hoy, -3) })
    e.a(`${fecha}T10:00:00`)
    expect(e.pedir<Planilla>('GET', 'planilla')).toMatchObject({ hoy: fecha, desde: sumarDias(fecha, -3) })
  })

  it('la salida nueva de un alojado no puede ser anterior a la fecha del calendario', () => {
    const e = escena('2027-01-03T15:00:00')
    const id = e.reservar('2027-01-03', '2027-01-08')
    e.accion(id, 'checkin')
    e.a('2027-01-05T08:00:00')
    expect(e.crudo('PATCH', `reservas/${id}`, { salida: '2027-01-04' }).estado).toBe(409)
    expect(e.pedir<Reserva>('PATCH', `reservas/${id}`, { salida: '2027-01-05' }).salida).toBe('2027-01-05')
  })
})

describe('la barra de quien entra hoy', () => {
  const b = (c: Partial<Barra>): Barra => ({ tramo_id: 1, reserva_id: 1, habitacion: '4', entrada: '2027-01-05', salida: '2027-01-08', nombre: 'Ana', estado: 'reservada', ...c })
  it('sólo una reservada con entrada en el día', () => {
    expect(entraEn('2027-01-05', b({}), [b({})])).toBe(true)
    for (const x of [b({ entrada: '2027-01-04' }), b({ entrada: '2027-01-06' }), b({ estado: 'alojado' }), b({ estado: 'finalizada' }), b({ estado: 'bloqueo', reserva_id: null })]) expect(entraEn('2027-01-05', x, [x])).toBe(false)
  })
  it('el segundo tramo de una estadía no es una entrada', () => {
    const segundo = b({ tramo_id: 2, habitacion: '5' })
    expect(entraEn('2027-01-05', segundo, [b({ entrada: '2027-01-03', salida: '2027-01-05' }), segundo])).toBe(false)
  })
  it('lo dice con palabras', () => {
    expect(tituloBarra(b({}), true)).toContain('reservada, entra hoy, habitación 4')
    expect(tituloBarra(b({}))).not.toContain('entra hoy')
  })
})

describe('la aplicación entre la medianoche y las 10', () => {
  afterEach(() => vi.useRealTimers())
  const dialogo = () => within(screen.getByRole('dialog'))

  it('el tablero aclara cuándo cambia el día, y a las 10 pasa solo sin perder el formulario abierto', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const t = montar()
    t.reloj.momento = '2027-01-10T09:59:00'
    t.reservar({ nombre: 'Entra El Diez' })
    t.abrir()
    expect(await screen.findByText(/9 de enero de 2027\. El día cambia a las 10:00\./)).toBeVisible()
    const grupo = (nombre: string) => screen.queryByRole('region', { name: nombre, hidden: true })
    expect(grupo('Entran después de las 10')).toHaveTextContent(/faltan entrar 1 de 1.*Entra El Diez/)
    expect(grupo('Entradas de hoy')).toHaveTextContent('Hoy no entra nadie.')
    await t.usuario.click(await screen.findByRole('button', { name: 'Nueva reserva' }))
    expect(dialogo().getByLabelText('Entrada')).toHaveValue('09/01/2027')
    expect(calendario(dialogo().getByLabelText('Fecha de nacimiento'))).toHaveAttribute('max', '2027-01-10')
    await t.usuario.type(dialogo().getByLabelText('Nombre'), 'A Medio Cargar')

    t.reloj.momento = '2027-01-10T10:00:00'
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    await waitFor(() => expect(grupo('Entradas de hoy')).toHaveTextContent('Entra El Diez'))
    expect(grupo('Entran después de las 10')).toBeNull()
    expect(screen.queryByText(/El día cambia a las 10/)).toBeNull()
    expect(dialogo().getByLabelText('Nombre')).toHaveValue('A Medio Cargar')
    // Nadie tocó las fechas: proponen el día nuevo, no la noche que ya terminó.
    expect(dialogo().getByLabelText('Entrada')).toHaveValue('10/01/2027')
    expect(dialogo().getByLabelText('Salida')).toHaveValue('11/01/2027')
  })

  it('al cambiar el día se pide de nuevo también lo que no se refresca solo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const t = montar({ ruta: '#/habitaciones' })
    t.reloj.momento = '2027-01-10T09:59:00'
    t.reservar({})
    t.abrir()
    const cuatro = within(await screen.findByRole('article', { name: 'Habitación 4' }))
    expect(cuatro.getByText('Libre')).toBeVisible()
    t.reloj.momento = '2027-01-10T10:00:00'
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    expect(await cuatro.findByText('Entra hoy')).toBeVisible()
  })

  it('quien se va a la mañana de su salida no «se libera antes», y al editar no se puede ir para atrás', async () => {
    const t = montar({ ruta: '#/reservas' })
    t.reloj.hoy = '2027-01-08'
    const { id } = t.reservar({ entrada: '2027-01-08', salida: '2027-01-10', monto: 0 })
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    t.reloj.momento = '2027-01-10T08:00:00'
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de/ }))
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Editar' }))
    expect(calendario(await dialogo().findByLabelText('Salida'))).toHaveAttribute('min', '2027-01-10')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cancelar' }))
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Hacer check-out' }))
    expect(await dialogo().findByText('Finalizada')).toBeVisible()
    expect(t.llamar<Reserva>('GET', `/api/reservas/${id}`).salida).toBe('2027-01-10')
  })

  it('quien entró a las 8 se puede mudar en el momento, y lo dice', async () => {
    const t = montar({ ruta: '#/reservas' })
    t.reloj.momento = '2027-01-10T08:00:00'
    const { id } = t.reservar({})
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de/ }))
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Cambiar de habitación' }))
    expect(await dialogo().findByText('Se muda ahora.')).toBeVisible()
    expect(dialogo().getByLabelText('Desde qué día')).toHaveValue('10/01/2027')
  })

  it('con una API anterior, que no manda la fecha ni las próximas, usa hoy', async () => {
    const t = montar()
    t.control.interceptar = (m, r) => (m === 'GET' && r === '/api/sesion' ? { estado: 200, cuerpo: { ok: true, hoy: '2027-01-10' } } : r === '/api/tablero' ? { estado: 200, cuerpo: { ...t.llamar<Tablero>('GET', r), proximas: undefined } } : undefined)
    t.abrir()
    expect(await screen.findByText('Domingo, 10 de enero de 2027.')).toBeVisible()
    await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
    expect(calendario(dialogo().getByLabelText('Fecha de nacimiento'))).toHaveAttribute('max', '2027-01-10')
  })
})
