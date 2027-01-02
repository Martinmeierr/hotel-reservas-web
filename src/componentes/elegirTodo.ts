import type { FocusEvent, MouseEvent } from 'react'

/** Al entrar al campo queda todo elegido, así se escribe encima. En Safari, al soltar el botón del mouse se perdería. */
export const elegirTodo = {
  onMouseDown(e: MouseEvent<HTMLInputElement>) {
    if (document.activeElement === e.currentTarget) return
    e.preventDefault()
    e.currentTarget.focus()
  },
  onFocus(e: FocusEvent<HTMLInputElement>) {
    e.currentTarget.select()
  },
}
