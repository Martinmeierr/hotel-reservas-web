import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { montar, elegir, hab } from './ayuda.tsx'

const fuentes = import.meta.glob<string>('../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
const dialogo = () => within(screen.getByRole('dialog'))
const habitacion = () => dialogo().getByLabelText('Habitación')

async function abrirAlta() {
  const t = montar()
  t.abrir()
  await screen.findByRole('tab', { name: /^Faltan entrar/ })
  await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
  await screen.findByText(/habitaciones libres/)
  return t
}

describe('Selector', () => {
  it('es el único desplegable: ningún <select> ni <datalist> suelto en src', () => {
    const sueltos = Object.entries(fuentes)
      .filter(([archivo, texto]) => !archivo.endsWith('/componentes/Selector.tsx') && /<select\b|<datalist\b|createElement\(['"](select|datalist)/.test(texto))
      .map(([archivo]) => archivo)
    expect(Object.keys(fuentes).length).toBeGreaterThan(20)
    expect(sueltos).toEqual([])
  })

  it('sin elegir lo dice, y el texto elegido queda como descripción del campo', async () => {
    const t = await abrirAlta()
    expect(habitacion()).toHaveTextContent('Elegir habitación…')
    expect(habitacion()).toHaveAttribute('data-vacio')
    await elegir(t.usuario, habitacion(), hab('4'))
    expect(habitacion()).not.toHaveAttribute('data-vacio')
    expect(habitacion()).toHaveAccessibleName('Habitación')
    expect(habitacion()).toHaveAccessibleDescription(/^4 · /)
    expect(habitacion()).toHaveFocus()
  })

  it.each(['{Enter}', ' ', '{ArrowDown}'])('con %j abre la lista y no envía el formulario; Escape la cierra sin cambiar', async (tecla) => {
    const t = await abrirAlta()
    habitacion().focus()
    await t.usuario.keyboard(tecla)
    expect(await screen.findByRole('listbox')).toBeInTheDocument()
    await t.usuario.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
    expect(habitacion()).toHaveTextContent('Elegir habitación…')
    expect(habitacion()).toHaveFocus()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(t.pedidos.some((p) => p.metodo === 'POST' && p.ruta === '/api/reservas')).toBe(false)
  })

  it('un refresco con la lista abierta no la cierra; la elegida que se ocupó se sigue viendo, marcada', async () => {
    const t = await abrirAlta()
    await elegir(t.usuario, habitacion(), hab('4'))
    await t.usuario.click(habitacion())
    await screen.findByRole('listbox')
    t.reservar({ habitacion: '4', nombre: 'Se Adelantó' })
    window.dispatchEvent(new Event('visibilitychange'))
    const ocupada = await screen.findByRole('option', { name: /^4 · .* Ocupada: Se Adelantó$/ })
    expect(ocupada).toHaveAttribute('aria-disabled', 'true')
    expect(ocupada).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(dialogo().getByRole('button', { name: /^Habitación$/, hidden: true })).toHaveTextContent(/^4 · /)
    expect(document.querySelector('.selector[aria-invalid="true"]')).toHaveTextContent(/^4 · /)
  })

  it('la elegida en otra línea de la misma reserva queda en la lista con el motivo', async () => {
    const t = await abrirAlta()
    await elegir(t.usuario, habitacion(), hab('4'))
    await t.usuario.click(dialogo().getByRole('button', { name: 'Agregar otra habitación' }))
    await t.usuario.click(dialogo().getByLabelText('Habitación 2'))
    const repetida = await screen.findByRole('option', { name: /^4 · .* Ya elegida en esta reserva$/ })
    expect(repetida).toHaveAttribute('aria-disabled', 'true')
    await t.usuario.click(repetida)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
  })
})
