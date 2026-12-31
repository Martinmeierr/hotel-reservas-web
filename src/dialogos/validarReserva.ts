import type { HabDisponible } from '../api/tipos.ts'
import { corta, diasEntre, rangoUtil } from '../lib/fechas.ts'
import { pesos } from '../lib/plata.ts'
import { plural } from '../lib/texto.ts'
import { textoChoque } from '../lib/textos.ts'

export interface Situacion {
  entrada: string
  salida: string
  habitacion: string
  /** null: escrito pero no se entiende. undefined: sin escribir. */
  monto: number | null | undefined
  sena: number | null
  /** Lo ya cobrado, al editar: el monto no puede quedar por debajo. */
  pagado: number
  /** undefined mientras se consulta; null si no hace falta mirarla (no cambia ni fecha ni habitación). */
  habitaciones: HabDisponible[] | null | undefined
}
export interface Resultado { tono: 'ok' | 'info' | 'bad'; fuerte: string; resto: string }

const mal = (resto: string): Resultado => ({ tono: 'bad', fuerte: 'No se puede guardar.', resto })

/** Qué se le muestra a quien carga, antes de guardar. La que vale es la validación de la base. */
export function revisar(s: Situacion): Resultado {
  if (!s.entrada || !s.salida) return mal('Completá la fecha de entrada y la de salida.')
  if (s.salida <= s.entrada) return mal('La salida tiene que ser posterior a la entrada.')
  if (!rangoUtil(s.entrada, s.salida)) return mal('Revisá las fechas: el año no parece correcto.')
  const noches = plural(diasEntre(s.entrada, s.salida), 'noche')
  const rango = `del ${corta(s.entrada)} al ${corta(s.salida)}`
  if (s.habitaciones === undefined) return { tono: 'info', fuerte: 'Controlando disponibilidad…', resto: '' }
  if (!s.habitacion) {
    const n = s.habitaciones?.filter((h) => h.libre).length ?? 0
    return n
      ? { tono: 'info', fuerte: plural(n, 'habitación libre', 'habitaciones libres'), resto: `${rango} (${noches}). Elegí una.` }
      : mal(`No queda ninguna habitación libre ${rango}.`)
  }
  const h = s.habitaciones?.find((x) => x.numero === s.habitacion)
  if (s.habitaciones && !h) return mal(`La habitación ${s.habitacion} no existe.`)
  if (h && !h.libre) {
    return mal(h.motivo === 'fuera_de_servicio' ? `La ${h.numero} está fuera de servicio.` : h.choque ? textoChoque(h.choque) : `La ${h.numero} no está libre en esas fechas.`)
  }
  if (s.monto === undefined) return mal('Falta el monto total. Si no se cobra, escribí 0.')
  if (s.monto === null) return mal('Revisá el monto: va en pesos enteros, por ejemplo 48.000.')
  if (s.sena === null) return mal('Revisá la seña: va en pesos enteros, por ejemplo 20.000.')
  if (s.sena > s.monto) return mal('La seña no puede ser mayor que el monto total.')
  if (s.pagado > s.monto) return mal(`Ya se cobraron ${pesos(s.pagado)}: el monto no puede ser menor.`)
  return {
    tono: 'ok',
    fuerte: s.habitaciones ? `Habitación ${s.habitacion} libre.` : `Habitación ${s.habitacion}.`,
    resto: `${noches}, ${rango}. ${s.monto === 0 ? `Atención: el monto es ${pesos(0)}, no va a quedar nada por cobrar.` : `Saldo a cobrar: ${pesos(s.monto - s.sena - s.pagado)}.`}`,
  }
}

export function opcionHabitacion(h: HabDisponible): string {
  const base = `${h.numero} · ${h.tipo}`
  if (h.libre) return base
  if (h.motivo === 'fuera_de_servicio') return `${base} (fuera de servicio)`
  const quien = h.choque ? `: ${h.choque.nombre}` : ''
  return `${base} (${h.motivo === 'bloqueada' ? 'bloqueada' : 'ocupada'}${quien})`
}
