/** Instantes de la API mostrados en hora del hotel. */
import { sumarDias } from './fechas.ts'

const partes = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
export function enElHotel(iso: string): { dia: string; hora: string } | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const p = Object.fromEntries(partes.formatToParts(d).map((x) => [x.type, x.value]))
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${Number(p.hour)}:${p.minute}` }
}
/** «10:40»; vacío si no hay. */
export const hora = (iso: string | null | undefined): string => (iso ? enElHotel(iso)?.hora ?? '' : '')
/** «hoy 9:20», «ayer 21:10» o «28/12 9:20». `fecha`: la del calendario. */
export function cuando(iso: string, fecha: string): string {
  const m = enElHotel(iso)
  if (!m) return ''
  const [, mes, dia] = m.dia.split('-').map(Number)
  const que = m.dia === fecha ? 'hoy' : m.dia === sumarDias(fecha, -1) ? 'ayer' : `${dia}/${mes}`
  return `${que} ${m.hora}`
}
