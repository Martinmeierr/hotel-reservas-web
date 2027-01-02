/** El pedido a la panadería: qué se ofrece y cómo se dice. */
import type { EstadoPedido, MotivoPedido, Panaderia, PedidoPanaderia, ResumenMedialunas } from '../api/tiposOperacion.ts'
import { sumarDias } from './fechas.ts'
import { enElHotel, hora } from './momentos.ts'
import type { Tono } from './textos.ts'
import { plural } from './texto.ts'

export const MAX_DOCENAS = 125
export const MAX_KILOS = 125.75

export const ESTADOS_PEDIDO: Record<EstadoPedido, [string, Tono]> = {
  en_cola: ['En cola', 'acc'],
  enviando: ['Enviando', 'acc'],
  enviado: ['Sin comprobar', 'dep'],
  confirmado: ['Confirmado', 'ok'],
  rechazado: ['No se guardó', 'dirty'],
  sin_respuesta: ['Sin respuesta', 'dirty'],
}
const MOTIVOS: Record<MotivoPedido, string> = {
  horario: 'La panadería estaba fuera de horario.',
  usuario: 'La panadería no aceptó el número de cliente o la clave.',
  falla_panaderia: 'Falló el sistema de la panadería.',
  sin_conexion: 'No se pudo conectar con la panadería.',
  vencido: 'Pasó demasiado tiempo sin poder enviarlo.',
  descartado: 'Se marcó a mano que no llegó.',
}
export const motivoDe = (m: MotivoPedido | null): string => (m ? MOTIVOS[m] ?? '' : '')

/** null: como antes, sin pedidos desde el sistema. */
export function panaderiaDe(m: ResumenMedialunas): Panaderia | null {
  const p = m.panaderia
  if (!p?.configurada) return null
  // Lo pedido por teléfono no se sabe cuánto fue. Después del último pedido, ya cubrió lo que faltaba; antes, falta sólo lo que subió la cuenta desde ese pedido.
  const ultimo = m.pedido_el ? p.pedidos.find((x) => x.estado !== 'rechazado' && x.docenas > 0) : undefined
  if (!ultimo) return p
  const cubierto = Date.parse(m.pedido_el ?? '') > Date.parse(ultimo.creado_el)
  return { ...p, faltan: cubierto ? 0 : Math.min(p.faltan, Math.max(0, m.docenas - ultimo.hacian_falta)) }
}

export const enCamino = (p: PedidoPanaderia) => p.estado === 'en_cola' || p.estado === 'enviando'
export const sinResolver = (p: PedidoPanaderia) => enCamino(p) || p.estado === 'sin_respuesta'
export const vivos = (p: Panaderia) => p.pedidos.filter((x) => x.estado !== 'rechazado')
export const cadaCuanto = (pedidos: PedidoPanaderia[] | undefined, normal: number) => (pedidos?.some(enCamino) ? 2_000 : normal)

export interface Oferta { sugerido: number; diferencia: boolean }
/** Lo que se ofrece pedir ahora; null: nada. */
export function oferta(m: ResumenMedialunas): Oferta | null {
  const p = panaderiaDe(m)
  if (!p || p.pedidos.some(sinResolver)) return null
  if (p.faltan > 0) return { sugerido: p.faltan, diferencia: true }
  // `pedido_el`: pedido por teléfono o en la página de ellos. Con sólo pan pedido, las medialunas siguen faltando.
  return m.pedido_el || vivos(p).some((x) => x.docenas > 0) ? null : { sugerido: m.docenas, diferencia: false }
}
export const botonDe = (o: Oferta) => (o.diferencia ? 'Pedir la diferencia' : 'Armar pedido')

/** «Falta 1 docena», «Faltan 3 docenas». */
export const faltanDocenas = (n: number): string => `${n === 1 ? 'Falta' : 'Faltan'} ${plural(n, 'docena')}`

export const kilos = (n: number): string => String(n).replace('.', ',')
export function detallePedido(docenas: number, pan: number): string {
  return [docenas > 0 && `${plural(docenas, 'docena')} de medialunas`, pan > 0 && `${kilos(pan)} kg de pan`].filter(Boolean).join(' y ')
}

/** null: no es un número de docenas que se pueda pedir. */
export function leerDocenas(texto: string): number | null {
  const t = texto.trim()
  return /^\d{1,3}$/.test(t) && Number(t) <= MAX_DOCENAS ? Number(t) : null
}
/** Con coma o con punto, de a un cuarto. */
export function leerKilos(texto: string): number | null {
  const t = texto.trim().replace(',', '.')
  if (!/^(\d{1,3}(\.\d{0,2})?|\.\d{1,2})$/.test(t)) return null
  const n = Number(t)
  return n <= MAX_KILOS && Number.isInteger(n * 4) ? n : null
}

/** «hoy a las 19:35», «ayer a las 9:00». `fecha`: la del calendario. */
export function aLas(iso: string, fecha: string): string {
  const m = enElHotel(iso)
  if (!m) return ''
  const [, mes, dia] = m.dia.split('-').map(Number)
  const que = m.dia === fecha ? 'hoy' : m.dia === sumarDias(fecha, -1) ? 'ayer' : m.dia === sumarDias(fecha, 1) ? 'mañana' : `el ${dia}/${mes}`
  return `${que} a las ${hora(iso)}`
}
export function cerrada(p: Panaderia, fecha: string): string {
  const sinCero = (h: string) => h.replace(/^0/, '')
  return p.abre_el
    ? `Cerrado por ahora: se puede enviar desde ${aLas(p.abre_el, fecha)}.`
    : `Cerrado por ahora: la panadería recibe de ${sinCero(p.horario.desde)} a ${sinCero(p.horario.hasta)}.`
}
