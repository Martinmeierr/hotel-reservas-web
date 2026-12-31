/** La firma que da la API, y el nombre que lleva la página mientras se imprime. */
import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { montar } from './ayuda.tsx'

const TITULO = 'Comprobante - Ana Prueba - 10-01-2027'
const ventana = () => within(screen.getByRole('dialog'))
const imprimir = () => ventana().getByRole('button', { name: 'Imprimir' })
const hojaImpresa = () => document.querySelector('.cmp-print')

async function escena(antes?: (t: ReturnType<typeof montar>) => void) {
  const t = montar({ ruta: '#/reservas' })
  t.reservar({})
  antes?.(t)
  t.abrir()
  const ver = async () => {
    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))
    await t.usuario.click(await screen.findByRole('button', { name: 'Ver comprobante' }))
  }
  await ver()
  return t
}
beforeEach(() => sessionStorage.clear())

describe('firma', () => {
  it('no se imprime hasta que llega; después sale en la hoja, y se pide una sola vez', async () => {
    let soltar = () => {}
    const espera = new Promise<void>((r) => { soltar = r })
    const t = await escena((t) => {
      t.control.interceptar = (_, ruta) => (ruta === '/api/firma' ? espera.then(() => ({ estado: 200, cuerpo: { imagen: 'data:image/png;base64,AAAA' } })) : undefined)
    })
    expect(await ventana().findByRole('article')).toBeVisible()
    expect(imprimir()).toBeDisabled()
    expect(ventana().getByRole('button', { name: 'Descargar PDF' })).toBeDisabled()
    expect(hojaImpresa()).toBeNull()
    expect(ventana().getByText('Trayendo la firma del hotel…')).toBeVisible()
    soltar()
    await waitFor(() => expect(imprimir()).toBeEnabled())
    expect(hojaImpresa()?.querySelector('img[alt="Firma"]')).toHaveAttribute('src', 'data:image/png;base64,AAAA')
    // Un cambio refresca todo, menos la firma.
    await t.usuario.click(ventana().getByRole('button', { name: 'Cerrar' }))
    await t.usuario.click(await screen.findByRole('button', { name: 'Cargar seña' }))
    await t.usuario.type(screen.getByLabelText('Monto de la seña ($)'), '0')
    await t.usuario.click(screen.getByRole('button', { name: 'Guardar seña' }))
    await t.usuario.click(await screen.findByRole('button', { name: 'Ver comprobante' }))
    await waitFor(() => expect(imprimir()).toBeEnabled())
    expect(t.pedidos.filter((p) => p.ruta === '/api/firma')).toHaveLength(1)
  })

  it('si no se puede traer, avisa y deja imprimir con la línea en blanco', async () => {
    const t = await escena((t) => {
      t.control.interceptar = (_, ruta) => (ruta === '/api/firma' ? { estado: 404, cuerpo: { error: 'sin_firma', mensaje: 'No está cargada la firma del hotel' } } : undefined)
    })
    expect(await ventana().findByText('No se pudo traer la firma del hotel.')).toBeVisible()
    await waitFor(() => expect(imprimir()).toBeEnabled())
    expect(hojaImpresa()?.querySelector('.cmp-firma i')).not.toBeNull()
    expect(hojaImpresa()?.querySelector('img[alt="Firma"]')).toBeNull()
    t.control.interceptar = undefined
    await t.usuario.click(ventana().getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(hojaImpresa()?.querySelector('img[alt="Firma"]')).not.toBeNull())
    expect(ventana().queryByText('No se pudo traer la firma del hotel.')).toBeNull()
  })
})

describe('título de la página al imprimir', () => {
  async function listo(print: () => void) {
    vi.stubGlobal('print', print)
    const t = await escena()
    await waitFor(() => expect(imprimir()).toBeEnabled())
    const antes = document.title
    return { ...t, antes, tocar: async () => {
      await t.usuario.click(imprimir())
      const entendido = screen.queryByRole('button', { name: 'Entendido, imprimir' })
      if (entendido) await t.usuario.click(entendido)
    } }
  }

  it('es el nombre del archivo, también si print() no frena, y vuelve al terminar o cancelar', async () => {
    let alImprimir = ''
    const t = await listo(() => { alImprimir = document.title })
    expect(screen.getByRole('dialog', { name: TITULO })).toBeVisible()
    await t.tocar()
    await waitFor(() => expect(alImprimir).toBe(TITULO))
    // No frenó: el título sigue puesto hasta que el navegador avisa.
    expect(document.title).toBe(TITULO)
    window.dispatchEvent(new Event('afterprint'))
    expect(document.title).toBe(t.antes)
  })

  it('si print() falla, vuelve y avisa', async () => {
    const t = await listo(() => { throw new Error('No hay impresora.') })
    await t.tocar()
    expect(await ventana().findByText('No hay impresora.')).toBeVisible()
    expect(document.title).toBe(t.antes)
  })

  it('si mientras se imprime se cambia de pantalla, queda el título de la nueva', async () => {
    await listo(() => {})
    window.dispatchEvent(new Event('beforeprint'))
    document.title = 'Tablero · Hotel'
    window.dispatchEvent(new Event('afterprint'))
    expect(document.title).toBe('Tablero · Hotel')
  })

  it('con Ctrl+P también, y cerrar la vista lo devuelve', async () => {
    const t = await listo(() => {})
    window.dispatchEvent(new Event('beforeprint'))
    expect(document.title).toBe(TITULO)
    window.dispatchEvent(new Event('afterprint'))
    expect(document.title).toBe(t.antes)
    window.dispatchEvent(new Event('beforeprint'))
    await t.usuario.click(ventana().getByRole('button', { name: 'Cerrar' }))
    expect(document.title).toBe(t.antes)
  })
})
