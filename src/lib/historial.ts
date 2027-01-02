import type { Cambio, Estacionamiento, Estado, Medio, Origen } from '../api/tipos.ts'
import { esFecha, numerica } from './fechas.ts'
import { pesos } from './plata.ts'
import { ESTADOS, nombreEstacionamiento, nombreMedio, nombreOrigen } from './textos.ts'

type Fila = Record<string, unknown>

const plata = (v: unknown) => (typeof v === 'number' ? pesos(v) : texto(v))
const fecha = (v: unknown) => (typeof v === 'string' && esFecha(v.slice(0, 10)) ? numerica(v.slice(0, 10)) : texto(v))
/** La base las guarda con segundos. */
const hora = (v: unknown) => (typeof v === 'string' ? v.slice(0, 5) : texto(v))
function texto(v: unknown): string {
  if (v === null || v === undefined || v === '') return 'vacío'
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  return typeof v === 'string' || typeof v === 'number' ? String(v) : JSON.stringify(v)
}

const CAMPOS: [campo: string, nombre: string, ver: (v: unknown) => string][] = [
  ['nombre', 'Nombre', texto],
  ['apellido', 'Apellido', texto],
  ['telefono', 'Teléfono', texto],
  ['documento', 'Documento', texto],
  ['fecha_nacimiento', 'Fecha de nacimiento', fecha],
  ['patente', 'Patente', texto],
  ['pax', 'Pax', texto],
  ['designacion', 'Designación', (v) => (v ? texto(v) : 'lo que es')],
  ['habitacion', 'Habitación', texto],
  ['entrada', 'Entrada', fecha],
  ['salida', 'Salida', fecha],
  ['hora_entrada', 'Hora de entrada', hora],
  ['hora_salida', 'Hora de salida', hora],
  ['monto', 'Monto', plata],
  ['adicional', 'Horario especial', plata],
  ['importe', 'Importe', plata],
  ['fecha', 'Fecha del pago', fecha],
  ['medio', 'Medio', (v) => (typeof v === 'string' ? nombreMedio(v as Medio) : texto(v))],
  ['recargo_pct', 'Recargo (%)', (v) => `${texto(v)} %`],
  ['recargo', 'Recargo', plata],
  ['origen', 'Origen', (v) => (typeof v === 'string' && v ? nombreOrigen(v as Origen) : texto(v))],
  ['codigo_externo', 'Código externo', texto],
  ['desayuno', 'Desayuno', (v) => (v == null ? 'sin cargar' : texto(v))],
  ['desayuno_personas', 'Desayuno para cuántos', texto],
  ['estacionamiento', 'Estacionamiento', (v) => (typeof v === 'string' ? nombreEstacionamiento(v as Estacionamiento).toLowerCase() : 'sin cargar')],
  ['notas', 'Notas', texto],
]

/** En éstos, no tener el dato es lo mismo que 0: lo anterior a cada uno no los trae, y un 0 solo no dice nada. */
const SIN_ES_CERO = new Set(['recargo_pct', 'recargo', 'adicional'])

const igual = (a: unknown, b: unknown) => (a ?? '') === (b ?? '')
const nombreEstado = (v: unknown) => (typeof v === 'string' && v in ESTADOS ? ESTADOS[v as Estado][0] : texto(v))

function titulo(entidad: string, antes: Fila | null, despues: Fila | null): string {
  if (entidad === 'reserva') {
    if (!antes) return 'Se cargó la reserva'
    if (despues && !igual(antes.estado, despues.estado)) {
      if (antes.estado === 'alojado' && despues.estado === 'reservada') return 'Se deshizo el check-in'
      const t: Partial<Record<string, string>> = {
        alojado: 'Check-in', finalizada: 'Check-out', cancelada: 'Se canceló la reserva', no_show: 'Se marcó que no se presentó',
      }
      return t[String(despues.estado)] ?? `Pasó a ${nombreEstado(despues.estado)}`
    }
    return 'Se editó la reserva'
  }
  if (entidad === 'pago') {
    const que = (despues ?? antes)?.es_sena ? 'la seña' : 'un pago'
    if (!antes) return `Se registró ${que}`
    if (despues?.anulado_el && !antes.anulado_el) return despues.es_sena ? 'Se quitó la seña' : 'Se anuló un pago'
    return `Se cambió ${que}`
  }
  if (entidad === 'tramo') {
    if (!antes) return 'Se asignó la habitación'
    if (despues && antes.activo === true && despues.activo === false) return 'Se liberó la habitación'
    if (despues?.liberada_el && !antes.liberada_el) return 'El huésped dejó la habitación'
    if (despues?.ocupada_el && !antes.ocupada_el) return 'El huésped ocupó la habitación'
    if (despues && antes.ocupada_el && !despues.ocupada_el) return 'La habitación dejó de figurar ocupada'
    return 'Cambió la estadía'
  }
  return despues ? 'Se registró un cambio' : 'Se quitó un dato'
}

export interface CambioLegible { fecha: string; titulo: string; detalles: string[] }

export function legible(c: Cambio): CambioLegible {
  const { antes, despues } = c
  const detalles: string[] = []
  for (const [campo, nombre, ver] of CAMPOS) {
    const cero = SIN_ES_CERO.has(campo)
    const a = antes?.[campo] ?? (cero ? 0 : undefined)
    const d = despues?.[campo] ?? (cero ? 0 : undefined)
    if (antes && despues) {
      if (!igual(a, d)) detalles.push(`${nombre}: ${ver(a)} → ${ver(d)}`)
    } else {
      const v = (despues ?? antes)?.[campo]
      if (v !== null && v !== undefined && v !== '' && !(cero && v === 0)) detalles.push(`${nombre}: ${ver(v)}`)
    }
  }
  // Quitar la seña no cambia ningún dato del pago: sin esto no se vería cuánto era.
  if (c.entidad === 'pago' && antes?.es_sena && despues?.anulado_el && !antes.anulado_el) {
    detalles.push(`Importe: ${plata(antes.importe)} → sin seña`, `Fecha del pago: ${fecha(antes.fecha)}`, `Medio: ${nombreMedio(antes.medio as Medio)}`)
  }
  return { fecha: c.fecha, titulo: titulo(c.entidad, antes, despues), detalles }
}
