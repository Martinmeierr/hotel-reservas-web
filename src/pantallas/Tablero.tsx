import type { ReactNode } from 'react'
import { useTablero } from '../api/consultas.ts'
import type { HorarioEspecial, Reserva, Tablero as DatosTablero } from '../api/tipos.ts'
import { FranjaMedialunas } from '../componentes/FranjaMedialunas.tsx'
import { Circulo, Datos, Grupo, Pastilla, Titulo, variables } from '../componentes/Partes.tsx'
import { AvisoTablero } from '../componentes/Reclamos.tsx'
import { useDialogos } from '../dialogos/contexto.ts'
import { corta, larga } from '../lib/fechas.ts'
import { horarioDe, horaCorta, las, notaChoque, textoEspecial } from '../lib/horarios.ts'
import { pesos } from '../lib/plata.ts'
import { nombreCompleto } from '../lib/textos.ts'
import { plural } from '../lib/texto.ts'
import type { Tono } from '../lib/textos.ts'

function FilaReserva({ r, tono, nota }: { r: Reserva; tono: Tono; nota: string }) {
  const { abrir } = useDialogos()
  return (
    <button type="button" className="row" onClick={() => abrir({ tipo: 'detalle', id: r.id })}>
      <Circulo habitacion={r.habitacion} tono={tono} />
      <span className="g">
        <b>{nombreCompleto(r)}</b>
        <small>{[r.telefono, plural(r.noches, 'noche'), nota].filter(Boolean).join(' · ')}</small>
      </span>
      <span className="amt">
        <b className={r.saldo > 0 ? 'saldo' : ''}>{r.saldo > 0 ? pesos(r.saldo) : 'Pagado'}</b>
        <small>{r.saldo > 0 ? 'a cobrar' : 'sin saldo'}</small>
      </span>
    </button>
  )
}

function Ocupacion({ t }: { t: DatosTablero }) {
  const pct = (o: DatosTablero['ocupacion'][number]) => (o.disponibles > 0 ? Math.round((o.ocupadas / o.disponibles) * 100) : 0)
  const hoy = t.ocupacion.find((o) => o.fecha === t.hoy)
  const texto = `hoy ${hoy ? pct(hoy) : 0}%`
  const [primera, ultima] = [t.ocupacion[0], t.ocupacion.at(-1)]
  return (
    <>
      <div className="chart" role="img" aria-label={`Ocupación por noche, de una semana atrás a dos semanas adelante. ${texto}`}>
        {t.ocupacion.map((o) => (
          <i key={o.fecha} className={o.fecha === t.hoy ? 'hoy' : ''} style={{ height: `${Math.min(100, Math.max(4, pct(o)))}%` }} title={`${corta(o.fecha)}: ${o.ocupadas} de ${o.disponibles} ocupadas (${pct(o)}%)`} />
        ))}
      </div>
      <div className="chart-cap"><span>{primera && corta(primera.fecha)}</span><span>Ocupación por noche · {texto}</span><span>{ultima && corta(ultima.fecha)}</span></div>
    </>
  )
}

function Avisos({ t }: { t: DatosTablero }) {
  const { abrir } = useDialogos()
  const filas: ReactNode[] = [
    ...t.recambios.map((r) => (
      <a className="row" href="#/limpieza" key={`r${r.habitacion}`}>
        <Circulo habitacion={r.habitacion} tono="dirty" />
        <span className="g"><b>Recambio en el día</b><small>{r.salio ? 'Ya salió, falta limpiar' : `Todavía no salió ${r.sale}`}. Hoy entra {r.entra}</small></span>
        <span className="amt"><Pastilla tono="dirty">Urgente</Pastilla></span>
      </a>
    )),
    ...t.mudanzas.map((m) => (
      <button type="button" className="row" key={`m${m.reserva_id}`} onClick={() => abrir({ tipo: 'detalle', id: m.reserva_id })}>
        <Circulo habitacion={m.desde_habitacion} tono="dep" />
        <span className="g"><b>Cambio de habitación</b><small>{m.nombre} pasa hoy a la {m.a_habitacion}</small></span>
        <span className="amt"><Pastilla tono="dep">Se muda hoy</Pastilla></span>
      </button>
    )),
    ...t.sin_sena.map((r) => (
      <button type="button" className="row" key={`s${r.id}`} onClick={() => abrir({ tipo: 'detalle', id: r.id })}>
        <Circulo habitacion={r.habitacion} tono="block" />
        <span className="g"><b>Reserva sin seña</b><small>{nombreCompleto(r)} entra {r.entrada === t.hoy ? 'hoy' : `el ${corta(r.entrada)}`}</small></span>
        <span className="amt"><Pastilla tono="block">Sin seña</Pastilla></span>
      </button>
    )),
    ...(t.reclamos ?? []).map((r) => <AvisoTablero key={`q${r.id}`} r={r} />),
  ]
  return <Grupo titulo="Avisos" nota={filas.length}>{filas.length ? filas : <div className="empty">Nada pendiente.</div>}</Grupo>
}

const ESPECIAL = { salida_tardia: ['Salida tardía', 'dep'], entrada_temprana: ['Entrada temprana', 'acc'] } as const

function FilaHorario({ h, fecha }: { h: HorarioEspecial; fecha: string }) {
  const { abrir } = useDialogos()
  const ver = (id: number) => () => abrir({ tipo: 'detalle', id })
  if (h.tipo === 'choque') {
    return (
      <div className="row choque">
        <Circulo habitacion={h.habitacion} tono="dirty" />
        <span className="g">
          <span className="choque-quienes">
            <button type="button" className="enlace" onClick={ver(h.reserva_id)}>{h.nombre} sale {horaCorta(h.hora)}</button>
            {h.otra && <><span aria-hidden="true">·</span><button type="button" className="enlace" onClick={ver(h.otra.reserva_id)}>{h.otra.nombre} entra {horaCorta(h.otra.hora)}</button></>}
          </span>
          <small>{notaChoque(h, fecha)}</small>
        </span>
        <span className="amt"><Pastilla tono="dirty">Choque</Pastilla></span>
      </div>
    )
  }
  const [nombre, tono] = ESPECIAL[h.tipo]
  const { que, nota } = textoEspecial(h, fecha)
  return (
    <button type="button" className="row" onClick={ver(h.reserva_id)}>
      <Circulo habitacion={h.habitacion} tono={tono} />
      <span className="g"><b>{h.nombre} · <strong>{que}</strong></b><small>{nota}</small></span>
      <span className="amt"><Pastilla tono={tono}>{nombre}</Pastilla></span>
    </button>
  )
}

const notaEntrada = (r: Reserva) => (r.estado !== 'reservada' ? 'ya ingresó' : r.atrasada ? `atrasada, tenía que entrar el ${corta(r.entrada)}` : 'todavía no entró')
const notaSalida = (r: Reserva) => (r.estado !== 'alojado' ? 'ya salió' : r.atrasada ? `atrasada, tenía que salir el ${corta(r.salida)}` : 'todavía en la habitación')

function Entradas({ titulo, de }: { titulo: string; de: Reserva[] }) {
  const faltan = de.filter((r) => r.estado === 'reservada').length
  return (
    <Grupo titulo={titulo} nota={faltan ? `faltan entrar ${faltan} de ${de.length}` : de.length ? 'ya ingresaron todos' : ''}>
      {de.map((r) => <FilaReserva key={r.id} r={r} tono={r.estado === 'reservada' ? 'entra' : 'aloj'} nota={notaEntrada(r)} />)}
      {!de.length && <div className="empty">Hoy no entra nadie.</div>}
    </Grupo>
  )
}

/** `horas`: la API ya trabaja con los horarios. */
function Salidas({ titulo, de, horas }: { titulo: string; de: Reserva[]; horas: boolean }) {
  const faltan = de.filter((r) => r.estado === 'alojado').length
  const nota = (r: Reserva) => {
    const { salida, tardia } = horarioDe(r)
    return horas && tardia && r.estado === 'alojado' ? `${notaSalida(r)}, ${r.atrasada ? '' : 'sale '}a ${las(salida)}` : notaSalida(r)
  }
  return (
    <Grupo titulo={titulo} nota={faltan ? `faltan salir ${faltan} de ${de.length}` : de.length ? 'ya salieron todos' : ''}>
      {de.map((r) => <FilaReserva key={r.id} r={r} tono={r.estado === 'alojado' ? 'dep' : 'muted'} nota={nota(r)} />)}
      {!de.length && <div className="empty">Hoy no sale nadie.</div>}
    </Grupo>
  )
}

function Contenido({ t, fecha }: { t: DatosTablero; fecha: string }) {
  return (
    <>
      <FranjaMedialunas m={t.medialunas} fecha={fecha} />
      <Ocupacion t={t} />
      {!!t.horarios?.length && (
        <Grupo titulo="Horarios especiales de hoy" nota={t.horarios.length}>
          {t.horarios.map((h) => <FilaHorario key={`${h.tipo}${h.habitacion}${h.fecha}${h.reserva_id}`} h={h} fecha={fecha} />)}
        </Grupo>
      )}
      <Entradas titulo="Entradas de hoy" de={t.llegadas} />
      {!!t.proximas?.length && <Entradas titulo="Entran después de las 10" de={t.proximas} />}
      {!!t.proximas_salidas?.length && <Salidas titulo="Se van esta mañana" horas={t.horarios !== undefined} de={t.proximas_salidas} />}
      <Salidas titulo="Salidas de hoy" horas={t.horarios !== undefined} de={t.salidas} />
      <Avisos t={t} />
    </>
  )
}

export function Tablero({ fecha }: { fecha: string }) {
  const consulta = useTablero()
  return (
    <>
      <Titulo titulo="Tablero">{consulta.data ? `${larga(consulta.data.hoy)}.${consulta.data.hoy < fecha ? ' El día cambia a las 10:00.' : ''}` : 'Cómo viene el día'}</Titulo>
      <Datos de={consulta}>{(t) => <Contenido t={t} fecha={fecha} />}</Datos>
    </>
  )
}

const Avance = ({ que, a, b }: { que: string; a: number; b: number }) => (
  <div>
    <div>{que}<span>{a} de {b}</span></div>
    <i style={variables({ '--p': `${b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0}%` })} />
  </div>
)

export function ColumnaTablero() {
  const { data: t } = useTablero()
  if (!t) return null
  const n = t.recambios.length
  return (
    <aside className="rp" aria-label="Resumen del día">
      <h2>Cómo está el hotel hoy</h2>
      <div className="prog">
        <Avance que="Ocupadas ahora" a={t.avance.ocupadas} b={t.avance.habitaciones} />
        <Avance que="Entradas hechas" a={t.avance.llegadas_hechas} b={t.avance.llegadas} />
        <Avance que="Salidas hechas" a={t.avance.salidas_hechas} b={t.avance.salidas} />
        <Avance que="Limpieza hecha" a={t.avance.limpieza_hecha} b={t.avance.limpieza} />
        <Avance que="Libres esta noche" a={t.avance.libres_esta_noche} b={t.avance.habitaciones} />
      </div>
      <div className="tip">
        <b>{n ? `${plural(n, 'recambio')} en el día` : 'Sin recambios pendientes'}</b>
        <p>Habitaciones que se liberan y se vuelven a ocupar hoy. Van primero en la lista de limpieza.</p>
        <a className="cta" href="#/limpieza">Ver limpieza</a>
      </div>
    </aside>
  )
}
