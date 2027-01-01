import { useState } from 'react'
import { noSePudo } from '../api/cliente.ts'
import { useAjustes } from '../api/consultas.ts'
import type { Medio } from '../api/tipos.ts'
import { leerPct, pesos, RECARGO_INICIAL, recargoDe } from '../lib/plata.ts'
import { Campo } from './Partes.tsx'

const POR: Record<Medio, string> = { efectivo: 'efectivo', transferencia: 'transferencia', tarjeta: 'tarjeta', mercado_pago: 'Mercado Pago', otro: 'otro medio' }

export interface DatosRecargo {
  texto: string
  escribir: (v: string) => void
  /** null: lo escrito no es un porcentaje. */
  pct: number | null
  /** Todavía no se sabe qué proponer: no se puede cobrar. */
  esperando: boolean
  /** Por qué se propone lo que se propone, cuando no es el del ajuste. */
  nota: string
}

/**
 * El porcentaje de un cobro (la seña no lleva). Mientras nadie lo escribe, es el del ajuste.
 * `usa`: si el medio lleva recargo.
 */
export function useRecargo(usa: boolean): DatosRecargo {
  const ajustes = useAjustes()
  const [escrito, escribir] = useState<string | null>(null)
  const actual = ajustes.data?.recargo_pct
  /** Queda el que se vio al elegir el medio: lo que se está leyendo, y quizás ya se pasó por la tarjeta, no cambia solo. */
  const [visto, setVisto] = useState<number | undefined>(undefined)
  if (usa && visto === undefined && actual !== undefined) setVisto(actual)
  if (!usa && visto !== undefined) setVisto(undefined)
  const propuesto = visto ?? actual ?? RECARGO_INICIAL
  const texto = escrito ?? String(propuesto)
  const fallo = noSePudo(ajustes)
  const falta = usa && escrito === null && ajustes.data === undefined
  return {
    texto, escribir, pct: leerPct(texto),
    esperando: falta && !fallo,
    nota: usa && escrito === null && actual !== undefined && actual !== propuesto ? `Recién cambiaron el recargo del ajuste a ${actual} %. Si corresponde, cambialo acá.` : !falta ? '' : fallo ? `No se pudo leer el ajuste: se propone ${RECARGO_INICIAL} %. Revisalo antes de cobrar.` : 'Leyendo el recargo del ajuste…',
  }
}

/** El porcentaje y la cuenta, que cambia en cada tecla. `importe`: lo que baja del saldo; null si no se puede calcular. */
export function Recargo({ recargo, importe, medio, alEscribir }: { recargo: DatosRecargo; importe: number | null; medio: Medio; alEscribir: () => void }) {
  const { texto, pct, esperando, nota } = recargo
  const total = importe !== null && importe > 0 && pct !== null && !esperando ? { importe, recargo: recargoDe(importe, pct) } : null
  return (
    <div className="recargo">
      <Campo etiqueta="Recargo (%)">
        {(id) => (
          <input
            id={id} inputMode="numeric" autoComplete="off" maxLength={3} value={esperando ? '' : texto} aria-invalid={pct === null}
            onChange={(e) => {
              recargo.escribir(e.target.value)
              alEscribir()
            }}
          />
        )}
      </Campo>
      <div role="status">
        {total && (
          <dl>
            <dt>Baja del saldo</dt><dd>{pesos(total.importe)}</dd>
            <dt>Recargo {pct} % por {POR[medio]}</dt><dd>{pesos(total.recargo)}</dd>
            <dt className="a-cobrar">A cobrar</dt><dd className="a-cobrar">{pesos(total.importe + total.recargo)}</dd>
          </dl>
        )}
        {pct === null && <p className="hint saldo">El recargo va de 0 a 100, sin decimales.</p>}
        {nota && <p className="hint">{nota}</p>}
      </div>
    </div>
  )
}
