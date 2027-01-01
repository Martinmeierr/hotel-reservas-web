import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cerrar, turnoDe } from '../src/lib/recordatorio.ts'
import { montar } from './ayuda.tsx'

const enElHotel = (hora: string, dia = '2027-01-10') => new Date(`${dia}T${hora}-03:00`)

describe('turnoDe', () => {
  it.each([
    ['00:00:00', null], ['13:00:00', null], ['16:00:00', null], ['17:59:59', null], ['18:00:00', 18], ['18:59:59', 18], ['19:00:00', 19], ['19:59:59', 19], ['20:00:00', 20], ['23:59:59', 20],
  ])('a las %s: %s', (hora, turno) => expect(turnoDe(enElHotel(hora))?.hora ?? null).toBe(turno))
  it('manda la hora del hotel y cada día es otro', () => {
    expect(turnoDe(new Date('2027-01-11T02:30:00Z'))).toEqual({ hora: 20, clave: '2027-01-10/20' })
    expect(turnoDe(enElHotel('18:00:00', '2027-01-11'))?.clave).toBe('2027-01-11/18')
  })
})

describe('el cartel de medialunas', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  const cartel = () => screen.queryByRole('alert', { name: 'Recordatorio de medialunas', hidden: true })
  const dentro = async () => within(await screen.findByRole('alert', { name: 'Recordatorio de medialunas', hidden: true }))
  const preparar = (hora: string, ruta = '#/cobros') => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: enElHotel(hora) })
    const t = montar({ ruta, recordatorio: true })
    t.reservar({ desayuno: true, pax: 13 })
    return t
  }
  const pasarA = (hora: string, dia?: string) => act(async () => {
    vi.setSystemTime(enElHotel(hora, dia))
    await vi.advanceTimersByTimeAsync(21_000)
  })

  it('sale a las 18, a las 19 y a las 20, aunque se haya cerrado el anterior, y al otro día de nuevo', async () => {
    const t = preparar('17:58:00')
    t.abrir()
    await screen.findByRole('heading', { name: 'Cobros' })
    expect(cartel()).toBeNull()
    for (const [hora, dia] of [['18', '2027-01-10'], ['19', '2027-01-10'], ['20', '2027-01-10'], ['18', '2027-01-11']] as const) {
      await pasarA(`${hora}:00:00`, dia)
      const c = await dentro()
      expect(c.getByText(`Recordatorio de las ${hora}`)).toBeVisible()
      await t.usuario.click(c.getByRole('button', { name: 'Entendido' }))
      expect(cartel()).toBeNull()
      await pasarA(`${hora}:40:00`, dia)
      expect(cartel(), 'cerrado, no vuelve hasta el siguiente').toBeNull()
    }
  })

  it('sin cerrar queda a la vista, y el siguiente lo reemplaza: nunca hay dos', async () => {
    const t = preparar('18:30:00')
    t.abrir()
    expect((await dentro()).getByText('Recordatorio de las 18')).toBeVisible()
    await pasarA('19:00:00')
    expect((await dentro()).getByText('Recordatorio de las 19')).toBeVisible()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    await pasarA('00:00:10', '2027-01-11')
    expect(cartel()).toBeNull()
  })

  it('dice cuánto pedir y abre el pedido', async () => {
    const t = preparar('18:05:00')
    t.abrir()
    const c = await dentro()
    expect(await c.findByText('Comprar 3 docenas de medialunas para mañana')).toBeVisible()
    await t.usuario.click(c.getByRole('button', { name: 'Ver el pedido' }))
    const d = await screen.findByRole('dialog', { name: /^Medialunas para mañana/ })
    expect(cartel(), 'mirarlo no es pedirlo').not.toBeNull()
    await t.usuario.click(within(d).getByRole('button', { name: 'Ya pedido' }))
    await waitFor(() => expect(cartel()).toBeNull())
  })

  it('si no se puede leer la cuenta, recuerda igual', async () => {
    const t = preparar('18:05:00')
    t.control.interceptar = (_, ruta) => (ruta.startsWith('/api/medialunas') ? { estado: 500, cuerpo: { error: 'x', mensaje: 'x' } } : undefined)
    t.abrir()
    expect((await dentro()).getByText('Hacer el pedido de medialunas')).toBeVisible()
  })

  it('con una reserva a medio cargar no la toca, y el cartel queda', async () => {
    const t = preparar('17:59:50')
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: /Nueva reserva/i }))
    const nombre = await within(screen.getByRole('dialog')).findByLabelText(/^Nombre/)
    await t.usuario.type(nombre, 'Marta')
    await pasarA('18:00:00')
    const c = await dentro()
    await t.usuario.click(c.getByRole('button', { name: 'Ver el pedido', hidden: true }))
    expect(nombre).toHaveValue('Marta')
    expect(cartel()).not.toBeNull()
  })

  it('«Ya pedido» lo anota para todo el hotel, y ese día no vuelve a salir; al otro día sí', async () => {
    const t = preparar('18:05:00', '#/tablero')
    t.reloj.momento = '2027-01-10T18:05:00'
    t.abrir()
    const c = await dentro()
    await t.usuario.click(await c.findByRole('button', { name: 'Ya pedido' }))
    await waitFor(() => expect(cartel()).toBeNull())
    expect(t.pedidos.find((p) => p.metodo === 'PUT')).toMatchObject({ ruta: '/api/medialunas/pedido', cuerpo: { fecha: '2027-01-11', pedido: true } })
    expect(await screen.findByText('Ya pedido, a las 18:05')).toBeVisible()
    for (const h of ['19', '20']) {
      await pasarA(`${h}:00:00`)
      expect(cartel(), h).toBeNull()
    }
    t.reloj.momento = '2027-01-11T18:00:00'
    await pasarA('18:00:00', '2027-01-11')
    await dentro()
  })

  it('pedido desde otro dispositivo, no aparece ni un instante', async () => {
    const t = preparar('18:05:00')
    t.llamar('PUT', '/api/medialunas/pedido', { fecha: '2027-01-11', pedido: true })
    t.abrir()
    await waitFor(() => expect(t.pedidos.some((p) => p.ruta === '/api/medialunas')).toBe(true))
    await pasarA('18:06:00')
    expect(cartel()).toBeNull()
  })

  it('lo pedido ayer no tapa el de hoy, aunque al despertar no haya conexión', async () => {
    const t = preparar('20:30:00')
    t.reloj.momento = '2027-01-10T20:30:00'
    t.llamar('PUT', '/api/medialunas/pedido', { fecha: '2027-01-11', pedido: true })
    t.abrir()
    await waitFor(() => expect(t.pedidos.some((p) => p.ruta === '/api/medialunas')).toBe(true))
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(cartel()).toBeNull()
    t.control.interceptar = () => ({ estado: 503, cuerpo: { error: 'x', mensaje: 'x' } })
    await pasarA('18:30:00', '2027-01-11')
    await dentro()
  })

  it('si no se pudo anotar lo dice, y el cartel queda', async () => {
    const t = preparar('18:05:00')
    t.control.interceptar = (metodo) => (metodo === 'PUT' ? { estado: 409, cuerpo: { error: 'pedido_de_otro_dia', mensaje: 'El día cambió: revisá el pedido y marcalo de nuevo.' } } : undefined)
    t.abrir()
    const c = await dentro()
    await t.usuario.click(await c.findByRole('button', { name: 'Ya pedido' }))
    expect(await c.findByText(/El día cambió/)).toBeVisible()
    expect(cartel()).not.toBeNull()
  })

  it('en el detalle se marca y se deshace, y al deshacer vuelve a recordar', async () => {
    const t = preparar('18:05:00')
    t.reloj.momento = '2027-01-10T18:05:00'
    t.llamar('PUT', '/api/medialunas/pedido', { fecha: '2027-01-11', pedido: true })
    t.abrir()
    location.hash = '#/tablero'
    await t.usuario.click(await screen.findByRole('button', { name: 'Ver detalle' }))
    const d = within(await screen.findByRole('dialog'))
    expect(await d.findByText('Ya pedido, a las 18:05')).toBeVisible()
    await t.usuario.click(d.getByRole('button', { name: 'Deshacer' }))
    expect(await d.findByRole('button', { name: 'Ya pedido' })).toBeVisible()
    await waitFor(() => expect(cartel()).not.toBeNull())
  })

  it('cerrado en otra pestaña, se va de ésta; y sin almacenamiento tampoco se repite', async () => {
    const t = preparar('18:05:00')
    t.abrir()
    await dentro()
    cerrar(turnoDe(new Date())!)
    await pasarA('18:06:00')
    expect(cartel()).toBeNull()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('sin almacenamiento') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('sin almacenamiento') })
    await pasarA('19:00:00')
    await t.usuario.click((await dentro()).getByRole('button', { name: 'Entendido' }))
    await pasarA('19:10:00')
    await waitFor(() => expect(cartel()).toBeNull())
  })
})
