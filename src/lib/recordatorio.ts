/** Cuándo toca recordar el pedido de medialunas, en hora del hotel. Lo cerrado se recuerda en este dispositivo. */
import { enElHotel } from './momentos.ts'

export const HORAS = [13, 16, 18]
export const CLAVE_RECORDATORIO = 'hotel-medialunas-cerrado'

export interface Turno { hora: number; clave: string }

/** El último horario que ya pasó hoy; null antes del primero y desde la medianoche. */
export function turnoDe(ahora: Date): Turno | null {
  const m = enElHotel(ahora.toISOString())
  if (!m) return null
  const hora = HORAS.findLast((h) => h <= Number(m.hora.split(':')[0]))
  return hora === undefined ? null : { hora, clave: `${m.dia}/${hora}` }
}

/** Sin almacenamiento, alcanza con no repetirlo mientras la página siga abierta. */
let enMemoria = ''
export function cerrado(t: Turno): boolean {
  let guardado = ''
  try {
    guardado = localStorage.getItem(CLAVE_RECORDATORIO) ?? ''
  } catch {
    // Queda lo de la memoria.
  }
  return t.clave <= guardado || t.clave <= enMemoria
}
export function cerrar(t: Turno) {
  enMemoria = t.clave
  try {
    localStorage.setItem(CLAVE_RECORDATORIO, t.clave)
  } catch {
    // Queda lo de la memoria.
  }
}
/** Para las pruebas. */
export const olvidarCerrado = () => {
  enMemoria = ''
}
