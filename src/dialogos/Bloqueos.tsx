import { useState, type FormEvent } from 'react'
import { ErrorApi, esIncierto, mensajeDe } from '../api/cliente.ts'
import { useDisponibilidad, useEdicionHabitacion, useNuevoBloqueo, useQuitarBloqueo } from '../api/consultas.ts'
import type { Barra } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoTexto } from '../componentes/CampoTexto.tsx'
import { BotonCancelar, Dialogo } from '../componentes/Dialogo.tsx'
import { EntradaFecha } from '../componentes/EntradaFecha.tsx'
import { BotonConfirmar, Campo, PastillaEstado } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { corta, diasEntre, fechaUtil, sumarDias } from '../lib/fechas.ts'
import { plural } from '../lib/texto.ts'
import { textoChoque } from '../lib/textos.ts'
import { opcionHabitacion, revisar } from './validarReserva.ts'

/**
 * `desde`: la fecha de calendario. El día del hotel, antes de las 10, daría un bloqueo que vence esa misma mañana.
 * `sacar`: la habitación que se saca de servicio; puede ser sin fecha de vuelta, o por unos días, que es un bloqueo.
 */
export function NuevoBloqueo({ desde, sacar, alCerrar }: { desde: string; sacar?: string; alCerrar: () => void }) {
  const [d, setD] = useState({ habitacion: sacar ?? '', desde, hasta: sumarDias(desde, 1), motivo: '' })
  /** Como se abrió: a medianoche cambia la fecha y eso no es algo que alguien haya cargado. */
  const [inicial] = useState(d)
  const [porDias, setPorDias] = useState(false)
  const [falta, setFalta] = useState(false)
  const nuevo = useNuevoBloqueo()
  const editar = useEdicionHabitacion()
  const conFechas = !sacar || porDias
  const disponibilidad = useDisponibilidad(conFechas ? d.desde : '', d.hasta, null)
  const opciones = disponibilidad.data?.habitaciones ?? []
  const revision = revisar({
    entrada: d.desde, salida: d.hasta, habitacion: d.habitacion, monto: 0, sena: 0, pagado: 0,
    habitaciones: disponibilidad.isPlaceholderData ? undefined : disponibilidad.data?.habitaciones,
  })
  const ocupado = nuevo.isPending || editar.isPending
  const fallo = conFechas ? nuevo.error : editar.error
  const limpiar = () => {
    nuevo.reset()
    editar.reset()
    setFalta(false)
  }
  const poner = (c: Partial<typeof d>) => {
    limpiar()
    setD((a) => {
      const n = { ...a, ...c }
      if (c.desde && fechaUtil(n.desde) && n.hasta <= n.desde) n.hasta = sumarDias(n.desde, 1)
      return n
    })
  }
  const elegir = (dias: boolean) => {
    limpiar()
    setPorDias(dias)
  }
  const listo = !conFechas || revision.tono === 'ok'
  function guardar(e: FormEvent) {
    e.preventDefault()
    if (ocupado || !listo) return
    if (!conFechas) {
      editar.mutate({ numero: d.habitacion, activa: false }, {
        onSuccess: () => {
          avisar(`La ${d.habitacion} quedó fuera de servicio`)
          alCerrar()
        },
      })
      return
    }
    const motivo = d.motivo.trim()
    if (!motivo) {
      setFalta(true)
      return
    }
    nuevo.mutate({ ...d, motivo }, {
      onSuccess: () => {
        avisar(sacar ? `La ${d.habitacion} queda fuera de servicio del ${corta(d.desde)} al ${corta(d.hasta)}` : `La ${d.habitacion} quedó bloqueada: ${motivo}`)
        alCerrar()
      },
    })
  }
  const sinGuardar = d.habitacion !== inicial.habitacion || d.motivo !== inicial.motivo || d.desde !== inicial.desde || d.hasta !== inicial.hasta
  const noches = () => `${plural(diasEntre(d.desde, d.hasta), 'noche')}, del ${corta(d.desde)} al ${corta(d.hasta)}`
  return (
    <Dialogo tipo={sacar ? 'sacar' : 'bloqueo'} titulo={sacar ? `Sacar de servicio la habitación ${sacar}` : 'Bloquear por fechas'} alCerrar={alCerrar} ocupado={ocupado} sinGuardar={sinGuardar} incierto={fallo && esIncierto(fallo) ? 'revisá Habitaciones' : undefined} resumen={[d.habitacion && `Hab. ${d.habitacion}`, d.motivo].filter(Boolean).join(' · ')}>
      <form className="mdl-form" onSubmit={guardar} noValidate>
        <div className="mdl-b">
          {sacar && (
            <fieldset className="opciones" disabled={ocupado}>
              <legend>¿Por cuánto tiempo?</legend>
              <label><input type="radio" name="tiempo" checked={!porDias} onChange={() => elegir(false)} /> Hasta que la vuelva a habilitar</label>
              <label><input type="radio" name="tiempo" checked={porDias} onChange={() => elegir(true)} /> Por unos días</label>
            </fieldset>
          )}
          {conFechas && (
            <div className="mdl-g">
              <Campo etiqueta="Desde">{(id) => <EntradaFecha id={id} valor={d.desde} alCambiar={(v) => poner({ desde: v })} />}</Campo>
              <Campo etiqueta="Vuelve a estar libre el">{(id) => <EntradaFecha id={id} valor={d.hasta} alCambiar={(v) => poner({ hasta: v })} />}</Campo>
              {!sacar && (
                <Campo clase="is-all" etiqueta="Habitación">
                  {(id) => (
                    <Selector
                      id={id} valor={d.habitacion} vacio="Elegir habitación…" invalido={opciones.some((h) => h.numero === d.habitacion && !h.libre)}
                      alCambiar={(habitacion) => poner({ habitacion })} opciones={opciones.map((h) => opcionHabitacion(h))}
                    />
                  )}
                </Campo>
              )}
              <Campo clase="is-all" etiqueta="Motivo">{(id) => <CampoTexto id={id} maxLength={200} placeholder="Pintura, arreglo del aire…" value={d.motivo} alCambiar={(motivo) => poner({ motivo })} />}</Campo>
            </div>
          )}
        </div>
        <div className="mdl-f">
          {fallo
            ? <div className="mdl-sum bad" role="alert"><b>{sacar ? 'No se sacó de servicio.' : 'No se bloqueó.'}</b> {fallo instanceof ErrorApi && fallo.choque ? textoChoque(fallo.choque) : mensajeDe(fallo)}</div>
            : !conFechas
              ? <div className="mdl-sum info" role="status"><b>Sin fecha de vuelta.</b> No se va a poder reservar hasta que la habilites.</div>
              : disponibilidad.isError && !disponibilidad.data
                ? <div className="mdl-sum bad" role="alert"><b>No se pudo controlar si está libre.</b> {mensajeDe(disponibilidad.error)} <button type="button" className="btn sm" onClick={() => void disponibilidad.refetch()}>Probar de nuevo</button></div>
              : falta
                ? <div className="mdl-sum bad" role="alert"><b>Falta el motivo.</b></div>
                : <div className={`mdl-sum ${revision.tono}`} role="status"><b>{revision.fuerte}</b> {listo ? `${sacar ? 'Queda fuera de servicio' : 'Se bloquea'} ${noches()}.` : revision.resto}</div>}
          <BotonCancelar disabled={ocupado} />
          <button className="cta" disabled={!listo || ocupado}>{sacar ? (ocupado ? 'Guardando…' : 'Sacar de servicio') : (ocupado ? 'Bloqueando…' : 'Bloquear')}</button>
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
