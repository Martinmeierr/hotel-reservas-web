import { useEffect, useRef, useState } from 'react'
import { leerHora } from '../lib/horarios.ts'

/**
 * La hora, siempre de 00:00 a 23:59: el campo de hora del navegador la muestra con AM y PM según el idioma de la computadora.
 * Hacia afuera va «HH:MM», o vacío si no hay o no se entiende. Al salir se acomoda lo escrito: «9» o «930» quedan «09:00» y «09:30».
 */
export function EntradaHora({ id, name, valor, alCambiar, disabled = false, required = false }: { id: string; name: string; valor: string; alCambiar: (v: string) => void; disabled?: boolean; required?: boolean }) {
  const campo = useRef<HTMLInputElement>(null)
  const [texto, setTexto] = useState(valor)
  // Si cambió desde afuera (un atajo), vale eso y no lo que se había escrito.
  const visto = (leerHora(texto) ?? '') === valor ? texto : valor
  const mal = visto.trim() !== '' && leerHora(visto) === null
  useEffect(() => campo.current?.setCustomValidity(mal ? 'La hora va de 00:00 a 23:59.' : ''), [mal])
  return (
    <input
      ref={campo} id={id} name={name} type="text" inputMode="numeric" autoComplete="off" maxLength={8} placeholder="hh:mm"
      disabled={disabled} required={required} value={visto} aria-invalid={mal}
      // Al entrar queda todo elegido, así se escribe encima. En Safari, al soltar el botón se perdería.
      onMouseDown={(e) => {
        if (document.activeElement === e.currentTarget) return
        e.preventDefault()
        e.currentTarget.focus()
      }}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setTexto(e.target.value)
        alCambiar(leerHora(e.target.value) ?? '')
      }}
      onBlur={() => setTexto(leerHora(visto) ?? visto.trim())}
    />
  )
}
