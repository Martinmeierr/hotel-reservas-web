import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { completarFecha, esFecha, leerFecha, numerica } from '../lib/fechas.ts'
import { elegirTodo } from './elegirTodo.ts'
import { Icono } from './Iconos.tsx'

interface Props {
  id: string
  name?: string
  /** AAAA-MM-DD, o vacío. */
  valor: string
  /** Con la fecha entera, o vacío si no hay o está a medio escribir. `elegida`: salió del calendario. */
  alCambiar: (fecha: string, elegida: boolean) => void
  min?: string | undefined
  max?: string | undefined
  /** Un año de dos cifras puede ser del siglo pasado. */
  nacimiento?: boolean
  disabled?: boolean
  required?: boolean
  alTeclear?: (e: KeyboardEvent<HTMLInputElement>) => void
  /** Al salir del campo o tocar Enter. */
  alSalir?: (fecha: string) => void
}

/**
 * La fecha, siempre día/mes/año: el campo del navegador la muestra con el mes primero según el idioma de la computadora.
 * Se escribe a mano o se elige en el calendario del navegador, que se abre desde el botón.
 */
export function EntradaFecha({ id, name, valor, alCambiar, min, max, nacimiento = false, disabled = false, required = false, alTeclear, alSalir }: Props) {
  const campo = useRef<HTMLInputElement>(null)
  const [texto, setTexto] = useState(numerica(valor))
  // Si cambió desde afuera, vale eso y no lo que se había escrito.
  const visto = (leerFecha(texto) ?? '') === valor ? texto : numerica(valor)
  const mal = visto.trim() !== '' && leerFecha(visto) === null
  useEffect(() => campo.current?.setCustomValidity(mal ? 'La fecha va día/mes/año.' : ''), [mal])

  function acomodar(): string {
    const fecha = completarFecha(visto, nacimiento ? max : undefined) ?? ''
    setTexto(fecha ? numerica(fecha) : visto.trim())
    if (fecha !== valor) alCambiar(fecha, false)
    return fecha
  }
  return (
    <span className="entrada-fecha">
      <input
        ref={campo} id={id} name={name} type="text" inputMode="numeric" autoComplete="off" maxLength={10} placeholder="dd/mm/aaaa"
        disabled={disabled} required={required} value={visto} aria-invalid={mal} {...elegirTodo}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const fecha = acomodar()
            alSalir?.(fecha)
          } else alTeclear?.(e)
        }}
        onChange={(e) => {
          const t = e.target.value
          setTexto(esFecha(t) ? numerica(t) : t)
          alCambiar(leerFecha(t) ?? '', false)
        }}
        onBlur={() => {
          const fecha = acomodar()
          alSalir?.(fecha)
        }}
      />
      <Icono de="planilla" />
      {/* Invisible sobre el ícono: con el teclado la fecha se escribe. */}
      <input
        type="date" aria-hidden="true" tabIndex={-1} disabled={disabled} min={min} max={max} value={valor}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker()
          } catch { /* Sin esa función, el toque ya lo abre. */ }
        }}
        onChange={(e) => {
          if (e.target.value) alCambiar(e.target.value, true)
        }}
      />
    </span>
  )
}
