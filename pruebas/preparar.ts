import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { elegirPestana } from '../src/lib/preferencias.ts'

// jsdom no implementa del todo los diálogos modales.
HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.show = function (this: HTMLDialogElement) {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
  this.removeAttribute('open')
}
window.scrollTo = () => undefined
// Sin la capa superior, jsdom dejaría escondida para siempre la lista de los selectores.
HTMLElement.prototype.showPopover = function (this: HTMLElement) {
  if (this.classList.contains('selector-lista')) this.removeAttribute('popover')
}
// Tampoco trae lo que la lista de los selectores usa para medirse y para seguir el puntero.
Element.prototype.scrollIntoView = () => undefined
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => undefined
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

afterEach(() => {
  elegirPestana('entrar')
  cleanup()
  vi.unstubAllGlobals()
})
