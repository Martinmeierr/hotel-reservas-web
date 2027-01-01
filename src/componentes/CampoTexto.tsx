import type { ComponentProps, CompositionEvent } from 'react'
import { conMayuscula } from '../lib/texto.ts'

type Caja = HTMLInputElement | HTMLTextAreaElement

/** Lo escrito, con la primera letra en mayúscula también en la pantalla. Corregirlo acá, antes que React, no mueve el cursor. */
function leer(caja: Caja): string {
  const v = conMayuscula(caja.value)
  if (v !== caja.value) {
    const [desde, hasta] = [caja.selectionStart, caja.selectionEnd]
    caja.value = v
    caja.setSelectionRange(desde, hasta)
  }
  return v
}

/**
 * Mientras se compone una letra (un acento, o la palabra entera en el teclado de Android) no se toca el campo: se
 * corrige al terminar.
 */
const eventos = (alCambiar: (v: string) => void) => ({
  onChange: (e: { target: Caja; nativeEvent: Event }) => alCambiar((e.nativeEvent as InputEvent).isComposing ? e.target.value : leer(e.target)),
  onCompositionEnd: (e: CompositionEvent<Caja>) => alCambiar(leer(e.currentTarget)),
})

/** Campo de texto libre: empieza siempre con mayúscula. Lo que ya estaba guardado no cambia hasta que alguien escribe. */
export const CampoTexto = ({ alCambiar, ...p }: Omit<ComponentProps<'input'>, 'onChange'> & { alCambiar: (v: string) => void }) =>
  <input autoComplete="off" autoCapitalize="sentences" {...p} {...eventos(alCambiar)} />
export const ParrafoTexto = ({ alCambiar, ...p }: Omit<ComponentProps<'textarea'>, 'onChange'> & { alCambiar: (v: string) => void }) =>
  <textarea autoCapitalize="sentences" {...p} {...eventos(alCambiar)} />
