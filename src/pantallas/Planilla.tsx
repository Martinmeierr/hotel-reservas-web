import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { usePlanilla } from '../api/consultas.ts'
import type { Barra, Planilla as DatosPlanilla } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoFecha } from '../componentes/CampoFecha.tsx'
import { Datos, Titulo, variables } from '../componentes/Partes.tsx'
import { useDialogos } from '../dialogos/contexto.ts'
import { corta, diaSemana, diasEntre, letraDia, numerica, sumarDias } from '../lib/fechas.ts'
import { feriadosEntre, sinPuentes } from '../lib/feriados.ts'
import { atajos, cambiarDesde, cambiarHasta, columnaDe, correr, describirRango, entraEn, hojasDeImpresion, largo, leerRango, mesesDe, posicionBarra, type Rango } from '../lib/planilla.ts'
import { irA, leerRuta } from '../lib/rutas.ts'
import { plural } from '../lib/texto.ts'
import { tituloBarra } from '../lib/textos.ts'

const ANCHO_DIA = 34

function BarraEstadia({ b, entraHoy, desde, dias }: { b: Barra; entraHoy: boolean; desde: string; dias: number }) {
  const { abrir } = useDialogos()
  const p = posicionBarra(desde, dias, b.entrada, b.salida)
  if (!p) return null
  const id = b.reserva_id
  const titulo = tituloBarra(b, entraHoy)
  return (
    <button
      type="button"
      className={`bar e-${b.estado}${entraHoy ? ' entra' : ''}${p.cortaAntes ? ' cl' : ''}${p.cortaDespues ? ' cr' : ''}`}
      style={variables({ '--a': p.izquierda, '--n': p.ancho })}
      title={titulo}
      aria-label={titulo}
      onClick={() => abrir(id === null ? { tipo: 'verBloqueo', barra: b } : { tipo: 'detalle', id })}
    >
      {b.nombre}
    </button>
  )
}

/** Más que el temblor de la mano entre apretar y soltar. */
const movido = (antes: string, despues: string) => {
  const b = despues.split(',').map(Number)
  return antes.split(',').some((v, i) => Math.abs(Number(v) - (b[i] ?? 0)) > 5)
}

/** Los `dias` seguidos desde `desde`. La de la pantalla los lleva todos; impresa, una por hoja. */
function Grilla({ p, desde, dias }: { p: DatosPlanilla; desde: string; dias: number }) {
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
    <div className="pl" style={variables({ '--dias': dias })}>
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
              abrir({ tipo: 'alta', habitacion: h.numero, entrada: sumarDias(desde, columnaDe(x, ANCHO_DIA, dias)) })
            }}
          >
            {p.barras.filter((b) => b.habitacion === h.numero).map((b) => <BarraEstadia key={b.tramo_id} b={b} entraHoy={entraEn(p.hoy, b, p.barras)} desde={desde} dias={dias} />)}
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

export function Planilla({ params, hoy }: { params: URLSearchParams; hoy: string }) {
  const rango = leerRango(params, hoy)
  const consulta = usePlanilla(rango.desde, rango.hasta)
  const imprimiendo = useImprimiendo()
  const marco = useRef<HTMLDivElement>(null)
  /** El último rango dibujado: el desplazamiento se mueve sólo cuando cambia, no con cada refresco. */
  const visto = useRef('')
  const dibujada = consulta.data
  useLayoutEffect(() => {
    if (!dibujada || !marco.current) return
    const { desde, hasta, hoy: dia } = dibujada
    const clave = `${desde}/${hasta}`
    if (visto.current === clave) return
    // Al abrir, hoy a la vista con un par de días antes. Al cambiar de rango, desde el principio.
    const antesDeHoy = dia <= hasta ? Math.max(0, diasEntre(desde, dia) - 2) : 0
    marco.current.scrollLeft = visto.current ? 0 : antesDeHoy * ANCHO_DIA
    visto.current = clave
  }, [dibujada])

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
    <div className="hoja">
      <Titulo titulo="Planilla" botones={<button type="button" className="btn" disabled={!consulta.data || consulta.isPlaceholderData} onClick={() => window.print()}>Imprimir el rango</button>}>
        Elegí desde y hasta. La grilla es continua: una estadía que empieza en un mes y termina en el siguiente se ve entera, sin cortes.
      </Titulo>
      <div className="pl-bar no-imprimir">
        <button type="button" className="btn sm" aria-label="Retroceder 7 días" disabled={!puede(-7)} onClick={() => ir(correr(actual(), -7))}>‹ 7 días</button>
        <CampoFecha etiqueta="Desde" valor={rango.desde} alCambiar={(f) => cambiar(cambiarDesde(actual(), f))} />
        <CampoFecha etiqueta="Hasta" valor={rango.hasta} alCambiar={(f) => cambiar(cambiarHasta(actual(), f))} />
        <button type="button" className="btn sm" aria-label="Avanzar 7 días" disabled={!puede(7)} onClick={() => ir(correr(actual(), 7))}>7 días ›</button>
        <span className="rinfo" aria-live="polite"><b>{plural(largo(rango), 'día')}</b> · {describirRango(rango)}</span>
      </div>
      <div className="pl-bar no-imprimir">
        {atajos(hoy).map((a) => <button key={a.nombre} type="button" className="btn sm" onClick={() => ir(a.rango)}>{a.nombre}</button>)}
        <Leyenda />
      </div>
      <Datos de={consulta}>
        {(p) => (
          <>
            <div className={consulta.isPlaceholderData ? 'pl-wrap viejo' : 'pl-wrap'} ref={marco} tabIndex={0} role="region" aria-label={`Planilla del ${describirRango(p)}`}>
              <Grilla p={p} desde={p.desde} dias={largo(p)} />
            </div>
            <div className="no-imprimir"><Feriados desde={p.desde} hasta={p.hasta} /></div>
            {imprimiendo && <Impresa p={p} />}
          </>
        )}
      </Datos>
      <p className="hint no-imprimir">Tocá un casillero vacío para cargar una reserva en esa habitación y ese día. Tocá una barra para ver la reserva. La línea vertical marca el cambio de mes.</p>
    </div>
  )
}
