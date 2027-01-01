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
