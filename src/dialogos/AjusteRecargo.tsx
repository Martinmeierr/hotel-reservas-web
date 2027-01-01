import { useState, type FormEvent } from 'react'
import { esIncierto, mensajeDe } from '../api/cliente.ts'
import { useAjustes, useGuardarAjustes } from '../api/consultas.ts'
import { avisar } from '../componentes/avisos.ts'
import { BotonCancelar, Dialogo } from '../componentes/Dialogo.tsx'
import { Campo, Datos } from '../componentes/Partes.tsx'
import { leerPct } from '../lib/plata.ts'

/** El porcentaje que se propone en los cobros que no son en efectivo ni son la seña. */
export function AjusteRecargo({ alCerrar }: { alCerrar: () => void }) {
  const consulta = useAjustes()
  const guardar = useGuardarAjustes()
  const [escrito, setEscrito] = useState<string | null>(null)
  const actual = consulta.data?.recargo_pct
  const texto = escrito ?? String(actual ?? '')
  const pct = leerPct(texto)
  function enviar(e: FormEvent) {
    e.preventDefault()
    if (pct === null || actual === undefined || guardar.isPending) return
    guardar.mutate({ recargo_pct: pct }, {
      onSuccess: () => {
        avisar(`Recargo propuesto: ${pct} %`)
        alCerrar()
      },
    })
  }
  return (
    <Dialogo tipo="ajuste" titulo="Recargo" alCerrar={alCerrar} ocupado={guardar.isPending} sinGuardar={escrito !== null && escrito !== String(actual)} incierto={guardar.isError && esIncierto(guardar.error) ? 'revisá Cobros' : undefined}>
      <form className="mdl-form" onSubmit={enviar} noValidate>
        <div className="mdl-b">
          <Datos de={consulta}>
            {() => (
              <>
                <Campo etiqueta="Recargo (%)">
                  {(id) => <input id={id} inputMode="numeric" autoComplete="off" maxLength={3} value={texto} aria-invalid={pct === null} onChange={(e) => { guardar.reset(); setEscrito(e.target.value) }} />}
                </Campo>
                <p className="hint">Se propone en los cobros que no son en efectivo, y en cada uno se puede cambiar. La seña no lleva recargo, y los pagos ya hechos no cambian.</p>
              </>
            )}
          </Datos>
        </div>
        <div className="mdl-f">
          {guardar.isError
            ? <div className="mdl-sum bad" role="alert"><b>No se guardó.</b> {mensajeDe(guardar.error)}</div>
            : actual !== undefined && pct === null && <div className="mdl-sum bad" role="alert"><b>Va un número de 0 a 100, sin decimales.</b></div>}
          <BotonCancelar disabled={guardar.isPending} />
          <button className="cta" disabled={pct === null || actual === undefined || guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Dialogo>
  )
}
