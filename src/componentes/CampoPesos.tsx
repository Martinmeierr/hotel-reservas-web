import { leerPesos, miles } from '../lib/plata.ts'
import { Campo } from './Partes.tsx'

/** Importe como texto: un campo numérico leería «48.000» como 48. Al salir se acomodan los puntos. */
export function CampoPesos({ etiqueta, valor, alCambiar, disabled }: { etiqueta: string; valor: string; alCambiar: (v: string) => void; disabled?: boolean }) {
  const mal = valor.trim() !== '' && leerPesos(valor) === null
  return (
    <Campo etiqueta={etiqueta}>
      {(id) => (
        <input
          id={id} inputMode="numeric" autoComplete="off" maxLength={20} disabled={disabled} value={valor} aria-invalid={mal}
          onChange={(e) => alCambiar(e.target.value)}
          onBlur={() => {
            const n = leerPesos(valor)
            if (n !== null && miles(n) !== valor) alCambiar(miles(n))
          }}
        />
      )}
    </Campo>
  )
}
