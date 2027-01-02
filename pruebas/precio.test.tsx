/** El precio total se escribe a mano: si cambian las noches se avisa, y al editar hay que confirmarlo. */
import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HOY, elegir, hab, montar } from './ayuda.tsx'

const ventana = () => within(screen.getAllByRole('dialog')[0]!)
const precio = () => ventana().getByLabelText('Precio total de la estadía ($)')
const guardar = () => ventana().getByRole('button', { name: 'Guardar reserva' })
const aviso = () => ventana().queryByText(/Cambiaron las noches/)

async function editar() {
  const t = montar()
  const { id } = t.reservar({})
  t.abrir()
  await t.usuario.click((await screen.findAllByRole('button', { name: /Ana Prueba/ }))[0]!)
  await t.usuario.click(await screen.findByRole('button', { name: 'Editar' }))
  await ventana().findByText(/Habitación 4\./)
  const salida = async (v: string) => {
    await t.usuario.clear(ventana().getByLabelText('Salida'))
    await t.usuario.type(ventana().getByLabelText('Salida'), v)
  }
  return { ...t, id, salida, cambios: () => t.pedidos.filter((p) => p.metodo === 'PATCH').map((p) => p.cuerpo) }
}

describe('al editar', () => {
  it('con el total sin tocar hay que confirmarlo; no se recalcula', async () => {
    const t = await editar()
    await t.salida('2027-01-13')
    expect(await ventana().findByText('Cambiaron las noches: de 2 a 3.')).toBeVisible()
    expect(aviso()?.parentElement?.textContent.replaceAll('\u00a0', ' ')).toContain('El total sigue en $ 50.000.')
    expect(precio()).toHaveValue('50.000')
    expect(guardar()).toBeDisabled()
    await t.usuario.type(precio(), '{Enter}')
    expect(t.cambios()).toEqual([])
    await t.usuario.click(ventana().getByRole('button', { name: 'Confirmar ese total' }))
    await t.usuario.click(guardar())
    await ventana().findByText('Huésped')
    expect(t.cambios()).toEqual([{ salida: '2027-01-13', avisar_choque: true }])
  })
  it('corregirlo alcanza, y volver a las noches de antes quita el aviso', async () => {
    const t = await editar()
    await t.salida('2027-01-13')
    await t.usuario.clear(precio())
    await t.usuario.type(precio(), '70000')
    expect(aviso()).toBeNull()
    await t.salida('2027-01-12')
    expect(ventana().queryByRole('button', { name: 'Confirmar ese total' })).toBeNull()
    expect(guardar()).toBeEnabled()
  })
  it('tocar el total con las fechas a medio cambiar no saltea la confirmación', async () => {
    const t = await editar()
    await t.usuario.clear(ventana().getByLabelText('Salida'))
    await t.usuario.type(precio(), '{Backspace}0')
    expect(precio()).toHaveValue('50.000')
    await t.salida('2027-01-13')
    expect(await ventana().findByText('Cambiaron las noches: de 2 a 3.')).toBeVisible()
    expect(guardar()).toBeDisabled()
  })
})

describe('en el alta', () => {
  it('avisa sin frenar si cambian las noches con el total ya escrito', async () => {
    const t = montar()
    t.abrir()
    await screen.findByRole('tab', { name: /^Faltan entrar/ })
    await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
    await screen.findByText(/habitaciones libres/)
    await elegir(t.usuario, ventana().getByLabelText('Habitación'), hab('4'))
    await t.usuario.type(ventana().getByLabelText('Nombre'), 'Ana')
    await t.usuario.type(precio(), '90000')
    expect(aviso()).toBeNull()
    await t.usuario.clear(ventana().getByLabelText('Salida'))
    await t.usuario.type(ventana().getByLabelText('Salida'), '2027-01-14')
    expect(await ventana().findByText('Cambiaron las noches: de 1 a 4.')).toBeVisible()
    expect(ventana().queryByRole('button', { name: 'Confirmar ese total' })).toBeNull()
    await t.usuario.click(guardar())
    expect(t.pedidos.find((p) => p.metodo === 'POST' && p.ruta === '/api/reservas')?.cuerpo).toMatchObject({ entrada: HOY, salida: '2027-01-14', monto: 90_000 })
  })
})
