import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { mensajeDe } from '../api/cliente.ts'
import type { Estado } from '../api/tipos.ts'
import { ESTADOS, type Tono } from '../lib/textos.ts'
import { useAviso } from './avisos.ts'

/** Variables CSS en línea, que TypeScript no conoce. */
export const variables = (v: Record<`--${string}`, string | number>): CSSProperties => v

export const Pastilla = ({ tono, children }: { tono: Tono; children: ReactNode }) => <span className={`pill t-${tono}`}>{children}</span>
export const PastillaEstado = ({ estado }: { estado: Estado | 'bloqueo' }) => <Pastilla tono={ESTADOS[estado][1]}>{ESTADOS[estado][0]}</Pastilla>
export const Circulo = ({ habitacion, tono = 'acc' }: { habitacion: string; tono?: Tono }) => (
  <span className={`dot t-${tono}`}><span className="sr">Habitación </span>{habitacion}</span>
)

export function Titulo({ titulo, children, botones }: { titulo: string; children?: ReactNode; botones?: ReactNode }) {
  return (
    <div className={botones ? 'vh con-botones' : 'vh'}>
      <div>
        <h1>{titulo}</h1>
        {children && <p>{children}</p>}
      </div>
      {botones && <div className="botones no-imprimir">{botones}</div>}
    </div>
  )
}

export function Grupo({ titulo, nota, children }: { titulo: string; nota?: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section className="grp" aria-labelledby={id}>
      <h2><span id={id}>{titulo}</span> <small>{nota}</small></h2>
      {children}
    </section>
  )
}

export const Cargando = ({ que = 'Cargando…' }: { que?: string }) => (
  <div className="esq" role="status"><span className="sr">{que}</span><i /><i /><i /><i /></div>
)

export function Falla({ error, reintentar }: { error: unknown; reintentar: () => void }) {
  return (
    <div className="msg bad falla" role="alert">
      <p><b>No se pudo cargar.</b> {mensajeDe(error)}</p>
      <button type="button" className="btn sm" onClick={reintentar}>Reintentar</button>
    </div>
  )
}

/** Lo que devuelve useQuery, reducido a lo que hace falta para decidir qué mostrar. */
interface Consulta<T> { data: T | undefined; error: unknown; isError: boolean; refetch: () => unknown }

/** Carga, error con reintento o datos. Si falla un refresco, deja lo último a la vista y avisa. */
export function Datos<T>({ de, children }: { de: Consulta<T>; children: (d: T) => ReactNode }) {
  const reintentar = () => void de.refetch()
  if (de.data === undefined) return de.isError ? <Falla error={de.error} reintentar={reintentar} /> : <Cargando />
  return (
    <>
      {de.isError && (
        <div className="msg bad falla no-imprimir" role="alert">
          <p><b>Esto puede estar desactualizado.</b> {mensajeDe(de.error)}</p>
          <button type="button" className="btn sm" onClick={reintentar}>Reintentar</button>
        </div>
      )}
      {children(de.data)}
    </>
  )
}

/** `clase`: cuánto ocupa en la grilla de un diálogo (`is-2`, `is-all`…). */
export function Campo({ etiqueta, clase, children, ayuda }: { etiqueta: string; clase?: string | undefined; ayuda?: string | undefined; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className={clase ? `f ${clase}` : 'f'}>
      <label htmlFor={id}>{etiqueta}</label>
      {children(id)}
      {ayuda && <p className="hint" aria-live="polite">{ayuda}</p>}
    </div>
  )
}

/** Un doble clic no es una confirmación: el segundo toque vale recién después de este rato. */
const PAUSA = 600

/** Acción de riesgo: el primer toque pide confirmación, el segundo la hace. */
export function BotonConfirmar({ children, confirmar = 'Tocá de nuevo para confirmar', alConfirmar, disabled, descripcion, className = 'btn warn', reinicio = '' }: {
  children: ReactNode
  confirmar?: string
  alConfirmar: () => void
  disabled?: boolean
  /** id del texto que explica el botón. */
  descripcion?: string
  className?: string
  /** Lo que se está por confirmar: si cambia, o el botón se apaga, se desarma. */
  reinicio?: string
}) {
  const [paso, setPaso] = useState<'quieto' | 'pausa' | 'listo'>('quieto')
  const firma = `${disabled ?? false} ${reinicio}`
  const [antes, setAntes] = useState(firma)
  if (antes !== firma) {
    setAntes(firma)
    setPaso('quieto')
  }
  useEffect(() => {
    if (paso === 'quieto') return
    const t = setTimeout(() => setPaso(paso === 'pausa' ? 'listo' : 'quieto'), paso === 'pausa' ? PAUSA : 6000)
    return () => clearTimeout(t)
  }, [paso])
  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      aria-describedby={descripcion}
      aria-disabled={paso === 'pausa' || undefined}
      data-armado={paso === 'quieto' ? undefined : true}
      onBlur={() => setPaso('quieto')}
      // Una tecla sostenida repite el clic: eso no es un segundo toque.
      onKeyDown={(e) => {
        if (e.repeat && e.key === 'Enter') e.preventDefault()
      }}
      onClick={() => {
        if (paso === 'quieto') setPaso('pausa')
        else if (paso === 'listo') {
          setPaso('quieto')
          alConfirmar()
        }
      }}
    >
      <span aria-live="polite">{paso === 'quieto' ? children : confirmar}</span>
    </button>
  )
}

/** Para los mensajes que aparecen dentro del cuerpo de un diálogo, que puede estar desplazado. */
export const aLaVista = (e: Element | null) => e?.scrollIntoView({ block: 'nearest' })

export function Aviso() {
  const aviso = useAviso()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Como popover queda por encima de un diálogo abierto.
    const d = ref.current
    if (!d || typeof d.showPopover !== 'function') return
    if (d.matches(':popover-open')) d.hidePopover()
    if (aviso) d.showPopover()
  }, [aviso])
  return <div ref={ref} className="toast" popover="manual" role="status" aria-live="polite">{aviso?.texto}</div>
}
