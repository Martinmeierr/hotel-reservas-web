import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { montar } from './ayuda.tsx'

const boton = () => screen.getByRole('button', { name: /^Pantalla completa/ })
const esperar = async () => {
  const e = montar({ ruta: '#/planilla' })
  const r = e.abrir()
  await screen.findByRole('region', { name: /^Planilla del/ })
  return { ...e, hoja: () => r.container.querySelector('.hoja'), leyendas: () => r.container.querySelectorAll('.legend') }
}

describe('planilla en pantalla completa', () => {
  it('es el mismo botón en las dos vistas, y el foco queda en él', async () => {
    const e = await esperar()
    const b = boton()
    expect(b).toHaveAttribute('aria-pressed', 'false')
    expect(b).toHaveAccessibleName('Pantalla completa')
    expect(screen.queryByRole('button', { name: '+ Nueva reserva' })).toBeNull()
    expect(e.leyendas()).toHaveLength(1)
    await e.usuario.click(b)
    expect(boton()).toBe(b)
    expect(b).toHaveFocus()
    expect(b).toHaveAttribute('aria-pressed', 'true')
    expect(b).toHaveAccessibleName(/^Pantalla completa: ?Salir$/)
    expect(e.hoja()).toHaveClass('completa')
    expect(e.leyendas()).toHaveLength(1)
    await e.usuario.keyboard('{Enter}')
    expect(b).toHaveAttribute('aria-pressed', 'false')
  })

  it('Esc sale, salvo que la tecla ya esté usada o venga repetida', async () => {
    const e = await esperar()
    await e.usuario.click(boton())
    const tecla = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    tecla.preventDefault()
    fireEvent(document.body, tecla)
    fireEvent.keyDown(document.body, { key: 'Escape', repeat: true })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(boton()).toHaveAttribute('aria-pressed', 'true')
    await e.usuario.keyboard('{Escape}')
    expect(boton()).toHaveAttribute('aria-pressed', 'false')
  })

  it('«+ Nueva reserva» abre el alta, y con ella abierta Esc no sale', async () => {
    const e = await esperar()
    await e.usuario.click(boton())
    await e.usuario.click(screen.getByRole('button', { name: '+ Nueva reserva' }))
    expect(await screen.findByRole('dialog', { name: 'Nueva reserva' })).toBeVisible()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(boton()).toHaveAttribute('aria-pressed', 'true')
  })

  it('al volver de otro módulo abre en la vista normal', async () => {
    const e = await esperar()
    await e.usuario.click(boton())
    location.hash = '#/reservas'
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Pantalla completa/ })).toBeNull())
    location.hash = '#/planilla'
    expect(await screen.findByRole('button', { name: /^Pantalla completa/ })).toHaveAttribute('aria-pressed', 'false')
  })
})
