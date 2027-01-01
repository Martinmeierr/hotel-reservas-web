/** La última mucama elegida se recuerda en este dispositivo. Sin almacenamiento, no se recuerda y listo. */
const CLAVE = 'hotel-mucama'

export function ultimaMucama(): number | null {
  try {
    return Number(localStorage.getItem(CLAVE)) || null
  } catch {
    return null
  }
}
export function recordarMucama(id: number) {
  try {
    localStorage.setItem(CLAVE, String(id))
  } catch {
    // Se pierde la comodidad, nada más.
  }
}
