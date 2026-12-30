import { diasDelMes, diasEntre } from './fechas.ts'

export interface Posicion {
  /** En columnas de día desde el borde izquierdo del mes. */
  izquierda: number
  ancho: number
  /** La estadía empieza antes o termina después del mes visible. */
  cortaAntes: boolean
  cortaDespues: boolean
}

/** Una barra va del mediodía de la entrada al mediodía de la salida. Null si no toca el mes. */
export function posicionBarra(mes: string, entrada: string, salida: string): Posicion | null {
  const dias = diasDelMes(mes)
  const inicio = `${mes}-01`
  const a = diasEntre(inicio, entrada) + 0.5
  const b = diasEntre(inicio, salida) + 0.5
  const izquierda = Math.max(0, a)
  const derecha = Math.min(dias, b)
  if (derecha <= izquierda) return null
  return { izquierda, ancho: derecha - izquierda, cortaAntes: a < 0, cortaDespues: b > dias }
}

/** Día del mes (desde 0) que corresponde a un clic. */
export function columnaDe(x: number, anchoDia: number, mes: string): number {
  return Math.min(diasDelMes(mes) - 1, Math.max(0, Math.floor(x / anchoDia)))
}
