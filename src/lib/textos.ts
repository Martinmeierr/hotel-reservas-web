import type { Barra, Choque, Estacionamiento, Estado, EstadoHab, Medio, Origen, Reserva } from '../api/tipos.ts'
import { corta } from './fechas.ts'
import { las } from './horarios.ts'

export type Tono = 'res' | 'aloj' | 'entra' | 'dep' | 'dirty' | 'ok' | 'acc' | 'block' | 'muted'

export const ESTADOS: Record<Estado | 'bloqueo', [texto: string, tono: Tono]> = {
  reservada: ['Reservada', 'res'],
  alojado: ['Alojado', 'aloj'],
  finalizada: ['Finalizada', 'muted'],
  cancelada: ['Cancelada', 'dirty'],
  no_show: ['No se presentó', 'dep'],
  bloqueo: ['Bloqueo', 'block'],
}

export const ESTADOS_HAB: Record<EstadoHab, [texto: string, tono: Tono]> = {
  fuera_de_servicio: ['Fuera de servicio', 'block'],
  bloqueada: ['Bloqueada', 'block'],
  sale_hoy: ['Sale hoy', 'dep'],
  recambio: ['Recambio hoy', 'dep'],
  para_limpiar: ['Para limpiar', 'dirty'],
  entra_hoy: ['Entra hoy', 'entra'],
  ocupada: ['Ocupada', 'aloj'],
  libre: ['Libre', 'muted'],
}

export const MEDIOS: [Medio, string][] = [
  ['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['tarjeta', 'Tarjeta'], ['mercado_pago', 'Mercado Pago'], ['otro', 'Otro'],
]
export const ORIGENES: [Origen, string][] = [
  ['telefono', 'Teléfono'], ['whatsapp', 'WhatsApp'], ['mostrador', 'Mostrador'], ['booking', 'Booking'], ['plataforma', 'Plataforma'], ['otro', 'Otro'],
]
export const ESTACIONAMIENTOS: [Estacionamiento, string][] = [
  ['no', 'No'], ['si', 'Sí'], ['auto', 'Auto'], ['moto', 'Moto'], ['camioneta', 'Camioneta'],
]
export const SIN_CARGAR = 'Sin cargar'
/** Sólo `Reserva` los trae separados; en las demás respuestas ya viene completo. */
export const nombreCompleto = (r: Pick<Reserva, 'nombre' | 'apellido'>): string => [r.nombre, r.apellido].filter(Boolean).join(' ')
/** Vacío si está sin cargar. */
export const nombreDesayuno = (d: Reserva['desayuno'], personas?: number | null): string => (d == null ? '' : d ? (personas ? `Sí (${personas})` : 'Sí') : 'No')
export const nombreEstacionamiento = (e: Reserva['estacionamiento']): string => (e == null ? '' : ESTACIONAMIENTOS.find(([v]) => v === e)?.[1] ?? e)

/** Lo que esté cargado de los dos, para la lista. */
export function textoServicios(r: Pick<Reserva, 'desayuno' | 'desayuno_personas' | 'estacionamiento'>): string[] {
  const [d, e] = [nombreDesayuno(r.desayuno, r.desayuno_personas), nombreEstacionamiento(r.estacionamiento)]
  return [d && `Desayuno: ${d.toLowerCase()}`, e && `Estacionamiento: ${e.toLowerCase()}`].filter((t) => t !== '')
}
export const nombreMedio = (m: Medio): string => MEDIOS.find(([v]) => v === m)?.[1] ?? m
export const nombreOrigen = (o: Origen): string => ORIGENES.find(([v]) => v === o)?.[1] ?? o

export function textoChoque(c: Choque): string {
  return `La ${c.habitacion} ya está ${c.reserva_id === null ? 'bloqueada' : 'tomada'} del ${corta(c.entrada)} al ${corta(c.salida)} (${c.nombre}).`
}

export const tituloBarra = (b: Barra, entraHoy = false): string =>
  `${b.nombre}, ${ESTADOS[b.estado][0].toLowerCase()}${entraHoy ? ', entra hoy' : ''}, habitación ${b.habitacion}, ${corta(b.entrada)} a ${corta(b.salida)}${b.entra ? `, entra a ${las(b.entra)}` : ''}${b.sale ? `, sale a ${las(b.sale)}` : ''}`
