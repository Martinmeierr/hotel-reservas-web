import { useSyncExternalStore } from 'react'

export const PANTALLAS = ['tablero', 'planilla', 'reservas', 'limpieza', 'reclamos', 'cobros', 'habitaciones'] as const
export type Pantalla = (typeof PANTALLAS)[number]

export function leerRuta(hash: string): { pantalla: Pantalla; params: URLSearchParams } {
  const [camino = '', busqueda = ''] = hash.replace(/^#\/?/, '').split('?')
  const pantalla = PANTALLAS.find((p) => p === camino) ?? 'tablero'
  return { pantalla, params: new URLSearchParams(busqueda) }
}

const suscribir = (f: () => void) => {
  addEventListener('hashchange', f)
  return () => removeEventListener('hashchange', f)
}
export const useRuta = () => leerRuta(useSyncExternalStore(suscribir, () => location.hash))
export const irA = (ruta: string) => {
  location.hash = `#/${ruta}`
}
