import type { Barra } from '../api/tipos.ts'
import { corta, diasDelMes, diasEntre, esMes, fechaUtil, mesDe, nombreMes, sumarDias, sumarMeses } from './fechas.ts'

/** Los días que se ven, los dos incluidos. */
export interface Rango { desde: string; hasta: string }

export const MAX_DIAS = 120
/** Lo que se acepta escribir: fuera de esto es una fecha a medio tipear. */
export const PRIMER_DIA = '2000-01-01'
export const ULTIMO_DIA = '2099-12-31'

export const largo = (r: Rango): number => diasEntre(r.desde, r.hasta) + 1
export const describirRango = ({ desde, hasta }: Rango): string => (desde === hasta ? corta(desde) : `${corta(desde)} al ${corta(hasta)}`)

const mesEntero = (mes: string, hastaMes = mes): Rango => ({ desde: `${mes}-01`, hasta: `${hastaMes}-${diasDelMes(hastaMes)}` })
/** El de cada vez que se entra a la planilla: seis semanas desde una atrás. Con más, impresa no entra en una hoja. */
export const rangoInicial = (hoy: string): Rango => ({ desde: sumarDias(hoy, -7), hasta: sumarDias(hoy, 34) })

export function atajos(hoy: string): { nombre: string; rango: Rango }[] {
  const mes = mesDe(hoy)
  const siguiente = sumarMeses(mes, 1)
  return [
    { nombre: 'Desde hoy, 6 semanas', rango: rangoInicial(hoy) },
    { nombre: 'Este mes', rango: mesEntero(mes) },
    { nombre: 'Mes que viene', rango: mesEntero(siguiente) },
    { nombre: 'Dos meses', rango: mesEntero(mes, siguiente) },
  ]
}

/** El rango de la dirección. Un enlace viejo, con `mes`, abre ese mes; lo que no se entiende, el rango inicial. */
export function leerRango(params: URLSearchParams, hoy: string): Rango {
  const [mes, desde, hasta] = [params.get('mes'), params.get('desde'), params.get('hasta')]
  if (mes !== null && desde === null && hasta === null && esMes(mes) && fechaUtil(`${mes}-01`)) return mesEntero(mes)
  const r = { desde: desde ?? '', hasta: hasta ?? '' }
  return mes === null && fechaUtil(r.desde) && fechaUtil(r.hasta) && r.desde <= r.hasta && largo(r) <= MAX_DIAS ? r : rangoInicial(hoy)
}

const CRUZADAS = 'Moví la otra fecha para mantener el rango en orden'
const LARGO = `Se ven hasta ${MAX_DIAS} días: ajusté la otra fecha`
interface Cambio { rango: Rango; aviso: string }

/** Manda la fecha que se tocó: si hace falta ajustar, se ajusta la otra. */
export function cambiarDesde(r: Rango, desde: string): Cambio {
  if (desde > r.hasta) {
    const hasta = sumarDias(desde, largo(r) - 1)
    return { rango: { desde, hasta: hasta > ULTIMO_DIA ? ULTIMO_DIA : hasta }, aviso: CRUZADAS }
  }
  if (largo({ desde, hasta: r.hasta }) > MAX_DIAS) return { rango: { desde, hasta: sumarDias(desde, MAX_DIAS - 1) }, aviso: LARGO }
  return { rango: { desde, hasta: r.hasta }, aviso: '' }
}
export function cambiarHasta(r: Rango, hasta: string): Cambio {
  if (hasta < r.desde) {
    const desde = sumarDias(hasta, 1 - largo(r))
    return { rango: { desde: desde < PRIMER_DIA ? PRIMER_DIA : desde, hasta }, aviso: CRUZADAS }
  }
  if (largo({ desde: r.desde, hasta }) > MAX_DIAS) return { rango: { desde: sumarDias(hasta, 1 - MAX_DIAS), hasta }, aviso: LARGO }
  return { rango: { desde: r.desde, hasta }, aviso: '' }
}

/** Corre el rango entero, sin cambiarle el largo ni salirse de las fechas que se aceptan. */
export function correr(r: Rango, dias: number): Rango {
  const n = Math.min(Math.max(dias, diasEntre(r.desde, PRIMER_DIA)), diasEntre(r.hasta, ULTIMO_DIA))
  return { desde: sumarDias(r.desde, n), hasta: sumarDias(r.hasta, n) }
}

export interface MesVisible { mes: string; nombre: string; inicio: number; dias: number }

/** Los meses que se ven, con el nombre que entra en su ancho. */
export function mesesDe(desde: string, dias: number): MesVisible[] {
  const l: MesVisible[] = []
  for (let inicio = 0; inicio < dias; ) {
    const d = sumarDias(desde, inicio)
    const mes = mesDe(d)
    const n = Math.min(dias - inicio, diasDelMes(mes) - Number(d.slice(8)) + 1)
    const nombre = nombreMes(mes).replace(' de ', ' ')
    l.push({ mes, nombre: n >= 5 ? nombre : n > 1 ? nombre.slice(0, 3) : '', inicio, dias: n })
    inicio += n
  }
  return l
}

/** Lo que entra legible a lo ancho de una A4 apaisada. */
const DIAS_POR_HOJA = 45

/** En cuántas hojas se imprime, repartidas parejo. */
export function hojasDeImpresion(r: Rango): { desde: string; dias: number }[] {
  const total = largo(r)
  const n = Math.ceil(total / DIAS_POR_HOJA)
  const base = Math.floor(total / n)
  let desde = r.desde
  return Array.from({ length: n }, (_, i) => {
    const h = { desde, dias: base + (i < total % n ? 1 : 0) }
    desde = sumarDias(desde, h.dias)
    return h
  })
}

export interface Posicion {
  /** En columnas de día desde el borde izquierdo. */
  izquierda: number
  ancho: number
  /** La estadía empieza antes o termina después de lo que se ve. */
  cortaAntes: boolean
  cortaDespues: boolean
}

/** Una barra va del mediodía de la entrada al mediodía de la salida. Null si no toca los `dias` que se ven desde `desde`. */
export function posicionBarra(desde: string, dias: number, entrada: string, salida: string): Posicion | null {
  const a = diasEntre(desde, entrada) + 0.5
  const b = diasEntre(desde, salida) + 0.5
  const izquierda = Math.max(0, a)
  const derecha = Math.min(dias, b)
  if (derecha <= izquierda) return null
  return { izquierda, ancho: derecha - izquierda, cortaAntes: a < 0, cortaDespues: b > dias }
}

/**
 * Lo que una barra con salida tardía se estira sobre su día de salida. Null si ese día no se ve o si la habitación ya
 * está tomada esa noche: ahí empieza la otra barra.
 */
export function colaBarra(desde: string, dias: number, b: Barra, todas: Barra[]): Pick<Posicion, 'izquierda' | 'ancho'> | null {
  const dia = diasEntre(desde, b.salida)
  if (!b.sale || dia < 0 || dia >= dias) return null
  if (todas.some((o) => o.habitacion === b.habitacion && o.tramo_id !== b.tramo_id && o.entrada <= b.salida && b.salida < o.salida)) return null
  return { izquierda: dia + 0.5, ancho: 0.36 }
}

/** La columna «Hab.»: `--lab` en planilla.css. */
export const ANCHO_HAB = 58
export const DIA_MIN = 34
export const DIA_MAX = 64

/** En pantalla completa: cuánto mide cada día para llenar `util` px, el ancho de la grilla sin bordes ni barra. */
export const anchoDia = (util: number, dias: number): number => Math.min(DIA_MAX, Math.max(DIA_MIN, Math.floor((util - ANCHO_HAB) / dias)))

/** Columna (desde 0) que corresponde a un clic. */
export function columnaDe(x: number, anchoDia: number, dias: number): number {
  return Math.min(dias - 1, Math.max(0, Math.floor(x / anchoDia)))
}

/** Está por entrar en el día `hoy`. El segundo tramo de una estadía con cambio de habitación no es una entrada. */
export const entraEn = (hoy: string, b: Barra, todas: Barra[]): boolean =>
  b.estado === 'reservada' && b.entrada === hoy && !todas.some((o) => o.reserva_id === b.reserva_id && o.entrada < b.entrada)
