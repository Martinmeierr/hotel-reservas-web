import type { Habitacion, Reserva, TipoHabitacion } from '../api/tipos.ts'
import { enumerar } from './texto.ts'

export const MAX_PAX = 50

/** Una habitación de la reserva y como qué se la toma. `designacion` vacía: lo que es. */
export interface Linea { habitacion: string; designacion: string }

/** Las personas que da la designación, o por qué no se pueden saber. */
export interface Cuenta {
  /** null si no hay ninguna designada, si falta algún número o si pasa del tope. */
  total: number | null
  designadas: number
  partes: (number | null)[]
  /** Qué falta cargar para poder contarlas, ya escrito. */
  faltan: string[]
}

/** La designada cuenta por las personas de ese tipo; la que no, por su capacidad. */
export function contar(lineas: Linea[], tipos: Pick<TipoHabitacion, 'nombre' | 'personas'>[], habitaciones: Pick<Habitacion, 'numero' | 'capacidad'>[]): Cuenta {
  const partes = lineas.map((l) =>
    (l.designacion ? tipos.find((t) => t.nombre === l.designacion)?.personas : habitaciones.find((h) => h.numero === l.habitacion)?.capacidad) ?? null)
  const designadas = lineas.filter((l) => l.designacion).length
  const faltan = [...new Set(lineas.flatMap((l, i) => (partes[i] !== null ? [] : l.designacion ? `cargar las personas de «${l.designacion}»` : l.habitacion ? `cargar la capacidad de la ${l.habitacion}` : 'elegir la otra habitación')))]
  const suma = partes.reduce<number>((s, n) => s + (n ?? 0), 0)
  return { total: designadas && !faltan.length && suma <= MAX_PAX ? suma : null, designadas, partes, faltan }
}

/**
 * El Pax del formulario y quién lo puso: la cuenta (`solo`) o la persona (`mano`).
 * `guardado` es el que ya traía la reserva, sin saber quién lo puso: es de la cuenta si coincide con ella.
 */
export interface Pax {
  texto: string
  modo: 'solo' | 'mano' | 'guardado'
  /** El escrito que tapó la cuenta: vuelve si la persona se arrepiente y no queda ninguna designada. */
  previo?: Pax | undefined
}

export const escribirPax = (texto: string): Pax => ({ texto, modo: 'mano' })
const comoTexto = (n: number | null | undefined) => String(n ?? '')

/**
 * `pax_calculado` en false no alcanza para decir que es de la persona: la API lo pone también cuando se vuelve a elegir
 * la misma designación, porque ahí sólo viaja el Pax. Si coincide con la cuenta, se lo toma como de la cuenta.
 */
export const paxGuardado = (r: Pick<Reserva, 'pax' | 'pax_calculado'>): Pax => ({ texto: comoTexto(r.pax), modo: r.pax_calculado ? 'solo' : 'guardado' })

/**
 * Qué pasa con el Pax al cambiar una designación o las habitaciones. `antes` y `despues` son las dos cuentas.
 * Designar (`designo`) lo completa aunque hubiera uno escrito: vale lo último que hizo la persona. Quitar la designación
 * o cambiar de habitación sólo mueve el que había puesto la cuenta.
 */
export function completarPax(p: Pax, antes: Cuenta, despues: Cuenta, designo: boolean): Pax {
  const solo = p.modo === 'solo' || (p.modo === 'guardado' && p.texto === comoTexto(antes.total))
  const previo = solo ? p.previo : p
  if (designo && despues.total !== null) return { texto: comoTexto(despues.total), modo: 'solo', previo }
  // Las personas de un tipo pudieron cambiar después de guardar: si este cambio no mueve la cuenta, tampoco mueve el Pax.
  if (!designo && antes.total === despues.total && antes.designadas === despues.designadas) return p
  if (!solo) return { texto: p.texto, modo: 'mano' }
  return !despues.designadas && previo ? previo : { texto: comoTexto(despues.total), modo: 'solo', previo }
}

export const AYUDA_PAX = 'Cuántas personas se alojan. Sale en el comprobante.'

/** Lo que dice el campo, para que se entienda de dónde sale el número o por qué no se completó. */
export function ayudaPax(p: Pax, c: Cuenta): string {
  if (!c.designadas) return AYUDA_PAX
  const suma = c.partes.length > 1 ? ` (${c.partes.join(' + ')})` : ''
  if (c.total === null) return `No se completa solo: ${c.faltan.length ? `falta ${enumerar(c.faltan)}` : `suman más de ${MAX_PAX}`}.`
  return p.texto.trim() === String(c.total) ? `Según la designación${suma}. Se puede corregir.` : `Según la designación serían ${c.total}${suma}. Vale lo escrito.`
}
