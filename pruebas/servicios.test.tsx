import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Reserva } from '../src/api/tipos.ts'
import { legible } from '../src/lib/historial.ts'
import { altaCerrada, montar, conLaLista, elegir, hab } from './ayuda.tsx'

type T = ReturnType<typeof montar>
const dialogo = () => within(screen.getByRole('dialog'))
const dato = (titulo: string) => dialogo().getByText(titulo, { selector: 'dt' }).nextElementSibling
const cambio = (t: T) => t.pedidos.filter((p) => p.metodo === 'PATCH').at(-1)?.cuerpo

async function abrirDetalle(t: T) {
  t.abrir()
  await t.usuario.click((await screen.findAllByRole('button', { name: /Ana Prueba/ }))[0]!)
  await screen.findByRole('dialog')
  await dialogo().findByText('Huésped')
}
async function editar(t: T) {
  await t.usuario.click(dialogo().getByRole('button', { name: 'Editar' }))
  await dialogo().findByLabelText('Desayuno')
}
const guardar = (t: T) => t.usuario.click(dialogo().getByRole('button', { name: 'Guardar reserva' }))

const opciones = (t: { usuario: Parameters<typeof conLaLista>[0] }, campo: HTMLElement) => conLaLista(t.usuario, campo, (o) => o.map((x) => x.textContent))

describe('desayuno y estacionamiento', () => {
  it.each([[true], [false]])('en el alta arrancan sin cargar y sólo viajan si se eligen (%s)', async (elige) => {
    const t = montar()
    t.abrir()
    await screen.findByRole('tab', { name: /^Faltan entrar/ })
    await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
    await screen.findByText(/habitaciones libres/)
    await elegir(t.usuario, dialogo().getByLabelText('Habitación'), hab('4'))
    await t.usuario.type(dialogo().getByLabelText('Nombre'), 'Ana Prueba')
    await t.usuario.type(dialogo().getByLabelText('Precio total de la estadía ($)'), '1000')
    const [d, e] = [dialogo().getByLabelText('Desayuno'), dialogo().getByLabelText('Estacionamiento')]
    for (const x of [d, e]) expect(x).toHaveTextContent('Sin cargar')
    expect(await opciones(t, d)).toEqual(['Sin cargar', 'Sí', 'No'])
    expect(await opciones(t, e)).toEqual(['Sin cargar', 'No', 'Sí', 'Auto', 'Moto', 'Camioneta'])
    if (elige) {
      await elegir(t.usuario, d, 'No')
      await elegir(t.usuario, e, 'Moto')
    }
    await guardar(t)
    await altaCerrada()
    const cuerpo = t.pedidos.find((p) => p.metodo === 'POST' && p.ruta === '/api/reservas')?.cuerpo
    if (elige) expect(cuerpo).toMatchObject({ desayuno: false, estacionamiento: 'moto' })
    else for (const k of ['desayuno', 'estacionamiento']) expect(cuerpo).not.toHaveProperty(k)
  })

  it('el detalle los muestra siempre, y al editar viaja sólo lo que cambió', async () => {
    const t = montar()
    t.reservar({ desayuno: true })
    await abrirDetalle(t)
    expect(dato('Desayuno')).toHaveTextContent('Sí')
    expect(dato('Estacionamiento')).toHaveTextContent('Sin cargar')
    await editar(t)
    // Con un valor ya cargado no se puede volver a «Sin cargar»: la API no lo admite.
    expect(await opciones(t, dialogo().getByLabelText('Desayuno'))).toEqual(['Sí', 'No'])
    expect((await opciones(t, dialogo().getByLabelText('Estacionamiento')))[0]).toBe('Sin cargar')
    await elegir(t.usuario, dialogo().getByLabelText('Desayuno'), 'No')
    await guardar(t)
    await dialogo().findByText('Huésped')
    expect(cambio(t)).toEqual({ desayuno: false, avisar_choque: true })
    expect(dato('Desayuno')).toHaveTextContent('No')
  })

  it.each(['alojado', 'finalizada'])('se editan también con la reserva %s', async (estado) => {
    const t = montar()
    const { id } = t.reservar({})
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    if (estado === 'finalizada') t.llamar('POST', `/api/reservas/${id}/checkout`)
    await abrirDetalle(t)
    await editar(t)
    await elegir(t.usuario, dialogo().getByLabelText('Desayuno'), 'Sí')
    await elegir(t.usuario, dialogo().getByLabelText('Estacionamiento'), 'Camioneta')
    await guardar(t)
    await dialogo().findByText('Huésped')
    expect(cambio(t)).toEqual({ desayuno: true, estacionamiento: 'camioneta', avisar_choque: true })
    expect(dato('Estacionamiento')).toHaveTextContent('Camioneta')
  })

  it('la lista de reservas los muestra sin abrir', async () => {
    const t = montar({ ruta: '#/reservas' })
    t.reservar({ desayuno: false, estacionamiento: 'auto' })
    t.reservar({ nombre: 'Beto Prueba', habitacion: '5' })
    t.abrir()
    expect(await screen.findByRole('row', { name: /Ana Prueba/ })).toHaveTextContent(/Desayuno: no\s*Estacionamiento: auto/)
    expect(screen.getByRole('row', { name: /Beto Prueba/ })).not.toHaveTextContent('Desayuno')
  })

  it('una API que todavía no manda los campos equivale a sin cargar', async () => {
    const t = montar({ ruta: '#/reservas' })
    const { id } = t.reservar({})
    const viejo = (r: Reserva) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'desayuno' && k !== 'estacionamiento'))
    t.control.interceptar = (m, ruta) => {
      if (m === 'GET' && ruta === `/api/reservas/${id}`) return { estado: 200, cuerpo: viejo(t.llamar<Reserva>(m, ruta)) }
      if (m === 'GET' && ruta.startsWith('/api/reservas?')) return { estado: 200, cuerpo: { reservas: t.llamar<{ reservas: Reserva[] }>(m, ruta).reservas.map(viejo) } }
      return undefined
    }
    await abrirDetalle(t)
    expect(dato('Desayuno')).toHaveTextContent('Sin cargar')
    expect(dato('Estacionamiento')).toHaveTextContent('Sin cargar')
    await editar(t)
    await t.usuario.type(dialogo().getByLabelText('Notas'), 'x')
    await guardar(t)
    await dialogo().findByText('Huésped')
    expect(cambio(t)).toEqual({ notas: 'X', avisar_choque: true })
  })

  it('el historial los nombra', () => {
    const c = { fecha: '2027-01-10T12:00:00Z', entidad: 'reserva', accion: 'UPDATE' }
    expect(legible({ ...c, antes: { desayuno: null, estacionamiento: 'si' }, despues: { desayuno: false, estacionamiento: 'auto' } }).detalles).toEqual(['Desayuno: sin cargar → no', 'Estacionamiento: sí → auto'])
    expect(legible({ ...c, antes: { nombre: 'A' }, despues: { nombre: 'A', desayuno: null, estacionamiento: null } }).detalles).toEqual([])
  })
})
