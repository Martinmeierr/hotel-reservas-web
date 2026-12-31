import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ReservaDetalle, TipoHabitacion } from '../src/api/tipos.ts'
import { cerrarComprobante, HOY, montar } from './ayuda.tsx'

type T = ReturnType<typeof montar>
const dialogo = () => within(screen.getByRole('dialog'))
const boton = (name: string) => dialogo().getByRole('button', { name })
const pax = () => dialogo().getByLabelText('Pax')
const designar = (n = 1) => dialogo().getByLabelText(n === 1 ? 'Designar como' : `Designar la habitación ${n} como`)
const dato = (titulo: string) => dialogo().queryByText(titulo, { selector: 'dt' })?.nextElementSibling
const ver = (t: T, id: number) => t.llamar<ReservaDetalle>('GET', `/api/reservas/${id}`)
const cambio = (t: T) => t.pedidos.filter((p) => p.metodo === 'PATCH').at(-1)?.cuerpo
const alta = (t: T) => t.pedidos.find((p) => p.metodo === 'POST' && p.ruta === '/api/reservas')?.cuerpo
const guardar = (t: T) => t.usuario.click(boton('Guardar reserva'))

/** La 4 es Cuádruple Superior; la 5, Triple; la 6 no tiene nada cargado. */
function hotel() {
  const t = montar()
  for (const d of [{ nombre: 'Doble Std', personas: 2 }, { nombre: 'Triple', personas: 3 }, { nombre: 'Cuádruple Superior', personas: 4 }, { nombre: 'Depósito' }]) t.llamar('POST', '/api/tipos', d)
  t.llamar('PATCH', '/api/habitaciones/4', { tipo: 'Cuádruple Superior', capacidad: 4 })
  t.llamar('PATCH', '/api/habitaciones/5', { tipo: 'Triple', capacidad: 3 })
  return t
}
async function abrirAlta(t: T) {
  t.abrir()
  await screen.findByText('Entradas de hoy')
  await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
  await screen.findByText(/habitaciones libres/)
  await t.usuario.selectOptions(dialogo().getByLabelText(/^Habitación/), '4')
  await t.usuario.type(dialogo().getByLabelText('Nombre'), 'Ana')
  await t.usuario.type(dialogo().getByLabelText('Monto total ($)'), '1000')
}
async function abrirDetalle(t: T, fila = 0) {
  t.abrir()
  await t.usuario.click((await screen.findAllByRole('button', { name: /Ana Prueba/ }))[fila]!)
  await screen.findByText('Huésped')
}
async function abrirEdicion(t: T, fila = 0) {
  await abrirDetalle(t, fila)
  await t.usuario.click(boton('Editar'))
  await waitFor(() => expect(designar()).toBeEnabled())
}

describe('designar en el alta', () => {
  it('ofrece los otros tipos con sus personas, y completa el Pax', async () => {
    const t = hotel()
    await abrirAlta(t)
    expect(within(designar()).getAllByRole('option').map((o) => o.textContent)).toEqual(['Lo que es (Cuádruple Superior)', 'Depósito · sin personas cargadas', 'Doble Std · 2 personas', 'Triple · 3 personas'])
    expect(pax()).toHaveValue('')
    await t.usuario.selectOptions(designar(), 'Doble Std')
    expect(pax()).toHaveValue('2')
    expect(dialogo().getByText('Según la designación. Se puede corregir.')).toBeVisible()
    await guardar(t)
    const papel = await screen.findByRole('article')
    expect(papel).toHaveTextContent(/PAX\s*2/i)
    // El comprobante no dice como qué se la designó.
    expect(papel).not.toHaveTextContent('Doble Std')
    expect(alta(t)).toMatchObject({ habitacion: '4', designacion: 'Doble Std', pax: 2 })
    await cerrarComprobante(t)
  })
  it('corregido a mano, viaja lo escrito; y quitar la designación no lo toca', async () => {
    const t = hotel()
    await abrirAlta(t)
    await t.usuario.selectOptions(designar(), 'Doble Std')
    await t.usuario.clear(pax())
    await t.usuario.type(pax(), '3')
    expect(dialogo().getByText('Según la designación serían 2. Vale lo escrito.')).toBeVisible()
    await t.usuario.selectOptions(designar(), '')
    expect(pax()).toHaveValue('3')
    await guardar(t)
    await screen.findByRole('article')
    expect(alta(t)).toMatchObject({ pax: 3 })
    expect(alta(t)).not.toHaveProperty('designacion')
  })
  it('borrado a mano con designación, viaja vacío a propósito', async () => {
    const t = hotel()
    await abrirAlta(t)
    await t.usuario.selectOptions(designar(), 'Doble Std')
    await t.usuario.clear(pax())
    await guardar(t)
    await screen.findByRole('article')
    expect(alta(t)).toMatchObject({ designacion: 'Doble Std', pax: null })
    expect(t.llamar<{ reservas: ReservaDetalle[] }>('GET', '/api/reservas').reservas[0]?.pax).toBeNull()
  })
  it('al cambiar de habitación se conserva la designación', async () => {
    const t = hotel()
    await abrirAlta(t)
    await t.usuario.selectOptions(designar(), 'Doble Std')
    await t.usuario.selectOptions(dialogo().getByLabelText(/^Habitación/), '5')
    expect(designar()).toHaveValue('Doble Std')
    expect(within(designar()).getByRole('option', { name: 'Lo que es (Triple)' })).toBeInTheDocument()
    expect(pax()).toHaveValue('2')
  })
  it('un tipo sin personas no completa y lo dice', async () => {
    const t = hotel()
    await abrirAlta(t)
    await t.usuario.selectOptions(designar(), 'Doble Std')
    await t.usuario.selectOptions(designar(), 'Depósito')
    expect(pax()).toHaveValue('')
    expect(dialogo().getByText(/No se completa solo: falta cargar las personas de «Depósito»/)).toBeVisible()
  })
  it('varias: suma, cuenta la capacidad de la que no se designó, y quitar una no corre las designaciones', async () => {
    const t = hotel()
    await abrirAlta(t)
    await t.usuario.click(boton('Agregar otra habitación'))
    expect(designar(2)).toBeDisabled()
    await t.usuario.selectOptions(dialogo().getByLabelText('Habitación 2'), '5')
    await t.usuario.selectOptions(designar(), 'Doble Std')
    expect(pax()).toHaveValue('5')
    await t.usuario.selectOptions(designar(2), 'Cuádruple Superior')
    expect(pax()).toHaveValue('6')
    await t.usuario.click(boton('Agregar otra habitación'))
    expect(pax()).toHaveValue('')
    await t.usuario.selectOptions(dialogo().getByLabelText('Habitación 3'), '6')
    expect(dialogo().getByText(/falta cargar la capacidad de la 6/)).toBeVisible()
    await t.usuario.selectOptions(designar(3), 'Triple')
    expect(pax()).toHaveValue('9')
    await t.usuario.click(boton('Quitar la habitación 2'))
    expect([designar(), designar(2)].map((e) => (e as HTMLSelectElement).value)).toEqual(['Doble Std', 'Triple'])
    expect(pax()).toHaveValue('5')
    await guardar(t)
    expect(await screen.findByRole('article')).toHaveTextContent(/PAX\s*5/i)
    expect(alta(t)).toMatchObject({ habitaciones: ['4', '6'], designaciones: ['Doble Std', 'Triple'], pax: 5 })
    expect(alta(t)).not.toHaveProperty('designacion')
  })
})

describe('designar al editar', () => {
  it.each([[{ pax: 3 }], [{}], [{ designacion: 'Doble Std' }], [{ designacion: 'Doble Std', pax: 7 }]])('sin tocar nada no manda nada (%j)', async (d) => {
    const t = hotel()
    const { id } = t.reservar(d)
    const antes = ver(t, id).pax
    await abrirEdicion(t)
    await guardar(t)
    await screen.findByText('Huésped')
    expect(cambio(t)).toBeUndefined()
    expect(ver(t, id).pax).toBe(antes)
  })
  it('designar una vieja completa el Pax; el detalle y el historial lo dicen', async () => {
    const t = hotel()
    const { id } = t.reservar({ pax: 4 })
    await abrirEdicion(t)
    await t.usuario.selectOptions(designar(), 'Doble Std')
    expect(pax()).toHaveValue('2')
    await guardar(t)
    await screen.findByText('Huésped')
    expect(cambio(t)).toEqual({ designacion: 'Doble Std', pax: 2 })
    expect(ver(t, id)).toMatchObject({ designacion: 'Doble Std', pax: 2 })
    expect(dato('Designada como')).toHaveTextContent('Doble Std')
    await t.usuario.click(boton('Ver historial de cambios'))
    expect(await dialogo().findByText(/Designación/)).toHaveTextContent(/lo que es.*Doble Std/)
  })
  it('manda el Pax aunque sea el que ya estaba, para que la API no lo recalcule', async () => {
    const t = hotel()
    t.reservar({ pax: 2 })
    await abrirEdicion(t)
    await t.usuario.selectOptions(designar(), 'Doble Std')
    await guardar(t)
    await screen.findByText('Huésped')
    expect(cambio(t)).toEqual({ designacion: 'Doble Std', pax: 2 })
  })
  it('quitarla vacía el Pax que había puesto, y el detalle deja de nombrarla', async () => {
    const t = hotel()
    const { id } = t.reservar({ designacion: 'Doble Std' })
    expect(ver(t, id).pax).toBe(2)
    await abrirEdicion(t)
    await t.usuario.selectOptions(designar(), '')
    expect(pax()).toHaveValue('')
    await guardar(t)
    await screen.findByText('Huésped')
    expect(cambio(t)).toEqual({ designacion: null, pax: null })
    expect(ver(t, id)).toMatchObject({ designacion: null, pax: null })
    expect(dato('Designada como')).toBeUndefined()
  })
  it('aunque después cambien las personas del tipo, quitarla vacía el que puso y respeta el escrito', async () => {
    for (const [d, queda] of [[{}, ''], [{ pax: 5 }, '5']] as const) {
      const t = hotel()
      t.reservar({ designacion: 'Doble Std', ...d })
      const { tipos } = t.llamar<{ tipos: TipoHabitacion[] }>('GET', '/api/tipos')
      t.llamar('PATCH', `/api/tipos/${tipos.find((x) => x.nombre === 'Doble Std')?.id}`, { personas: 6 })
      await abrirEdicion(t)
      expect(pax()).toHaveValue(queda || '2')
      await t.usuario.selectOptions(designar(), '')
      expect(pax()).toHaveValue(queda)
      cleanup()
    }
  })
  it('corregir el Pax desde una del grupo vale para todas', async () => {
    const t = hotel()
    t.reservar({ habitacion: undefined, habitaciones: ['4', '5'], designaciones: ['Doble Std', null] })
    await abrirEdicion(t)
    await t.usuario.clear(pax())
    await t.usuario.type(pax(), '7')
    await guardar(t)
    await screen.findByText('Huésped')
    expect(cambio(t)).toEqual({ pax: 7 })
    expect(t.llamar<{ reservas: ReservaDetalle[] }>('GET', '/api/reservas').reservas.map((r) => r.pax)).toEqual([7, 7])
  })
  it('el Pax se puede dejar vacío', async () => {
    const t = hotel()
    const { id } = t.reservar({ pax: 2 })
    await abrirEdicion(t)
    await t.usuario.clear(pax())
    await guardar(t)
    await screen.findByText('Huésped')
    expect(cambio(t)).toEqual({ pax: null })
    expect(ver(t, id).pax).toBeNull()
  })
  it('en un grupo cuenta las otras, y el comprobante da lo mismo desde cualquiera', async () => {
    const t = hotel()
    t.reservar({ habitacion: undefined, habitaciones: ['4', '5'], designaciones: ['Doble Std', null] })
    const ids = t.llamar<{ reservas: ReservaDetalle[] }>('GET', '/api/reservas').reservas.map((r) => r.id)
    expect(ids.map((id) => ver(t, id).pax)).toEqual([5, 5])
    await abrirEdicion(t)
    const suya = within(designar()).queryByRole('option', { name: /Lo que es \(Cuádruple/ }) !== null
    await t.usuario.selectOptions(designar(), suya ? 'Triple' : 'Cuádruple Superior')
    expect(pax()).toHaveValue('6')
    await guardar(t)
    await screen.findByText('Huésped')
    expect(ids.map((id) => ver(t, id).pax)).toEqual([6, 6])
  })
})

describe('contra una API anterior', () => {
  /** Saca de las respuestas todo lo nuevo. */
  function vieja(t: T) {
    const sin = (v: unknown): unknown => Array.isArray(v) ? v.map(sin) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !['designacion', 'personas', 'pax_calculado'].includes(k)).map(([k, x]) => [k, sin(x)])) : v
    t.control.interceptar = (m, ruta) => {
      const r = t.api.atender(m, ruta, t.pedidos.at(-1)?.cuerpo, t.token)
      return { estado: r.estado, cuerpo: sin(r.cuerpo) }
    }
  }
  it('no ofrece designar, reserva igual y no manda nada que no entienda', async () => {
    const t = hotel()
    vieja(t)
    await abrirAlta(t)
    await waitFor(() => expect(dialogo().queryByLabelText('Designar como')).toBeNull())
    await t.usuario.type(pax(), '3')
    await guardar(t)
    await screen.findByRole('article')
    expect(alta(t)).toEqual({ habitacion: '4', nombre: 'Ana', entrada: HOY, salida: '2027-01-11', monto: 1000, pax: 3, hora_entrada: '14:00', hora_salida: '10:00' })
  })
  it('tampoco deja vaciar el Pax, que ahí se perdería callado', async () => {
    const t = hotel()
    t.reservar({ pax: 2 })
    vieja(t)
    await abrirDetalle(t)
    await t.usuario.click(boton('Editar'))
    await waitFor(() => expect(dialogo().queryByLabelText('Designar como')).toBeNull())
    await t.usuario.clear(pax())
    await guardar(t)
    expect(dialogo().getByText(/Una vez cargado no se puede dejar vacío/)).toBeVisible()
    expect(cambio(t)).toBeUndefined()
  })
})

describe('personas en Tipos', () => {
  const fila = (nombre: string) => within(dialogo().getByRole('listitem', { name: nombre }))
  async function abrirTipos(t: T) {
    t.abrir()
    location.hash = '#/habitaciones'
    await t.usuario.click(await screen.findByRole('button', { name: 'Tipos de habitación' }))
    await dialogo().findByRole('listitem', { name: 'Sin definir' })
  }
  it('se ven, se cargan al crear y se cambian o vacían al editar', async () => {
    const t = hotel()
    await abrirTipos(t)
    expect(fila('Doble Std').getByText('2 personas')).toBeVisible()
    expect(fila('Depósito').getByText('Personas sin cargar')).toBeVisible()
    expect(fila('Sin definir').queryByText(/ersonas/)).toBeNull()
    await t.usuario.type(dialogo().getByLabelText('Tipo nuevo'), 'Quíntuple')
    await t.usuario.type(dialogo().getByLabelText('Personas'), '51')
    await t.usuario.click(boton('Agregar'))
    expect(dialogo().getByRole('alert')).toHaveTextContent(/de 1 a 50/)
    expect(dialogo().getByLabelText('Personas')).toHaveFocus()
    await t.usuario.clear(dialogo().getByLabelText('Personas'))
    await t.usuario.type(dialogo().getByLabelText('Personas'), '5{Enter}')
    await dialogo().findByRole('listitem', { name: 'Quíntuple' })
    expect(fila('Quíntuple').getByText('5 personas')).toBeVisible()
    expect(dialogo().getByLabelText('Personas')).toHaveValue('')

    await t.usuario.click(fila('Quíntuple').getByRole('button', { name: /^Editar/ }))
    const campo = () => fila('Quíntuple').getByLabelText('Personas')
    expect(campo()).toHaveValue('5')
    await t.usuario.clear(campo())
    await t.usuario.type(campo(), '0{Enter}')
    expect(fila('Quíntuple').getByRole('alert')).toHaveTextContent(/de 1 a 50/)
    await t.usuario.clear(campo())
    await t.usuario.type(campo(), '{Enter}')
    expect(await fila('Quíntuple').findByText('Personas sin cargar')).toBeVisible()
    expect(cambio(t)).toEqual({ personas: null })
    expect(t.llamar<{ tipos: TipoHabitacion[] }>('GET', '/api/tipos').tipos.find((x) => x.nombre === 'Quíntuple')?.personas).toBeNull()
  })
  it('un tipo designado no se borra y dice en cuántas; renombrarlo o cambiarle las personas no toca el Pax', async () => {
    const t = hotel()
    const { id } = t.reservar({ designacion: 'Doble Std' })
    await abrirTipos(t)
    await t.usuario.click(fila('Doble Std').getByRole('button', { name: /^Borrar/ }))
    await t.confirmar(/Tocá de nuevo/)
    expect(await dialogo().findByRole('alert')).toHaveTextContent(/1 reserva/)
    await t.usuario.click(fila('Doble Std').getByRole('button', { name: /^Editar/ }))
    await t.usuario.type(dialogo().getByLabelText('Nombre nuevo de Doble Std'), ' B')
    await t.usuario.clear(fila('Doble Std').getByLabelText('Personas'))
    await t.usuario.type(fila('Doble Std').getByLabelText('Personas'), '1{Enter}')
    await dialogo().findByRole('listitem', { name: 'Doble Std B' })
    expect(ver(t, id)).toMatchObject({ designacion: 'Doble Std B', pax: 2 })
  })
})
