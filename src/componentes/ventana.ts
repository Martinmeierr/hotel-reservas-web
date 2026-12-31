/** Lo que comparten un diálogo, lo que tiene adentro y quien los abre. El diálogo en sí está en Dialogo.tsx. */
import { createContext, useContext, useId, useLayoutEffect } from 'react'

/** Dónde quedó una ventana libre. `ancho` y `alto`, sólo si se la estiró de la esquina. */
export interface Lugar { x: number; y: number; ancho?: number; alto?: number; compacta: boolean }
/** Se recuerda por tipo de diálogo mientras dura la sesión. */
export const lugares = new Map<string, Lugar>()

export interface Abierta {
  tipo: string
  /** Tiene algo sin guardar, o está guardando: no se la puede reemplazar. */
  retiene: () => boolean
  minimizada: () => boolean
  /** La restaura y le lleva el foco. */
  traer: () => void
  /** Completa el alta con el casillero que se tocó en la planilla. */
  completar: (habitacion: string, entrada: string) => void
}

/** La única ventana abierta. `seguirMinimizada`: la que venga después de guardar nace como está la actual. */
export const ventanas: { actual: Abierta | null; seguirMinimizada: boolean } = { actual: null, seguirMinimizada: false }

export const ContextoVentana = createContext<{ marcar: (id: string, hay: boolean) => void; cerrar: () => void; centrada: boolean } | null>(null)

export function useVentana() {
  const c = useContext(ContextoVentana)
  if (!c) throw new Error('Esto va dentro de un diálogo')
  return c
}

/** Para lo que se escribe dentro de un diálogo y se perdería al cerrarlo. */
export function useSinGuardar(hay: boolean) {
  const { marcar } = useVentana()
  const id = useId()
  useLayoutEffect(() => {
    marcar(id, hay)
    return () => marcar(id, false)
  }, [marcar, id, hay])
}
