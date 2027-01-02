import { useId, useRef, useState } from 'react'
import { fechaUtil } from '../lib/fechas.ts'
import { PRIMER_DIA, ULTIMO_DIA } from '../lib/planilla.ts'
import { EntradaFecha } from './EntradaFecha.tsx'

/**
 * Fecha que se aplica al elegirla en el calendario o al pegarla. Escrita a mano queda como borrador hasta salir del
 * campo o tocar Enter: al corregir «15» pasa por «1», y eso movería la planilla.
 */
export function CampoFecha({ etiqueta, valor, alCambiar }: { etiqueta: string; valor: string; alCambiar: (fecha: string) => void }) {
  const id = useId()
  const tecleando = useRef(false)
  const [borrador, setBorrador] = useState<{ base: string; fecha: string } | null>(null)
  if (borrador && borrador.base !== valor) setBorrador(null)

  function aplicar(fecha: string) {
    if (fechaUtil(fecha) && fecha !== valor) alCambiar(fecha)
  }
  return (
    <span className="rf">
      <label htmlFor={id}>{etiqueta}</label>
      <EntradaFecha
        id={id} min={PRIMER_DIA} max={ULTIMO_DIA} valor={borrador?.fecha ?? valor}
        alTeclear={(e) => {
          if (e.key !== 'Tab') tecleando.current = true
        }}
        alCambiar={(fecha, elegida) => {
          setBorrador({ base: valor, fecha })
          if (elegida || !tecleando.current) aplicar(fecha)
        }}
        alSalir={(fecha) => {
          tecleando.current = false
          if (fechaUtil(fecha)) aplicar(fecha)
          else setBorrador(null)
        }}
      />
    </span>
  )
}
