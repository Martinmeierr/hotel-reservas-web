import { describe, expect, it } from 'vitest'
import type { HabDisponible } from '../src/api/tipos.ts'
import { opcionHabitacion, revisar, type Situacion } from '../src/dialogos/validarReserva.ts'
import { legible } from '../src/lib/historial.ts'
import { leerRuta } from '../src/lib/rutas.ts'

const libre: HabDisponible = { numero: '4', tipo: 'Doble', capacidad: 2, tarifa_base: 1000, libre: true, motivo: null, choque: null }
const tomada: HabDisponible = { ...libre, numero: '5', libre: false, motivo: 'ocupada', choque: { habitacion: '5', nombre: 'Ana', entrada: '2027-01-04', salida: '2027-01-07', reserva_id: 1 } }
const pintura: HabDisponible = { ...tomada, numero: '6', motivo: 'bloqueada', choque: { habitacion: '6', nombre: 'Pintura', entrada: '2027-01-04', salida: '2027-01-07', reserva_id: null } }
const fuera: HabDisponible = { ...libre, numero: '7', libre: false, motivo: 'fuera_de_servicio' }
const base: Situacion = { entrada: '2027-01-05', salida: '2027-01-08', habitacion: '4', monto: 3000, sena: 1000, pagado: 0, habitaciones: [libre, tomada, pintura, fuera] }

describe('revisión antes de guardar', () => {
  it.each<[string, Partial<Situacion>, string, RegExp]>([
    ['todo bien', {}, 'ok', /Habitación 4 libre\. 3 noches, del mar 5\/1 al vie 8\/1\. Saldo a cobrar: \$\s2\.000/],
    ['falta elegir', { habitacion: '' }, 'info', /1 habitación libre .*Elegí una/],
    ['nada libre', { habitacion: '', habitaciones: [tomada] }, 'bad', /No queda ninguna/],
    ['ocupada', { habitacion: '5' }, 'bad', /La 5 ya está tomada del lun 4\/1 al jue 7\/1 \(Ana\)/],
    ['bloqueada', { habitacion: '6' }, 'bad', /La 6 ya está bloqueada .*\(Pintura\)/],
    ['fuera de servicio', { habitacion: '7' }, 'bad', /fuera de servicio/],
    ['no existe', { habitacion: '999' }, 'bad', /no existe/],
    ['fechas al revés', { salida: '2027-01-05' }, 'bad', /posterior/],
    ['sin fecha', { salida: '' }, 'bad', /Completá/],
    ['año a medio escribir', { entrada: '0002-01-05' }, 'bad', /año/],
    ['consultando', { habitaciones: undefined }, 'info', /Controlando/],
    ['seña de más', { sena: 3001 }, 'bad', /seña no puede ser mayor/],
    ['monto ilegible', { monto: null }, 'bad', /Revisá el precio total/],
    ['menos que lo cobrado', { sena: 0, pagado: 3001 }, 'bad', /Ya se cobraron/],
    ['sin controlar lugar', { habitaciones: null }, 'ok', /Habitación 4\. 3 noches/],
  ])('%s', (_, cambio, tono, texto) => {
    const r = revisar({ ...base, ...cambio })
    expect(r.tono).toBe(tono)
    expect(`${r.fuerte} ${r.resto}`).toMatch(texto)
  })
  it('la lista dice por qué no se puede elegir', () => {
    expect([libre, tomada, pintura, fuera].map((h) => opcionHabitacion(h))).toEqual([
      { valor: '4', texto: '4 · Doble', motivo: undefined, deshabilitada: false },
      { valor: '5', texto: '5 · Doble', motivo: 'Ocupada: Ana', deshabilitada: true },
      { valor: '6', texto: '6 · Doble', motivo: 'Bloqueada: Pintura', deshabilitada: true },
      { valor: '7', texto: '7 · Doble', motivo: 'Fuera de servicio', deshabilitada: true },
    ])
  })
  it('la libre que ya está en otra línea lo dice; la ocupada conserva su motivo', () => {
    expect(opcionHabitacion(libre, true)).toMatchObject({ motivo: 'Ya elegida en esta reserva', deshabilitada: true })
    expect(opcionHabitacion(tomada, true)).toMatchObject({ motivo: 'Ocupada: Ana' })
  })
})

describe('historial', () => {
  const c = { fecha: '2027-01-01T12:00:00Z', accion: 'UPDATE' }
  it('muestra sólo lo que cambió', () => {
    expect(legible({ ...c, entidad: 'reserva', antes: { nombre: 'Ana', monto: 1000, notas: '', x: 1 }, despues: { nombre: 'Ana', monto: 2000, notas: null, x: 2 } })).toMatchObject({ titulo: 'Se editó la reserva', detalles: [expect.stringMatching(/^Monto: \$\s1\.000 → \$\s2\.000$/)] })
  })
  it.each([
    ['reserva', null, { estado: 'reservada' }, 'Se cargó la reserva'],
    ['reserva', { estado: 'reservada' }, { estado: 'alojado' }, 'Check-in'],
    ['reserva', { estado: 'reservada' }, { estado: 'no_show' }, 'Se marcó que no se presentó'],
    ['reserva', { estado: 'alojado' }, { estado: 'reservada' }, 'Se deshizo el check-in'],
    ['pago', null, { es_sena: true, importe: 5 }, 'Se registró la seña'],
    ['pago', { anulado_el: null }, { anulado_el: 'x' }, 'Se anuló un pago'],
    ['tramo', { activo: true }, { activo: false }, 'Se liberó la habitación'],
    ['tramo', { ocupada_el: null }, { ocupada_el: 'x' }, 'El huésped ocupó la habitación'],
    ['tramo', { ocupada_el: 'x' }, { ocupada_el: null }, 'La habitación dejó de figurar ocupada'],
    ['otra', null, {}, 'Se registró un cambio'],
  ])('%s: %o → %o', (entidad, antes, despues, titulo) => {
    expect(legible({ ...c, entidad, antes, despues }).titulo).toBe(titulo)
  })
})

describe('rutas', () => {
  it('lee el hash y cae al tablero si no existe', () => {
    expect(leerRuta('#/planilla?mes=2027-01').pantalla).toBe('planilla')
    expect(leerRuta('#/planilla?mes=2027-01').params.get('mes')).toBe('2027-01')
    expect(leerRuta('#limpieza').pantalla).toBe('limpieza')
    for (const h of ['', '#', '#/', '#/nada', '#/__proto__']) expect(leerRuta(h).pantalla).toBe('tablero')
  })
})
