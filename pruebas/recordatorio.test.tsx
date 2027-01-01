import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cerrar, turnoDe } from '../src/lib/recordatorio.ts'
import { montar } from './ayuda.tsx'

const enElHotel = (hora: string, dia = '2027-01-10') => new Date(`${dia}T${hora}-03:00`)

describe('turnoDe', () => {
  it.each([
    ['00:00:00', null], ['12:59:59', null], ['13:00:00', 13], ['15:59:59', 13], ['16:00:00', 16], ['17:59:59', 16], ['18:00:00', 18], ['23:59:59', 18],
  ])('a las %s: %s', (hora, turno) => expect(turnoDe(enElHotel(hora))?.hora ?? null).toBe(turno))
  it('manda la hora del hotel y cada día es otro', () => {
    expect(turnoDe(new Date('2027-01-11T02:30:00Z'))).toEqual({ hora: 18, clave: '2027-01-10/18' })
    expect(turnoDe(enElHotel('13:00:00', '2027-01-11'))?.clave).toBe('2027-01-11/13')
  })
})

describe('el cartel de medialunas', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  /** Por su clase: el pedido también es un diálogo de medialunas. */
  const cartel = () => document.querySelector<HTMLElement>('dialog.cartel')
  const dentro = async () => {
    await waitFor(() => expect(cartel()).not.toBeNull())
    return within(cartel()!)
  }
  /** Los botones valen pasado un instante. */
  const tocar = async (t: ReturnType<typeof montar>, nombre: string) => {
    const b = (await dentro()).getByRole('button', { name: nombre })
    await waitFor(() => expect(b).toHaveAttribute('aria-disabled', 'false'))
    await t.usuario.click(b)
  }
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

  it('sale a las 13, a las 16 y a las 18, aunque se haya cerrado el anterior, y al otro día de nuevo', async () => {
    const t = preparar('12:58:00')
    t.abrir()
    await screen.findByRole('heading', { name: 'Cobros' })
    expect(cartel()).toBeNull()
    for (const [hora, dia] of [['13', '2027-01-10'], ['16', '2027-01-10'], ['18', '2027-01-10'], ['13', '2027-01-11']] as const) {
      await pasarA(`${hora}:00:00`, dia)
      const c = await dentro()
      expect(c.getByText(`Recordatorio de las ${hora}`)).toBeVisible()
      await tocar(t, 'Entendido')
      expect(cartel()).toBeNull()
      await pasarA(`${hora}:40:00`, dia)
      expect(cartel(), 'cerrado, no vuelve hasta el siguiente').toBeNull()
    }
  })

  it('sin cerrar queda a la vista, y el siguiente lo reemplaza: nunca hay dos', async () => {
    const t = preparar('14:30:00')
    t.abrir()
    expect((await dentro()).getByText('Recordatorio de las 13')).toBeVisible()
    await pasarA('16:00:00')
    expect((await dentro()).getByText('Recordatorio de las 16')).toBeVisible()
    expect(document.querySelectorAll('.cartel')).toHaveLength(1)
    await pasarA('00:00:10', '2027-01-11')
    expect(cartel()).toBeNull()
  })

  it('dice cuánto pedir y abre el pedido', async () => {
    const t = preparar('13:05:00')
    t.abrir()
    const c = await dentro()
    expect(await c.findByText('Comprar 3 docenas de medialunas para mañana')).toBeVisible()
    await tocar(t, 'Ver el pedido')
    expect(await screen.findByRole('dialog', { name: /^Medialunas para mañana/ })).toBeVisible()
    expect(cartel()).toBeNull()
  })

  it('si no se puede leer la cuenta, recuerda igual', async () => {
    const t = preparar('13:05:00')
    t.control.interceptar = (_, ruta) => (ruta.startsWith('/api/medialunas') ? { estado: 500, cuerpo: { error: 'x', mensaje: 'x' } } : undefined)
    t.abrir()
    expect((await dentro()).getByText('Hacer el pedido de medialunas')).toBeVisible()
  })

  it('con una reserva a medio cargar la tapa, lo dice, y al cerrarlo todo sigue como estaba', async () => {
    const t = preparar('12:59:50')
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: /Nueva reserva/i }))
    const nombre = await within(screen.getByRole('dialog')).findByLabelText(/^Nombre/)
    await t.usuario.type(nombre, 'Marta')
    await pasarA('13:00:00')
    const c = await dentro()
    expect(c.getByText(/Lo que estabas cargando sigue abierto/)).toBeVisible()
    expect(c.queryByRole('button', { name: 'Ver el pedido' })).toBeNull()
    await tocar(t, 'Entendido')
    expect(cartel()).toBeNull()
    expect(nombre).toBeInTheDocument()
    expect(nombre).toHaveValue('Marta')
  })

  it('Escape sobre el cartel no saca a la planilla de la pantalla completa', async () => {
    const t = preparar('13:05:00', '#/planilla')
    t.abrir()
    await tocar(t, 'Entendido')
    await t.usuario.click(await screen.findByRole('button', { name: 'Pantalla completa' }))
    expect(document.querySelector('.hoja.completa')).not.toBeNull()
    await pasarA('16:00:00')
    await dentro()
    await t.usuario.keyboard('{Escape}')
    expect(document.querySelector('.hoja.completa')).not.toBeNull()
  })

  it('un toque que venía de antes no lo cierra', async () => {
    const t = preparar('13:05:00')
    t.abrir()
    const c = await dentro()
    fireEvent.click(c.getByRole('button', { name: 'Entendido' }))
    expect(cartel()).not.toBeNull()
  })

  it('cerrado en otra pestaña, se va de ésta; y sin almacenamiento tampoco se repite', async () => {
    const t = preparar('13:05:00')
    t.abrir()
    await dentro()
    cerrar(turnoDe(new Date())!)
    await pasarA('13:06:00')
    expect(cartel()).toBeNull()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('sin almacenamiento') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('sin almacenamiento') })
    await pasarA('16:00:00')
    await tocar(t, 'Entendido')
    await pasarA('16:10:00')
    await waitFor(() => expect(cartel()).toBeNull())
  })
})
