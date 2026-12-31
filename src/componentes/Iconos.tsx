import type { Pantalla } from '../lib/rutas.ts'

const TRAZOS = {
  tablero: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  planilla: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  reservas: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  limpieza: 'M11 3l1.9 5.6L18.5 10.5l-5.6 1.9L11 18l-1.9-5.6L3.5 10.5l5.6-1.9zM19 15v5M16.5 17.5h5',
  cobros: 'M3 6.5h18v11H3zM3 10.5h18M7 14.5h3',
  habitaciones: 'M3 19V7M3 15h18v4M21 15v-2.5a3 3 0 0 0-3-3h-7V15M7 11.5h.01',
  flecha: 'M14.5 6l-6 6 6 6',
  abajo: 'M6 9l6 6 6-6',
  tilde: 'M5 12.5l4.5 4.5L19 7.5',
  luna: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z',
  llave: 'M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 12l9-9M16 7l3 3',
  salir: 'M14 4H5v16h9M10 12h11M17.5 8.5L21 12l-3.5 3.5',
} satisfies Record<Pantalla | 'flecha' | 'abajo' | 'tilde' | 'luna' | 'llave' | 'salir', string>

export function Icono({ de }: { de: keyof typeof TRAZOS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRAZOS[de]} />
    </svg>
  )
}
