/** «Sacar de servicio»: sin fecha de vuelta, o por unos días (que es un bloqueo). */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Bloqueo, Habitacion } from '../src/api/tipos.ts'
import { HOY, montar } from './ayuda.tsx'

const ventana = () => within(screen.getByRole('dialog'))
const llano = (t: string | null | undefined) => (t ?? '').replaceAll('\u00a0', ' ')
const tarjeta = (n: string) => screen.getByRole('article', { name: `Habitación ${n}` })

async function escena(antes?: (t: ReturnType<typeof montar>) => void) {
  const t = montar({ ruta: '#/habitaciones' })
  antes?.(t)
  t.abrir()
  await screen.findByRole('article', { name: 'Habitación 18' })
  return {
    ...t,
    abrirSacar: () => t.usuario.click(screen.getByRole('button', { name: 'Sacar de servicio la 18' })),
    sacar: () => t.usuario.click(ventana().getByRole('button', { name: 'Sacar de servicio' })),
    porDias: () => t.usuario.click(ventana().getByRole('radio', { name: 'Por unos días' })),
    fechas(desde: string, hasta: string) {
      fireEvent.change(ventana().getByLabelText('Desde'), { target: { value: desde } })
      fireEvent.change(ventana().getByLabelText('Vuelve a estar libre el'), { target: { value: hasta } })
    },
    cambios: () => t.pedidos.filter((p) => p.metodo !== 'GET'),
    bloqueos: () => t.llamar<{ bloqueos: Bloqueo[] }>('GET', '/api/bloqueos').bloqueos,
    hab18: () => t.llamar<{ habitaciones: Habitacion[] }>('GET', '/api/habitaciones').habitaciones.find((h) => h.numero === '18')!,
  }
}

describe('sacar de servicio', () => {
  it('hasta volver a habilitarla: como antes, y se habilita con un toque', async () => {
    const t = await escena()
    await t.abrirSacar()
    expect(ventana().getByRole('radio', { name: 'Hasta que la vuelva a habilitar' })).toBeChecked()
    expect(ventana().queryByLabelText('Desde')).toBeNull()
    await t.sacar()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(t.cambios().map((p) => [p.metodo, p.ruta, p.cuerpo])).toEqual([['PATCH', '/api/habitaciones/18', { activa: false }]])
    await t.usuario.click(await within(tarjeta('18')).findByRole('button', { name: 'Volver a habilitar' }))
    await waitFor(() => expect(t.hab18().activa).toBe(true))
  })

  it('por unos días: pide motivo, bloquea y la tarjeta dice hasta cuándo', async () => {
    const t = await escena()
    await t.abrirSacar()
    await t.porDias()
    t.fechas(HOY, '2027-01-15')
    await ventana().findByText(/Queda fuera de servicio 5 noches/)
    await t.sacar()
    expect(ventana().getByRole('alert')).toHaveTextContent('Falta el motivo.')
    expect(t.cambios()).toEqual([])
    await t.usuario.type(ventana().getByLabelText('Motivo'), '  Pintura ')
    await t.sacar()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(t.cambios()[0]?.cuerpo).toEqual({ habitacion: '18', desde: HOY, hasta: '2027-01-15', motivo: 'Pintura' })
    await waitFor(() => expect(tarjeta('18')).toHaveTextContent('Fuera de servicio hasta el 15/1'))
    expect(tarjeta('18')).toHaveTextContent('Pintura')
    expect(t.hab18().activa).toBe(true)
  })

  it('uno que empieza más adelante no marca la tarjeta todavía', async () => {
    await escena((t) => t.llamar('POST', '/api/bloqueos', { habitacion: '18', desde: '2027-01-20', hasta: '2027-01-22', motivo: 'Aire' }))
    await screen.findByText('Aire')
    expect(tarjeta('18')).toHaveTextContent('Libre')
    expect(tarjeta('18')).not.toHaveTextContent('Fuera de servicio')
  })

  it('con una reserva en esos días dice cuál y no bloquea', async () => {
    const t = await escena((t) => t.reservar({ habitacion: '18', entrada: '2027-01-14', salida: '2027-01-16' }))
    await t.abrirSacar()
    await t.porDias()
    t.fechas('2027-01-13', '2027-01-15')
    await waitFor(() => expect(llano(ventana().getByRole('status').textContent)).toMatch(/La 18 ya está tomada del .*14\/1 al .*16\/1 \(Ana Prueba\)/))
    await t.usuario.type(ventana().getByLabelText('Motivo'), 'Pintura{Enter}')
    expect(ventana().getByRole('button', { name: 'Sacar de servicio' })).toBeDisabled()
    expect(t.bloqueos()).toEqual([])
    // Hasta el día en que entra sí se puede.
    t.fechas('2027-01-13', '2027-01-14')
    await ventana().findByText(/Habitación 18 libre/)
  })

  it('si no se puede controlar si está libre, lo dice y deja probar de nuevo', async () => {
    const t = await escena()
    t.control.interceptar = (_, ruta) => (ruta.startsWith('/api/disponibilidad') ? { estado: 400, cuerpo: { error: 'x', mensaje: 'Algo falló.' } } : undefined)
    await t.abrirSacar()
    await t.porDias()
    expect(await ventana().findByRole('alert')).toHaveTextContent('No se pudo controlar si está libre. Algo falló.')
    t.control.interceptar = undefined
    await t.usuario.click(ventana().getByRole('button', { name: 'Probar de nuevo' }))
    expect(await ventana().findByText(/Queda fuera de servicio 1 noche/)).toBeVisible()
  })

  it('sin fecha de vuelta y con reservas: lo rechaza y lo dice adentro', async () => {
    const t = await escena((t) => t.reservar({ habitacion: '18', entrada: '2027-01-14', salida: '2027-01-16' }))
    await t.abrirSacar()
    await t.sacar()
    expect(await ventana().findByRole('alert')).toHaveTextContent('No se sacó de servicio. La 18 tiene reservas')
    expect(t.hab18().activa).toBe(true)
  })
})
