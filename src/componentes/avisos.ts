import { useSyncExternalStore } from 'react'

/** Aviso breve abajo al centro. Dura 2,6 segundos. */
interface Aviso { id: number; texto: string }
let actual: Aviso | null = null
let reloj: ReturnType<typeof setTimeout> | undefined
const oyentes = new Set<() => void>()
const emitir = () => oyentes.forEach((f) => f())

export function avisar(texto: string) {
  actual = { id: (actual?.id ?? 0) + 1, texto }
  emitir()
  clearTimeout(reloj)
  reloj = setTimeout(() => {
    actual = null
    emitir()
  }, 2600)
}

export const useAviso = () =>
  useSyncExternalStore((f) => {
    oyentes.add(f)
    return () => void oyentes.delete(f)
  }, () => actual)
