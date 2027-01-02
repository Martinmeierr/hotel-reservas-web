import { useEffect, useId, useState } from 'react'
import { mensajeDe } from '../api/cliente.ts'
import { exportar, useReservas } from '../api/consultas.ts'
import { avisar } from '../componentes/avisos.ts'
import { Circulo, Datos, Pastilla, PastillaEstado, Titulo } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { useDialogos } from '../dialogos/contexto.ts'
import { cargar } from '../lib/cargar.ts'
import { descargar } from '../lib/descargar.ts'
import { corta } from '../lib/fechas.ts'
import { adicionalDe } from '../lib/horarios.ts'
import { pesos } from '../lib/plata.ts'
import { ESTADOS, nombreCompleto, ORIGENES, textoServicios } from '../lib/textos.ts'

const FILTROS = [
  ['activas', 'Reservadas y alojados'], ['reservada', 'Reservadas'], ['alojado', 'Alojados'], ['finalizada', 'Finalizadas'],
  ['cancelada', 'Canceladas'], ['no_show', 'No se presentaron'], ['todas', 'Todas'],
] as const

function useDemorado<T>(valor: T, ms: number): T {
  const [v, setV] = useState(valor)
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms)
    return () => clearTimeout(t)
  }, [valor, ms])
  return v
}

function BotonExportar({ hoy }: { hoy: string }) {
  const [ocupado, setOcupado] = useState(false)
  async function bajar() {
    setOcupado(true)
    try {
      const [{ reservas }, excel] = await Promise.all([exportar(), cargar(() => import('../lib/excelArchivo.ts'))])
      descargar(await excel.armarArchivo(reservas), `reservas-${hoy}.xlsx`)
      avisar(`Se descargaron ${reservas.length} reservas`)
    } catch (e) {
      avisar(`No se pudo exportar. ${mensajeDe(e)}`)
    } finally {
      setOcupado(false)
    }
  }
  return <button type="button" className="btn" disabled={ocupado} onClick={() => void bajar()}>{ocupado ? 'Exportando…' : 'Exportar a Excel'}</button>
}

export function Reservas({ hoy }: { hoy: string }) {
  const { abrir } = useDialogos()
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState<string>('activas')
  const [origen, setOrigen] = useState('')
  const idOrigen = useId()
  const consulta = useReservas(useDemorado(texto.trim(), 250), estado, origen)
  return (
    <>
      <Titulo
        titulo="Reservas"
        botones={<><button type="button" className="btn" onClick={() => abrir({ tipo: 'importar' })}>Importar Excel</button><BotonExportar hoy={hoy} /></>}
      >
        El alta controla sola que la habitación esté libre en esas fechas. Es el reemplazo directo del Excel.
      </Titulo>
      <div className="filters">
        <input type="search" placeholder="Buscar por nombre, teléfono o habitación" aria-label="Buscar reservas" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <Selector aria-label="Filtrar por estado" valor={estado} alCambiar={setEstado} opciones={FILTROS.map(([valor, texto]) => ({ valor, texto }))} />
        <div className="filtro">
          <label htmlFor={idOrigen}>Por dónde llegó</label>
          <Selector id={idOrigen} valor={origen} alCambiar={setOrigen} opciones={[{ valor: '', texto: 'Todos' }, ...ORIGENES.map(([valor, texto]) => ({ valor, texto }))]} />
        </div>
      </div>
      <Datos de={consulta}>
        {({ reservas }) => (
          <div className={consulta.isPlaceholderData ? 'tw viejo' : 'tw'}>
            <p className="sr" role="status">{reservas.length} reservas</p>
            <table>
              <thead>
                <tr><th>Hab.</th><th>Nombre y apellido</th><th>Teléfono</th><th>Entrada</th><th>Salida</th><th className="n">Noches</th><th className="n">Monto</th><th className="n">Seña</th><th className="n">Saldo</th><th>Estado</th><th><span className="sr">Acciones</span></th></tr>
              </thead>
              <tbody>
                {reservas.map((r) => (
                  <tr key={r.id}>
                    <td><Circulo habitacion={r.habitacion} tono={ESTADOS[r.estado][1]} /></td>
                    <td className="wr"><b>{nombreCompleto(r)}</b>{r.grupo !== null && <small>Con otras habitaciones</small>}{textoServicios(r).map((t) => <small key={t}>{t}</small>)}</td>
                    <td>{r.telefono}</td>
                    <td>{corta(r.entrada)}</td>
                    <td>{corta(r.salida)}</td>
                    <td className="n">{r.noches}</td>
                    <td className="n">{pesos(r.monto)}{adicionalDe(r) > 0 && <small className="recargo-de">+ {pesos(adicionalDe(r))} de horario especial</small>}</td>
                    <td className="n">{pesos(r.sena)}</td>
                    <td className={r.saldo > 0 ? 'n saldo' : 'n'}>{pesos(r.saldo)}</td>
                    <td><PastillaEstado estado={r.estado} />{r.atrasada && <Pastilla tono="dirty">Atrasada</Pastilla>}</td>
                    <td><button type="button" className="btn sm" aria-label={`Abrir la reserva de ${nombreCompleto(r)}${r.grupo === null ? '' : `, habitación ${r.habitacion}`}`} onClick={() => abrir({ tipo: 'detalle', id: r.id })}>Abrir</button></td>
                  </tr>
                ))}
                {!reservas.length && <tr><td colSpan={11} className="empty">No hay reservas con ese filtro.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Datos>
    </>
  )
}
