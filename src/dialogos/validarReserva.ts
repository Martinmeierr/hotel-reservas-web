import type { HabDisponible } from '../api/tipos.ts'
import type { Opcion } from '../componentes/Selector.tsx'
import { corta, diasEntre, rangoUtil } from '../lib/fechas.ts'
import { pesos } from '../lib/plata.ts'
import { enumerar, plural } from '../lib/texto.ts'
import { textoChoque } from '../lib/textos.ts'

export interface Situacion {
  entrada: string
  salida: string
  /** Con el huésped adentro, la salida no puede ser anterior a esta fecha. */
  salidaMinima?: string | undefined
  habitacion: string
  /** Las que se reservan junto con ésa. */
  otras?: string[]
  /** null: escrito pero no se entiende. undefined: sin escribir. */
  monto: number | null | undefined
  sena: number | null
  /** Lo ya cobrado, al editar: el monto no puede quedar por debajo. */
  pagado: number
  /** Lo que se cobra aparte por el horario especial. */
  adicional?: number
  /** undefined mientras se consulta; null si no hace falta mirarla (no cambia ni fecha ni habitación). */
  habitaciones: HabDisponible[] | null | undefined
}
export interface Resultado { tono: 'ok' | 'info' | 'bad'; fuerte: string; resto: string }

const mal = (resto: string): Resultado => ({ tono: 'bad', fuerte: 'No se puede guardar.', resto })

function problema(n: string, h: HabDisponible | undefined): string {
  if (!h) return `La habitación ${n} no existe.`
  if (h.libre) return ''
  return h.motivo === 'fuera_de_servicio' ? `La ${n} está fuera de servicio.` : h.choque ? textoChoque(h.choque) : `La ${n} no está libre en esas fechas.`
}

/** Qué se le muestra a quien carga, antes de guardar. La que vale es la validación de la base. */
export function revisar(s: Situacion): Resultado {
  if (!s.entrada || !s.salida) return mal('Completá la fecha de entrada y la de salida.')
  if (s.salida <= s.entrada) return mal('La salida tiene que ser posterior a la entrada.')
  if (!rangoUtil(s.entrada, s.salida)) return mal('Revisá las fechas: el año no parece correcto.')
  if (s.salidaMinima && s.salida < s.salidaMinima) return mal(`La salida no puede ser anterior al ${corta(s.salidaMinima)}.`)
  const noches = plural(diasEntre(s.entrada, s.salida), 'noche')
  const rango = `del ${corta(s.entrada)} al ${corta(s.salida)}`
  if (s.habitaciones === undefined) return { tono: 'info', fuerte: 'Controlando disponibilidad…', resto: '' }
  if (!s.habitacion) {
    const n = s.habitaciones?.filter((h) => h.libre).length ?? 0
    return n
      ? { tono: 'info', fuerte: plural(n, 'habitación libre', 'habitaciones libres'), resto: `${rango} (${noches}). Elegí una.` }
      : mal(`No queda ninguna habitación libre ${rango}.`)
  }
  const elegidas = [s.habitacion, ...(s.otras ?? [])]
  const problemas = s.habitaciones ? elegidas.filter(Boolean).map((n) => problema(n, s.habitaciones?.find((x) => x.numero === n))).filter(Boolean) : []
  if (problemas.length) return mal(problemas.join(' '))
  if (elegidas.includes('')) return mal('Elegí la otra habitación, o quitala.')
  if (s.monto === undefined) return mal('Falta el precio total de la estadía. Si no se cobra, escribí 0.')
  if (s.monto === null) return mal('Revisá el precio total: va en pesos enteros, por ejemplo 48.000.')
  if (s.sena === null) return mal('Revisá la seña: va en pesos enteros, por ejemplo 20.000.')
  if (s.sena > s.monto) return mal('La seña no puede ser mayor que el precio total.')
  const total = s.monto + (s.adicional ?? 0)
  if (s.pagado > total) return mal(`Ya se cobraron ${pesos(s.pagado)}: el precio total no puede ser menor.`)
  return {
    tono: 'ok',
    fuerte: elegidas.length > 1 ? `Habitaciones ${enumerar(elegidas)} libres.` : s.habitaciones ? `Habitación ${s.habitacion} libre.` : `Habitación ${s.habitacion}.`,
    resto: `${noches}, ${rango}. ${total === 0 ? `Atención: el precio es ${pesos(0)}, no va a quedar nada por cobrar.` : `Saldo a cobrar: ${pesos(total - s.sena - s.pagado)}${s.adicional ? `, con ${pesos(s.adicional)} de horario especial` : ''}.`}`,
  }
}

/** La que no se puede elegir queda en la lista, con el motivo. `repetida`: ya está en otra línea de la misma reserva. */
export function opcionHabitacion(h: HabDisponible, repetida = false): Opcion {
  const quien = h.choque ? `: ${h.choque.nombre}` : ''
  const motivo = h.libre
    ? repetida ? 'Ya elegida en esta reserva' : undefined
    : h.motivo === 'fuera_de_servicio' ? 'Fuera de servicio' : `${h.motivo === 'bloqueada' ? 'Bloqueada' : 'Ocupada'}${quien}`
  return { valor: h.numero, texto: `${h.numero} · ${h.tipo}`, motivo, deshabilitada: motivo !== undefined }
}
