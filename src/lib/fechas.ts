/**
 * Fechas de calendario como texto AAAA-MM-DD. Se opera siempre en UTC para que
 * el huso horario del dispositivo no corra ningún día.
 */
const DIA = 86_400_000

const aFecha = (s: string): Date => {
  const [a = 0, m = 1, d = 1] = s.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d))
}
const aTexto = (d: Date): string => d.toISOString().slice(0, 10)

export function esFecha(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = aFecha(s)
  return !Number.isNaN(d.getTime()) && aTexto(d) === s
}

export function sumarDias(s: string, n: number): string {
  return aTexto(new Date(aFecha(s).getTime() + n * DIA))
}

/** Días entre dos fechas; para una estadía, la cantidad de noches. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aFecha(hasta).getTime() - aFecha(desde).getTime()) / DIA)
}

export const mesDe = (s: string): string => s.slice(0, 7)
export const esMes = (s: string): boolean => /^\d{4}-\d{2}$/.test(s) && esFecha(`${s}-01`)

export function sumarMeses(mes: string, n: number): string {
  const [a = 0, m = 1] = mes.split('-').map(Number)
  return aTexto(new Date(Date.UTC(a, m - 1 + n, 1))).slice(0, 7)
}

export function diasDelMes(mes: string): number {
  const [a = 0, m = 1] = mes.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).getUTCDate()
}

/** 0 domingo … 6 sábado */
export const diaSemana = (s: string): number => aFecha(s).getUTCDay()

const formato = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-AR', { ...o, timeZone: 'UTC' })
const fSemana = formato({ weekday: 'short' })
const fDia = formato({ weekday: 'long' })
const fLetra = formato({ weekday: 'narrow' })
const fLarga = formato({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const fMedia = formato({ weekday: 'long', day: 'numeric', month: 'long' })
const fMes = formato({ month: 'long', year: 'numeric' })

export const mayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1)

/** «mié 30/12» */
export function corta(s: string): string {
  const d = aFecha(s)
  return `${fSemana.format(d).replace('.', '')} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`
}
/** «30/12/2026» */
export const numerica = (s: string): string => s.split('-').reverse().join('/')
export const larga = (s: string): string => mayuscula(fLarga.format(aFecha(s)))
export const media = (s: string): string => mayuscula(fMedia.format(aFecha(s)))
/** «9/1» */
export const diaMes = (s: string): string => `${Number(s.slice(8))}/${Number(s.slice(5, 7))}`
/** «sábado 9/1» */
export const conSemana = (s: string): string => `${fDia.format(aFecha(s))} ${diaMes(s)}`
export const nombreMes = (mes: string): string => mayuscula(fMes.format(aFecha(`${mes}-01`)))
export const letraDia = (s: string): string => fLetra.format(aFecha(s))

const fMomento = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  timeZone: 'America/Argentina/Buenos_Aires',
})
/** Instante de la base (con huso) mostrado en hora del hotel. */
export function momento(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : fMomento.format(d).replace(',', '')
}

/** Descarta lo que se ve a medio escribir en un campo de fecha, como el año 0002. */
export const fechaUtil = (s: string): boolean => esFecha(s) && s >= '2000-01-01' && s < '2100-01-01'
export const rangoUtil = (desde: string, hasta: string): boolean => fechaUtil(desde) && fechaUtil(hasta) && desde < hasta
