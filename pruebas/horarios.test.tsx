/** Salida tardía y entrada temprana: las reglas, el contrato del simulado y las ventanas. */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChoqueHorario, HorarioEspecial, Planilla, Reserva, ReservaDetalle, Tablero, Tarea } from '../src/api/tipos.ts'
import { comprobantes } from '../src/lib/comprobante.ts'
import { COLUMNAS, mapearColumnas } from '../src/lib/excel.ts'
import { horaCorta, horarioDe, las, leerHora, otrasDe, plazoLimpieza, textoChoqueHorario, textoEspecial } from '../src/lib/horarios.ts'
import { colaBarra } from '../src/lib/planilla.ts'
import { HOY, hab, elegir, montar } from './ayuda.tsx'

const MANANA = '2027-01-11'
const PASADO = '2027-01-12'
type T = ReturnType<typeof montar>
const ventana = () => within(screen.getAllByRole('dialog')[0]!)
const boton = (name: string | RegExp) => ventana().getByRole('button', { name })
const llano = (t: string | null | undefined) => (t ?? '').replaceAll('\u00a0', ' ')
const dato = (titulo: string) => llano(ventana().getByText(titulo, { selector: 'dt' }).nextElementSibling?.textContent)
const poner = (etiqueta: string, v: string) => fireEvent.change(ventana().getByLabelText(etiqueta), { target: { value: v } })
const puts = (t: T) => t.pedidos.filter((p) => p.metodo === 'PUT').map((p) => p.cuerpo)
const SE_PISA = 'El horario se pisa con otra reserva.'

describe('las reglas', () => {
  it.each([
    [null, null, false, false], ['14:00', '10:00', false, false], ['13:59', '10:01', true, true],
    ['16:30', '09:00', false, false], ['00:00', '23:59', true, true],
  ])('entra %s, sale %s', (hora_entrada, hora_salida, temprana, tardia) => {
    expect(horarioDe({ hora_entrada, hora_salida })).toEqual({ entrada: hora_entrada ?? '14:00', salida: hora_salida ?? '10:00', temprana, tardia })
  })
  it('se dicen como se hablan', () => {
    expect(['09:00', '18:00', '00:30', '01:00'].map(horaCorta)).toEqual(['9:00', '18:00', '0:30', '1:00'])
    expect(['01:15', '11:00'].map(las)).toEqual(['la 1:15', 'las 11:00'])
  })
  it.each([[HOY, 'entra a las 9:00'], [MANANA, 'entra mañana a las 9:00'], ['2027-01-16', 'entra el sábado 16/1 a las 9:00'], ['2027-01-09', 'tenía que entrar ayer a las 9:00']])('el Tablero, para el %s: %s', (fecha, que) => {
    const h: HorarioEspecial = { tipo: 'entrada_temprana', habitacion: '4', fecha, reserva_id: 1, nombre: 'Ana', hora: '09:00', otra: null }
    expect(textoEspecial(h, HOY)).toEqual({ que, nota: 'Tiene que estar lista antes de las 9:00' })
  })
  it('limpieza: desde, antes, las dos, otro día', () => {
    const antes_de = { fecha: HOY, hora: '09:00', nombre: 'Ana' }
    expect(plazoLimpieza({}, HOY)).toBe('')
    expect(plazoLimpieza({ desde: '18:00', antes_de: null }, HOY)).toBe('desde las 18:00')
    expect(plazoLimpieza({ desde: '18:00', antes_de: { ...antes_de, fecha: MANANA } }, HOY)).toBe('desde las 18:00 y antes de mañana a las 9:00')
    expect(plazoLimpieza({ antes_de: { ...antes_de, fecha: '2027-01-16' } }, HOY)).toBe('antes del sábado 16/1 a las 9:00')
  })
  it('en el choque, lo que todavía no está guardado va en condicional', () => {
    const c: ChoqueHorario = { habitacion: '23', fecha: PASADO, sale: { reserva_id: 1, nombre: 'Omar Sosa', hora: '18:00' }, entra: { reserva_id: 2, nombre: 'Raúl Vera', hora: '14:00' } }
    expect(textoChoqueHorario(c, 1)).toBe('El martes 12/1 entra Raúl Vera en la habitación 23 a las 14:00, y Omar Sosa saldría a las 18:00.')
    expect(textoChoqueHorario(c)).toContain('Omar Sosa sale a las 18:00')
    expect(textoChoqueHorario({ ...c, entra: { ...c.entra, reserva_id: null } }, null)).toContain('entraría Raúl Vera')
    expect(otrasDe([c, c], 1)).toEqual([{ id: 2, nombre: 'Raúl Vera' }])
  })
})

it.each([
  ['18', '18:00'], ['18:30', '18:30'], ['18.30', '18:30'], ['1830', '18:30'], ['9', '09:00'], ['930', '09:30'], ['9:05', '09:05'], ['18:', '18:00'], [' 00:00 ', '00:00'], ['0', '00:00'], ['23:59', '23:59'],
  ['', null], ['24', null], ['24:00', null], ['18:60', null], ['1860', null], ['18:3', null], ['6 pm', null], ['-1', null], ['12345', null], ['hola', null],
])('la hora escrita «%s» es %s', (texto, hora) => expect(leerHora(texto)).toBe(hora))

describe('la barra que se estira', () => {
  const b = { tramo_id: 1, reserva_id: 1, bloqueo_id: null, habitacion: '4', entrada: '2027-01-10', salida: '2027-01-12', nombre: 'Ana', estado: 'reservada' as const, sale: '18:00' }
  it('arranca donde termina la barra y no llega al final del día', () => expect(colaBarra('2027-01-10', 7, b, [b])).toEqual({ izquierda: 2.5, ancho: 0.36 }))
  it('sin salida tardía, con la salida fuera del rango o con otra barra esa noche, no hay', () => {
    expect(colaBarra('2027-01-10', 7, { ...b, sale: null }, [b])).toBeNull()
    expect(colaBarra('2027-01-10', 2, b, [b])).toBeNull()
    expect(colaBarra('2027-01-13', 7, b, [b])).toBeNull()
    const otra = { ...b, tramo_id: 2, entrada: '2027-01-12', salida: '2027-01-13' }
    expect(colaBarra('2027-01-10', 7, b, [b, otra])).toBeNull()
    expect(colaBarra('2027-01-10', 7, b, [b, { ...otra, habitacion: '5' }, { ...otra, entrada: '2027-01-13', salida: '2027-01-14' }])).not.toBeNull()
  })
})

describe('contrato (simulado)', () => {
  let t: T
  beforeEach(() => { t = montar() })
  const atender = (metodo: string, ruta: string, cuerpo?: unknown) => t.api.atender(metodo, ruta, cuerpo, t.token)
  const horarios = (id: number, d: object) => atender('PUT', `/api/reservas/${id}/horarios`, d)
  const ver = (id: number) => t.llamar<ReservaDetalle>('GET', `/api/reservas/${id}`)
  const tablero = () => t.llamar<Tablero>('GET', '/api/tablero').horarios ?? []

  it('el adicional suma al saldo, y los pagos llegan hasta el total nuevo', () => {
    const { id } = t.reservar({})
    expect(horarios(id, { hora_salida: '18:00', adicional: 15_000 }).cuerpo).toMatchObject({ monto: 50_000, adicional: 15_000, saldo: 65_000, hora_salida: '18:00', hora_entrada: '14:00' })
    t.llamar('POST', `/api/reservas/${id}/pagos`, { importe: 65_000, medio: 'efectivo' })
    expect(horarios(id, { adicional: 0 })).toMatchObject({ estado: 409 })
    expect(ver(id)).toMatchObject({ adicional: 15_000, saldo: 0 })
    expect(atender('PATCH', `/api/reservas/${id}`, { monto: 49_999 })).toMatchObject({ estado: 409 })
  })
  it('hay que mandar algo, y sólo con la reserva en pie', () => {
    const { id } = t.reservar({})
    expect(horarios(id, { avisar_choque: true })).toMatchObject({ estado: 400 })
    expect(horarios(id, { adicional: -1 })).toMatchObject({ estado: 400 })
    t.llamar('POST', `/api/reservas/${id}/cancelar`)
    expect(horarios(id, { hora_salida: '12:00' })).toMatchObject({ estado: 409 })
  })
  it('a la misma hora no se pisan; un minuto después, sí, y no guarda', () => {
    const a = t.reservar({}).id
    const b = t.reservar({ nombre: 'Beto Prueba', entrada: PASADO, salida: '2027-01-14' }).id
    expect(horarios(a, { hora_salida: '14:00', avisar_choque: true }).estado).toBe(200)
    expect(horarios(a, { hora_salida: '14:01', avisar_choque: true })).toMatchObject({
      estado: 409,
      cuerpo: { error: 'horario_pisado', horarios: [{ habitacion: '4', fecha: PASADO, sale: { reserva_id: a, nombre: 'Ana Prueba', hora: '14:01' }, entra: { reserva_id: b, nombre: 'Beto Prueba', hora: '14:00' } }] },
    })
    expect(ver(a)).toMatchObject({ hora_salida: '14:00', choques_horario: [] })
    expect(horarios(a, { hora_salida: '18:00' }).estado).toBe(200)
    expect(ver(b).choques_horario).toHaveLength(1)
    // El choque ya estaba igual: cobrar no lo vuelve a preguntar.
    expect(horarios(a, { adicional: 5_000, avisar_choque: true }).estado).toBe(200)
    expect(tablero()).toMatchObject([{ tipo: 'choque', reserva_id: a, hora: '18:00', otra: { reserva_id: b, hora: '14:00' } }])
  })
  it('un alta que se pisa no deja nada, y va sin número', () => {
    const a = t.reservar({ hora_salida: '18:00' }).id
    const alta = { nombre: 'Beto Prueba', habitacion: '4', entrada: PASADO, salida: '2027-01-13', monto: 1000 }
    expect(atender('POST', '/api/reservas', { ...alta, avisar_choque: true })).toMatchObject({ estado: 409, cuerpo: { horarios: [{ sale: { reserva_id: a }, entra: { reserva_id: null, nombre: 'Beto Prueba' } }] } })
    expect(t.llamar<{ reservas: Reserva[] }>('GET', '/api/reservas').reservas).toHaveLength(1)
    expect(atender('POST', '/api/reservas', alta).estado).toBe(201)
  })
  it('el Tablero: la de mañana sólo si llega antes de las 10', () => {
    t.reservar({ habitacion: '4', entrada: MANANA, hora_entrada: '09:00' })
    t.reservar({ habitacion: '5', entrada: MANANA, hora_entrada: '10:00' })
    const c = t.reservar({ habitacion: '6', hora_entrada: '11:00' }).id
    expect(tablero().map((h) => [h.tipo, h.habitacion, h.fecha])).toEqual([['entrada_temprana', '6', HOY], ['entrada_temprana', '4', MANANA]])
    t.llamar('POST', `/api/reservas/${c}/checkin`)
    expect(tablero()).toHaveLength(1)
  })
  it('la planilla marca sólo lo especial', () => {
    t.reservar({ habitacion: '4', hora_entrada: '09:00', hora_salida: '18:00' })
    t.reservar({ habitacion: '5' })
    expect(t.llamar<Planilla>('GET', '/api/planilla').barras.map((b) => [b.entra, b.sale])).toEqual([['09:00', '18:00'], [null, null]])
  })
})

describe('la ventana', () => {
  async function escena(reserva: object = {}, antes?: (t: T, id: number) => void) {
    const t = montar({ ruta: '#/reservas' })
    const { id } = t.reservar(reserva)
    antes?.(t, id)
    t.abrir()
    await t.usuario.click(await screen.findAllByRole('button', { name: /Abrir la reserva de Ana Prueba/ }).then((b) => b[0]!))
    await ventana().findByText('Huésped')
    return { ...t, id, ver: () => t.llamar<ReservaDetalle>('GET', `/api/reservas/${id}`), async horarios() {
      await t.usuario.click(boton('Cambiar horarios'))
      await ventana().findByLabelText('Hora de entrada')
    } }
  }
  const conOtra = (t: T) => void t.reservar({ nombre: 'Beto Prueba', entrada: PASADO, salida: '2027-01-14' })

  it('un atajo, el importe y guardar: vuelve al detalle con su renglón', async () => {
    const t = await escena()
    expect(dato('Horarios')).toContain('Entra 14:00 · sale 10:00')
    await t.horarios()
    const cobra = ventana().getByRole('switch', { name: 'Se cobra' })
    expect(cobra).toBeDisabled()
    await t.usuario.click(boton('18:00'))
    expect(boton('18:00')).toHaveAttribute('aria-pressed', 'true')
    expect(ventana().getByText('La habitación 4 se libera el martes 12/1 a partir de las 18:00.')).toBeVisible()
    await t.usuario.click(cobra)
    expect(boton('Guardar')).toBeDisabled()
    await t.usuario.type(ventana().getByLabelText('Importe adicional ($)'), '15000')
    await t.usuario.click(boton('Guardar'))
    await ventana().findByText('Horario especial')
    expect([dato('Horario especial'), dato('Saldo')]).toEqual(['$ 15.000', '$ 65.000'])
    expect(puts(t)).toEqual([{ hora_salida: '18:00', adicional: 15_000, avisar_choque: true }])
  })
  it('la hora se escribe en 24 horas, y los atajos la pisan', async () => {
    const t = await escena()
    await t.horarios()
    const campo = ventana().getByLabelText('Hora de salida')
    expect(campo).toHaveAttribute('type', 'text')
    expect(campo).toHaveValue('10:00')
    await t.usuario.click(campo)
    await t.usuario.keyboard('1830')
    expect(boton('Guardar')).toBeEnabled()
    await t.usuario.tab()
    expect(campo).toHaveValue('18:30')
    await t.usuario.clear(campo)
    await t.usuario.type(campo, '18:7')
    expect(campo).toBeInvalid()
    expect(boton('Guardar')).toBeDisabled()
    expect(ventana().getByText('Poné la hora de salida, de 00:00 a 23:59.')).toBeVisible()
    await t.usuario.click(boton('15:00'))
    expect(campo).toHaveValue('15:00')
    expect(campo).toBeValid()
    await t.usuario.clear(campo)
    await t.usuario.type(campo, '18{Enter}')
    await ventana().findByText('Huésped')
    expect(t.ver().hora_salida).toBe('18:00')
  })
  it('volver a las horas habituales avisa que se saca el adicional', async () => {
    const t = await escena({ hora_salida: '18:00' }, (t, id) => t.llamar('PUT', `/api/reservas/${id}/horarios`, { adicional: 15_000 }))
    await t.horarios()
    expect(ventana().getByRole('switch')).toBeChecked()
    expect(ventana().getByLabelText('Importe adicional ($)')).toHaveValue('15.000')
    await t.usuario.click(boton('10:00 habitual'))
    expect(ventana().getByRole('switch')).not.toBeChecked()
    expect(llano(ventana().getByText(/Se saca el adicional/).textContent)).toBe('Se saca el adicional de $ 15.000')
    await t.usuario.click(boton('Guardar'))
    await ventana().findByText('Huésped')
    expect(t.ver()).toMatchObject({ hora_salida: '10:00', adicional: 0, saldo: 50_000 })
  })
  it('sin cambios no pide nada; con cambios, cerrar pregunta', async () => {
    const t = await escena()
    await t.horarios()
    await t.usuario.click(boton('Guardar'))
    await ventana().findByText('Huésped')
    expect(puts(t)).toEqual([])
    await t.horarios()
    poner('Hora de entrada', '09:00')
    expect(ventana().getByText('Tiene que estar lista el domingo 10/1 antes de las 9:00.')).toBeVisible()
    await t.usuario.click(boton('Cancelar'))
    expect(await screen.findByRole('button', { name: 'Descartar' })).toBeVisible()
  })
  it('se pisa: no guarda, explica, «Cambiar la hora» vuelve al campo y «Guardar igual» guarda una sola vez', async () => {
    const t = await escena({}, conOtra)
    await t.horarios()
    await t.usuario.click(boton('18:00'))
    await t.usuario.click(boton('Guardar'))
    expect(await ventana().findByText(SE_PISA)).toBeVisible()
    expect(ventana().getByRole('alert')).toHaveTextContent('entra Beto Prueba en la habitación 4 a las 14:00, y Ana Prueba saldría a las 18:00.')
    expect(boton('Cambiar la hora')).toHaveFocus()
    expect(t.ver().hora_salida).toBe('10:00')
    // El segundo toque que iba para «Guardar» no contesta la pregunta.
    fireEvent.click(boton('Guardar igual'))
    expect(puts(t)).toHaveLength(1)
    await t.usuario.click(boton('Cambiar la hora'))
    expect(ventana().getByLabelText('Hora de salida')).toHaveFocus()
    expect(ventana().queryByText(SE_PISA)).toBeNull()
    await t.usuario.click(boton('Guardar'))
    await waitFor(() => expect(boton('Guardar igual')).not.toHaveAttribute('aria-disabled'))
    fireEvent.click(boton('Guardar igual'))
    fireEvent.click(boton(/Guardar igual|Guardando/))
    await screen.findByText('Huésped')
    expect(puts(t).slice(2)).toEqual([{ hora_salida: '18:00' }])
    expect(ventana().getByText(SE_PISA)).toBeVisible()
    await t.usuario.click(boton('Ver la otra reserva'))
    expect(await ventana().findByText(/Beto Prueba/, { selector: 'dd' })).toBeVisible()
  })
  it('«Ver la otra reserva» no descarta lo escrito sin preguntar', async () => {
    const t = await escena({}, conOtra)
    await t.horarios()
    await t.usuario.click(boton('18:00'))
    await t.usuario.click(boton('Guardar'))
    await t.usuario.click(await ventana().findByRole('button', { name: 'Ver la otra reserva' }))
    expect(await screen.findByRole('button', { name: 'Descartar' })).toBeVisible()
  })
  it('sin respuesta no dice que falló, y deja repetir', async () => {
    const t = await escena()
    await t.horarios()
    await t.usuario.click(boton('15:00'))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    t.control.interceptar = (m) => { if (m === 'PUT') throw new TypeError('sin red'); return undefined }
    await t.usuario.click(boton('Guardar'))
    expect(await ventana().findByText('No sabemos si se guardó.')).toBeVisible()
    t.control.interceptar = undefined
    await t.usuario.click(boton('Guardar'))
    await ventana().findByText('Huésped')
    expect(t.ver().hora_salida).toBe('15:00')
  })
  it('se guardó pero no llegó la respuesta: arrepentirse manda todo y lo deshace', async () => {
    const t = await escena()
    await t.horarios()
    await t.usuario.click(boton('18:00'))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    t.control.interceptar = (m) => { if (m === 'PUT') throw new TypeError('sin red'); return undefined }
    await t.usuario.click(boton('Guardar'))
    await ventana().findByText('No sabemos si se guardó.')
    t.control.interceptar = undefined
    t.llamar('PUT', `/api/reservas/${t.id}/horarios`, { hora_salida: '18:00', adicional: 20000 })
    await t.usuario.click(boton('10:00 habitual'))
    await t.usuario.click(boton('Guardar'))
    await ventana().findByText('Huésped')
    expect(t.ver()).toMatchObject({ hora_salida: '10:00', adicional: 0 })
  })
  it('el aviso dice lo que quedó, aunque otra persona haya sacado el adicional', async () => {
    const t = await escena({}, (x, id) => void x.llamar('PUT', `/api/reservas/${id}/horarios`, { hora_salida: '18:00', adicional: 20000 }))
    await t.horarios()
    t.llamar('PUT', `/api/reservas/${t.id}/horarios`, { adicional: 0 })
    await t.usuario.click(boton('15:00'))
    await t.usuario.click(boton('Guardar'))
    expect(await screen.findByText('Horarios guardados: entra 14:00, sale 15:00')).toBeInTheDocument()
  })
  it('en un grupo dice que cambia sólo esa habitación', async () => {
    const t = await escena({ habitacion: undefined, habitaciones: ['4', '5'] })
    await t.horarios()
    expect(ventana().getByText(/Cambia sólo la habitación 4/)).toBeVisible()
  })
  it('con una API anterior, el detalle queda como estaba', async () => {
    const t = montar({ ruta: '#/reservas' })
    const { id } = t.reservar({})
    t.control.interceptar = (m, ruta) => {
      if (m !== 'GET' || ruta !== `/api/reservas/${id}`) return undefined
      const { adicional: _, choques_horario: __, ...vieja } = t.llamar<ReservaDetalle>('GET', ruta)
      return { estado: 200, cuerpo: vieja }
    }
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))
    await ventana().findByText('Huésped')
    expect(dato('Horarios')).toBe('Entra 14:00 · sale 10:00')
    expect(ventana().queryByRole('button', { name: 'Cambiar horarios' })).toBeNull()
    expect(ventana().queryByText('Horario especial')).toBeNull()
  })
})

describe('el formulario', () => {
  it('un alta que se pisa pregunta; «Guardar igual» la guarda una vez, con lo mismo', async () => {
    const t = montar()
    t.reservar({ nombre: 'Beto Prueba', entrada: MANANA, salida: PASADO })
    t.abrir()
    await t.usuario.click((await screen.findAllByRole('button', { name: /Nueva reserva/ }))[0]!)
    await t.usuario.type(ventana().getByLabelText('Nombre'), 'Ana')
    await elegir(t.usuario, ventana().getByLabelText('Habitación'), hab('4'))
    await t.usuario.type(ventana().getByLabelText('Precio total de la estadía ($)'), '1000')
    poner('Hora de salida', '18:00')
    await t.usuario.click(boton('Guardar reserva'))
    expect(await ventana().findByText(SE_PISA)).toBeVisible()
    expect(ventana().getByRole('alert')).toHaveTextContent('entra Beto Prueba en la habitación 4 a las 14:00, y Ana saldría a las 18:00.')
    await t.usuario.click(boton('Cambiar la hora'))
    expect(ventana().getByLabelText('Hora de salida')).toHaveFocus()
    expect(ventana().getByLabelText('Nombre')).toHaveValue('Ana')
    await t.usuario.click(boton('Guardar reserva'))
    await waitFor(() => expect(boton('Guardar igual')).not.toHaveAttribute('aria-disabled'))
    await t.usuario.click(boton('Guardar igual'))
    await screen.findByText(/^Reserva guardada/)
    const altas = t.pedidos.filter((p) => p.metodo === 'POST' && p.ruta === '/api/reservas').map((p) => p.cuerpo as Record<string, unknown>)
    const { avisar_choque, ...resto } = altas[1]!
    expect(avisar_choque).toBe(true)
    expect(altas[2]).toEqual(resto)
    expect(altas).toHaveLength(3)
    expect(t.llamar<{ reservas: Reserva[] }>('GET', '/api/reservas').reservas).toHaveLength(2)
  })
})

it('en el formulario, una hora mal escrita no se pierde callada', async () => {
  const t = montar({ ruta: '#/reservas' })
  const { id } = t.reservar({})
  t.abrir()
  await t.usuario.click((await screen.findAllByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))[0]!)
  await t.usuario.click(await ventana().findByRole('button', { name: /^Editar/ }))
  const campo = await ventana().findByLabelText('Hora de salida')
  await t.usuario.clear(campo)
  await t.usuario.type(campo, '25:00')
  await t.usuario.click(boton('Guardar reserva'))
  expect(await ventana().findByText(/Revisá la hora de salida: va de 00:00 a 23:59\./)).toBeVisible()
  expect(campo).toHaveFocus()
  await t.usuario.clear(campo)
  await t.usuario.type(campo, '9')
  await t.usuario.click(boton('Guardar reserva'))
  await waitFor(() => expect(t.llamar<ReservaDetalle>('GET', `/api/reservas/${id}`).hora_salida).toBe('09:00'))
})

it('al editar y volver a las horas habituales, avisa que el adicional sigue', async () => {
  const t = montar({ ruta: '#/reservas' })
  const { id } = t.reservar({})
  t.llamar('PUT', `/api/reservas/${id}/horarios`, { hora_salida: '18:00', adicional: 20_000 })
  t.abrir()
  await t.usuario.click((await screen.findAllByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))[0]!)
  await t.usuario.click(await ventana().findByRole('button', { name: /^Editar/ }))
  await ventana().findByLabelText('Hora de salida')
  expect(ventana().queryByText(/Sigue el adicional/)).toBeNull()
  poner('Hora de salida', '10:00')
  expect(ventana().getByText(/Sigue el adicional/)).toBeVisible()
})

describe('las pantallas', () => {
  it('Tablero: la sección sólo si hay, y en el choque se abre cada una', async () => {
    const t = montar()
    t.reservar({ habitacion: '5' })
    const { unmount } = t.abrir()
    await screen.findByText('Entradas de hoy')
    expect(screen.queryByText('Horarios especiales de hoy')).toBeNull()
    unmount()
    t.reservar({ hora_salida: '18:00' })
    t.reservar({ nombre: 'Beto Prueba', entrada: PASADO, salida: '2027-01-14' })
    t.abrir()
    expect(await screen.findByText('Horarios especiales de hoy')).toBeVisible()
    await t.usuario.click(screen.getByRole('button', { name: 'Beto Prueba entra 14:00' }))
    expect(await ventana().findByText(/Beto Prueba/, { selector: 'dd' })).toBeVisible()
  })
  it('Limpieza: la que tiene apuro primero, la que sale tarde al final', () => {
    const t = montar()
    for (const [habitacion, extra] of [['4', { hora_salida: '18:00' }], ['5', {}]] as const) {
      const { id } = t.reservar({ habitacion, salida: MANANA, ...extra })
      t.llamar('POST', `/api/reservas/${id}/checkin`)
    }
    t.reloj.hoy = MANANA
    t.reservar({ habitacion: '5', nombre: 'Beto Prueba', entrada: MANANA, salida: PASADO, hora_entrada: '11:00' })
    const { tareas } = t.llamar<{ tareas: Tarea[] }>('GET', '/api/limpieza')
    expect(tareas.map((x) => [x.habitacion, x.desde, x.antes_de?.hora])).toEqual([['5', null, '11:00'], ['4', '18:00', undefined]])
  })
})

describe('papeles', () => {
  it('el comprobante cierra, y en un grupo suma', () => {
    const t = montar()
    const { id } = t.reservar({ hora_salida: '18:00', sena: 20_000, medio_sena: 'efectivo' })
    const con = t.llamar<ReservaDetalle>('PUT', `/api/reservas/${id}/horarios`, { adicional: 15_000 })
    const [c] = comprobantes([con], id, HOY, {})
    expect([c?.precio.importe, c?.especial, c?.total, c?.sena, c?.saldo].map(llano)).toEqual(['$ 50.000', '$ 15.000', '$ 65.000', '$ 20.000', '$ 45.000'])
  })
  it('en un grupo, si se cobró por otra habitación, las horas son las de ésa', () => {
    const t = montar()
    const r = t.llamar<ReservaDetalle>('GET', `/api/reservas/${t.reservar({}).id}`)
    const [una, otra] = [{ ...r, id: 1 }, { ...r, id: 2, hora_salida: '18:00', adicional: 10_000 }]
    expect(comprobantes([una, otra], 1, HOY)).toMatchObject([{ horaSalida: '18:00' }])
    expect(comprobantes([una, { ...otra, adicional: 0 }], 1, HOY)).toMatchObject([{ horaSalida: '10:00' }])
  })
  it('Excel: una columna propia, que al importar no se confunde con otra', () => {
    const t = montar()
    const r = t.reservar({}) as ReservaDetalle
    const columna = COLUMNAS.find((c) => c.titulo === 'Horario especial')
    expect([columna?.valor({ ...r, adicional: 15_000 }), columna?.valor(r)]).toEqual([15_000, 0])
    expect(mapearColumnas(['Horario especial', 'Monto'])).toEqual({ monto: 1 })
  })
})
