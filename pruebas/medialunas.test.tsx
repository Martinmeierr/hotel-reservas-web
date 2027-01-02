import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Medialunas } from '../src/api/tiposOperacion.ts'
import type { Tablero } from '../src/api/tipos.ts'
import { enDocenas } from '../src/lib/medialunas.ts'
import { HOY, montar } from './ayuda.tsx'

type T = ReturnType<typeof montar>
const dialogo = () => within(screen.getByRole('dialog'))
const franja = () => screen.findByRole('region', { name: 'Medialunas' })
const con = (t: T, habitacion: string, d: object = {}) => t.reservar({ habitacion, nombre: `Prueba ${habitacion}`, desayuno: true, ...d }).id
const abrirDetalle = async (t: T) => t.usuario.click(within(await franja()).getByRole('button', { name: 'Ver detalle' }))

describe('franja de medialunas', () => {
  it('sin faltantes: docenas para mañana, con la cuenta escrita', async () => {
    const t = montar()
    con(t, '4', { pax: 50 })
    con(t, '5', { pax: 2 })
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('Comprar 9 docenas de medialunas para mañana')
    expect(f).toHaveTextContent('52 personas con desayuno × 2 = 104 medialunas, que son 8 docenas y 8.')
    expect(f).not.toHaveTextContent(/al menos|Falta/)
  })

  it.each([
    [1, 'Comprar 1 docena de medialunas para mañana', '1 persona con desayuno × 2 = 2 medialunas.'],
    [6, 'Comprar 1 docena de medialunas para mañana', '6 personas con desayuno × 2 = 12 medialunas, que es 1 docena.'],
    [12, 'Comprar 2 docenas de medialunas para mañana', '12 personas con desayuno × 2 = 24 medialunas, que son 2 docenas.'],
  ])('%i personas: singular y docenas justas', async (pax, titulo, cuenta) => {
    const t = montar()
    con(t, '4', { pax })
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent(titulo)
    expect(f).toHaveTextContent(cuenta)
  })

  it.each([[6, 'Lo contado es 1 docena.'], [7, 'Lo contado es 1 docena y 2.'], [12, 'Lo contado son 2 docenas.'], [2, 'Lo contado son 4 medialunas.']])('con %i personas y una sin contar, el pie concuerda', async (pax, texto) => {
    const t = montar()
    con(t, '4', { pax })
    con(t, '5')
    t.abrir()
    await abrirDetalle(t)
    expect(await dialogo().findByText(new RegExp(texto.replaceAll('.', '\\.')))).toBeVisible()
  })

  it('desde la medianoche la cuenta es para el desayuno siguiente', async () => {
    const t = montar()
    con(t, '4', { pax: 2 })
    t.reloj.momento = '2027-01-11T00:00:00'
    t.abrir()
    expect(await franja()).toHaveTextContent(/medialunas para mañana/)
  })

  it('con faltantes nunca parece completa: «al menos», cuántas faltan y la estimación', async () => {
    const t = montar()
    con(t, '4', { pax: 12 })
    t.llamar('PATCH', '/api/habitaciones/5', { capacidad: 12 })
    con(t, '5')
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('Comprar al menos 2 docenas de medialunas para mañana')
    expect(f).toHaveTextContent('Falta contar 1 habitación sin cantidad de personas. Por su capacidad, serían unas 4 docenas.')
  })

  it('casi nada cargado, como en los datos reales: lo dice, y no estima lo que no puede', async () => {
    const t = montar()
    const habitaciones = t.api.datos.habitaciones.slice(0, 41).map((h) => h.numero)
    habitaciones.forEach((h, i) => con(t, h, i < 4 ? { pax: 2 } : {}))
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('Comprar al menos 2 docenas')
    expect(f).toHaveTextContent('Faltan contar 37 habitaciones sin cantidad de personas.')
    expect(f).not.toHaveTextContent(/capacidad/)
    await abrirDetalle(t)
    await waitFor(() => expect(dialogo().getAllByRole('button', { name: /^Abrir/ })).toHaveLength(37))
    expect(dialogo().getByText('Comprar al menos 2 docenas')).toBeVisible()
    expect(dialogo().getByText('Faltan contar 37 habitaciones sin cantidad de personas.')).toBeVisible()
    expect(dialogo().queryByText(/sobran/)).toBeNull()
  })

  it('sin ninguna persona contada pide cargarlas, sin mostrar una cuenta en cero', async () => {
    const t = montar()
    con(t, '4')
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('Medialunas para mañana: falta cargar las personas')
    expect(f).not.toHaveTextContent(/Comprar|0 personas/)
  })

  it('no aparece sin desayunos, ni si la API no manda el dato', async () => {
    const t = montar()
    con(t, '4', { desayuno: false, pax: 2 })
    t.abrir()
    await screen.findByRole('tab', { name: /^Faltan entrar/ })
    expect(screen.queryByRole('region', { name: 'Medialunas' })).toBeNull()
  })

  it('una respuesta vieja, sin medialunas ni reclamos, no rompe el Tablero', async () => {
    const t = montar()
    con(t, '4', { pax: 2 })
    const { medialunas: _m, reclamos: _r, ...vieja } = t.llamar<Tablero>('GET', '/api/tablero')
    t.control.interceptar = (_, r) => (r === '/api/tablero' ? { estado: 200, cuerpo: vieja } : undefined)
    t.abrir()
    expect(await screen.findByRole('tabpanel', { name: 'Faltan entrar hoy' })).toHaveTextContent('Prueba 4')
    expect(screen.queryByRole('region', { name: 'Medialunas' })).toBeNull()
  })
})

describe('detalle de medialunas', () => {
  it('primero lo que falta, después la cuenta y quiénes no cuentan, con el mismo número que la franja', async () => {
    const t = montar()
    con(t, '4', { pax: 50 })
    con(t, '5', { pax: 2 })
    con(t, '6', { desayuno: false })
    t.reservar({ habitacion: '7', nombre: 'Prueba 7' })
    con(t, '8')
    t.abrir()
    expect(await franja()).toHaveTextContent('Comprar al menos 9 docenas')
    await abrirDetalle(t)
    expect(await screen.findByRole('dialog', { name: 'Medialunas para mañana, lunes 11/1' })).toBeInTheDocument()
    await dialogo().findByRole('table', { name: 'La cuenta' })
    expect(dialogo().getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Falta cargar la cantidad de personas', 'Lo contado hasta ahora', 'No cuentan'])
    expect(dialogo().getByRole('row', { name: /Total 52 104/ })).toBeInTheDocument()
    expect(dialogo().getByText('Sin desayuno incluido')).toBeVisible()
    expect(dialogo().getByText('No dice si tiene desayuno')).toBeVisible()
    expect(dialogo().getByText('Comprar al menos 9 docenas')).toBeVisible()
  })

  it('completa: cuánto sobra', async () => {
    const t = montar()
    con(t, '4', { pax: 50 })
    con(t, '5', { pax: 2 })
    t.abrir()
    await abrirDetalle(t)
    expect(await dialogo().findByText('Comprar 9 docenas')).toBeVisible()
    expect(dialogo().getByText('8 docenas y 8. Comprando 9 sobran 4.')).toBeVisible()
  })

  async function cargarPersonas(t: T, nombre: string, pax: string) {
    await t.usuario.click(await dialogo().findByRole('button', { name: `Abrir la reserva de ${nombre}` }))
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Editar' }))
    await t.usuario.type(await dialogo().findByLabelText('Pax'), pax)
    await t.usuario.click(dialogo().getByRole('button', { name: /^Guardar/ }))
    await dialogo().findByRole('button', { name: 'Editar' })
  }

  it('«Abrir», cargar las personas, guardar y cerrar vuelve a la lista, sin esa reserva y con el número nuevo', async () => {
    const t = montar()
    con(t, '4', { pax: 4 })
    con(t, '5')
    con(t, '6')
    t.abrir()
    await abrirDetalle(t)
    await cargarPersonas(t, 'Prueba 5', '9')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
    expect(await dialogo().findByText('Comprar al menos 3 docenas')).toBeVisible()
    expect(dialogo().queryByRole('button', { name: 'Abrir la reserva de Prueba 5' })).toBeNull()
    // Y se sigue de corrido con la próxima.
    await cargarPersonas(t, 'Prueba 6', '12')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
    expect(await dialogo().findByText('Comprar 5 docenas')).toBeVisible()
    expect(dialogo().queryByRole('button', { name: /^Abrir/ })).toBeNull()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await franja()).toHaveTextContent('Comprar 5 docenas')
  })

  it('minimizado, cerrar el detalle no trae la lista de vuelta', async () => {
    const t = montar()
    con(t, '5')
    t.abrir()
    await abrirDetalle(t)
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Abrir la reserva de Prueba 5' }))
    await dialogo().findByRole('button', { name: 'Editar' })
    await t.usuario.click(dialogo().getByRole('button', { name: 'Minimizar' }))
    const barra = screen.getByRole('button', { name: /^Restaurar/ }).parentElement as HTMLElement
    await t.usuario.click(within(barra).getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('un detalle abierto desde otro lado se cierra sin volver a ninguna lista', async () => {
    const t = montar()
    con(t, '5')
    t.abrir()
    await abrirDetalle(t)
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Abrir la reserva de Prueba 5' }))
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Cerrar' }))
    await dialogo().findByText('Falta cargar la cantidad de personas')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await t.usuario.click(within(screen.getByRole('tabpanel', { name: 'Faltan entrar hoy' })).getByRole('button', { name: /Prueba 5/ }))
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

describe('la cuenta en la API simulada', () => {
  it('el pax de un grupo se cuenta una sola vez, y quien se va hoy no cuenta', () => {
    const t = montar()
    t.llamar('POST', '/api/reservas', { habitaciones: ['4', '5'], nombre: 'Grupo Prueba', entrada: HOY, salida: '2027-01-12', monto: 10, desayuno: true, pax: 7 })
    const id = con(t, '6', { salida: '2027-01-11', pax: 3 })
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    t.reloj.hoy = '2027-01-11'
    const m = t.llamar<Medialunas>('GET', '/api/medialunas')
    expect(m.cuentan.map((c) => [c.habitaciones, c.personas])).toEqual([[['4', '5'], 7]])
    expect(m.no_cuentan.map((n) => n.motivo)).toEqual(['se_va_hoy'])
  })

  it('cada habitación de un grupo suma las suyas, y corregir una no toca la otra', () => {
    const t = montar()
    const { id } = t.llamar<{ id: number }>('POST', '/api/reservas', { habitaciones: ['4', '5'], nombre: 'Grupo Prueba', entrada: HOY, salida: '2027-01-12', monto: 10, desayuno: true, desayuno_personas: 4 })
    const cuentan = () => t.llamar<Medialunas>('GET', '/api/medialunas').cuentan.map((c) => [c.habitaciones, c.personas, c.medialunas])
    expect(cuentan()).toEqual([[['4', '5'], 8, 16]])
    t.llamar('PATCH', `/api/reservas/${id}`, { desayuno_personas: 1 })
    expect(cuentan()).toEqual([[['4', '5'], 5, 10]])
  })

  it.each([[2, ''], [12, '1 docena'], [14, '1 docena y 2'], [104, '8 docenas y 8'], [108, '9 docenas']])('%i medialunas: «%s»', (n, texto) => expect(enDocenas(n)).toBe(texto))
})
