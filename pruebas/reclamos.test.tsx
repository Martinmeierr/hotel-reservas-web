import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ListaReclamos, Reclamo } from '../src/api/tiposOperacion.ts'
import type { ReservaDetalle } from '../src/api/tipos.ts'
import { elegir, montar } from './ayuda.tsx'

type T = ReturnType<typeof montar>
const RUTA = { ruta: '#/reclamos' }
const dialogo = () => within(screen.getByRole('dialog'))
const anotar = (t: T, habitacion: string, texto: string, urgente = false) => t.llamar<Reclamo>('POST', '/api/reclamos', { habitacion, texto, urgente })
const textos = () => within(screen.getByRole('region', { name: 'Lista de reclamos' })).queryAllByRole('listitem').map((li) => li.querySelector('.g b')?.textContent)
const fila = (texto: string) => within(screen.getByText(texto).closest('li') as HTMLElement)

describe('reclamos', () => {
  it('alta desde la pantalla: con huésped si está ocupada, urgente primero, y el menú cuenta', async () => {
    const t = montar(RUTA)
    const { id } = t.reservar({ habitacion: '4', nombre: 'Juan Prueba' })
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    anotar(t, '5', 'Falta una almohada')
    t.abrir()
    await screen.findByText('Falta una almohada')
    await t.usuario.click(screen.getByRole('button', { name: '+ Nuevo reclamo' }))
    await t.usuario.click(dialogo().getByRole('button', { name: 'Anotar reclamo' }))
    expect(dialogo().getByRole('alert')).toHaveTextContent('Elegí la habitación.')
    await elegir(t.usuario, dialogo().getByLabelText('Habitación'), '4')
    await t.usuario.type(dialogo().getByLabelText('Qué pasa'), '   ')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Anotar reclamo' }))
    expect(dialogo().getByRole('alert')).toHaveTextContent('Escribí qué pasa.')
    await t.usuario.type(dialogo().getByLabelText('Qué pasa'), 'No sale agua caliente')
    await t.usuario.click(dialogo().getByLabelText('Es urgente'))
    await t.usuario.click(dialogo().getByRole('button', { name: 'Anotar reclamo' }))
    await waitFor(() => expect(textos()).toEqual(['No sale agua caliente', 'Falta una almohada']))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(fila('No sale agua caliente').getByText('Pedido por Juan Prueba · hoy 15:00')).toBeVisible()
    expect(fila('No sale agua caliente').getByText('Urgente')).toBeVisible()
    expect(fila('Falta una almohada').getByText('Anotado hoy 15:00')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Reclamos, 2 pendientes' })).toHaveTextContent('2')
    expect(screen.getByText('2 pendientes')).toBeVisible()
  })

  it('si se corta al anotarlo, no afirma que no se guardó: quedarían dos', async () => {
    const t = montar(RUTA)
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: '+ Nuevo reclamo' }))
    await elegir(t.usuario, dialogo().getByLabelText('Habitación'), '4')
    await t.usuario.type(dialogo().getByLabelText('Qué pasa'), 'Gotea')
    t.control.interceptar = (metodo) => (metodo === 'POST' ? { estado: 503, cuerpo: { error: 'x', mensaje: 'x' } } : undefined)
    await t.usuario.click(dialogo().getByRole('button', { name: 'Anotar reclamo' }))
    expect(await dialogo().findByRole('alert')).toHaveTextContent('No sabemos si se anotó. Fijate en Reclamos antes de repetirlo.')
  })

  it('«Resolver» pide un segundo toque; se puede reabrir', async () => {
    const t = montar(RUTA)
    anotar(t, '4', 'Faltan pilas')
    t.abrir()
    await screen.findByText('Faltan pilas')
    await t.usuario.click(fila('Faltan pilas').getByRole('button', { name: 'Resolver' }))
    expect(t.llamar<ListaReclamos>('GET', '/api/reclamos').pendientes).toBe(1)
    await t.confirmar(/Tocá de nuevo/)
    expect(await waitFor(() => fila('Faltan pilas').getByText('Resuelto hoy 15:00'))).toBeVisible()
    expect(screen.getByText('Sin pendientes')).toBeVisible()
    await waitFor(() => expect(screen.getByRole('link', { name: 'Reclamos' })).toBeVisible())
    await t.usuario.click(fila('Faltan pilas').getByRole('button', { name: 'Reabrir' }))
    await waitFor(() => fila('Faltan pilas').getByRole('button', { name: 'Resolver' }))
    expect(screen.getByRole('link', { name: 'Reclamos, 1 pendiente' })).toBeVisible()
  })

  it('filtra por estado, habitación y fechas', async () => {
    const t = montar(RUTA)
    t.reloj.hoy = '2027-01-08'
    anotar(t, '4', 'Viejo pendiente')
    const hecho = anotar(t, '5', 'Cambiar lámpara')
    t.reloj.hoy = '2027-01-09'
    t.llamar('POST', `/api/reclamos/${hecho.id}/resolver`)
    t.reloj.hoy = '2027-01-10'
    anotar(t, '5', 'Nuevo pendiente')
    t.abrir()
    await waitFor(() => expect(textos()).toEqual(['Viejo pendiente', 'Nuevo pendiente', 'Cambiar lámpara']))
    await elegir(t.usuario, screen.getByLabelText('Estado'), 'Pendientes')
    await waitFor(() => expect(textos()).toEqual(['Viejo pendiente', 'Nuevo pendiente']))
    await elegir(t.usuario, screen.getByLabelText('Estado'), 'Resueltos')
    await waitFor(() => expect(textos()).toEqual(['Cambiar lámpara']))
    await elegir(t.usuario, screen.getByLabelText('Estado'), 'Todos')
    await elegir(t.usuario, screen.getByLabelText('Habitación'), '5')
    await waitFor(() => expect(textos()).toEqual(['Nuevo pendiente', 'Cambiar lámpara']))
    expect(screen.getByText('2 pendientes'), 'el total no depende del filtro').toBeVisible()
    // Los resueltos van por el día en que se resolvieron.
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2027-01-09' } })
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2027-01-09' } })
    await waitFor(() => expect(textos()).toEqual(['Cambiar lámpara']))
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2027-01-08' } })
    expect(screen.getByRole('alert')).toHaveTextContent('«Hasta» es anterior a «Desde».')
  })

  it('aviso en el Tablero y marcas en Limpieza y Habitaciones, que llevan a los de esa habitación', async () => {
    const t = montar()
    anotar(t, '4', 'Faltan pilas')
    anotar(t, '4', 'Sin agua', true)
    anotar(t, '5', 'Otra cosa')
    t.llamar('POST', '/api/limpieza/4/lista')
    t.abrir()
    await t.usuario.click(await screen.findByRole('tab', { name: /^Avisos/ }))
    const avisos = within(screen.getByRole('tabpanel', { name: 'Avisos' }))
    expect(avisos.getAllByRole('link', { name: /Reclamo/ })).toHaveLength(3)
    await t.usuario.click(avisos.getByRole('link', { name: /Faltan pilas/ }))
    await waitFor(() => expect(textos()).toEqual(['Sin agua', 'Faltan pilas']))
    await t.usuario.click(screen.getByRole('link', { name: 'Habitaciones' }))
    const cuatro = within(await screen.findByRole('article', { name: 'Habitación 4' }))
    expect(await cuatro.findByRole('link', { name: '2 reclamos · urgente' })).toHaveAttribute('href', '#/reclamos?habitacion=4')
    expect(within(screen.getByRole('article', { name: 'Habitación 6' })).queryByRole('link')).toBeNull()
    await t.usuario.click(screen.getByRole('link', { name: 'Limpieza' }))
    expect(await within(await screen.findByRole('article', { name: 'Habitación 4' })).findByRole('link', { name: '2 reclamos · urgente' })).toBeVisible()
  })
})

describe('check-in con reclamos pendientes', () => {
  async function abrirReserva(t: T) {
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de/ }))
    await dialogo().findByRole('button', { name: 'Hacer check-in' })
  }

  it('los muestra, pide un segundo toque y no lo impide', async () => {
    const t = montar({ ruta: '#/reservas' })
    const { id } = t.reservar({})
    anotar(t, '4', 'No anda el control')
    await abrirReserva(t)
    expect(dialogo().getByText('La habitación tiene 1 reclamo pendiente.')).toBeVisible()
    expect(dialogo().getByText('No anda el control')).toBeVisible()
    await t.usuario.dblClick(dialogo().getByRole('button', { name: 'Hacer check-in' }))
    expect(t.llamar<ReservaDetalle>('GET', `/api/reservas/${id}`).estado).toBe('reservada')
    await t.confirmar(/¿Ingresar igual\?/)
    expect(await dialogo().findByText('Alojado')).toBeVisible()
    expect(dialogo().getByText('No anda el control')).toBeVisible()
  })

  it('sin reclamos, o sin el dato en una respuesta vieja, es un toque', async () => {
    const t = montar({ ruta: '#/reservas' })
    const { id } = t.reservar({})
    const { reclamos: _, ...vieja } = t.llamar<ReservaDetalle>('GET', `/api/reservas/${id}`)
    t.control.interceptar = (m, r) => (m === 'GET' && r === `/api/reservas/${id}` ? { estado: 200, cuerpo: vieja } : undefined)
    await abrirReserva(t)
    expect(dialogo().queryByText(/reclamo/i)).toBeNull()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Hacer check-in' }))
    await waitFor(() => expect(t.llamar<ReservaDetalle>('GET', `/api/reservas/${id}`).estado).toBe('alojado'))
  })
})
