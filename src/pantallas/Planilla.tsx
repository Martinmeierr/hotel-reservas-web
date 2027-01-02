import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { usePlanilla } from '../api/consultas.ts'
import type { Barra, Planilla as DatosPlanilla } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoFecha } from '../componentes/CampoFecha.tsx'
import { Icono } from '../componentes/Iconos.tsx'
import { Datos, Titulo, variables } from '../componentes/Partes.tsx'
import { ventanas } from '../componentes/ventana.ts'
import { useDialogos } from '../dialogos/contexto.ts'
import { corta, diaSemana, diasEntre, letraDia, numerica, sumarDias } from '../lib/fechas.ts'
import { feriadosEntre, sinPuentes } from '../lib/feriados.ts'
import { horaCorta } from '../lib/horarios.ts'
import { anchoDia, atajos, cambiarDesde, cambiarHasta, colaBarra, columnaDe, correr, describirRango, DIA_MIN, entraEn, hojasDeImpresion, largo, leerRango, mesesDe, posicionBarra, type Rango } from '../lib/planilla.ts'
import { irA, leerRuta } from '../lib/rutas.ts'
import { plural } from '../lib/texto.ts'
import { tituloBarra } from '../lib/textos.ts'

/** Sin lugar queda sólo la hora: «sale» está en el título. */
const Hora = ({ que, hora }: { que: string; hora: string }) => <span className="bar-hora"><span>{que} </span>{horaCorta(hora)}</span>

function BarraEstadia({ b, todas, hoy, desde, dias }: { b: Barra; todas: Barra[]; hoy: string; desde: string; dias: number }) {
  const { abrir } = useDialogos()
  const p = posicionBarra(desde, dias, b.entrada, b.salida)
  if (!p) return null
  const id = b.reserva_id
  const entraHoy = entraEn(hoy, b, todas)
  const titulo = tituloBarra(b, entraHoy)
  const cola = colaBarra(desde, dias, b, todas)
  // La hora va sólo en la punta que se ve.
  const [entra, sale] = [p.cortaAntes ? null : b.entra, p.cortaDespues ? null : b.sale]
  const color = `bar e-${b.estado}${entraHoy ? ' entra' : ''}`
  return (
    <>
      <button
        type="button"
        className={`${color}${p.cortaAntes ? ' cl' : ''}${p.cortaDespues ? ' cr' : ''}${entra || sale ? ' con-hora' : ''}${entra && sale ? ' dos' : ''}${cola ? ' sigue' : ''}`}
        style={variables({ '--a': p.izquierda, '--n': p.ancho })}
        title={titulo}
        aria-label={titulo}
        onClick={() => abrir(id === null ? { tipo: 'verBloqueo', barra: b } : { tipo: 'detalle', id })}
      >
        {entra || sale ? <span className="bar-dentro">{entra && <Hora que="entra" hora={entra} />}<span className="bar-nombre">{b.nombre}</span>{sale && <Hora que="sale" hora={sale} />}</span> : b.nombre}
      </button>
      {/* Sólo dibujo: esa noche está libre, y tocar ahí carga una reserva como en cualquier casillero. */}
      {cola && <i className={`${color} cola`} aria-hidden="true" style={variables({ '--a': cola.izquierda, '--n': cola.ancho })} />}
    </>
  )
}

/** Más que el temblor de la mano entre apretar y soltar. */
const movido = (antes: string, despues: string) => {
  const b = despues.split(',').map(Number)
  return antes.split(',').some((v, i) => Math.abs(Number(v) - (b[i] ?? 0)) > 5)
}

/** Los `dias` seguidos desde `desde`. La de la pantalla los lleva todos, de `ancho` px; impresa, una por hoja. */
function Grilla({ p, desde, dias, ancho }: { p: DatosPlanilla; desde: string; dias: number; ancho?: number }) {
  const { abrir } = useDialogos()
  /** Dónde estaba el puntero, y la fila, al apretar el botón. */
  const apretado = useRef('')
  const donde = (e: { clientX: number; clientY: number; currentTarget: Element }) => {
    const r = e.currentTarget.getBoundingClientRect()
    return [e.clientX, e.clientY, r.left, r.top].map(Math.round).join()
  }
  const meses = mesesDe(desde, dias)
  const cortes = meses.slice(1).map((m) => m.inicio)
  const columnas = Array.from({ length: dias }, (_, i) => sumarDias(desde, i))
  const feriados = new Map(feriadosEntre(desde, sumarDias(desde, dias - 1)).map((f) => [f.fecha, f.nombre]))
  const clase = (d: string, i: number, base: string) => [base, d === p.hoy && 'hoy', feriados.has(d) && 'fer', cortes.includes(i) && 'corte'].filter(Boolean).join(' ')
  return (
    <div className="pl" style={variables({ '--dias': dias, ...(ancho && { '--w-pantalla': `${ancho}px` }) })}>
      <div className="pl-head">
        <div className="pl-lab">Hab.</div>
        <div>
          <div className="pl-meses">
            {meses.map((m, i) => <div key={m.mes} className={i ? 'm corte' : 'm'} style={variables({ '--n': m.dias })}>{m.nombre && <span>{m.nombre}</span>}</div>)}
          </div>
          <div className="pl-dias">
            {columnas.map((d, i) => <div key={d} className={clase(d, i, 'c')} title={feriados.get(d)}>{Number(d.slice(8))}<small>{letraDia(d)}</small></div>)}
          </div>
        </div>
      </div>
      <div className="pl-cols" aria-hidden="true">
        {columnas.map((d, i) => {
          const tipo = d === p.hoy ? 'hoy' : feriados.has(d) ? 'fer' : diaSemana(d) % 6 === 0 && 'we'
          return tipo && <i key={d} className={tipo} style={variables({ '--i': i })} />
        })}
        {cortes.map((i) => <i key={i} className="mb" style={variables({ '--i': i })} />)}
      </div>
      {p.habitaciones.map((h) => (
        <div key={h.numero} className={h.activa ? 'pl-row' : 'pl-row fuera'} data-habitacion={h.numero}>
          <div className="pl-lab" title={h.activa ? h.tipo : `${h.tipo}, fuera de servicio`}>{h.numero}</div>
          {/* Atajo con el mouse: con teclado se llega por «Nueva reserva». */}
          <div
            className="pl-track"
            onPointerDown={(e) => { apretado.current = donde(e) }}
            onClick={(e) => {
              if (e.target !== e.currentTarget) return
              // El final de un arrastre o de un desplazamiento no es un clic en un casillero.
              if (apretado.current && movido(apretado.current, donde(e))) return
              if (!h.activa) {
                avisar(`La ${h.numero} está fuera de servicio`)
                return
              }
              const x = e.clientX - e.currentTarget.getBoundingClientRect().left
              abrir({ tipo: 'alta', habitacion: h.numero, entrada: sumarDias(desde, columnaDe(x, ancho ?? DIA_MIN, dias)) })
            }}
          >
            {p.barras.filter((b) => b.habitacion === h.numero).map((b) => <BarraEstadia key={b.tramo_id} b={b} todas={p.barras} hoy={p.hoy} desde={desde} dias={dias} />)}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Verdadero sólo mientras se arma la impresión, también con Ctrl+P: así la grilla en hojas no existe el resto del tiempo. */
function useImprimiendo(): boolean {
  const [imprimiendo, setImprimiendo] = useState(false)
  useEffect(() => {
    // El navegador toma la página apenas vuelve del evento: no puede esperar al próximo dibujo.
    const poner = (v: boolean) => flushSync(() => setImprimiendo(v))
    const [antes, despues] = [() => poner(true), () => poner(false)]
    const medio = typeof matchMedia === 'function' ? matchMedia('print') : null
    const cambio = (e: MediaQueryListEvent) => poner(e.matches)
    addEventListener('beforeprint', antes)
    addEventListener('afterprint', despues)
    medio?.addEventListener('change', cambio)
    return () => {
      removeEventListener('beforeprint', antes)
      removeEventListener('afterprint', despues)
      medio?.removeEventListener('change', cambio)
    }
  }, [])
  return imprimiendo
}

const Leyenda = () => (
  <div className="legend">
    {(['Reservada', 'Entradas', 'Alojado', 'Finalizada', 'Bloqueo', 'Feriado'] as const).map((t) => <span key={t}><i className={`l-${t.toLowerCase()}`} />{t}</span>)}
  </div>
)

/** El color solo no alcanza: acá dice qué se festeja. */
function Feriados({ desde, hasta }: { desde: string; hasta: string }) {
  const lista = feriadosEntre(desde, hasta)
  const faltan = sinPuentes(desde, hasta)
  return (
    <p className="hint feriados">
      <b>Feriados:</b> {lista.length ? lista.map((f) => `${corta(f.fecha)} ${f.nombre}`).join(' · ') : 'ninguno en estos días'}.
      {faltan.length > 0 && <span className="no-imprimir"> Faltan los días puente de {faltan.join(' y ')}: el Gobierno todavía no los publicó.</span>}
    </p>
  )
}

/** Ancho útil de la hoja menos la columna de habitaciones y los bordes, en milímetros. */
const UTIL = 269
const ANCHO_MAX = 12

function Impresa({ p }: { p: DatosPlanilla }) {
  const hojas = hojasDeImpresion(p)
  const ancho = Math.min(ANCHO_MAX, Math.floor((UTIL * 100) / Math.max(...hojas.map((h) => h.dias))) / 100)
  return hojas.map((h, i) => (
    <div key={h.desde} className="pl-hoja" style={variables({ '--w-hoja': `${ancho}mm` })}>
      <div className="pl-titulo">
        <b>Planilla del {numerica(p.desde)} al {numerica(p.hasta)}</b>
        {hojas.length > 1 && <span>Hoja {i + 1} de {hojas.length}</span>}
        <Leyenda />
      </div>
      <Grilla p={p} desde={h.desde} dias={h.dias} />
      <Feriados desde={h.desde} hasta={sumarDias(h.desde, h.dias - 1)} />
    </div>
  ))
}

/**
 * El ancho de los días y el desplazamiento de la grilla. Al expandir, al salir y al cambiar de tamaño quedan a la vista
 * el mismo primer día y la misma primera habitación.
 */
function useGrilla(completa: boolean, p: DatosPlanilla | undefined) {
  const marco = useRef<HTMLDivElement>(null)
  const [ancho, setAncho] = useState(DIA_MIN)
  /** Sube cuando la grilla cambia de tamaño. */
  const [medida, setMedida] = useState(0)
  /** El último rango dibujado: con uno nuevo se va al principio; con un refresco, nada se mueve. */
  const visto = useRef('')
  /** Lo que se está mirando: el primer día, con su fracción, y los px hacia abajo. */
  const mirado = useRef({ dia: 0, alto: 0 })
  /** Cómo quedó la grilla la última vez. Con el mismo tamaño, lo que difiera lo desplazó la persona. */
  const puesto = useRef({ x: 0, y: 0, w: 0, h: 0, dia: 0, completa: false })

  function anotar() {
    const [m, q] = [marco.current, puesto.current]
    // Con otro tamaño, el navegador pudo haber recortado el desplazamiento: no es algo que se haya elegido.
    if (!m || m.clientWidth !== q.w || m.clientHeight !== q.h) return
    if (m.scrollLeft !== q.x) mirado.current.dia = (q.x = m.scrollLeft) / q.dia
    if (m.scrollTop !== q.y) mirado.current.alto = q.y = m.scrollTop
  }

  // Antes de dibujar, para que no parpadee.
  useLayoutEffect(() => {
    const m = marco.current
    // Sin ancho está escondida (se está imprimiendo): no hay nada que medir.
    if (!p || !m || (visto.current && !m.clientWidth)) return
    // Un píxel menos: con zoom el ancho real tiene decimales y `clientWidth` los redondea.
    const debe = completa ? anchoDia(m.clientWidth - 1, largo(p)) : DIA_MIN
    if (debe !== ancho) return setAncho(debe)
    const q = puesto.current
    const clave = `${p.desde}/${p.hasta}`
    const nuevo = visto.current !== clave
    if (!nuevo && m.clientWidth === q.w && m.clientHeight === q.h && ancho === q.dia && completa === q.completa) return
    // Se empieza por el principio. Sólo al abrir, si hoy no entra (en el celular), se corre hasta un par de días antes.
    if (nuevo) {
      const hasta = diasEntre(p.desde, p.hoy)
      const columna = m.scrollWidth - largo(p) * ancho
      const entra = columna + (hasta + 1) * ancho <= m.clientWidth
      mirado.current.dia = visto.current || p.hoy > p.hasta || entra ? 0 : Math.max(0, hasta - 2)
    }
    visto.current = clave
    m.scrollLeft = mirado.current.dia * ancho
    if (nuevo) mirado.current.alto = m.scrollTop
    else m.scrollTop = mirado.current.alto
    puesto.current = { x: m.scrollLeft, y: m.scrollTop, w: m.clientWidth, h: m.clientHeight, dia: ancho, completa }
  }, [p, completa, ancho, medida])

  const hay = Boolean(p)
  useLayoutEffect(() => {
    const m = marco.current
    if (!m || typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(() => flushSync(() => setMedida((n) => n + 1)))
    observador.observe(m)
    return () => {
      observador.disconnect()
      // Si la grilla se vuelve a montar, hay que ubicarla de nuevo.
      puesto.current.w = -1
    }
  }, [hay])

  return { marco, ancho, anotar }
}

/** Escape sale de la pantalla completa, salvo que le toque a una ventana. */
function useEscape(completa: boolean, salir: () => void) {
  const ultimo = useRef(salir)
  useLayoutEffect(() => {
    ultimo.current = salir
  })
  useEffect(() => {
    if (!completa) return
    const sirve = (e: KeyboardEvent) => e.key === 'Escape' && !e.repeat && !e.defaultPrevented && !e.isComposing
      // Las centradas (y la pregunta de descartar) se cierran solas con esta tecla.
      && !document.querySelector('dialog.centrada[open]')
    // Minimizada no se toca, ni con el foco en su barra: hay que ganarle de mano.
    const antes = (e: KeyboardEvent) => {
      if (!sirve(e) || !ventanas.actual?.minimizada()) return
      e.preventDefault()
      e.stopPropagation()
      ultimo.current()
    }
    const despues = (e: KeyboardEvent) => {
      if (!sirve(e)) return
      e.preventDefault()
      // Corrida y con el foco en la página: la tecla es para ella.
      if (ventanas.actual) ventanas.actual.cerrar()
      else ultimo.current()
    }
    addEventListener('keydown', antes, true)
    addEventListener('keydown', despues)
    return () => {
      removeEventListener('keydown', antes, true)
      removeEventListener('keydown', despues)
    }
  }, [completa])
}

export function Planilla({ params, hoy }: { params: URLSearchParams; hoy: string }) {
  const rango = leerRango(params, hoy)
  const consulta = usePlanilla(rango.desde, rango.hasta)
  const imprimiendo = useImprimiendo()
  const { abrir } = useDialogos()
  /** No se recuerda: al volver a la planilla se abre en la vista normal. */
  const [completa, setCompleta] = useState(false)
  const { marco, ancho, anotar } = useGrilla(completa, consulta.data)
  /** Dónde estaba la página, que en pantalla completa no se desplaza. */
  const pagina = useRef<number | null>(null)
  const boton = useRef<HTMLButtonElement>(null)

  function alternar() {
    anotar()
    if (!completa) pagina.current = window.scrollY
    setCompleta(!completa)
  }
  useEscape(completa, alternar)
  useLayoutEffect(() => {
    if (completa || pagina.current === null) return
    window.scrollTo(0, pagina.current)
    // Estaba en «+ Nueva reserva», que en la vista normal no existe.
    if (document.activeElement === document.body) boton.current?.focus({ preventScroll: true })
  }, [completa])

  /** El de la dirección en este momento: al tocar un botón, el campo que se deja pudo haberlo cambiado recién. */
  const actual = () => leerRango(leerRuta(location.hash).params, hoy)
  function ir(r: Rango) {
    const antes = actual()
    irA(`planilla?desde=${r.desde}&hasta=${r.hasta}`)
    if (r.desde === antes.desde && r.hasta === antes.hasta) marco.current?.scrollTo({ left: 0 })
  }
  function cambiar({ rango: r, aviso }: ReturnType<typeof cambiarDesde>) {
    ir(r)
    if (aviso) avisar(aviso)
  }
  const puede = (dias: number) => correr(rango, dias).desde !== rango.desde

  return (
    <div className={completa ? 'hoja completa' : 'hoja'}>
      <Titulo titulo="Planilla" botones={<button type="button" className="btn" disabled={!consulta.data || consulta.isPlaceholderData} onClick={() => window.print()}>Imprimir el rango</button>}>
        Elegí desde y hasta. La grilla es continua: una estadía que empieza en un mes y termina en el siguiente se ve entera, sin cortes.
      </Titulo>
      {/* Sólo agrupa: en el celular, expandida, las dos filas se juntan. */}
      <div className="pl-controles">
        <div className="pl-bar no-imprimir">
          {completa && <h1 className="pl-nombre">Planilla</h1>}
          <button type="button" className="btn sm" aria-label="Retroceder 7 días" disabled={!puede(-7)} onClick={() => ir(correr(actual(), -7))}>‹ 7 días</button>
          <CampoFecha etiqueta="Desde" valor={rango.desde} alCambiar={(f) => cambiar(cambiarDesde(actual(), f))} />
          <CampoFecha etiqueta="Hasta" valor={rango.hasta} alCambiar={(f) => cambiar(cambiarHasta(actual(), f))} />
          <button type="button" className="btn sm" aria-label="Avanzar 7 días" disabled={!puede(7)} onClick={() => ir(correr(actual(), 7))}>7 días ›</button>
          <span className="rinfo" aria-live="polite"><b>{plural(largo(rango), 'día')}</b> · {describirRango(rango)}</span>
          {completa && <button type="button" className="btn sm" onClick={() => abrir({ tipo: 'alta' })}>+ Nueva reserva</button>}
        </div>
        <div className="pl-bar no-imprimir">
          {atajos(hoy).map((a) => <button key={a.nombre} type="button" className="btn sm atajo" onClick={() => ir(a.rango)}>{a.nombre}</button>)}
          <div className="pl-derecha">
            {completa && <Leyenda />}
            {/* El mismo botón en las dos vistas: el foco se queda en él. */}
            <button ref={boton} type="button" className="btn sm pl-completa" aria-pressed={completa} title={completa ? 'Volver a la vista normal (también con Esc)' : 'Agrandar la planilla a toda la ventana'} onClick={alternar}>
              <Icono de={completa ? 'achicar' : 'agrandar'} />
              {completa ? <><span><span className="sr">Pantalla completa: </span>Salir</span><kbd aria-hidden="true">Esc</kbd></> : 'Pantalla completa'}
            </button>
          </div>
        </div>
      </div>
      <Datos de={consulta}>
        {(p) => (
          <>
            <div className={consulta.isPlaceholderData ? 'pl-wrap viejo' : 'pl-wrap'} ref={marco} onScroll={anotar} tabIndex={0} role="region" aria-label={`Planilla del ${describirRango(p)}`}>
              <Grilla p={p} desde={p.desde} dias={largo(p)} ancho={ancho} />
            </div>
            <div className="no-imprimir pl-abajo"><Feriados desde={p.desde} hasta={p.hasta} /></div>
            {imprimiendo && <Impresa p={p} />}
          </>
        )}
      </Datos>
      <div className="pl-pie no-imprimir">
        {!completa && <Leyenda />}
        <p className="hint">Tocá un casillero vacío para cargar una reserva en esa habitación y ese día. Tocá una barra para ver la reserva. La línea vertical marca el cambio de mes.</p>
      </div>
    </div>
  )
}
