import type { Pantalla } from '../lib/rutas.ts'

const TRAZOS = {
  tablero: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  planilla: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  reservas: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  limpieza: 'M11 3l1.9 5.6L18.5 10.5l-5.6 1.9L11 18l-1.9-5.6L3.5 10.5l5.6-1.9zM19 15v5M16.5 17.5h5',
  reclamos: 'M4 4h16v12H11l-5 4v-4H4zM12 7.5v3.5M12 13.5h.01',
  medialuna: 'M3 17c0-6 4-10 9-10s9 4 9 10l-4-2c-1-2-3-3-5-3s-4 1-5 3zM8 8.5L7.5 14M16 8.5l.5 5.5',
  cobros: 'M3 6.5h18v11H3zM3 10.5h18M7 14.5h3',
  habitaciones: 'M3 19V7M3 15h18v4M21 15v-2.5a3 3 0 0 0-3-3h-7V15M7 11.5h.01',
  flecha: 'M14.5 6l-6 6 6 6',
  abajo: 'M6 9l6 6 6-6',
  tilde: 'M5 12.5l4.5 4.5L19 7.5',
  luna: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z',
  llave: 'M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 12l9-9M16 7l3 3',
  salir: 'M14 4H5v16h9M10 12h11M17.5 8.5L21 12l-3.5 3.5',
  arriba: 'M6 15l6-6 6 6',
  agarre: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  achicar: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  agrandar: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  minimizar: 'M6 17h12',
  cerrar: 'M6 6l12 12M18 6L6 18',
} satisfies Record<Pantalla | 'flecha' | 'abajo' | 'arriba' | 'tilde' | 'luna' | 'llave' | 'salir' | 'agarre' | 'achicar' | 'agrandar' | 'minimizar' | 'cerrar' | 'medialuna', string>

export function Icono({ de }: { de: keyof typeof TRAZOS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRAZOS[de]} />
    </svg>
  )
}
