import { mensajeDe } from '../api/cliente.ts'
import { useBloqueos, useEdicionHabitacion, useHabitaciones, useQuitarBloqueo, useTablero } from '../api/consultas.ts'
import type { Bloqueo, Habitacion } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { BotonConfirmar, Circulo, Datos, Grupo, Pastilla, Titulo } from '../componentes/Partes.tsx'
import { MarcaReclamos } from '../componentes/Reclamos.tsx'
import { useDialogos } from '../dialogos/contexto.ts'
import { corta } from '../lib/fechas.ts'
import { pesos } from '../lib/plata.ts'
import { plural } from '../lib/texto.ts'
import { ESTADOS_HAB } from '../lib/textos.ts'

function Tarjeta({ h }: { h: Habitacion }) {
  const { abrir } = useDialogos()
  const editar = useEdicionHabitacion()
  const reclamos = useTablero().data?.reclamos
  const [texto, tono] = ESTADOS_HAB[h.estado]
  const alternar = () =>
    editar.mutate({ numero: h.numero, activa: !h.activa }, {
      onSuccess: () => avisar(h.activa ? `La ${h.numero} quedó fuera de servicio` : `La ${h.numero} volvió a estar disponible`),
      onError: (e) => avisar(mensajeDe(e)),
    })
  return (
    <article className={h.activa ? 'hc' : 'hc off'} aria-label={`Habitación ${h.numero}`}>
      <b>{h.numero}</b>
      <span className="t">{h.tipo}{h.capacidad !== null && ` · ${plural(h.capacidad, 'persona')}`}</span>
      {h.tarifa_base !== null && <span className="t">{pesos(h.tarifa_base)} por noche</span>}
      <div><Pastilla tono={tono}>{h.estado === 'bloqueada' && h.detalle ? `${texto}: ${h.detalle}` : texto}</Pastilla></div>
      <MarcaReclamos habitacion={h.numero} de={reclamos} />
      <div className="botones">
        <button type="button" className="btn sm" aria-label={`Editar la ${h.numero}`} onClick={() => abrir({ tipo: 'habitacion', habitacion: h })}>Editar</button>
        <button type="button" className="btn sm" disabled={editar.isPending} onClick={alternar}>{h.activa ? 'Sacar de servicio' : 'Volver a habilitar'}</button>
      </div>
    </article>
  )
}

function FilaBloqueo({ b }: { b: Bloqueo }) {
  const quitar = useQuitarBloqueo()
  return (
    <div className="row">
      <Circulo habitacion={b.habitacion} tono="block" />
      <span className="g"><b>{b.motivo}</b><small>{corta(b.desde)} a {corta(b.hasta)}</small></span>
      <BotonConfirmar
        className="btn sm warn"
        disabled={quitar.isPending}
        alConfirmar={() => quitar.mutate(b.id, { onSuccess: () => avisar(`La ${b.habitacion} quedó libre en esas fechas`), onError: (e) => avisar(mensajeDe(e)) })}
      >
        Quitar bloqueo
      </BotonConfirmar>
    </div>
  )
}

export function Habitaciones() {
  const { abrir } = useDialogos()
  const habitaciones = useHabitaciones()
  const bloqueos = useBloqueos()
  return (
    <>
      <Titulo titulo="Habitaciones" botones={<><button type="button" className="btn" onClick={() => abrir({ tipo: 'tipos' })}>Tipos de habitación</button><button type="button" className="btn" onClick={() => abrir({ tipo: 'bloqueo' })}>Bloquear por fechas</button></>}>
        El listado base y cómo está cada una hoy. Una habitación fuera de servicio no se puede reservar.
      </Titulo>
      <Datos de={habitaciones}>{(d) => <div className="hgrid">{d.habitaciones.map((h) => <Tarjeta key={h.numero} h={h} />)}</div>}</Datos>
      <Grupo titulo="Bloqueos por fechas" nota={bloqueos.data?.bloqueos.length}>
        <Datos de={bloqueos}>
          {(d) => (d.bloqueos.length ? d.bloqueos.map((b) => <FilaBloqueo key={b.id} b={b} />) : <div className="empty">No hay habitaciones bloqueadas. Sirve para una pintura o un arreglo.</div>)}
        </Datos>
      </Grupo>
    </>
  )
}
