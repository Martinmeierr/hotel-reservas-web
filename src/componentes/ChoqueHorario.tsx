/** Cuando dos horarios se pisan: lo que se ve en la reserva y lo que se pregunta al guardar. */
import { useEffect, useRef, useState } from 'react'
import type { ChoqueHorario, ReservaDetalle } from '../api/tipos.ts'
import { otrasDe, textoChoqueHorario } from '../lib/horarios.ts'
import { useVentana, ventanas } from './ventana.ts'

export const SE_PISA = 'El horario se pisa con otra reserva.'
const textoVer = (otras: { nombre: string }[], nombre: string) => (otras.length > 1 ? `Ver la reserva de ${nombre}` : 'Ver la otra reserva')

export function ChoquesDetalle({ r, ver }: { r: ReservaDetalle; ver: (id: number) => void }) {
  const { antesDe } = useVentana()
  const choques = r.choques_horario ?? []
  const otras = otrasDe(choques, r.id)
  if (!choques.length) return null
  return (
    <div className="msg bad">
      <b>{SE_PISA}</b>
      {choques.map((c) => <div key={`${c.fecha}${c.habitacion}${c.entra.reserva_id}`}>{textoChoqueHorario(c)}</div>)}
      <div className="botones">{otras.map((o) => <button key={o.id} type="button" className="btn sm" onClick={() => antesDe(() => ver(o.id))}>{textoVer(otras, o.nombre)}</button>)}</div>
    </div>
  )
}

/** Un toque que iba para «Guardar» no puede caer en «Guardar igual», que aparece en el mismo lugar. */
const PAUSA = 600

/** El pie de la ventana mientras se decide. `propia`: la reserva que se guarda; null, un alta. */
export function PieChoque({ choques, propia, ocupado, cambiarHora, ver, guardarIgual }: {
  choques: ChoqueHorario[]
  propia: number | null
  ocupado: boolean
  /** La hora de quién hay que corregir: la de salida si la que se guarda es la que sale. */
  cambiarHora: (cual: 'hora_entrada' | 'hora_salida') => void
  ver: (id: number) => void
  guardarIgual: () => void
}) {
  const { antesDe } = useVentana()
  const [listo, setListo] = useState(false)
  const primero = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const t = setTimeout(() => setListo(true), PAUSA)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    // «Guardar» ya no está. Si mientras tanto se pasó a usar la página, el foco no se le saca.
    const activo = document.activeElement
    if (!ventanas.actual?.minimizada() && (activo === document.body || primero.current?.closest('dialog')?.contains(activo))) primero.current?.focus()
  }, [])
  const otras = otrasDe(choques, propia)
  return (
    <div className="mdl-f pie-choque">
      <div className="msg bad" role="alert">
        <b>{SE_PISA}</b>
        {choques.map((c) => <div key={`${c.fecha}${c.habitacion}${c.entra.reserva_id}`}>{textoChoqueHorario(c, propia)}</div>)}
      </div>
      <button ref={primero} type="button" className="btn" disabled={ocupado} onClick={() => cambiarHora(choques[0]?.sale.reserva_id === propia ? 'hora_salida' : 'hora_entrada')}>Cambiar la hora</button>
      {otras.map((o) => <button key={o.id} type="button" className="btn" disabled={ocupado} onClick={() => antesDe(() => ver(o.id))}>{textoVer(otras, o.nombre)}</button>)}
      <button type="button" className="cta" disabled={ocupado} aria-disabled={!listo || undefined} onClick={() => listo && guardarIgual()}>{ocupado ? 'Guardando…' : 'Guardar igual'}</button>
    </div>
  )
}
