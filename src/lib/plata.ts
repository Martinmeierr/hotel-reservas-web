/** Plata en pesos enteros. */
const fPesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })
const fMiles = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })

export const TOPE = 999_999_999_999

/** El que se propone si no se pudo leer el ajuste. */
export const RECARGO_INICIAL = 10

/**
 * Recargo en pesos enteros, mitad para arriba: la misma cuenta que hace la API. El producto es entero y exacto
 * (como mucho TOPE × 100, por debajo de 2^53), así que no arrastra errores de coma flotante.
 */
export const recargoDe = (importe: number, pct: number): number => Math.floor((importe * pct + 50) / 100)

/** Un porcentaje escrito a mano, de 0 a 100 y sin decimales. null si no se entiende. */
export function leerPct(texto: string): number | null {
  const t = texto.trim()
  return /^\d{1,3}$/.test(t) && Number(t) <= 100 ? Number(t) : null
}

export const pesos = (n: number): string => fPesos.format(n)
export const miles = (n: number): string => fMiles.format(n)

/**
 * Lee un importe escrito a mano: «48000», «48.000», «$ 48.000,00».
 * Devuelve null si no se entiende o trae centavos: preferimos preguntar antes que
 * leer «100.5» como cien mil o «48.000» como cuarenta y ocho.
 */
export function leerPesos(texto: string): number | null {
  const t = texto.replace(/[\s\u00a0$]/g, '')
  const m = /^(\d+|\d{1,3}(?:\.\d{3})+)(?:,0{1,2})?$/.exec(t)
  if (!m?.[1]) return null
  const n = Number(m[1].replaceAll('.', ''))
  return n <= TOPE ? n : null
}

/** Lo escrito o pegado en un campo de la pantalla: ahí no va ningún decimal, ni «,00». La importación de Excel sigue con `leerPesos`. */
export const leerImporte = (texto: string): number | null => (texto.includes(',') ? null : leerPesos(texto))
