import { useSyncExternalStore } from 'react'
import type { Medio } from './tipos.ts'

/** `recargo_pct` no va en efectivo, ni en un cobro guardado antes de que existiera: se repite tal cual. */
export interface Cobro { importe: number; medio: Medio; operacion: string; recargo_pct?: number }
/** `nuevo`: primer envío en curso. `duda`: terminó sin que se sepa si entró. `verificando`: se está repitiendo uno en duda. */
export type EstadoCobro = 'nuevo' | 'duda' | 'verificando'
export interface Pendiente { cobro: Cobro; estado: EstadoCobro }

/**
 * El cobro sin confirmar de cada reserva. Vive fuera de los componentes, y en sessionStorage, porque tiene que
 * sobrevivir a que cambie el saldo, a cerrar el detalle y a recargar la página.
 */
const CLAVE = 'hotel-cobros'
const oyentes = new Set<() => void>()

function leer(): Map<number, Pendiente> {
  try {
    const guardados = JSON.parse(sessionStorage.getItem(CLAVE) ?? '[]') as [number, Cobro][]
    return new Map(guardados.map(([id, cobro]) => [id, { cobro, estado: 'duda' }]))
  } catch {
    return new Map()
  }
}
const pendientes = leer()

function guardar() {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify([...pendientes].map(([id, p]) => [id, p.cobro])))
  } catch {
    // Sin almacenamiento dura lo que dure la página.
  }
  oyentes.forEach((f) => f())
}

export const cobroPendiente = (id: number): Pendiente | undefined => pendientes.get(id)
export function anotarCobro(id: number, cobro: Cobro, estado: EstadoCobro) {
  pendientes.set(id, { cobro, estado })
  guardar()
}
export function olvidarCobro(id: number) {
  if (pendientes.delete(id)) guardar()
}
export const useCobroPendiente = (id: number) =>
  useSyncExternalStore((f) => {
    oyentes.add(f)
    return () => void oyentes.delete(f)
  }, () => pendientes.get(id))
