import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTablero } from '../api/consultas.ts'
import type { HorarioEspecial, Reserva, Tablero as DatosTablero } from '../api/tipos.ts'
import { FranjaMedialunas } from '../componentes/FranjaMedialunas.tsx'
import { Circulo, Datos, Pastilla, Titulo, variables } from '../componentes/Partes.tsx'
import { AvisoTablero } from '../componentes/Reclamos.tsx'
import { useDialogos } from '../dialogos/contexto.ts'
import { corta, larga, mayuscula } from '../lib/fechas.ts'
import { horarioDe, horaCorta, las, notaChoque, textoEspecial } from '../lib/horarios.ts'
import { enElHotel, hora } from '../lib/momentos.ts'
import { pesos } from '../lib/plata.ts'
import { elegirPestana, PESTANAS, usePestana, type Pestana } from '../lib/preferencias.ts'
import { nombreCompleto } from '../lib/textos.ts'
import { plural } from '../lib/texto.ts'
import type { Tono } from '../lib/textos.ts'

type Etiqueta = [texto: string, tono: Tono]

function FilaReserva({ r, tono, nota, etiquetas }: { r: Reserva; tono: Tono; nota: string; etiquetas: Etiqueta[] }) {
  const { abrir } = useDialogos()
  return (
    <button type="button" className="row" onClick={() => abrir({ tipo: 'detalle', id: r.id })}>
      <Circulo habitacion={r.habitacion} tono={tono} />
      <span className="g"><b>{nombreCompleto(r)}</b><small>{nota}</small></span>
      <span className="amt">{etiquetas.map(([texto, t]) => <Pastilla key={texto} tono={t}>{texto}</Pastilla>)}</span>
    </button>
  )
}

function Ocupacion({ t }: { t: DatosTablero }) {
  const pct = (o: DatosTablero['ocupacion'][number]) => (o.disponibles > 0 ? Math.round((o.ocupadas / o.disponibles) * 100) : 0)
  const hoy = t.ocupacion.find((o) => o.fecha === t.hoy)
  const texto = `esta noche ${hoy ? pct(hoy) : 0}%`
  return (
    <>
      <div className="chart" role="img" aria-label={`Ocupación por noche, de una semana atrás a dos semanas adelante. ${texto}`}>
        {t.ocupacion.map((o) => (
          <i key={o.fecha} className={o.fecha === t.hoy ? 'hoy' : ''} style={{ height: `${Math.min(100, Math.max(4, pct(o)))}%` }} title={`${corta(o.fecha)}: ${o.ocupadas} de ${o.disponibles} ocupadas (${pct(o)}%)`} />
        ))}
      </div>
      <p className="chart-cap">Ocupación por noche · {texto}</p>
    </>
  )
}

/** Los choques primero; después lo atrasado y lo demás. */
function useAvisos(t: DatosTablero, fecha: string): ReactNode[] {
  const { abrir } = useDialogos()
  const horarios = (choque: boolean) => (t.horarios ?? []).filter((h) => (h.tipo === 'choque') === choque)
    .map((h) => <FilaHorario key={`${h.tipo}${h.habitacion}${h.fecha}${h.reserva_id}`} h={h} fecha={fecha} />)
  return [
    ...horarios(true),
    ...[...t.llegadas.filter((r) => r.estado === 'reservada'), ...t.salidas.filter((r) => r.estado === 'alojado')].filter((r) => r.atrasada).map((r) => (
      <button type="button" className="row" key={`a${r.id}`} onClick={() => abrir({ tipo: 'detalle', id: r.id })}>
        <Circulo habitacion={r.habitacion} tono="dirty" />
        <span className="g"><b>{r.estado === 'alojado' ? 'Salida atrasada' : 'Entrada atrasada'}</b><small>{nombreCompleto(r)} {atrasadaDesde(r)}</small></span>
        <span className="amt"><Pastilla tono="dirty">Atrasada</Pastilla></span>
      </button>
    )),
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
    ...horarios(false),
  ]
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

/** «tenía que entrar el lun 5/1» */
const atrasadaDesde = (r: Reserva) => (r.estado === 'alojado' ? `tenía que salir el ${corta(r.salida)}` : `tenía que entrar el ${corta(r.entrada)}`)
const juntar = (...partes: (string | false | null)[]) => mayuscula(partes.filter(Boolean).join(' · '))
const personas = (r: Reserva) => r.pax !== null && plural(r.pax, 'persona')
const deuda = (r: Reserva, que = 'Saldo'): Etiqueta[] => (r.saldo > 0 ? [[`${que} ${pesos(r.saldo)}`, 'dirty']] : [])

function FaltaEntrar({ r }: { r: Reserva }) {
  const { entrada, temprana } = horarioDe(r)
  return (
    <FilaReserva
      r={r} tono="entra" nota={juntar(personas(r), plural(r.noches, 'noche'), r.atrasada ? atrasadaDesde(r) : `entra a ${las(entrada)}`)}
      etiquetas={[...(r.atrasada ? [['Atrasada', 'dirty'] as Etiqueta] : temprana ? [['Entrada temprana', 'acc'] as Etiqueta] : []), ...deuda(r, 'A cobrar')]}
    />
  )
}
function FaltaSalir({ r }: { r: Reserva }) {
  const { salida, tardia } = horarioDe(r)
  return (
    <FilaReserva
      r={r} tono="dep" nota={juntar(personas(r), r.atrasada ? atrasadaDesde(r) : `sale a ${las(salida)}`)}
      etiquetas={[...(r.atrasada ? [['Atrasada', 'dirty'] as Etiqueta] : tardia ? [['Salida tardía', 'dep'] as Etiqueta] : []), ...deuda(r)]}
    />
  )
}
/** «ingresó a las 7:20»; sin la hora, si la API no la sabe. */
const alas = (que: string, iso: string | null | undefined) => {
  const h = hora(iso)
  return h ? `${que} a ${las(h)}` : que
}
const YaIngreso = ({ r }: { r: Reserva }) => (
  <FilaReserva r={r} tono={r.estado === 'alojado' ? 'aloj' : 'muted'} nota={alas('Ingresó', r.ingreso_el)} etiquetas={[r.estado === 'alojado' ? ['Alojado', 'aloj'] : ['Ya salió', 'muted'], ...deuda(r)]} />
)
const YaSalio = ({ r }: { r: Reserva }) => <FilaReserva r={r} tono="muted" nota={alas('Salió', r.salio_el)} etiquetas={deuda(r)} />

function Alojado({ r, hoy }: { r: Reserva; hoy: string }) {
  const entroHoy = r.ingreso_el ? enElHotel(r.ingreso_el)?.dia === hoy : r.entrada === hoy
  const etiqueta: Etiqueta = r.atrasada ? ['Atrasada', 'dirty'] : r.salida === hoy ? ['Sale hoy', 'dep'] : entroHoy ? ['Entró hoy', 'acc'] : ['Sigue', 'muted']
  const nota = r.atrasada ? mayuscula(atrasadaDesde(r)) : r.salida === hoy ? `Sale hoy a ${las(horarioDe(r).salida)}` : `Se queda hasta el ${corta(r.salida)}`
  return <FilaReserva r={r} tono="aloj" nota={nota} etiquetas={[etiqueta]} />
}

/** Lo ya hecho, plegado debajo de lo pendiente; sin pendientes, abierto. */
function Hechos({ titulo, abierto, children }: { titulo: string; abierto: boolean; children: ReactNode[] }) {
  const [abrio, setAbrio] = useState(abierto)
  const [antes, setAntes] = useState(abierto)
  // Se abre solo al hacerse lo último; si después aparece algo pendiente, no se le cierra a quien lo está leyendo.
  if (antes !== abierto) {
    setAntes(abierto)
    if (abierto) setAbrio(true)
  }
  if (!children.length) return null
  return (
    <details className="hechos" open={abrio} onToggle={(e) => setAbrio(e.currentTarget.open)}>
      <summary>{titulo} · {children.length}</summary>
      {children}
    </details>
  )
}

interface Vista { nombre: string; titulo: string; definicion: string; cuantos: number; contenido: ReactNode }

function Contenido({ t, fecha }: { t: DatosTablero; fecha: string }) {
  const id = useId()
  const elegida = usePestana()
  const lista = useRef<HTMLDivElement>(null)
  const avisos = useAvisos(t, fecha)
  const [faltanEntrar, entraron] = separar(t.llegadas, 'reservada')
  const [faltanSalir, salieron] = separar(t.salidas, 'alojado')
  const vistas: Record<Pestana, Vista> = {
    entrar: {
      nombre: 'Faltan entrar', titulo: 'Faltan entrar hoy', definicion: 'Reservas con entrada hoy que todavía no hicieron el check-in.', cuantos: faltanEntrar.length,
      contenido: (
        <>
          {faltanEntrar.map((r) => <FaltaEntrar key={r.id} r={r} />)}
          {!faltanEntrar.length && <div className="empty">{entraron.length ? 'Ya ingresaron todos.' : 'Hoy no entra nadie.'}</div>}
          <Hechos titulo="Ya ingresaron hoy" abierto={!faltanEntrar.length}>{entraron.map((r) => <YaIngreso key={r.id} r={r} />)}</Hechos>
        </>
      ),
    },
    salir: {
      nombre: 'Faltan salir', titulo: 'Faltan salir hoy', definicion: 'Huéspedes con salida hoy que siguen en la habitación.', cuantos: faltanSalir.length,
      contenido: (
        <>
          {faltanSalir.map((r) => <FaltaSalir key={r.id} r={r} />)}
          {!faltanSalir.length && <div className="empty">{salieron.length ? 'Ya salieron todos.' : 'Hoy no sale nadie.'}</div>}
          <Hechos titulo="Ya salieron hoy" abierto={!faltanSalir.length}>{salieron.map((r) => <YaSalio key={r.id} r={r} />)}</Hechos>
        </>
      ),
    },
    alojados: {
      nombre: 'Alojados ahora', titulo: 'Alojados ahora', definicion: 'Todas las habitaciones con un huésped adentro en este momento.', cuantos: t.alojados.length,
      contenido: t.alojados.length ? t.alojados.map((r) => <Alojado key={r.habitacion} r={r} hoy={t.hoy} />) : <div className="empty">No hay nadie alojado.</div>,
    },
    avisos: {
      nombre: 'Avisos', titulo: 'Avisos', definicion: 'Lo que necesita que alguien haga algo hoy.', cuantos: avisos.length,
      contenido: avisos.length ? avisos : <div className="empty">Nada pendiente.</div>,
    },
  }
  function mover(e: KeyboardEvent) {
    const i = PESTANAS.indexOf(elegida)
    const a = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: PESTANAS.length - 1 }[e.key]
    if (a === undefined) return
    e.preventDefault()
    const n = (a + PESTANAS.length) % PESTANAS.length
    elegirPestana(PESTANAS[n] ?? 'entrar')
    lista.current?.querySelectorAll<HTMLElement>('[role=tab]')[n]?.focus()
  }
  const v = vistas[elegida]
  return (
    <>
      <FranjaMedialunas m={t.medialunas} fecha={fecha} />
      <div ref={lista} className="pestanas" role="tablist" aria-label="Qué mirar" onKeyDown={mover}>
        {PESTANAS.map((p) => (
          <button
            key={p} type="button" role="tab" id={`${id}${p}`} aria-selected={p === elegida} aria-controls={`${id}panel`} tabIndex={p === elegida ? 0 : -1}
            aria-label={`${vistas[p].nombre}: ${vistas[p].cuantos}`} onClick={() => elegirPestana(p)}
          >
            <b>{vistas[p].cuantos}</b>{vistas[p].nombre}
          </button>
        ))}
      </div>
      <section key={elegida} className="grp" role="tabpanel" id={`${id}panel`} aria-labelledby={`${id}titulo`}>
        <h2 id={`${id}titulo`}>{v.titulo}</h2>
        <p className="definicion">{v.definicion}</p>
        {v.contenido}
      </section>
    </>
  )
}
/** Lo pendiente, con lo atrasado primero, y lo hecho. */
const separar = (de: Reserva[], pendiente: Reserva['estado']) => [de.filter((r) => r.estado === pendiente).sort((a, b) => Number(b.atrasada) - Number(a.atrasada)), de.filter((r) => r.estado !== pendiente)] as const

export function Tablero({ fecha }: { fecha: string }) {
  const consulta = useTablero()
  return (
    <>
      <Titulo titulo="Tablero">{consulta.data ? `Hoy es ${larga(consulta.data.hoy).toLowerCase().replace(',', '')}.` : 'Cómo viene el día'}</Titulo>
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
      <h2>Cómo viene el día</h2>
      <div className="prog">
        <Avance que="Habitaciones ocupadas" a={t.avance.ocupadas} b={t.avance.habitaciones} />
        <Avance que="Check-in hechos hoy" a={t.avance.llegadas_hechas} b={t.avance.llegadas} />
        <Avance que="Check-out hechos hoy" a={t.avance.salidas_hechas} b={t.avance.salidas} />
        <Avance que="Limpiezas hechas hoy" a={t.avance.limpieza_hecha} b={t.avance.limpieza} />
        <Avance que="Libres esta noche" a={t.avance.libres_esta_noche} b={t.avance.habitaciones} />
      </div>
      <Ocupacion t={t} />
      <div className="tip">
        <b>{n ? `${plural(n, 'recambio')} en el día` : 'Sin recambios pendientes'}</b>
        <p>Habitaciones que se liberan y se vuelven a ocupar hoy. Van primero en la lista de limpieza.</p>
        <a className="cta" href="#/limpieza">Ver limpieza</a>
      </div>
    </aside>
  )
}
