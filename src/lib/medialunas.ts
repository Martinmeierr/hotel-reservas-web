/** Los textos de la cuenta de medialunas. Con habitaciones sin contar nunca puede parecer que está completa. */
import type { ResumenMedialunas } from '../api/tiposOperacion.ts'
import { media } from './fechas.ts'
import { plural } from './texto.ts'

const docenas = (n: number) => plural(n, 'docena')
/** «hoy» sólo entre la medianoche y las 10, cuando el desayuno ya es en la fecha del calendario. */
export const paraCuando = (fecha: string, calendario: string): string => (fecha > calendario ? 'mañana' : 'hoy')
/** «sábado 2/1» */
export function diaDesayuno(fecha: string): string {
  const [, mes, dia] = fecha.split('-').map(Number)
  return `${media(fecha).split(/[, ]/)[0]?.toLowerCase()} ${dia}/${mes}`
}

/** «8 docenas y 8»; vacío si no llega a una. */
export function enDocenas(medialunas: number): string {
  const [enteras, resto] = [Math.floor(medialunas / 12), medialunas % 12]
  if (!enteras) return ''
  return resto ? `${docenas(enteras)} y ${resto}` : docenas(enteras)
}

export function titular(m: ResumenMedialunas, calendario: string): string {
  const cuando = paraCuando(m.fecha, calendario)
  if (!m.personas) return m.habitaciones_sin_personas ? `Medialunas para ${cuando}: falta cargar las personas` : `No hay medialunas para comprar para ${cuando}`
  return `Comprar ${m.habitaciones_sin_personas ? 'al menos ' : ''}${docenas(m.docenas)} de medialunas para ${cuando}`
}

/** Vacío si todavía no se contó a nadie. */
export function cuenta(m: ResumenMedialunas): string {
  if (!m.personas) return ''
  const son = enDocenas(m.medialunas)
  return `${plural(m.personas, 'persona')} con desayuno × 2 = ${m.medialunas} medialunas${son && `, que ${son.startsWith('1 docena') ? 'es' : 'son'} ${son}`}.`
}

export function faltantes(m: ResumenMedialunas): string {
  const n = m.habitaciones_sin_personas
  if (!n) return ''
  return `${n === 1 ? 'Falta' : 'Faltan'} contar ${plural(n, 'habitación', 'habitaciones')} sin cantidad de personas.`
}

/** Vacío si no falta nada o no se puede estimar a ninguna. */
export function estimacion(m: ResumenMedialunas): string {
  const e = m.estimado
  if (!e || !m.habitaciones_sin_personas || e.sin_capacidad >= m.habitaciones_sin_personas) return ''
  if (e.sin_capacidad) return `Por la capacidad de las que la tienen cargada, ${e.docenas === 1 ? 'sería' : 'serían'} al menos ${docenas(e.docenas)}.`
  return `Por su capacidad, ${e.docenas === 1 ? 'sería' : 'serían unas'} ${docenas(e.docenas)}.`
}
