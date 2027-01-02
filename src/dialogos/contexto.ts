import { createContext, useContext } from 'react'
import type { Barra, Habitacion, ReservaDetalle } from '../api/tipos.ts'

export type Abierto =
  | { tipo: 'alta'; habitacion?: string; entrada?: string }
  | { tipo: 'edicion'; reserva: ReservaDetalle }
  /** `volver`: al cerrarlo se vuelve al detalle. */
  | { tipo: 'comprobante'; id: number; volver?: boolean }
  | { tipo: 'detalle'; id: number }
  /** Las horas de una reserva. Al cerrarlo se vuelve al detalle. */
  | { tipo: 'horarios'; id: number }
  | { tipo: 'verBloqueo'; barra: Barra }
  | { tipo: 'bloqueo'; habitacion?: string }
  | { tipo: 'habitacion'; habitacion: Habitacion }
  | { tipo: 'sacar'; habitacion: string }
  | { tipo: 'ajuste' }
  | { tipo: 'tipos' }
  | { tipo: 'importar' }
  | { tipo: 'clave' }
  | { tipo: 'medialunas' }
  /** El pedido a la panadería. `otro`: arranca en 0, aunque no haga falta nada. */
  | { tipo: 'pedido'; otro?: boolean }
  | { tipo: 'mucamas' }
  | { tipo: 'historialLimpieza' }
  | { tipo: 'nuevoReclamo'; habitacion?: string }

export const ContextoDialogos = createContext<{
  /** `volverA`: la lista desde la que se abre un detalle, a la que se vuelve al cerrarlo. */
  abrir: (d: Abierto, volverA?: Abierto) => void
} | null>(null)

export function useDialogos() {
  const c = useContext(ContextoDialogos)
  if (!c) throw new Error('Falta el proveedor de diálogos')
  return c
}
