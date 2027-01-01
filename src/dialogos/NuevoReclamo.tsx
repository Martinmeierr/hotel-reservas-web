import { useState, type FormEvent } from 'react'
import { esIncierto, mensajeDe } from '../api/cliente.ts'
import { useHabitaciones } from '../api/consultas.ts'
import { useNuevoReclamo } from '../api/operacion.ts'
import { avisar } from '../componentes/avisos.ts'
import { ParrafoTexto } from '../componentes/CampoTexto.tsx'
import { BotonCancelar, Dialogo } from '../componentes/Dialogo.tsx'
import { Campo } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'

export function NuevoReclamo({ habitacion: inicial = '', alCerrar }: { habitacion?: string | undefined; alCerrar: () => void }) {
  const [d, setD] = useState({ habitacion: inicial, texto: '', urgente: false })
  const [falta, setFalta] = useState('')
  const nuevo = useNuevoReclamo()
  const habitaciones = useHabitaciones().data?.habitaciones ?? []
  const poner = (c: Partial<typeof d>) => {
    nuevo.reset()
    setFalta('')
    setD((a) => ({ ...a, ...c }))
  }
  function guardar(e: FormEvent) {
    e.preventDefault()
    if (nuevo.isPending) return
    const texto = d.texto.trim()
    if (!d.habitacion) return setFalta('Elegí la habitación.')
    if (!texto) return setFalta('Escribí qué pasa.')
    nuevo.mutate({ ...d, texto }, {
      onSuccess: () => {
        avisar(`Reclamo anotado en la ${d.habitacion}`)
        alCerrar()
      },
    })
  }
  return (
    <Dialogo
      tipo="nuevoReclamo" titulo="Nuevo reclamo" alCerrar={alCerrar} ocupado={nuevo.isPending}
      sinGuardar={d.habitacion !== inicial || d.texto !== '' || d.urgente} incierto={nuevo.isError && esIncierto(nuevo.error) ? 'revisá Reclamos' : undefined}
      resumen={[d.habitacion && `Hab. ${d.habitacion}`, d.texto].filter(Boolean).join(' · ')}
    >
      <form className="mdl-form" onSubmit={guardar} noValidate>
        <div className="mdl-b">
          <Campo etiqueta="Habitación">
            {(id) => <Selector id={id} valor={d.habitacion} vacio="Elegir habitación…" alCambiar={(habitacion) => poner({ habitacion })} opciones={habitaciones.map((h) => ({ valor: h.numero, texto: h.numero }))} />}
          </Campo>
          <Campo etiqueta="Qué pasa">
            {(id) => <ParrafoTexto id={id} rows={3} maxLength={500} placeholder="Faltan pilas en el control, no sale agua caliente…" value={d.texto} alCambiar={(texto) => poner({ texto })} />}
          </Campo>
          <label className="marcar"><input type="checkbox" checked={d.urgente} onChange={(e) => poner({ urgente: e.target.checked })} /> Es urgente</label>
          <p className="hint">Si la habitación está ocupada, queda anotado de qué huésped es.</p>
        </div>
        <div className="mdl-f">
          {nuevo.isError
            ? <div className="mdl-sum bad" role="alert">{esIncierto(nuevo.error) ? <><b>No sabemos si se anotó.</b> Fijate en Reclamos antes de repetirlo.</> : <><b>No se anotó.</b> {mensajeDe(nuevo.error)}</>}</div>
            : falta && <div className="mdl-sum bad" role="alert"><b>{falta}</b></div>}
          <BotonCancelar disabled={nuevo.isPending} />
          <button className="cta" disabled={nuevo.isPending}>{nuevo.isPending ? 'Anotando…' : 'Anotar reclamo'}</button>
        </div>
      </form>
    </Dialogo>
  )
}
