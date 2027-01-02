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

describe('la fecha y la madrugada', () => {
  it.each([
    ['2027-01-04T23:59:59.999', '2027-01-04', false],
    ['2027-01-05T00:00:00', '2027-01-05', true],
    ['2027-01-05T05:59:59.999', '2027-01-05', true],
    ['2027-01-05T06:00:00', '2027-01-05', false],
    ['2027-01-05T09:59:59', '2027-01-05', false],
    ['2027-01-01T00:00:00', '2027-01-01', true],
    ['2028-02-29T00:00:00', '2028-02-29', true],
  ])('%s: hoy %s, madrugada %s', (m, hoy, madrugada) => expect(en(m)).toEqual({ hoy, fecha: hoy, madrugada }))

  it('hoy es siempre la fecha del calendario', () =>
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 36_000 }), fc.integer({ min: 0, max: 86_399 }), (d, s) => {
        const dia = sumarDias('2000-01-01', d)
        expect(en(`${dia}T${new Date(s * 1000).toISOString().slice(11, 19)}`)).toEqual({ fecha: dia, hoy: dia, madrugada: s < 21_600 })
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

describe('escenarios del día en la API simulada', () => {
  it('a la 1 de la mañana entra quien tenía la entrada del día anterior, también si era por una sola noche', () => {
    for (const salida of ['2027-01-06', '2027-01-05']) {
      const e = escena('2027-01-05T01:00:00')
      const id = e.reservar('2027-01-04', salida)
      expect(e.tablero().llegadas.map((r) => [r.id, r.atrasada])).toEqual([[id, true]])
      expect(e.accion(id, 'checkin')).toMatchObject({ estado: 'alojado', atrasada: false, entrada: '2027-01-04', salida })
      expect(e.tablero()).toMatchObject({ llegadas: [{ id, estado: 'alojado' }], alojados: [{ id, habitacion: '4' }], avance: { ocupadas: 1, llegadas_hechas: 1 } })
    }
  })

  it('un check-in olvidado se registra después de la salida, en la última habitación, y después se va', () => {
    const e = escena('2027-01-03T15:00:00')
    const id = e.reservar('2027-01-03', '2027-01-05')
    e.pedir('POST', `reservas/${id}/cambio`, { habitacion: '5', desde: '2027-01-04' })
    e.a('2027-01-09T11:00:00')
    expect(e.tablero().llegadas.map((r) => [r.id, r.atrasada])).toEqual([[id, true]])
    expect(e.accion(id, 'checkin')).toMatchObject({ estado: 'alojado', habitacion: '5', atrasada: true })
    expect(e.tablero()).toMatchObject({ mudanzas: [], salidas: [{ id, atrasada: true }], alojados: [{ id, habitacion: '5' }] })
    expect(e.accion(id, 'checkout')).toMatchObject({ estado: 'finalizada', habitacion: '5', entrada: '2027-01-03', salida: '2027-01-05' })
    expect(e.tablero()).toMatchObject({ llegadas: [{ id }], salidas: [{ id }], alojados: [] })
  })

  it('con otro huésped adentro, el check-in olvidado no se registra; «No se presentó» sí', () => {
    const e = escena('2027-01-03T15:00:00')
    const id = e.reservar('2027-01-03', '2027-01-05')
    e.a('2027-01-06T11:00:00')
    e.accion(e.reservar('2027-01-06', '2027-01-08', { nombre: 'Beto Prueba' }), 'checkin')
    expect(e.crudo('POST', `reservas/${id}/checkin`)).toMatchObject({ estado: 409, cuerpo: { mensaje: 'Falta que salga Beto Prueba.' } })
    expect(e.accion(id, 'noshow').estado).toBe('no_show')
    expect(e.tablero().llegadas.map((r) => r.nombre)).toEqual(['Beto Prueba'])
  })

  it.each([['2027-01-05', '2027-01-05'], ['2027-01-07', '2027-01-05']])('2 a 4. se va a las 8 con salida %s: queda %s, se limpia y sigue hecha todo el día', (salida, queda) => {
    const e = escena('2027-01-03T15:00:00')
    const id = e.reservar('2027-01-03', salida)
    e.accion(id, 'checkin')
    e.a('2027-01-05T08:00:00')
    expect(e.accion(id, 'checkout')).toMatchObject({ salida: queda, noches: 2 })
    expect(e.habitacion()).toBe('para_limpiar')
    expect(e.tarea()).toMatchObject({ tipo: 'a_fondo', estado: 'limpiar', sale: 'Ana Prueba' })
    const nueva = e.reservar('2027-01-05', '2027-01-06', { nombre: 'Beto Prueba' })
    e.a('2027-01-05T18:00:00')
    expect(e.tarea(), 'sin limpiar sigue pendiente').toMatchObject({ estado: 'limpiar', sale: 'Ana Prueba', entra: 'Beto Prueba', urgente: true })
    expect(e.tablero().salidas.map((r) => [r.id, r.estado])).toEqual([[id, 'finalizada']])
    e.pedir('POST', 'limpieza/4/lista')
    e.a('2027-01-05T18:00:00')
    expect(e.tarea()).toMatchObject({ estado: 'lista', sale: 'Ana Prueba' })
    expect(e.tablero().avance).toMatchObject({ limpieza: 1, limpieza_hecha: 1 })
    expect(e.accion(nueva, 'checkin').estado).toBe('alojado')
    e.a('2027-01-06T00:00:00')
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

  it('quien entró temprano es una entrada hecha de ese día, sin repaso; el repaso empieza a medianoche y el que no se hizo no se junta', () => {
    const e = escena('2027-01-05T08:00:00')
    const id = e.reservar('2027-01-05', '2027-01-08')
    expect(e.accion(id, 'checkin')).toMatchObject({ entrada: '2027-01-05', noches: 3, atrasada: false })
    expect(e.tablero()).toMatchObject({ llegadas: [{ id, estado: 'alojado' }], avance: { llegadas: 1, llegadas_hechas: 1, ocupadas: 1 } })
    e.a('2027-01-05T23:59:59')
    expect([e.habitacion(), e.tarea()]).toEqual(['ocupada', undefined])
    e.a('2027-01-06T00:00:00')
    expect(e.tarea()).toMatchObject({ tipo: 'repaso', estado: 'limpiar' })
    e.pedir('POST', 'limpieza/4/lista')
    expect(e.tarea()).toMatchObject({ tipo: 'repaso', estado: 'lista' })
    e.a('2027-01-07T00:00:00')
    expect(e.tarea()).toMatchObject({ tipo: 'repaso', estado: 'limpiar' })
  })

  it('una limpieza a fondo pendiente sí pasa al día siguiente', () => {
    const e = escena('2027-01-04T15:00:00')
    const id = e.reservar('2027-01-04', '2027-01-05')
    e.accion(id, 'checkin')
    e.a('2027-01-05T11:00:00')
    e.accion(id, 'checkout')
    e.a('2027-01-06T00:00:00')
    expect([e.habitacion(), e.tarea()]).toMatchObject(['para_limpiar', { tipo: 'a_fondo', estado: 'limpiar' }])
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

  it('quien entró temprano se puede ir, editar, cobrar y cambiar de habitación en el momento', () => {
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

  it('7. la mudanza prevista se puede hacer desde medianoche', () => {
    const e = escena('2027-01-04T15:00:00')
    const id = e.reservar('2027-01-04', '2027-01-07')
    e.accion(id, 'checkin')
    e.pedir('POST', `reservas/${id}/cambio`, { habitacion: '5', desde: '2027-01-05' })
    e.a('2027-01-04T23:59:59')
    expect([e.tablero().mudanzas.length, e.crudo('POST', `reservas/${id}/mudar`).estado]).toEqual([0, 409])
    e.a('2027-01-05T00:00:00')
    expect([e.tablero().mudanzas.length, e.accion(id, 'mudar').habitacion]).toEqual([1, '5'])
  })

  it('8. la salida se espera desde medianoche y se atrasa a la medianoche siguiente', () => {
    const e = escena('2027-01-04T15:00:00')
    const id = e.reservar('2027-01-04', '2027-01-05')
    e.accion(id, 'checkin')
    const salidas = () => e.tablero().salidas.map((r) => [r.id, r.atrasada])
    e.a('2027-01-04T23:59:59')
    expect([salidas(), e.habitacion()]).toEqual([[], 'ocupada'])
    e.a('2027-01-05T00:00:00')
    expect([salidas(), e.habitacion()]).toEqual([[[id, false]], 'sale_hoy'])
    e.a('2027-01-06T00:00:00')
    expect(salidas()).toEqual([[id, true]])
  })

  it.each([['2027-02-01', '2027-01-31'], ['2027-01-01', '2026-12-31'], ['2028-02-29', '2028-02-28'], ['2028-03-01', '2028-02-29']])('9. al empezar el %s la planilla pasa sola desde el %s', (fecha, hoy) => {
    const e = escena(`${hoy}T23:59:59`)
    expect(e.pedir<Planilla>('GET', 'planilla')).toMatchObject({ hoy, desde: sumarDias(hoy, -3) })
    e.a(`${fecha}T00:00:00`)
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

describe('la aplicación alrededor de la medianoche', () => {
  afterEach(() => vi.useRealTimers())
  const dialogo = () => within(screen.getByRole('dialog'))

  it('a medianoche el tablero pasa solo al día nuevo, sin perder el formulario abierto; el alta propone la noche que termina hasta las 6', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const t = montar()
    t.reloj.momento = '2027-01-09T23:59:00'
    t.reservar({ nombre: 'Entra El Diez' })
    t.abrir()
    expect(await screen.findByText('Hoy es sábado 9 de enero de 2027.')).toBeVisible()
    const panel = () => screen.getByRole('tabpanel', { hidden: true })
    expect(panel()).toHaveTextContent('Hoy no entra nadie.')
    await t.usuario.click(await screen.findByRole('button', { name: 'Nueva reserva' }))
    const fechas = () => ['Entrada', 'Salida'].map((c) => dialogo().getByLabelText<HTMLInputElement>(c).value)
    expect(fechas()).toEqual(['09/01/2027', '10/01/2027'])
    await t.usuario.type(dialogo().getByLabelText('Nombre'), 'A Medio Cargar')
    expect(dialogo().queryByText('Es la noche que está terminando.')).toBeNull()

    t.reloj.momento = '2027-01-10T00:00:00'
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    await waitFor(() => expect(panel()).toHaveTextContent('Entra El Diez'))
    expect(calendario(dialogo().getByLabelText('Fecha de nacimiento'))).toHaveAttribute('max', '2027-01-10')
    expect(fechas()).toEqual(['09/01/2027', '10/01/2027'])
    expect(dialogo().getByText('Es la noche que está terminando.')).toBeVisible()

    t.reloj.momento = '2027-01-10T06:00:00'
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    // Nadie tocó las fechas: proponen la noche que viene, no la que ya terminó.
    await waitFor(() => expect(fechas()).toEqual(['10/01/2027', '11/01/2027']))
    expect(dialogo().queryByText('Es la noche que está terminando.')).toBeNull()
    expect(dialogo().getByLabelText('Nombre')).toHaveValue('A Medio Cargar')
  })

  it('al cambiar el día se pide de nuevo también lo que no se refresca solo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const t = montar({ ruta: '#/habitaciones' })
    t.reloj.momento = '2027-01-09T23:59:00'
    t.reservar({})
    t.abrir()
    const cuatro = within(await screen.findByRole('article', { name: 'Habitación 4' }))
    expect(cuatro.getByText('Libre')).toBeVisible()
    t.reloj.momento = '2027-01-10T00:00:00'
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
})
