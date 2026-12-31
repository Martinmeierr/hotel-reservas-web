import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type FocusEvent, type KeyboardEvent, type PointerEvent as PunteroReact, type ReactNode,
} from 'react'
import { flushSync } from 'react-dom'
import { avisar } from './avisos.ts'
import { Icono } from './Iconos.tsx'
import { aLaVista } from './Partes.tsx'
import { ContextoVentana, lugares, useVentana, ventanas, type Abierta, type Lugar } from './ventana.ts'

/** `centrada` bloquea el resto de la página; `libre` y `minimizada` la dejan usar. */
type Modo = 'centrada' | 'libre' | 'minimizada'

const celular = typeof matchMedia === 'function' ? matchMedia('(max-width: 600px)') : null
const suscribir = (f: () => void) => {
  celular?.addEventListener('change', f)
  return () => celular?.removeEventListener('change', f)
}
const esCelular = () => celular?.matches ?? false

/** Margen que la ventana libre guarda contra los bordes, y el de cuando se acopla a la derecha. */
const BORDE = 8
/** Lo que tiene que quedar a la vista de la cabecera cuando asoma por un costado. */
const AGARRE = 120
const ACOPLE = 16
/** Menos que esto es un clic, no un arrastre. */
const UMBRAL = 4
const ENFOCABLES = 'input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), [tabindex="0"]'

interface Props {
  /** Por tipo se recuerda el lugar, y con él se decide qué se puede reemplazar. */
  tipo: string
  titulo: string
  extra?: ReactNode
  alCerrar: () => void
  /** `m`: formularios cortos y detalles. `l`: formularios largos, listas y el comprobante. */
  tamano?: 'm' | 'l'
  /** Hay un cambio guardándose y no se puede cerrar hasta saber cómo terminó. */
  ocupado?: boolean
  /** Lo que se escribió y se perdería al cerrar. Lo de adentro avisa con `useSinGuardar`. */
  sinGuardar?: boolean
  /** Un guardado quedó sin respuesta: dónde fijarse antes de repetirlo. */
  incierto?: string | undefined
  /** Lo que se lee en la barra cuando está minimizada. */
  resumen?: string
  alCompletar?: (habitacion: string, entrada: string) => void
  /** El cuerpo (`.mdl-b`, lo único que se desplaza) y el pie (`.mdl-f`), sueltos o dentro de un `form.mdl-form`. */
  children: ReactNode
}

export function Dialogo(props: Props) {
  const { tipo, titulo, extra, tamano = 'm', resumen, children } = props
  const ref = useRef<HTMLDialogElement>(null)
  const caja = useRef<HTMLDivElement>(null)
  const id = useId()
  const movil = useSyncExternalStore(suscribir, esCelular)

  const [inicio] = useState(() => ({ lugar: lugares.get(tipo), minimizada: ventanas.seguirMinimizada }))
  const [modo, setModo] = useState<Modo>(inicio.minimizada ? 'minimizada' : inicio.lugar ? 'libre' : 'centrada')
  const [compacta, setCompacta] = useState(inicio.lugar?.compacta ?? false)
  /** Lo que se hará si se descarta, mientras está la pregunta. */
  const [pregunta, setPregunta] = useState<{ hacer: () => void; incierto: string | undefined } | null>(null)
  /** Los cambios en camino de lo que hay adentro. */
  const [enCamino, setEnCamino] = useState<ReadonlySet<string>>(new Set())
  const ocupado = Boolean(props.ocupado) || enCamino.size > 0
  // En el celular no hay ventana libre: entera o minimizada.
  const visto: Modo = movil && modo === 'libre' ? 'centrada' : modo

  const lugar = useRef<Lugar | null>(inicio.lugar ? { ...inicio.lugar } : null)
  const acoplar = useRef(false)
  const antesDeMinimizar = useRef<Modo>(inicio.lugar ? 'libre' : 'centrada')
  const vistoAhora = useRef(visto)
  /** El campo en el que se estaba, para volver a él. */
  const ultimoFoco = useRef<HTMLElement | null>(null)
  const sucios = useRef(new Map<string, string | undefined>())
  const actual = useRef({ props, modo, ocupado })
  useLayoutEffect(() => {
    actual.current = { props, modo, ocupado }
  })

  const hayCambios = () => Boolean(actual.current.props.sinGuardar) || sucios.current.size > 0
  function antesDe(hacer: () => void) {
    if (actual.current.ocupado) return avisar('Esperá a que termine de guardar.')
    if (!hayCambios()) return hacer()
    setPregunta({ hacer, incierto: actual.current.props.incierto ?? [...sucios.current.values()].find(Boolean) })
  }
  function cerrar() {
    if (!actual.current.ocupado) antesDe(() => actual.current.props.alCerrar())
  }
  const ultimos = useRef({ antesDe, cerrar })
  useLayoutEffect(() => {
    ultimos.current = { antesDe, cerrar }
  })
  const marcar = useCallback((quien: string, hay: boolean, incierto?: string) => {
    if (hay) sucios.current.set(quien, incierto)
    else sucios.current.delete(quien)
  }, [])
  const ocupar = useCallback((quien: string, hay: boolean) => {
    setEnCamino((antes) => {
      if (antes.has(quien) === hay) return antes
      const despues = new Set(antes)
      if (hay) despues.add(quien)
      else despues.delete(quien)
      return despues
    })
  }, [])
  const pedirCerrar = useCallback(() => ultimos.current.cerrar(), [])
  const pedirAntes = useCallback((hacer: () => void) => ultimos.current.antesDe(hacer), [])
  const contexto = useMemo(() => ({ marcar, ocupar, antesDe: pedirAntes, cerrar: pedirCerrar, centrada: visto === 'centrada' }), [marcar, ocupar, pedirAntes, pedirCerrar, visto])

  /** Está toda a la vista: si crece lo que tiene adentro, sigue así. */
  const entera = useRef(true)
  /**
   * La mantiene al alcance: puede asomar por los costados y por abajo mientras queden `AGARRE` px de cabecera;
   * por arriba, no. Con `toda`, entera dentro de la pantalla.
   */
  const acomodar = useCallback((toda = false) => {
    const [d, c, l] = [ref.current, caja.current, lugar.current]
    if (!d || !c || !l || vistoAhora.current !== 'libre') return
    const [ancho, alto] = [c.offsetWidth, c.offsetHeight]
    const cabecera = c.querySelector<HTMLElement>('.mdl-h')?.offsetHeight ?? 0
    const entre = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max))
    // Por la izquierda lo que asoma empieza por los botones, que no arrastran.
    const botones = c.querySelector<HTMLElement>('.mdl-acciones')?.offsetWidth ?? 0
    l.x = toda ? entre(l.x, BORDE, d.clientWidth - ancho - BORDE) : entre(l.x, AGARRE + botones - ancho, d.clientWidth - AGARRE)
    l.y = entre(l.y, BORDE, d.clientHeight - (toda ? alto : cabecera) - BORDE)
    entera.current = l.x >= 0 && l.x + ancho <= d.clientWidth && l.y + alto <= d.clientHeight
    c.style.setProperty('--x', `${l.x}px`)
    c.style.setProperty('--y', `${l.y}px`)
    lugares.set(tipo, { ...l })
  }, [tipo])

  const soltarTamano = () => {
    caja.current?.style.removeProperty('width')
    caja.current?.style.removeProperty('height')
  }

  function centrar() {
    lugares.delete(tipo)
    lugar.current = null
    soltarTamano()
    setCompacta(false)
    setModo('centrada')
  }
  function achicar() {
    if (compacta) return centrar()
    lugar.current = { x: 0, y: 0, compacta: true }
    acoplar.current = true
    setCompacta(true)
    setModo('libre')
  }
  function minimizar() {
    antesDeMinimizar.current = modo
    setModo('minimizada')
  }
  const restaurar = () => setModo(antesDeMinimizar.current)

  /** Al abrirse con un lugar recordado, entra entera. */
  const recienAbierta = useRef(Boolean(inicio.lugar))
  // De layout, no de efecto común: hay que cerrarlo antes de que salga del documento para que devuelva el foco.
  useLayoutEffect(() => {
    const d = ref.current
    const origen = document.activeElement
    ventanas.seguirMinimizada = false
    return () => {
      if (!d) return
      const adentro = d.contains(document.activeElement) || document.activeElement === document.body
      d.close()
      // Si el botón que la abrió ya no está, el foco va al contenido.
      const destino = origen?.isConnected ? origen : document.querySelector('main')
      if (adentro && destino instanceof HTMLElement) destino.focus({ preventScroll: true })
    }
  }, [])

  /** Abre como corresponde. Pasar de bloqueante a no bloqueante exige cerrarlo y abrirlo: sin perder foco ni desplazamiento. */
  const modal = useRef<boolean | null>(null)
  useLayoutEffect(() => {
    const d = ref.current
    if (!d) return
    const anterior = vistoAhora.current
    vistoAhora.current = visto
    const bloquea = visto === 'centrada'
    const abrir = () => (bloquea ? d.showModal() : d.show())
    const antes = document.activeElement
    const campo = ultimoFoco.current
    const cuerpo = d.querySelector('.mdl-b')
    const desplazado = cuerpo?.scrollTop ?? 0
    if (!d.open) abrir()
    else if (modal.current !== bloquea) {
      d.close()
      abrir()
    }
    modal.current = bloquea
    if (cuerpo) cuerpo.scrollTop = desplazado
    if (visto === 'minimizada') d.querySelector<HTMLElement>('.mdl-min-abrir')?.focus({ preventScroll: true })
    else if (anterior === 'minimizada') enfocar(d, campo)
    else if (antes instanceof HTMLElement && antes !== document.body && antes.isConnected) {
      // Lo que tenía el foco lo conserva; si era de la página, no se lo lleva el diálogo.
      if (d.contains(antes) || !bloquea) antes.focus({ preventScroll: true })
    } else if (anterior !== visto && !bloquea && document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }, [visto])

  useLayoutEffect(() => {
    const [d, c] = [ref.current, caja.current]
    if (!d || !c || visto !== 'libre') return
    const l = { x: 0, y: 0, ...lugar.current, compacta }
    lugar.current = l
    if (acoplar.current) {
      acoplar.current = false
      soltarTamano()
      l.x = d.clientWidth - c.offsetWidth - ACOPLE
      l.y = ACOPLE
    } else {
      if (l.ancho) c.style.setProperty('width', `${l.ancho}px`)
      if (l.alto) c.style.setProperty('height', `${l.alto}px`)
    }
    acomodar(recienAbierta.current || l.compacta && l.y === ACOPLE && l.x === d.clientWidth - c.offsetWidth - ACOPLE)
    recienAbierta.current = false
    const seguir = () => {
      // Lo que escribe el navegador al estirarla de la esquina.
      const [ancho, alto] = [parseFloat(c.style.width), parseFloat(c.style.height)]
      const estirada = Boolean(lugar.current) && ((ancho > 0 && ancho !== lugar.current?.ancho) || (alto > 0 && alto !== lugar.current?.alto))
      if (lugar.current && ancho) lugar.current.ancho = ancho
      if (lugar.current && alto) lugar.current.alto = alto
      // Si creció sola estando entera, sigue entera: que no se vaya para abajo lo que se está cargando.
      acomodar(!estirada && entera.current)
    }
    const alAchicar = () => acomodar()
    const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(seguir)
    observador?.observe(c)
    window.addEventListener('resize', alAchicar)
    return () => {
      observador?.disconnect()
      window.removeEventListener('resize', alAchicar)
    }
  }, [visto, compacta, acomodar])

  useLayoutEffect(() => {
    const yo: Abierta = {
      tipo,
      retiene: () => actual.current.ocupado || hayCambios(),
      antesDe: (hacer) => ultimos.current.antesDe(hacer),
      minimizada: () => actual.current.modo === 'minimizada',
      cerrar: () => ultimos.current.cerrar(),
      traer: () => {
        if (actual.current.modo === 'minimizada') restaurar()
        else if (ref.current) enfocar(ref.current, ultimoFoco.current)
      },
      completar: (habitacion, entrada) => {
        if (actual.current.modo === 'minimizada' && !actual.current.ocupado) flushSync(restaurar)
        actual.current.props.alCompletar?.(habitacion, entrada)
      },
    }
    ventanas.actual = yo
    return () => {
      if (ventanas.actual === yo) ventanas.actual = null
    }
  }, [tipo])

  // Al abrirse el teclado del teléfono la ventana se achica: el campo que se está escribiendo tiene que seguir a la vista.
  useEffect(() => {
    const vista = window.visualViewport
    const seguir = () => {
      const e = document.activeElement
      if (e?.matches('input, textarea, select') && ref.current?.contains(e)) aLaVista(e)
    }
    vista?.addEventListener('resize', seguir)
    return () => vista?.removeEventListener('resize', seguir)
  }, [])

  // Lo mismo si el que crece es el pie: un mensaje de dos renglones le saca lugar al cuerpo. Si el campo ya no se veía, no se lo busca.
  useEffect(() => {
    const d = ref.current
    if (!d || typeof ResizeObserver === 'undefined') return
    let [cuerpo, alto]: [Element | null, number] = [null, 0]
    const observador = new ResizeObserver(() => {
      if (!cuerpo) return
      const [e, antes] = [document.activeElement, alto]
      alto = cuerpo.clientHeight
      if (alto >= antes || !e?.matches('input, textarea, select, .selector') || !cuerpo.contains(e)) return
      const abajo = e.getBoundingClientRect().bottom - cuerpo.getBoundingClientRect().top
      if (abajo > 0 && abajo <= antes + 1) aLaVista(e)
    })
    const mirar = (ev: Event) => {
      const otro = ev.target instanceof Element ? ev.target.closest('.mdl-b') : null
      if (!otro || otro === cuerpo) return
      if (cuerpo) observador.unobserve(cuerpo)
      cuerpo = otro
      alto = otro.clientHeight
      observador.observe(otro)
    }
    d.addEventListener('focusin', mirar)
    return () => {
      d.removeEventListener('focusin', mirar)
      observador.disconnect()
    }
  }, [])

  function agarrar(e: PunteroReact<HTMLDivElement>) {
    const c = caja.current
    if (e.button !== 0 || movil || !c || (e.target as Element).closest('button, a, input')) return
    const cabecera = e.currentTarget
    const desde = c.getBoundingClientRect()
    const [x0, y0, puntero] = [e.clientX, e.clientY, e.pointerId]
    let movida = false
    cabecera.setPointerCapture?.(puntero)
    const mover = (ev: PointerEvent) => {
      if (ev.pointerId !== puntero) return
      if (!movida) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < UMBRAL) return
        movida = true
        lugar.current = { ...lugar.current, x: desde.left, y: desde.top, compacta }
        flushSync(() => setModo('libre'))
        // Cerrar y volver a abrir el diálogo suelta el puntero.
        cabecera.setPointerCapture?.(puntero)
      }
      if (!lugar.current) return
      lugar.current.x = desde.left + ev.clientX - x0
      lugar.current.y = desde.top + ev.clientY - y0
      acomodar()
    }
    const soltar = (ev: PointerEvent) => {
      if (ev.pointerId !== puntero) return
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      window.removeEventListener('pointercancel', soltar)
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
    window.addEventListener('pointercancel', soltar)
  }

  /** Escape no dispara «cancel» en un diálogo que no bloquea. Con una lista abierta, la tecla ya viene usada. */
  function tecla(e: KeyboardEvent) {
    // Repetida, la tecla viene de algo que ya se hizo con ella: que el navegador tampoco cierre nada, ni la pregunta.
    if (e.key === 'Escape' && e.repeat) return e.preventDefault()
    if (e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing || pregunta || visto === 'centrada') return
    e.preventDefault()
    cerrar()
  }
  const recordar = (e: FocusEvent) => {
    if (!e.target.closest('.mdl-h')) ultimoFoco.current = e.target as HTMLElement
  }

  return (
    <dialog
      ref={ref}
      className={`mdl ${visto}`}
      aria-labelledby={id}
      onKeyDown={tecla}
      onCancel={(e) => {
        // Cancelar el selector de archivos también dispara «cancel», y burbujea.
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        cerrar()
      }}
      onClose={(e) => {
        // Chrome deja cerrar con un segundo Escape aunque se haya cancelado el primero.
        const d = e.currentTarget
        if (e.target === d && d.isConnected && !d.open) {
          // Reabrirlo lo pone encima de la pregunta, que quedaría tapada.
          setPregunta(null)
          if (vistoAhora.current === 'centrada') d.showModal()
          else d.show()
        }
      }}
    >
      {/* La lista de los selectores se monta en el <dialog>, fuera de esta caja: así no la recorta. */}
      <div ref={caja} className={`mdl-caja is-${tamano}${compacta ? ' compacta' : ''}`} onFocus={recordar}>
        <div className="mdl-h" onPointerDown={agarrar} onDoubleClick={(e) => { if (!movil && !(e.target as Element).closest('button')) centrar() }}>
          <span className="mdl-agarre mdl-solo-pc"><Icono de="agarre" /></span>
          <h2 id={id}>{titulo}</h2>
          {extra}
          <div className="mdl-acciones">
            <BotonVentana nombre={compacta ? 'Agrandar' : 'Achicar'} icono={compacta ? 'agrandar' : 'achicar'} soloPc alTocar={achicar} />
            <BotonVentana nombre="Minimizar" icono="minimizar" alTocar={minimizar} />
            <BotonVentana nombre="Cerrar" icono="cerrar" disabled={ocupado} alTocar={cerrar} />
          </div>
        </div>
        <ContextoVentana value={contexto}>{children}</ContextoVentana>
      </div>
      {visto === 'minimizada' && (
        <div className="mdl-min">
          <button type="button" className="mdl-min-abrir" onClick={restaurar}>
            <span className="sr">Restaurar </span>
            <span><b>{titulo}</b><small>{resumen}</small></span>
            <Icono de="arriba" />
          </button>
          <BotonVentana nombre="Cerrar" icono="cerrar" disabled={ocupado} alTocar={cerrar} />
        </div>
      )}
      {pregunta && (
        <Confirmacion
          titulo={titulo}
          incierto={pregunta.incierto}
          seguir={() => setPregunta(null)}
          descartar={() => {
            // Primero se va la pregunta: si no, el foco no vuelve a donde estaba.
            flushSync(() => setPregunta(null))
            pregunta.hacer()
          }}
        />
      )}
    </dialog>
  )
}

/** Devuelve el foco al campo en el que se estaba o, si ya no está, al primero. */
function enfocar(d: HTMLDialogElement, campo: HTMLElement | null) {
  const e = campo?.isConnected && d.contains(campo) && !campo.matches(':disabled') ? campo : d.querySelector<HTMLElement>(`.mdl-b :is(${ENFOCABLES})`)
  e?.focus({ preventScroll: true })
}

function BotonVentana({ nombre, icono, alTocar, disabled, soloPc }: {
  nombre: string
  icono: 'achicar' | 'agrandar' | 'minimizar' | 'cerrar'
  alTocar: () => void
  disabled?: boolean
  soloPc?: boolean
}) {
  return (
    <button type="button" className={soloPc ? 'mdl-ib mdl-solo-pc' : 'mdl-ib'} aria-label={nombre} title={nombre} disabled={disabled} onClick={alTocar}>
      <Icono de={icono} />
    </button>
  )
}

/** El único diálogo chico: siempre centrado y bloqueante. */
function Confirmacion({ titulo, incierto, seguir, descartar }: { titulo: string; incierto: string | undefined; seguir: () => void; descartar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const principal = useRef<HTMLButtonElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    principal.current?.focus()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="mdl centrada"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        seguir()
      }}
      onClose={(e) => {
        // Chrome puede cerrarla sin pasar por «cancel» al repetir Escape.
        if (e.currentTarget.isConnected && !e.currentTarget.open) seguir()
      }}
    >
      <div className="mdl-caja is-s">
        <div className="mdl-h"><h2 id={id}>¿Descartar lo cargado?</h2></div>
        <div className="mdl-b">
          <p>{incierto ? `No se sabe si lo de «${titulo}» llegó a guardarse: antes de repetirlo, ${incierto}.` : `Lo que escribiste en «${titulo}» no se guardó.`}</p>
        </div>
        <div className="mdl-f">
          <button type="button" className="btn warn" onClick={descartar}>Descartar</button>
          <button ref={principal} type="button" className="cta" onClick={seguir}>Seguir cargando</button>
        </div>
      </div>
    </dialog>
  )
}

/** El «Cancelar» de un formulario: pregunta antes si hay algo cargado. */
export function BotonCancelar({ disabled }: { disabled?: boolean }) {
  const { cerrar } = useVentana()
  return <button type="button" className="btn" disabled={disabled} onClick={cerrar}>Cancelar</button>
}
