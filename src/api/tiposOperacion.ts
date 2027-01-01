/** Medialunas, mucamas y reclamos: lo que suma la API para la operación del día. */
import type { Estado, Tarea } from './tipos.ts'

interface DeLaNoche { reserva_id: number; habitaciones: string[]; nombre: string }
interface Durmiendo extends DeLaNoche { estado: Estado; entra_hoy: boolean }

export interface Medialunas {
  /** El día del desayuno. */
  fecha: string
  personas: number
  medialunas: number
  docenas: number
  sobran: number
  habitaciones_sin_personas: number
  /** Cuándo se marcó como pedido, en cualquier dispositivo. null: todavía no. */
  pedido_el: string | null
  /** null: no falta nada por contar. */
  estimado: { personas: number; docenas: number; sin_capacidad: number } | null
  faltan: (Durmiendo & { capacidad: number | null })[]
  cuentan: (Durmiendo & { personas: number; medialunas: number })[]
  no_cuentan: (DeLaNoche & { motivo: 'sin_desayuno' | 'desayuno_sin_cargar' | 'se_va_hoy' })[]
  /** Falta con una API anterior. */
  panaderia?: Panaderia
}
export type EstadoPedido = 'en_cola' | 'enviando' | 'enviado' | 'confirmado' | 'rechazado' | 'sin_respuesta'
export type MotivoPedido = 'horario' | 'usuario' | 'falla_panaderia' | 'sin_conexion' | 'vencido' | 'descartado'
export interface PedidoPanaderia {
  id: number
  /** El día del desayuno, que es el de la entrega. */
  fecha: string
  creado_el: string
  docenas: number
  /** 0: sin pan. */
  pan_kg: number
  /** Lo que se ofrecía: el total, o la diferencia. */
  sugerido: number
  diferencia: boolean
  hacian_falta: number
  estado: EstadoPedido
  motivo: MotivoPedido | null
  confirmado_el: string | null
  /** Lo resolvió una persona. */
  a_mano: boolean
}
export interface Panaderia {
  configurada: boolean
  horario: { desde: string; hasta: string }
  abierta: boolean
  abre_el: string | null
  docenas_pedidas: number
  pan_pedido_kg: number
  /** Docenas a ofrecer como diferencia. */
  faltan: number
  /** El mayor id de pedido de esta fecha; 0 si no hay. */
  ultimo: number
  /** Los de esta fecha, del más nuevo al más viejo. */
  pedidos: PedidoPanaderia[]
}
export type ResumenMedialunas = Omit<Medialunas, 'faltan' | 'cuentan' | 'no_cuentan'>

export interface Mucama { id: number; nombre: string; activa: boolean }
export interface Limpiada { id: number; fecha: string; habitacion: string; tipo: Tarea['tipo']; quien: string | null; hecha_el: string | null }
export interface HistorialLimpieza { desde: string; hasta: string; limpiezas: Limpiada[] }

export interface Reclamo {
  id: number
  habitacion: string
  texto: string
  urgente: boolean
  reserva_id: number | null
  huesped: string | null
  creado_el: string
  resuelto_el: string | null
}
export type EstadoReclamos = 'pendientes' | 'resueltos' | 'todos'
/** `pendientes`: el total, sin filtros. */
export interface ListaReclamos { pendientes: number; reclamos: Reclamo[] }
