/**
 * Las horas de una estadía: cuál vale, cuándo es especial y cómo se dice. Van como texto HH:MM, que se ordena solo.
 * Sin hora cargada vale la habitual. El día, y cuál es hoy, los da siempre la API.
 */
import type { ChoqueHorario, HorarioEspecial, Reserva, Tarea } from '../api/tipos.ts'
import { conSemana, mayuscula, sumarDias } from './fechas.ts'

export const HABITUAL = { entrada: '14:00', salida: '10:00' } as const

export type Horas = Pick<Reserva, 'hora_entrada' | 'hora_salida'>
interface Horario { entrada: string; salida: string; temprana: boolean; tardia: boolean }

/** La única que decide qué hora vale y si es especial: entrar antes de lo habitual o salir después. */
export function horarioDe(r: Horas): Horario {
  const [entrada, salida] = [r.hora_entrada || HABITUAL.entrada, r.hora_salida || HABITUAL.salida]
  return { entrada, salida, temprana: entrada < HABITUAL.entrada, tardia: salida > HABITUAL.salida }
}

export const adicionalDe = (r: Pick<Reserva, 'adicional'>): number => r.adicional ?? 0

/** Lo que se escribe a mano: «18», «18:30», «18.30», «1830», «9», «930». null: no es una hora de 00:00 a 23:59. */
export function leerHora(texto: string): string | null {
  const [, h, m = ''] = /^(\d{1,2}?)(?:[:.,]?(\d{2})|[:.,])?$/.exec(texto.trim()) ?? []
  if (h === undefined || Number(h) > 23 || Number(m) > 59) return null
  return `${h.padStart(2, '0')}:${m || '00'}`
}

/** «9:00» */
export const horaCorta = (h: string): string => h.replace(/^0(?=\d:)/, '')
/** «las 9:00», «la 1:00» */
export const las = (h: string): string => `${h.startsWith('01:') ? 'la' : 'las'} ${horaCorta(h)}`

/** Vacío si es hoy; si no, «mañana», «ayer» o «el sábado 9/1». `hoy`: la fecha del calendario. */
function cuando(fecha: string, hoy: string): string {
  if (fecha === hoy) return ''
  return fecha === sumarDias(hoy, 1) ? 'mañana' : fecha === sumarDias(hoy, -1) ? 'ayer' : `el ${conSemana(fecha)}`
}

/** «las 9:00», «mañana a las 9:00», «el sábado 9/1 a las 9:00» */
const momentoDe = (fecha: string, hora: string, hoy: string): string => [cuando(fecha, hoy), las(hora)].filter(Boolean).join(' a ')

/** Lo que dice el Tablero de una salida tardía o una entrada temprana. */
export function textoEspecial(h: HorarioEspecial, hoy: string): { que: string; nota: string } {
  const sale = h.tipo === 'salida_tardia'
  const verbo = h.fecha < hoy ? (sale ? 'tenía que salir' : 'tenía que entrar') : sale ? 'sale' : 'entra'
  const dia = cuando(h.fecha, hoy)
  return {
    que: `${verbo} ${dia && `${dia} `}a ${las(h.hora)}`,
    nota: sale ? `La habitación se libera a partir de ${las(h.hora)}` : `Tiene que estar lista antes de ${las(h.hora)}`,
  }
}
export function notaChoque(h: HorarioEspecial, hoy: string): string {
  const dia = cuando(h.fecha, hoy)
  return dia ? `${mayuscula(dia)} los horarios se pisan en la misma habitación` : 'Los horarios se pisan en la misma habitación'
}

/** `propia`: la reserva que se está guardando, que todavía no tiene esa hora; null, un alta. Sin ella, el choque ya existe. */
export function textoChoqueHorario(c: ChoqueHorario, propia?: number | null): string {
  const entra = c.entra.reserva_id === propia ? 'entraría' : 'entra'
  const sale = c.sale.reserva_id === propia ? 'saldría' : 'sale'
  return `El ${conSemana(c.fecha)} ${entra} ${c.entra.nombre} en la habitación ${c.habitacion} a ${las(c.entra.hora)}, y ${c.sale.nombre} ${sale} a ${las(c.sale.hora)}.`
}
/** Las otras reservas de los choques, sin repetir. */
export function otrasDe(choques: ChoqueHorario[], propia: number | null): { id: number; nombre: string }[] {
  const otras = new Map<number, string>()
  for (const c of choques) for (const { reserva_id: id, nombre } of [c.entra, c.sale]) if (id !== null && id !== propia) otras.set(id, nombre)
  return [...otras].map(([id, nombre]) => ({ id, nombre }))
}

/** «desde las 18:00», «antes de las 9:00», «antes de mañana a las 9:00»; vacío si no hay apuro ni espera. */
export function plazoLimpieza(t: Pick<Tarea, 'desde' | 'antes_de'>, hoy: string): string {
  const antes = t.antes_de && `antes de ${momentoDe(t.antes_de.fecha, t.antes_de.hora, hoy)}`.replace('antes de el ', 'antes del ')
  return [t.desde && `desde ${las(t.desde)}`, antes].filter(Boolean).join(' y ')
}
