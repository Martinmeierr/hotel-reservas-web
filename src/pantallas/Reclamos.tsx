import { useState } from 'react'
import { mensajeDe } from '../api/cliente.ts'
import { useHabitaciones } from '../api/consultas.ts'
import { useEstadoReclamo, useReclamos } from '../api/operacion.ts'
import type { EstadoReclamos, Reclamo } from '../api/tiposOperacion.ts'
import { avisar } from '../componentes/avisos.ts'
import { EntradaFecha } from '../componentes/EntradaFecha.tsx'
import { BotonConfirmar, Campo, Circulo, Datos, Pastilla, Titulo } from '../componentes/Partes.tsx'
import { PastillaReclamo } from '../componentes/Reclamos.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { useDialogos } from '../dialogos/contexto.ts'
import { fechaUtil } from '../lib/fechas.ts'
import { cuando } from '../lib/momentos.ts'
import { irA } from '../lib/rutas.ts'
import { plural } from '../lib/texto.ts'

const ESTADOS: [EstadoReclamos, string][] = [['todos', 'Todos'], ['pendientes', 'Pendientes'], ['resueltos', 'Resueltos']]
const MAXIMO = 500

function detalle(r: Reclamo, fecha: string): string {
  if (r.resuelto_el) return [`Resuelto ${cuando(r.resuelto_el, fecha)}`, r.huesped && `pedido por ${r.huesped}`].filter(Boolean).join(' · ')
  return r.huesped ? `Pedido por ${r.huesped} · ${cuando(r.creado_el, fecha)}` : `Anotado ${cuando(r.creado_el, fecha)}`
}

function Fila({ r, fecha }: { r: Reclamo; fecha: string }) {
  const cambiar = useEstadoReclamo()
  const hacer = (accion: 'resolver' | 'reabrir') =>
    cambiar.mutate({ id: r.id, accion }, {
      onSuccess: () => avisar(accion === 'resolver' ? `Resuelto el reclamo de la ${r.habitacion}` : `Reabierto el reclamo de la ${r.habitacion}`),
      onError: (e) => avisar(mensajeDe(e)),
    })
  return (
    <li className={r.resuelto_el ? 'row reclamo resuelto' : 'row reclamo'}>
      <Circulo habitacion={r.habitacion} tono={r.resuelto_el ? 'muted' : r.urgente ? 'acc' : 'dirty'} />
      <span className="g"><b>{r.texto}</b><small>{detalle(r, fecha)}</small></span>
      <span className="acc">
        <PastillaReclamo r={r} />
        {r.resuelto_el
          ? <button key="reabrir" type="button" className="btn sm" disabled={cambiar.isPending} onClick={() => hacer('reabrir')}>Reabrir</button>
          : <BotonConfirmar key="resolver" className="btn sm" confirmar="Tocá de nuevo" disabled={cambiar.isPending} alConfirmar={() => hacer('resolver')}>Resolver</BotonConfirmar>}
      </span>
    </li>
  )
}

export function Reclamos({ params, fecha }: { params: URLSearchParams; fecha: string }) {
  const { abrir } = useDialogos()
  /** La habitación va en la dirección: las marcas de otras pantallas entran ya filtradas. */
  const habitacion = params.get('habitacion') ?? ''
  const [estado, setEstado] = useState<EstadoReclamos>('todos')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const filtro = { estado, habitacion, desde: fechaUtil(desde) ? desde : '', hasta: fechaUtil(hasta) ? hasta : '' }
  const alReves = !!filtro.desde && !!filtro.hasta && filtro.hasta < filtro.desde
  const consulta = useReclamos(filtro)
  const habitaciones = useHabitaciones().data?.habitaciones ?? []
  const pendientes = consulta.data?.pendientes
  const filtrado = !!(habitacion || filtro.desde || filtro.hasta)
  return (
    <>
      <Titulo titulo="Reclamos" botones={<button type="button" className="cta" onClick={() => abrir({ tipo: 'nuevoReclamo', habitacion })}>+ Nuevo reclamo</button>}>
        Lo que piden los huéspedes o lo que falta en una habitación.
      </Titulo>
      <div className="filtros">
        <Campo etiqueta="Estado">
          {(id) => <Selector id={id} valor={estado} alCambiar={(v) => setEstado(v as EstadoReclamos)} opciones={ESTADOS.map(([valor, texto]) => ({ valor, texto }))} />}
        </Campo>
        <Campo etiqueta="Habitación">
          {(id) => (
            <Selector
              id={id} valor={habitacion} alCambiar={(h) => irA(h ? `reclamos?habitacion=${encodeURIComponent(h)}` : 'reclamos')}
              opciones={[{ valor: '', texto: 'Todas' }, ...habitaciones.map((h) => ({ valor: h.numero, texto: h.numero }))]}
            />
          )}
        </Campo>
        <Campo etiqueta="Desde">{(id) => <EntradaFecha id={id} valor={desde} alCambiar={(v) => setDesde(v)} />}</Campo>
        <Campo etiqueta="Hasta">{(id) => <EntradaFecha id={id} valor={hasta} alCambiar={(v) => setHasta(v)} />}</Campo>
      </div>
      {alReves && <p className="hint saldo" role="alert">«Hasta» es anterior a «Desde».</p>}
      <Datos de={consulta}>
        {({ reclamos }) => (
          <section aria-label="Lista de reclamos">
            {pendientes !== undefined && <p>{pendientes ? <Pastilla tono="dirty">{plural(pendientes, 'pendiente')}</Pastilla> : <Pastilla tono="ok">Sin pendientes</Pastilla>}</p>}
            {reclamos.length
              ? <ul className={consulta.isPlaceholderData ? 'reclamos viejo' : 'reclamos'}>{reclamos.map((r) => <Fila key={r.id} r={r} fecha={fecha} />)}</ul>
              : <div className="empty">{filtrado || estado === 'resueltos' ? 'No hay reclamos con esos filtros.' : estado === 'pendientes' ? 'No hay reclamos pendientes.' : 'Todavía no se anotó ningún reclamo.'}</div>}
            {reclamos.length >= MAXIMO && <p className="hint">Se muestran los primeros {MAXIMO}. Filtrá por habitación o por fechas para ver el resto.</p>}
          </section>
        )}
      </Datos>
    </>
  )
}
