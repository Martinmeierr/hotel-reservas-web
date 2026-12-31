import { useState, type FormEvent } from 'react'
import { ErrorApi, esIncierto, mensajeDe } from '../api/cliente.ts'
import { useDisponibilidad, useNuevoBloqueo, useQuitarBloqueo } from '../api/consultas.ts'
import type { Barra } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { BotonCancelar, Dialogo } from '../componentes/Dialogo.tsx'
import { BotonConfirmar, Campo, PastillaEstado } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { corta, diasEntre, fechaUtil, sumarDias } from '../lib/fechas.ts'
import { plural } from '../lib/texto.ts'
import { textoChoque } from '../lib/textos.ts'
import { opcionHabitacion, revisar } from './validarReserva.ts'

/** `desde`: la fecha de calendario. El día del hotel, antes de las 10, daría un bloqueo que vence esa misma mañana. */
export function NuevoBloqueo({ desde, alCerrar }: { desde: string; alCerrar: () => void }) {
  const [d, setD] = useState({ habitacion: '', desde, hasta: sumarDias(desde, 1), motivo: '' })
  /** Como se abrió: a medianoche cambia la fecha y eso no es algo que alguien haya cargado. */
  const [inicial] = useState(d)
  const [falta, setFalta] = useState(false)
  const nuevo = useNuevoBloqueo()
  const disponibilidad = useDisponibilidad(d.desde, d.hasta, null)
  const opciones = disponibilidad.data?.habitaciones ?? []
  const revision = revisar({
    entrada: d.desde, salida: d.hasta, habitacion: d.habitacion, monto: 0, sena: 0, pagado: 0,
    habitaciones: disponibilidad.isPlaceholderData ? undefined : disponibilidad.data?.habitaciones,
  })
  const poner = (c: Partial<typeof d>) => {
    nuevo.reset()
    setFalta(false)
    setD((a) => {
      const n = { ...a, ...c }
      if (c.desde && fechaUtil(n.desde) && n.hasta <= n.desde) n.hasta = sumarDias(n.desde, 1)
      return n
    })
  }
  function guardar(e: FormEvent) {
    e.preventDefault()
    if (nuevo.isPending || revision.tono !== 'ok') return
    const motivo = d.motivo.trim()
    if (!motivo) {
      setFalta(true)
      return
    }
    nuevo.mutate({ ...d, motivo }, {
      onSuccess: () => {
        avisar(`La ${d.habitacion} quedó bloqueada: ${motivo}`)
        alCerrar()
      },
    })
  }
  const listo = revision.tono === 'ok'
  const sinGuardar = d.habitacion !== inicial.habitacion || d.motivo !== inicial.motivo || d.desde !== inicial.desde || d.hasta !== inicial.hasta
  return (
    <Dialogo tipo="bloqueo" titulo="Bloquear por fechas" alCerrar={alCerrar} ocupado={nuevo.isPending} sinGuardar={sinGuardar} incierto={nuevo.isError && esIncierto(nuevo.error) ? 'revisá Habitaciones' : undefined} resumen={[d.habitacion && `Hab. ${d.habitacion}`, d.motivo].filter(Boolean).join(' · ')}>
      <form className="mdl-form" onSubmit={guardar} noValidate>
        <div className="mdl-b">
          <div className="mdl-g">
            <Campo etiqueta="Desde">{(id) => <input id={id} type="date" value={d.desde} onChange={(e) => poner({ desde: e.target.value })} />}</Campo>
            <Campo etiqueta="Vuelve a estar libre el">{(id) => <input id={id} type="date" value={d.hasta} onChange={(e) => poner({ hasta: e.target.value })} />}</Campo>
            <Campo clase="is-all" etiqueta="Habitación">
              {(id) => (
                <Selector
                  id={id} valor={d.habitacion} vacio="Elegir habitación…" invalido={opciones.some((h) => h.numero === d.habitacion && !h.libre)}
                  alCambiar={(habitacion) => poner({ habitacion })} opciones={opciones.map((h) => opcionHabitacion(h))}
                />
              )}
            </Campo>
            <Campo clase="is-all" etiqueta="Motivo">{(id) => <input id={id} maxLength={200} autoComplete="off" placeholder="Pintura, arreglo del aire…" value={d.motivo} onChange={(e) => poner({ motivo: e.target.value })} />}</Campo>
          </div>
        </div>
        <div className="mdl-f">
          {nuevo.isError
            ? <div className="mdl-sum bad" role="alert"><b>No se bloqueó.</b> {nuevo.error instanceof ErrorApi && nuevo.error.choque ? textoChoque(nuevo.error.choque) : mensajeDe(nuevo.error)}</div>
            : falta
              ? <div className="mdl-sum bad" role="alert"><b>Falta el motivo.</b></div>
              : <div className={`mdl-sum ${revision.tono}`} role="status"><b>{revision.fuerte}</b> {listo ? `Se bloquea ${plural(diasEntre(d.desde, d.hasta), 'noche')}, del ${corta(d.desde)} al ${corta(d.hasta)}.` : revision.resto}</div>}
          <BotonCancelar disabled={nuevo.isPending} />
          <button className="cta" disabled={!listo || nuevo.isPending}>{nuevo.isPending ? 'Bloqueando…' : 'Bloquear'}</button>
        </div>
      </form>
    </Dialogo>
  )
}

export function VerBloqueo({ b, alCerrar }: { b: Barra; alCerrar: () => void }) {
  const quitar = useQuitarBloqueo()
  return (
    <Dialogo tipo="verBloqueo" titulo={`Habitación ${b.habitacion}`} extra={<PastillaEstado estado="bloqueo" />} alCerrar={alCerrar} resumen={b.nombre}>
      <div className="mdl-b">
        <dl className="dl">
          <dt>Motivo</dt><dd>{b.nombre}</dd>
          <dt>Fechas</dt><dd>{corta(b.entrada)} a {corta(b.salida)} · {plural(diasEntre(b.entrada, b.salida), 'noche')}</dd>
        </dl>
      </div>
      <div className="mdl-f">
        {quitar.isError && <div className="mdl-sum bad" role="alert"><b>No se pudo quitar.</b> {mensajeDe(quitar.error)}</div>}
        <BotonConfirmar
          disabled={quitar.isPending}
          alConfirmar={() => quitar.mutate(b.tramo_id, { onSuccess: () => { avisar('Listo, la habitación quedó libre en esas fechas'); alCerrar() } })}
        >
          Quitar bloqueo
        </BotonConfirmar>
      </div>
    </Dialogo>
  )
}
