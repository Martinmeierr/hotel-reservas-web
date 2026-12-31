import { useId, useRef, useState } from 'react'
import { fechaUtil } from '../lib/fechas.ts'
import { PRIMER_DIA, ULTIMO_DIA } from '../lib/planilla.ts'

/** Teclas que abren el calendario del navegador en vez de escribir. */
const ABREN = [' ', 'F4']

/**
 * Fecha que se aplica al elegirla en el calendario. Escrita a mano, el navegador va entregando fechas a medio tipear
 * (el día 1 antes del 15, el año 0002): ésas quedan como borrador hasta salir del campo o tocar Enter.
 */
export function CampoFecha({ etiqueta, valor, alCambiar }: { etiqueta: string; valor: string; alCambiar: (fecha: string) => void }) {
  const id = useId()
  const tecleando = useRef(false)
  const [borrador, setBorrador] = useState<{ base: string; texto: string } | null>(null)
  if (borrador && borrador.base !== valor) setBorrador(null)

  function aplicar(texto: string) {
    if (fechaUtil(texto) && texto !== valor) alCambiar(texto)
  }
  return (
    <label className="rf" htmlFor={id}>
      {etiqueta}
      <input
        id={id} type="date" min={PRIMER_DIA} max={ULTIMO_DIA} value={borrador?.texto ?? valor}
        onPointerDown={() => { tecleando.current = false }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') aplicar(e.currentTarget.value)
          else if (e.key !== 'Tab') tecleando.current = !ABREN.includes(e.key) && !(e.altKey && e.key.startsWith('Arrow'))
        }}
        onChange={(e) => {
          setBorrador({ base: valor, texto: e.target.value })
          if (!tecleando.current) aplicar(e.target.value)
        }}
        onBlur={(e) => {
          tecleando.current = false
          if (fechaUtil(e.target.value)) return aplicar(e.target.value)
          setBorrador(null)
          // A medio borrar, para React el campo ya estaba vacío y no lo volvería a escribir.
          e.target.value = valor
        }}
      />
    </label>
  )
}
