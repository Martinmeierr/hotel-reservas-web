import { useState } from 'react'
import { useHabitaciones } from '../api/consultas.ts'
import { useHistorialLimpieza, useMucamas, type FiltroLimpiezas } from '../api/operacion.ts'
import { Dialogo } from '../componentes/Dialogo.tsx'
import { EntradaFecha } from '../componentes/EntradaFecha.tsx'
import { Campo, Datos } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { corta, diasEntre, fechaUtil, sumarDias } from '../lib/fechas.ts'
import { hora } from '../lib/momentos.ts'

function problema(f: FiltroLimpiezas): string {
  if (!fechaUtil(f.desde) || !fechaUtil(f.hasta)) return 'Completá las dos fechas.'
  if (f.hasta < f.desde) return '«Hasta» no puede ser anterior a «Desde».'
  return diasEntre(f.desde, f.hasta) > 365 ? 'Se puede ver hasta un año por vez.' : ''
}

export function HistorialLimpieza({ hoy, alCerrar }: { hoy: string; alCerrar: () => void }) {
  const [f, setF] = useState<FiltroLimpiezas>(() => ({ desde: sumarDias(hoy, -6), hasta: hoy, habitacion: '', mucama: '' }))
  const mal = problema(f)
  const consulta = useHistorialLimpieza(f, !mal)
  const habitaciones = useHabitaciones().data?.habitaciones ?? []
  const mucamas = useMucamas().data?.mucamas ?? []
  const poner = (c: Partial<FiltroLimpiezas>) => setF((a) => ({ ...a, ...c }))
  return (
    <Dialogo tipo="historialLimpieza" titulo="Historial de limpieza" alCerrar={alCerrar}>
      <div className="mdl-fijo filtros">
        <Campo etiqueta="Habitación">
          {(id) => <Selector id={id} valor={f.habitacion} alCambiar={(habitacion) => poner({ habitacion })} opciones={[{ valor: '', texto: 'Todas' }, ...habitaciones.map((h) => ({ valor: h.numero, texto: h.numero }))]} />}
        </Campo>
        <Campo etiqueta="Persona">
          {(id) => <Selector id={id} valor={f.mucama} alCambiar={(mucama) => poner({ mucama })} opciones={[{ valor: '', texto: 'Todas' }, { valor: 'sin', texto: 'Sin registrar' }, ...mucamas.map((m) => ({ valor: String(m.id), texto: m.activa ? m.nombre : `${m.nombre} (de baja)` }))]} />}
        </Campo>
        <Campo etiqueta="Desde">{(id) => <EntradaFecha id={id} valor={f.desde} alCambiar={(v) => poner({ desde: v })} />}</Campo>
        <Campo etiqueta="Hasta">{(id) => <EntradaFecha id={id} valor={f.hasta} alCambiar={(v) => poner({ hasta: v })} />}</Campo>
      </div>
      <div className="mdl-b">
        {mal
          ? <p className="hint saldo" role="alert">{mal}</p>
          : (
            <Datos de={consulta}>
              {({ limpiezas }) => (limpiezas.length
                ? (
                  <div className={consulta.isPlaceholderData ? 'tw viejo' : 'tw'}>
                    <table aria-label="Limpiezas">
                      <thead><tr><th>Día</th><th>Hab.</th><th>Tipo</th><th>Quién</th><th>Hora</th></tr></thead>
                      <tbody>
                        {limpiezas.map((l) => (
                          <tr key={l.id}>
                            <td>{corta(l.fecha)}</td>
                            <td>{l.habitacion}</td>
                            <td>{l.tipo === 'a_fondo' ? 'A fondo' : 'Repaso'}</td>
                            <td className="quien-fue">{l.quien ?? 'Sin registrar'}</td>
                            <td>{hora(l.hecha_el)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
                : <p className="empty">No hay limpiezas con esos filtros.</p>)}
            </Datos>
          )}
      </div>
    </Dialogo>
  )
}
