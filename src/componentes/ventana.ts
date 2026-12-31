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
  /** Lo que hace «Cerrar»: si hay algo cargado, pregunta. */
  cerrar: () => void
  /** Antes de algo que la descartaría: si está guardando avisa, y si hay algo cargado pregunta. */
  antesDe: (hacer: () => void) => void
  /** La restaura y le lleva el foco. */
  traer: () => void
  /** Completa el alta con el casillero que se tocó en la planilla. */
  completar: (habitacion: string, entrada: string) => void
}

/** La única ventana abierta. `seguirMinimizada`: la que venga después de guardar nace como está la actual. */
export const ventanas: { actual: Abierta | null; seguirMinimizada: boolean } = { actual: null, seguirMinimizada: false }

interface Contexto {
  marcar: (id: string, hay: boolean, incierto?: string) => void
  ocupar: (id: string, hay: boolean) => void
  antesDe: (hacer: () => void) => void
  cerrar: () => void
  centrada: boolean
}
export const ContextoVentana = createContext<Contexto | null>(null)

export function useVentana() {
  const c = useContext(ContextoVentana)
  if (!c) throw new Error('Esto va dentro de un diálogo')
  return c
}

/**
 * Para lo que se escribe dentro de un diálogo y se perdería al cerrarlo.
 * `incierto`: un guardado quedó sin respuesta, y dónde fijarse.
 */
export function useSinGuardar(hay: boolean, incierto?: string) {
  const { marcar } = useVentana()
  const id = useId()
  useLayoutEffect(() => {
    marcar(id, hay, incierto)
    return () => marcar(id, false)
  }, [marcar, id, hay, incierto])
}

/** Para un cambio en camino desde adentro de un diálogo: hasta la respuesta no se cierra ni se reemplaza. */
export function useOcupado(hay: boolean) {
  const { ocupar } = useVentana()
  const id = useId()
  useLayoutEffect(() => {
    ocupar(id, hay)
    return () => ocupar(id, false)
  }, [ocupar, id, hay])
}
