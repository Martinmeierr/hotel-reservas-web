import { useState, type FormEvent } from 'react'
import { ErrorApi, esIncierto, mensajeDe } from '../api/cliente.ts'
import { useCambioHabitacion, useDisponibilidad } from '../api/consultas.ts'
import type { ReservaDetalle } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { EntradaFecha } from '../componentes/EntradaFecha.tsx'
import { Campo } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { useOcupado, useSinGuardar, useVentana, ventanas } from '../componentes/ventana.ts'
import { corta, fechaUtil, sumarDias } from '../lib/fechas.ts'
import { textoChoque } from '../lib/textos.ts'
import { opcionHabitacion } from './validarReserva.ts'

/** R9: la estadía sigue en otra habitación a partir de un día. */
export function CambioHabitacion({ r, hoy, alTerminar }: { r: ReservaDetalle; hoy: string; alTerminar: () => void }) {
  const minimo = r.estado === 'alojado' && hoy > r.entrada ? hoy : r.entrada
  const maximo = sumarDias(r.salida, -1)
  const [inicial] = useState(minimo)
  const [desde, setDesde] = useState(minimo)
  const [habitacion, setHabitacion] = useState('')
  const cambio = useCambioHabitacion(r.id)
  useSinGuardar(habitacion !== '' || desde !== inicial, cambio.isError && esIncierto(cambio.error) ? 'revisá Reservas' : undefined)
  useOcupado(cambio.isPending)
  const { antesDe } = useVentana()

  const tramo = r.tramos.find((t) => !t.liberada && t.entrada <= desde && desde < t.salida)
  const valida = fechaUtil(desde) && desde >= minimo && desde <= maximo && tramo !== undefined
  const disponibilidad = useDisponibilidad(valida ? desde : '', tramo?.salida ?? '', r.id)
  const opciones = (valida && !disponibilidad.isPlaceholderData ? disponibilidad.data?.habitaciones : undefined)?.filter((h) => h.numero !== tramo?.habitacion) ?? []
  const elegida = opciones.find((h) => h.numero === habitacion && h.libre)
  // Quien entró antes de las 10 ya está adentro, aunque para el hotel su entrada sea «mañana».
  const ahora = r.estado === 'alojado' && desde === minimo

  function guardar(e: FormEvent) {
    e.preventDefault()
    if (!elegida || cambio.isPending) return
    cambio.mutate({ habitacion, desde }, {
      // Lo que pasó lo dice la respuesta: a las 10 cambia el día y un cambio previsto puede hacerse en el momento.
      onSuccess: (n) => {
        const paso = n.tramos.some((t) => t.habitacion === habitacion && t.ocupada && !t.liberada)
        avisar(paso ? `Listo, pasó a la ${habitacion}` : `Desde el ${corta(desde)} queda en la ${habitacion}`)
        alTerminar()
      },
      onError: (e) => { if (ventanas.actual?.minimizada()) avisar(`No se pudo cambiar. ${mensajeDe(e)}`) },
    })
  }

  return (
    <form className="mdl-form" onSubmit={guardar} noValidate aria-label="Cambiar de habitación">
      <div className="mdl-b">
        <h3>Cambiar de habitación</h3>
        <div className="mdl-g">
          <Campo etiqueta="Desde qué día">
            {(id) => <EntradaFecha id={id} min={minimo} max={maximo} valor={desde} alCambiar={(v) => { setDesde(v); cambio.reset() }} />}
          </Campo>
          <Campo etiqueta="Pasa a la habitación">
            {(id) => (
              <Selector
                id={id} valor={habitacion} vacio="Elegir habitación…" invalido={opciones.some((h) => h.numero === habitacion && !h.libre)}
                alCambiar={(n) => { setHabitacion(n); cambio.reset() }} opciones={opciones.map((h) => opcionHabitacion(h))}
              />
            )}
          </Campo>
        </div>
      </div>
      <div className="mdl-f">
        {cambio.isError ? (
          <div className="mdl-sum bad" role="alert"><b>No se pudo cambiar.</b> {cambio.error instanceof ErrorApi && cambio.error.choque ? textoChoque(cambio.error.choque) : mensajeDe(cambio.error)}</div>
        ) : !valida ? (
          <div className="mdl-sum bad" role="status"><b>Revisá el día.</b> Tiene que estar entre el {corta(minimo)} y el {corta(maximo)}.</div>
        ) : disponibilidad.isError ? (
          <div className="mdl-sum bad" role="alert"><b>No se pudo controlar la disponibilidad.</b> {mensajeDe(disponibilidad.error)}</div>
        ) : (
          <div className="mdl-sum info" role="status">
            {ahora
              ? <><b>Se muda ahora.</b> La {r.habitacion} pasa a limpieza y la nueva tiene que estar lista.</>
              : desde === tramo.entrada
                ? <><b>{r.tramos.length > 1 ? `Todo el tramo de la ${tramo.habitacion}` : 'Toda la estadía'} pasa a la nueva.</b> Del {corta(desde)} al {corta(tramo.salida)}.</>
                : <><b>Hasta el {corta(desde)} sigue en la {tramo.habitacion}.</b> Después queda en la nueva hasta el {corta(tramo.salida)}.</>}
          </div>
        )}
        <button type="button" className="btn" onClick={() => antesDe(alTerminar)}>Volver</button>
        <button className="cta" disabled={!elegida || cambio.isPending}>{cambio.isPending ? 'Cambiando…' : 'Cambiar habitación'}</button>
      </div>
    </form>
  )
}
