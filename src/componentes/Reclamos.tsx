/** Cómo se avisa de un reclamo pendiente fuera de su pantalla. */
import type { Reclamo } from '../api/tiposOperacion.ts'
import { plural } from '../lib/texto.ts'
import { Circulo, Pastilla } from './Partes.tsx'

export const rutaReclamos = (habitacion: string) => `#/reclamos?habitacion=${encodeURIComponent(habitacion)}`

export const PastillaReclamo = ({ r }: { r: Reclamo }) =>
  r.resuelto_el ? <Pastilla tono="ok">Resuelto</Pastilla> : <Pastilla tono={r.urgente ? 'acc' : 'dirty'}>{r.urgente ? 'Urgente' : 'Pendiente'}</Pastilla>

/** La fila del aviso en el Tablero. */
export const AvisoTablero = ({ r }: { r: Reclamo }) => (
  <a className="row" href={rutaReclamos(r.habitacion)}>
    <Circulo habitacion={r.habitacion} tono="dirty" />
    <span className="g"><b>Reclamo</b><small className="reclamo-texto">{r.texto}</small></span>
    <span className="amt"><PastillaReclamo r={r} /></span>
  </a>
)

/** La marca en la tarjeta de una habitación. `de`: los pendientes de todo el hotel. */
export function MarcaReclamos({ habitacion, de }: { habitacion: string; de: Reclamo[] | undefined }) {
  const suyos = de?.filter((r) => r.habitacion === habitacion) ?? []
  if (!suyos.length) return null
  const urgente = suyos.some((r) => r.urgente)
  return (
    <a className="marca-reclamo" href={rutaReclamos(habitacion)} title={suyos.map((r) => r.texto).join(' · ')}>
      <Pastilla tono={urgente ? 'acc' : 'dirty'}>{plural(suyos.length, 'reclamo')}{urgente && ' · urgente'}</Pastilla>
    </a>
  )
}

/** En el detalle de la reserva, antes de ingresar al huésped o mientras está. */
export function AvisoDetalle({ de }: { de: Reclamo[] }) {
  if (!de.length) return null
  return (
    <div className="msg bad aviso-reclamos">
      <b>La habitación tiene {plural(de.length, 'reclamo pendiente', 'reclamos pendientes')}.</b>
      <ul>{de.map((r) => <li key={r.id}>{r.urgente && <strong>Urgente: </strong>}{r.texto}</li>)}</ul>
    </div>
  )
}
