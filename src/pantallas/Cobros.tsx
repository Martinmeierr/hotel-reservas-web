import { useAjustes, useCobros } from '../api/consultas.ts'
import { Circulo, Datos, PastillaEstado, Titulo } from '../componentes/Partes.tsx'
import { useDialogos } from '../dialogos/contexto.ts'
import { corta } from '../lib/fechas.ts'
import { adicionalDe } from '../lib/horarios.ts'
import { pesos } from '../lib/plata.ts'
import { ESTADOS, nombreCompleto } from '../lib/textos.ts'
import { plural } from '../lib/texto.ts'

export function Cobros() {
  const { abrir } = useDialogos()
  const consulta = useCobros()
  const ajustes = useAjustes()
  const recargo = ajustes.data ? `${ajustes.data.recargo_pct} %` : ajustes.isError ? 'no se pudo leer' : '…'
  return (
    <>
      <Titulo titulo="Cobros" botones={<button type="button" className="btn" onClick={() => abrir({ tipo: 'ajuste' })}>Recargo: {recargo}</button>}>Señas recibidas y saldos por cobrar, para que nadie se vaya debiendo.</Titulo>
      <Datos de={consulta}>
        {(c) => (
          <>
            <div className="tiles">
              <div className="tile t-ok"><i /><b>{pesos(c.cobrado_mes)}</b><span>Cobrado</span><em>este mes</em></div>
              <div className="tile t-acc"><i /><b>{pesos(c.recargos_mes)}</b><span>Recargos</span><em>este mes, aparte de lo cobrado</em></div>
              <div className="tile t-dirty"><i /><b>{pesos(c.saldo_total)}</b><span>Saldo por cobrar</span><em>{plural(c.con_saldo, 'reserva')}</em></div>
              <div className="tile t-dep"><i /><b>{c.sin_sena}</b><span>Reservas sin seña</span><em>todavía no entraron</em></div>
            </div>
            <div className="tw">
              <table>
                <thead><tr><th>Hab.</th><th>Nombre y apellido</th><th>Entrada</th><th>Salida</th><th className="n">Monto</th><th className="n">Pagado</th><th className="n">Saldo</th><th>Estado</th><th><span className="sr">Acciones</span></th></tr></thead>
                <tbody>
                  {c.reservas.map((r) => (
                    <tr key={r.id}>
                      <td><Circulo habitacion={r.habitacion} tono={ESTADOS[r.estado][1]} /></td>
                      <td className="wr"><b>{nombreCompleto(r)}</b></td>
                      <td>{corta(r.entrada)}</td>
                      <td>{corta(r.salida)}</td>
                      <td className="n">{pesos(r.monto)}{adicionalDe(r) > 0 && <small className="recargo-de">+ {pesos(adicionalDe(r))} de horario especial</small>}</td>
                      <td className="n">{pesos(r.pagado)}{r.recargos > 0 && <small className="recargo-de">+ {pesos(r.recargos)} de recargo</small>}</td>
                      <td className="n saldo">{pesos(r.saldo)}</td>
                      <td><PastillaEstado estado={r.estado} /></td>
                      <td><button type="button" className="btn sm" aria-label={`Cobrar a ${nombreCompleto(r)}`} onClick={() => abrir({ tipo: 'detalle', id: r.id })}>Cobrar</button></td>
                    </tr>
                  ))}
                  {!c.reservas.length && <tr><td colSpan={9} className="empty">No hay saldos pendientes.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Datos>
    </>
  )
}
