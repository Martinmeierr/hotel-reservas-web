import { leerImporte, miles } from '../lib/plata.ts'
import { Campo } from './Partes.tsx'

/** Importe como texto: un campo numérico leería «48.000» como 48. Al salir se acomodan los puntos. */
export function CampoPesos({ etiqueta, clase, valor, alCambiar, disabled }: { etiqueta: string; clase?: string; valor: string; alCambiar: (v: string) => void; disabled?: boolean }) {
  const mal = valor.trim() !== '' && leerImporte(valor) === null
  return (
    <Campo etiqueta={etiqueta} clase={clase}>
      {(id) => (
        <input
          id={id} inputMode="numeric" autoComplete="off" maxLength={20} disabled={disabled} value={valor} aria-invalid={mal}
          onChange={(e) => alCambiar(e.target.value)}
          onBlur={() => {
            const n = leerImporte(valor)
            if (n !== null && miles(n) !== valor) alCambiar(miles(n))
          }}
        />
      )}
    </Campo>
  )
}
