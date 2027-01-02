import { useSyncExternalStore } from 'react'

/** Tema y menú se recuerdan en este navegador. Si no hay almacenamiento, duran lo que la pestaña. */
type Tema = 'claro' | 'oscuro'

function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave)
  } catch {
    return null
  }
}
function guardar(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor)
  } catch {
    // Sin almacenamiento no se recuerda, pero funciona.
  }
}

const oyentes = new Set<() => void>()
const suscribir = (f: () => void) => {
  oyentes.add(f)
  return () => void oyentes.delete(f)
}
const sistema = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null

const guardado = leer('hotel-tema')
let elegido: Tema | null = guardado === 'claro' || guardado === 'oscuro' ? guardado : null
let mini = leer('hotel-menu') === 'mini'

const temaActual = (): Tema => elegido ?? (sistema?.matches ? 'oscuro' : 'claro')

export function aplicarTema() {
  document.documentElement.classList.toggle('tema-oscuro', temaActual() === 'oscuro')
}
function avisar() {
  aplicarTema()
  oyentes.forEach((f) => f())
}
sistema?.addEventListener('change', avisar)

export const useTema = (): Tema => useSyncExternalStore(suscribir, temaActual)
export function alternarTema() {
  elegido = temaActual() === 'oscuro' ? 'claro' : 'oscuro'
  guardar('hotel-tema', elegido)
  avisar()
}

/** En qué se imprime el comprobante. */
export type Papel = 'cortado' | 'a4'
let papel: Papel = leer('hotel-papel') === 'a4' ? 'a4' : 'cortado'
export const usePapel = (): Papel => useSyncExternalStore(suscribir, () => papel)
export function elegirPapel(p: Papel) {
  papel = p
  guardar('hotel-papel', p)
  avisar()
}
/** El aviso de los encabezados del navegador se muestra una sola vez. */
let avisado = leer('hotel-aviso-impresion') === 'visto'
export const avisoImpresion = {
  visto: (): boolean => avisado,
  anotar: () => {
    avisado = true
    guardar('hotel-aviso-impresion', 'visto')
  },
}

export const useMenuMini = (): boolean => useSyncExternalStore(suscribir, () => mini)
export function alternarMenu() {
  mini = !mini
  guardar('hotel-menu', mini ? 'mini' : 'full')
  avisar()
}

/** La pestaña del Tablero que se estaba mirando. */
export const PESTANAS = ['entrar', 'salir', 'alojados', 'avisos'] as const
export type Pestana = (typeof PESTANAS)[number]
let pestana: Pestana = PESTANAS.find((p) => p === leer('hotel-tablero')) ?? 'entrar'
export const usePestana = (): Pestana => useSyncExternalStore(suscribir, () => pestana)
export function elegirPestana(p: Pestana) {
  pestana = p
  guardar('hotel-tablero', p)
  avisar()
}
