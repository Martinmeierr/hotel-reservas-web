import { screen, waitFor, within } from '@testing-library/react'
import * as fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReservaDetalle, Tramo } from '../src/api/tipos.ts'
import { cargar } from '../src/lib/cargar.ts'
import { comprobantes as armar, letraHabitacion } from '../src/lib/comprobante.ts'
import { legible } from '../src/lib/historial.ts'
import { nombreCompleto } from '../src/lib/textos.ts'
import { cerrarComprobante, HOY, montar, conLaLista, elegir, hab } from './ayuda.tsx'

type T = ReturnType<typeof montar>
/** «$ 65.000» lleva un espacio que no corta: acá molesta. */
const llano = <V,>(v: V): V => JSON.parse(JSON.stringify(v).replaceAll('\u00a0', ' ')) as V
const tramo = (habitacion: string, entrada: string, salida: string): Tramo => ({ id: 1, habitacion, entrada, salida, ocupada: false, liberada: false })
const reserva = (r: Partial<ReservaDetalle> = {}): ReservaDetalle => ({
  id: 1, habitacion: '2', nombre: 'Carlos', telefono: '11 5555-0142', documento: '12345678', entrada: '2026-12-26', salida: '2026-12-30', noches: 4, monto: 260_000, sena: 80_000,
  pagado: 80_000, saldo: 180_000, estado: 'reservada', origen: null, codigo_externo: '', notas: '', atrasada: false, desayuno: true, estacionamiento: 'auto',
  comprobante: 124, apellido: 'Gómez', fecha_nacimiento: '1978-03-14', patente: 'AB 123 CD', pax: 1, hora_entrada: '14:00', hora_salida: '10:00', desayuno_personas: 1,
  tramos: [tramo('2', '2026-12-26', '2026-12-30')], pagos: [], puede_checkin: false, motivo_no_checkin: null, mudanza_pendiente: null, grupo: null, grupo_reservas: [], ...r,
})
/** Abierta desde la primera, salvo que se diga otra cosa. */
const comprobantes = (g: ReservaDetalle[], id = g[0]!.id, vaciados: Record<number, string[]> = {}) => armar(g, id, vaciados)
const uno = (r: Partial<ReservaDetalle> = {}) => llano(comprobantes([reserva(r)])[0]!)

describe('datos del comprobante', () => {
  it('el ejemplo de la especificación', () => {
    expect(llano(comprobantes([reserva()]))).toEqual([{
      numero: '000124', habitacion: '2', pax: '1', nombre: 'Carlos', apellido: 'Gómez', nacimiento: '14/03/1978', documento: '12.345.678', telefono: '11 5555-0142', patente: 'AB 123 CD',
      entrada: '26/12/2026', horaEntrada: '14:00', salida: '30/12/2026', horaSalida: '10:00', desayuno: { texto: 'Sí (1)', importe: 'incluido' }, estacionamiento: { texto: 'Sí', importe: 'incluido' },
      precio: { texto: '4 noches × $ 65.000', importe: '$ 260.000' }, sena: '$ 80.000', saldo: '$ 180.000', total: '$ 260.000', pagado: false, cancelada: false, aclaracion: '', sinContar: '',
    }])
  })
  it('sin seña: $ 0 y el saldo es el total', () => {
    expect(uno({ sena: 0, pagado: 0, saldo: 260_000 })).toMatchObject({ sena: '$ 0', saldo: '$ 260.000', pagado: false })
  })
  it('pagado por completo; un monto 0 no es «pagado»', () => {
    expect(uno({ pagado: 260_000, saldo: 0 })).toMatchObject({ saldo: '$ 0', pagado: true })
    expect(uno({ monto: 0, sena: 0, pagado: 0, saldo: 0 })).toMatchObject({ total: '$ 0', pagado: false })
  })
  it('el saldo es el de la API, aunque haya pagos que no son seña', () => {
    expect(uno({ sena: 80_000, pagado: 100_000, saldo: 160_000 })).toMatchObject({ sena: '$ 80.000', saldo: '$ 160.000' })
  })
  it('noches × precio sólo si da exacto', () => {
    expect(uno({ monto: 100_000, salida: '2026-12-29' }).precio).toEqual({ texto: '3 noches', importe: '$ 100.000' })
    // Con siete cifras por noche no entra con margen en todos los sistemas.
    expect(uno({ monto: 1_250_000, salida: '2026-12-27' }).precio).toEqual({ texto: '1 noche', importe: '$ 1.250.000' })
    expect(uno({ monto: 3_552_000 }).precio.texto).toBe('4 noches × $ 888.000')
    // Ni si no entra en su renglón: cortado diría otra plata.
    expect(uno({ monto: 4_000_000 }).precio).toEqual({ texto: '4 noches', importe: '$ 4.000.000' })
  })
  it.each([[null], [false]])('desayuno %s: «No» y sin importe', (desayuno) => {
    expect(uno({ desayuno, desayuno_personas: null }).desayuno).toEqual({ texto: 'No', importe: '' })
  })
  it('desayuno sin cantidad', () => expect(uno({ desayuno_personas: null }).desayuno).toEqual({ texto: 'Sí', importe: 'incluido' }))
  it.each([['si', 'Sí'], ['auto', 'Sí'], ['moto', 'Sí'], ['camioneta', 'Sí'], ['no', 'No'], [null, 'No']] as const)('estacionamiento %s → %s', (e, texto) => {
    expect(uno({ estacionamiento: e }).estacionamiento).toEqual({ texto, importe: texto === 'Sí' ? 'incluido' : '' })
  })
  it.each([['1234567', '1.234.567'], ['12345678', '12.345.678'], ['12.345.678', '12.345.678'], ['123456', '123456'], ['123456789', '123456789'], ['AAB123456', 'AAB123456'], ['', '']])('documento %s → %s', (d, v) => {
    expect(uno({ documento: d }).documento).toBe(v)
  })
  it('lo que falta queda vacío, para completar a mano', () => {
    expect(uno({ apellido: '', documento: '', telefono: '', patente: '', fecha_nacimiento: null, pax: null, hora_entrada: null, hora_salida: null })).toMatchObject({
      apellido: '', documento: '', telefono: '', patente: '', nacimiento: '', pax: '', horaEntrada: '', horaSalida: '',
    })
  })
  it('sólo la cancelada va marcada', () => {
    expect(uno({ estado: 'cancelada' }).cancelada).toBe(true)
    for (const estado of ['reservada', 'alojado', 'finalizada', 'no_show'] as const) expect(uno({ estado }).cancelada).toBe(false)
  })
  it('si ya terminó no pone precio por noche: pudo haber salido antes', () => {
    expect(uno({ estado: 'finalizada', noches: 2, salida: '2026-12-28' }).precio).toEqual({ texto: '2 noches', importe: '$ 260.000' })
  })
  it('un número de más de seis cifras no se corta', () => expect(uno({ comprobante: 1_234_567 }).numero).toBe('1234567'))
})

describe('cambio de habitación', () => {
  it('uno por tramo, con su habitación y sus fechas; los importes son los de toda la estadía y lo dicen', () => {
    const l = llano(comprobantes([reserva({ tramos: [tramo('2', '2026-12-26', '2026-12-28'), tramo('129', '2026-12-28', '2026-12-30')] })]))
    expect(l.map((c) => [c.numero, c.habitacion, c.entrada, c.horaEntrada, c.salida, c.horaSalida])).toEqual([
      ['000124-A', '2', '26/12/2026', '14:00', '28/12/2026', ''], ['000124-B', '129', '28/12/2026', '', '30/12/2026', '10:00'],
    ])
    for (const c of l) expect(c).toMatchObject({ precio: { texto: '4 noches × $ 65.000', importe: '$ 260.000' }, total: '$ 260.000', saldo: '$ 180.000', aclaracion: 'Importes de toda la estadía (A y B): se cobran una sola vez' })
  })
  it('los seguidos en la misma habitación se juntan', () => {
    const [c, ...mas] = comprobantes([reserva({ tramos: [tramo('2', '2026-12-26', '2026-12-28'), tramo('2', '2026-12-28', '2026-12-30')] })])
    expect(mas).toEqual([])
    expect(c).toMatchObject({ numero: '000124', entrada: '26/12/2026', salida: '30/12/2026', aclaracion: '' })
  })
  it('si va y vuelve a la misma, son tres', () => {
    const l = comprobantes([reserva({ tramos: [tramo('2', '2026-12-26', '2026-12-27'), tramo('5', '2026-12-27', '2026-12-28'), tramo('2', '2026-12-28', '2026-12-30')] })])
    expect(l.map((c) => c.numero)).toEqual(['000124-A', '000124-B', '000124-C'])
    expect(l[0]?.aclaracion).toContain('(A, B y C)')
  })
  it('para cualquier reparto, los tramos cubren la estadía sin huecos ni repetidos', async () => {
    await fc.assert(fc.property(fc.array(fc.tuple(fc.constantFrom('2', '5', '129'), fc.integer({ min: 1, max: 5 })), { minLength: 1, maxLength: 5 }), (partes) => {
      let dia = 1
      const f = (n: number) => `2027-01-${String(n).padStart(2, '0')}`
      const tramos = partes.map(([h, n]) => tramo(h, f(dia), f((dia += n))))
      const l = comprobantes([reserva({ tramos, entrada: f(1), salida: f(dia) })])
      expect(l[0]?.entrada).toBe('01/01/2027')
      expect(l.at(-1)?.salida).toBe(f(dia).split('-').reverse().join('/'))
      l.slice(1).forEach((c, i) => {
        expect(c.entrada).toBe(l[i]?.salida)
        expect(c.habitacion).not.toBe(l[i]?.habitacion)
      })
      expect(new Set(l.map((c) => c.numero)).size).toBe(l.length)
      expect(l.every((c) => (c.aclaracion !== '') === l.length > 1)).toBe(true)
    }), { numRuns: 200 })
  })
})

describe('grupo', () => {
  const de = (habitacion: string, r: Partial<ReservaDetalle> = {}) => {
    const x = { id: Number(habitacion), habitacion, monto: 130_000, sena: 40_000, pagado: 40_000, saldo: 90_000, grupo: 7, ...r }
    return reserva({ tramos: [tramo(habitacion, x.entrada ?? '2026-12-26', x.salida ?? '2026-12-30')], ...x })
  }
  it('uno solo, con las habitaciones juntas y los importes sumados', () => {
    const l = llano(comprobantes([de('130'), de('131')]))
    expect(l).toHaveLength(1)
    expect(l[0]).toMatchObject({ numero: '000124', habitacion: '130 · 131', precio: { texto: '4 noches × $ 65.000', importe: '$ 260.000' }, sena: '$ 80.000', saldo: '$ 180.000', total: '$ 260.000', aclaracion: '' })
  })
  it('total impar: no se inventa un precio por noche', () => {
    expect(llano(comprobantes([de('130', { monto: 50_001 }), de('131', { monto: 50_000 })]))[0]?.precio).toEqual({ texto: '4 noches', importe: '$ 100.001' })
  })
  it('la cancelada y la que no se presentó no cuentan', () => {
    const [c, ...mas] = llano(comprobantes([de('130'), de('131', { estado: 'cancelada' }), de('132', { estado: 'no_show' })]))
    expect(mas).toEqual([])
    expect(c).toMatchObject({ numero: '000124', habitacion: '130', total: '$ 130.000', saldo: '$ 90.000', cancelada: false })
  })
  it('si no queda ninguna, van todas y dice cancelada', () => {
    expect(llano(comprobantes([de('130', { estado: 'cancelada' }), de('131', { estado: 'cancelada' })]))[0]).toMatchObject({ habitacion: '130 · 131', total: '$ 260.000', cancelada: true })
  })
  it('con fechas distintas, uno por habitación, con los importes del grupo aclarados', () => {
    const l = llano(comprobantes([de('130'), de('131', { salida: '2026-12-28', noches: 2 })]))
    expect(l.map((c) => [c.numero, c.habitacion, c.entrada, c.horaEntrada, c.salida, c.horaSalida])).toEqual([['000124-A', '130', '26/12/2026', '14:00', '30/12/2026', '10:00'], ['000124-B', '131', '26/12/2026', '14:00', '28/12/2026', '10:00']])
    for (const c of l) expect(c).toMatchObject({ precio: { texto: '2 habitaciones', importe: '$ 260.000' }, total: '$ 260.000', aclaracion: 'Importes del grupo completo (A y B): se cobran una sola vez' })
  })
  it('si una cambia de habitación, uno por habitación y tramo', () => {
    const l = comprobantes([de('130'), de('131', { tramos: [tramo('131', '2026-12-26', '2026-12-27'), tramo('5', '2026-12-27', '2026-12-30')] })])
    expect(l.map((c) => [c.numero, c.habitacion])).toEqual([['000124-A', '130'], ['000124-B', '131'], ['000124-C', '5']])
  })
  it('pagado sólo si no debe ninguna', () => {
    expect(comprobantes([de('130', { saldo: 0 }), de('131')])[0]?.pagado).toBe(false)
    expect(comprobantes([de('130', { saldo: 0 }), de('131', { saldo: 0 })])[0]?.pagado).toBe(true)
  })
  it('lo que se completó en una sola habitación igual sale', () => {
    expect(comprobantes([de('130', { patente: '', pax: null }), de('131', { patente: 'AB123CD', pax: 4 })])[0]).toMatchObject({ patente: 'AB123CD', pax: '4' })
  })
  it('abierta desde la cancelada, es el de esa habitación, con lo suyo', () => {
    const g = [de('130'), de('131', { estado: 'cancelada', monto: 100_000, sena: 50_000, saldo: 50_000 })]
    const [c, ...mas] = llano(comprobantes(g, 131))
    expect(mas).toEqual([])
    expect(c).toMatchObject({ numero: '000124', habitacion: '131', total: '$ 100.000', sena: '$ 50.000', saldo: '$ 50.000', cancelada: true, aclaracion: '', sinContar: '' })
    expect(llano(comprobantes(g, 130))[0]).toMatchObject({ habitacion: '130', cancelada: false })
  })
  it('los datos son los de la que se abrió; de las otras sale sólo lo que falta', () => {
    const g = [
      de('130', { nombre: 'Ana', apellido: 'Vieja', pax: 1, patente: 'AA111AA', desayuno: true, estacionamiento: 'auto', documento: '11111111', telefono: '1', fecha_nacimiento: '1970-01-01' }),
      de('131', { nombre: 'Berta', apellido: 'Nueva', pax: 3, patente: '', desayuno: false, estacionamiento: 'no', documento: '', telefono: '2', fecha_nacimiento: null }),
    ]
    expect(comprobantes(g, 131)[0]).toMatchObject({ habitacion: '130 · 131', nombre: 'Berta', apellido: 'Nueva', pax: '3', patente: 'AA111AA', desayuno: { texto: 'No' }, estacionamiento: { texto: 'No' }, documento: '11.111.111', telefono: '2', nacimiento: '01/01/1970' })
  })
  it('no le pone a un huésped el apellido de otro', () => {
    const g = (nombre: string) => [de('130', { nombre: 'Ana Gómez', apellido: '' }), de('131', { nombre, apellido: 'Sosa' })]
    expect(comprobantes(g('Ana'))[0]?.apellido).toBe('')
    expect(comprobantes(g('Ana Gómez'))[0]?.apellido).toBe('Sosa')
  })
  it('lo que se vació a propósito no reaparece desde otra', () => {
    const g = [de('130', { patente: '' }), de('131', { patente: 'AB123CD' })]
    expect(comprobantes(g, 130)[0]?.patente).toBe('AB123CD')
    expect(comprobantes(g, 130, { 130: ['patente'] })[0]?.patente).toBe('')
  })
  it('en hojas separadas, cada una usa primero lo de su reserva', () => {
    const g = [de('130', { nombre: 'Ana', pax: 1, telefono: '1' }), de('131', { nombre: 'Berta', pax: 2, telefono: '', salida: '2026-12-28' })]
    expect(comprobantes(g, 130).map((c) => [c.habitacion, c.nombre, c.pax, c.telefono])).toEqual([['130', 'Ana', '1', '1'], ['131', 'Berta', '2', '1']])
  })
  it.each<[string, Partial<ReservaDetalle>[], string]>([
    ['una', [{ estado: 'cancelada', sena: 50_000 }], 'La 131 se canceló: su seña de $ 50.000 no está incluida'],
    ['sin seña', [{ estado: 'cancelada', sena: 0 }], ''],
    ['dos, una sin seña', [{ estado: 'cancelada', sena: 50_000 }, { estado: 'cancelada', sena: 0 }], 'La 131 se canceló: su seña de $ 50.000 no está incluida'],
    ['dos', [{ estado: 'cancelada', sena: 50_000 }, { estado: 'cancelada', sena: 40_000 }], 'Canceladas 131 y 132: señas por $ 90.000 no incluidas'],
    ['no se presentó', [{ estado: 'no_show', sena: 50_000 }], 'La 131 no se presentó: su seña de $ 50.000 no está incluida'],
    ['mezcladas', [{ estado: 'no_show', sena: 50_000 }, { estado: 'cancelada', sena: 50_000 }], 'No cuentan 131 y 132: señas por $ 100.000 no incluidas'],
    ['muchas', Array<Partial<ReservaDetalle>>(4).fill({ estado: 'cancelada', sena: 50_000 }), 'Canceladas 4 habitaciones: señas por $ 200.000 no incluidas'],
  ])('seña de las que no cuentan: %s', (_, otras, nota) => {
    const [c] = llano(comprobantes([de('130'), ...otras.map((o, i) => de(String(131 + i), o))]))
    expect(c).toMatchObject({ habitacion: '130', sena: '$ 40.000', sinContar: nota })
  })
  it.each([[1, 24, 1], [2, 24, 1], [3, 24, 1], [4, 20, 1], [10, 13, 2]])('%i habitaciones de tres cifras: letra de %i px en %i renglones', (n, tamano, renglones) => {
    const r = letraHabitacion(Array.from({ length: n }, (_, i) => String(130 + i)).join(' · '))
    expect([r.tamano, r.renglones.length]).toEqual([tamano, renglones])
  })
})

describe('nombre completo', () => {
  it('no deja espacios de más', () => {
    expect(nombreCompleto({ nombre: 'Ana', apellido: 'Gómez' })).toBe('Ana Gómez')
    expect(nombreCompleto({ nombre: 'Ana Gómez', apellido: '' })).toBe('Ana Gómez')
  })
  it('el historial nombra los campos nuevos', () => {
    const c = { fecha: '2027-01-10T12:00:00Z', entidad: 'reserva', accion: 'UPDATE' }
    expect(legible({ ...c, antes: { apellido: '', fecha_nacimiento: null, pax: 1, hora_entrada: '14:00:00' }, despues: { apellido: 'Sosa', fecha_nacimiento: '1978-03-14', pax: 2, hora_entrada: '15:30:00' } }).detalles)
      .toEqual(['Apellido: vacío → Sosa', 'Fecha de nacimiento: vacío → 14/03/1978', 'Pax: 1 → 2', 'Hora de entrada: 14:00 → 15:30'])
  })
})

describe('carga diferida', () => {
  afterEach(() => vi.unstubAllGlobals())
  const falla = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: http://x/a.js'))
  it('si el servidor responde, es que hay una versión nueva', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response()))
    await expect(cargar(falla)).rejects.toThrow(/versión nueva.*recargá la página/i)
  })
  it('si no responde, es la conexión', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(cargar(falla)).rejects.toThrow(/revisá internet.*recargá la página/i)
  })
  it('si carga, no pregunta nada', async () => {
    const red = vi.fn()
    vi.stubGlobal('fetch', red)
    expect(await cargar(() => Promise.resolve(7))).toBe(7)
    expect(red).not.toHaveBeenCalled()
  })
})

const dialogo = () => within(screen.getByRole('dialog'))
const vista = () => screen.findByRole('dialog', { name: /^Comprobante/ })
const dato = (titulo: string) => dialogo().getByText(titulo, { selector: 'dt' }).nextElementSibling
async function abrirAlta(t: T) {
  t.abrir()
  await screen.findByText('Entradas de hoy')
  await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
  await screen.findByText(/habitaciones libres/)
  await elegir(t.usuario, dialogo().getByLabelText('Habitación'), hab('4'))
  await t.usuario.type(dialogo().getByLabelText('Nombre'), 'Ana')
  await t.usuario.type(dialogo().getByLabelText('Monto total ($)'), '1000')
}
const guardar = (t: T) => t.usuario.click(dialogo().getByRole('button', { name: 'Guardar reserva' }))
async function abrirDetalle(t: T, nombre = /Ana Prueba/) {
  t.abrir()
  await t.usuario.click((await screen.findAllByRole('button', { name: nombre }))[0]!)
  await screen.findByText('Huésped')
}
const alta = (t: T) => t.pedidos.find((p) => p.metodo === 'POST' && p.ruta === '/api/reservas')?.cuerpo
const cambio = (t: T) => t.pedidos.filter((p) => p.metodo === 'PATCH').at(-1)?.cuerpo

describe('campos nuevos', () => {
  it('sólo son obligatorios los de siempre; los del comprobante van agrupados y cerrados', async () => {
    const t = montar()
    await abrirAlta(t)
    expect(dialogo().getByText('Datos para el comprobante').closest('details')).not.toHaveAttribute('open')
    expect(dialogo().queryByLabelText('Desayuno para cuántos')).toBeNull()
    await guardar(t)
    await vista()
    expect(alta(t)).toEqual({ habitacion: '4', nombre: 'Ana', entrada: HOY, salida: '2027-01-11', monto: 1000, hora_entrada: '14:00', hora_salida: '10:00' })
  })
  it('viajan todos', async () => {
    const t = montar()
    await abrirAlta(t)
    await t.usuario.click(dialogo().getByText('Datos para el comprobante'))
    for (const [campo, v] of [['Apellido', 'Gómez'], ['Fecha de nacimiento', '1978-03-14'], ['Documento', '12345678'], ['Patente', 'ab123cd'], ['Pax', '3']] as const) await t.usuario.type(dialogo().getByLabelText(campo), v)
    await t.usuario.clear(dialogo().getByLabelText('Hora de entrada'))
    await t.usuario.type(dialogo().getByLabelText('Hora de entrada'), '16:30')
    await elegir(t.usuario, dialogo().getByLabelText('Desayuno'), 'Sí')
    await t.usuario.type(dialogo().getByLabelText('Desayuno para cuántos'), '2')
    await guardar(t)
    await vista()
    expect(alta(t)).toMatchObject({ apellido: 'Gómez', fecha_nacimiento: '1978-03-14', documento: '12345678', patente: 'ab123cd', pax: 3, hora_entrada: '16:30', hora_salida: '10:00', desayuno: true, desayuno_personas: 2 })
    await cerrarComprobante(t)
    // En las listas se ve completo.
    await t.usuario.click((await screen.findAllByRole('button', { name: /Ana Gómez/ }))[0]!)
    await screen.findByText('Huésped')
    expect(dato('Huésped')).toHaveTextContent('Ana Gómez')
    expect(dato('Fecha de nacimiento')).toHaveTextContent('14/03/1978')
    expect(dato('Patente')).toHaveTextContent('AB123CD')
    expect(dato('Pax')).toHaveTextContent('3')
    expect(dato('Horarios')).toHaveTextContent('Entra 16:30 · sale 10:00')
    expect(dato('Desayuno')).toHaveTextContent('Sí (2)')
  })
  it.each([['Pax', '0'], ['Pax', '51'], ['Fecha de nacimiento', '1899-12-31'], ['Fecha de nacimiento', '2027-01-11']])('%s %s no se puede guardar, y lleva al campo', async (campo, v) => {
    const t = montar()
    await abrirAlta(t)
    await t.usuario.click(dialogo().getByText('Datos para el comprobante'))
    await t.usuario.type(dialogo().getByLabelText(campo), v)
    await t.usuario.click(dialogo().getByText('Datos para el comprobante'))
    await guardar(t)
    expect(dialogo().getByText('No se puede guardar.')).toBeVisible()
    expect(dialogo().getByLabelText(campo)).toHaveFocus()
    expect(alta(t)).toBeUndefined()
  })
  it('al editar viaja sólo lo que cambió, y apellido y patente se pueden vaciar', async () => {
    const t = montar()
    t.reservar({ nombre: 'Ana', apellido: 'Prueba', patente: 'AB123CD', pax: 2, desayuno: true, desayuno_personas: 2 })
    await abrirDetalle(t)
    await t.usuario.click(dialogo().getByRole('button', { name: 'Editar' }))
    await t.usuario.clear(await screen.findByLabelText('Patente'))
    await t.usuario.clear(dialogo().getByLabelText('Apellido'))
    await guardar(t)
    await screen.findByText('Huésped')
    expect(cambio(t)).toEqual({ apellido: '', patente: '' })
  })
  it('lo que la API no deja vaciar no se pierde en silencio', async () => {
    const t = montar()
    t.reservar({ desayuno: true, desayuno_personas: 2 })
    await abrirDetalle(t)
    await t.usuario.click(dialogo().getByRole('button', { name: 'Editar' }))
    await t.usuario.clear(await screen.findByLabelText('Desayuno para cuántos'))
    await guardar(t)
    expect(dialogo().getByText(/Una vez cargado no se puede dejar vacío/)).toBeVisible()
    expect(cambio(t)).toBeUndefined()
  })
  it('pasar el desayuno a No limpia para cuántos', async () => {
    const t = montar()
    t.reservar({ desayuno: true, desayuno_personas: 2 })
    await abrirDetalle(t)
    await t.usuario.click(dialogo().getByRole('button', { name: 'Editar' }))
    await elegir(t.usuario, await screen.findByLabelText('Desayuno'), 'No')
    await guardar(t)
    await screen.findByText('Huésped')
    expect(cambio(t)).toEqual({ desayuno: false })
    expect(dato('Desayuno')).toHaveTextContent('No')
  })
})

describe('vista previa', () => {
  const hoja = async () => within(await vista()).findByRole('article')
  it('se abre sola al guardar', async () => {
    const t = montar()
    await abrirAlta(t)
    await guardar(t)
    expect(await hoja()).toHaveTextContent('N° 000001')
    await cerrarComprobante(t)
  })
  it.each(['reservada', 'alojado', 'finalizada', 'cancelada', 'no_show'])('se abre desde el detalle de una %s y al cerrar vuelve ahí', async (estado) => {
    const t = montar({ ruta: '#/reservas' })
    const { id } = t.reservar({})
    const pasos: Record<string, string[]> = { alojado: ['checkin'], finalizada: ['checkin', 'checkout'], cancelada: ['cancelar'], no_show: ['noshow'] }
    for (const p of pasos[estado] ?? []) t.llamar('POST', `/api/reservas/${id}/${p}`)
    t.abrir()
    await elegir(t.usuario, await screen.findByLabelText('Filtrar por estado'), 'Todas')
    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))
    await t.usuario.click(await screen.findByRole('button', { name: 'Ver comprobante' }))
    const h = await hoja()
    expect(within(h).queryByText('CANCELADA') !== null).toBe(estado === 'cancelada')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
    expect(await screen.findByText('Huésped')).toBeVisible()
  })
  it('pide los datos de nuevo cada vez', async () => {
    const t = montar()
    const { id } = t.reservar({})
    await abrirDetalle(t)
    t.llamar('PATCH', `/api/reservas/${id}`, { nombre: 'Cambió Afuera' })
    await t.usuario.click(dialogo().getByRole('button', { name: 'Ver comprobante' }))
    expect(await within(await vista()).findByText('Cambió Afuera')).toBeVisible()
  })
  it('mientras se consulta o si el refresco falla no hay nada que imprimir', async () => {
    const t = montar()
    t.reservar({})
    await abrirDetalle(t)
    const ver = async () => { await t.usuario.click(await screen.findByRole('button', { name: 'Ver comprobante' })); await vista() }
    const impresas = () => document.querySelectorAll('.cmp-print').length
    const boton = (name: string) => dialogo().getByRole('button', { name })
    await ver()
    await waitFor(() => expect(boton('Imprimir')).toBeEnabled())
    expect(impresas()).toBe(1)
    await t.usuario.click(boton('Cerrar'))
    let soltar = () => {}
    const espera = new Promise<void>((r) => { soltar = r })
    t.control.interceptar = (m, r) => (m === 'GET' && /^\/api\/reservas\/\d+$/.test(r) ? espera.then(() => ({ estado: 403, cuerpo: { error: 'x', mensaje: 'Falló.' } })) : undefined)
    await ver()
    expect(await hoja()).toBeVisible()
    expect(impresas()).toBe(0)
    expect(boton('Imprimir')).toBeDisabled()
    soltar()
    expect(await dialogo().findByText(/puede estar desactualizado/)).toBeVisible()
    expect(impresas()).toBe(0)
    expect(boton('Imprimir')).toBeDisabled()
    expect(boton('Descargar PDF')).toBeDisabled()
    t.control.interceptar = undefined
    await t.usuario.click(boton('Reintentar'))
    await waitFor(() => expect(boton('Imprimir')).toBeEnabled())
    expect(impresas()).toBe(1)
  })
  it('la patente que se borró en la que se abre no vuelve desde la otra', async () => {
    const t = montar({ ruta: '#/reservas' })
    const { id } = t.llamar<{ id: number }>('POST', '/api/reservas', { nombre: 'Ana Prueba', entrada: HOY, salida: '2027-01-12', habitaciones: ['4', '5'], monto: 1000, patente: 'AB123CD' })
    t.llamar('PATCH', `/api/reservas/${id}`, { patente: '' })
    t.abrir()
    for (const [n, patente] of [['4', false], ['5', true]] as const) {
      await t.usuario.click(await screen.findByRole('button', { name: `Abrir la reserva de Ana Prueba, habitación ${n}` }))
      await t.usuario.click(await screen.findByRole('button', { name: 'Ver comprobante' }))
      expect((await hoja()).textContent.includes('AB123CD')).toBe(patente)
      await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
      await screen.findByText('Huésped')
      await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
    }
  })
  it('imprimir avisa de los encabezados una sola vez, y el papel se recuerda', async () => {
    const imprimir = vi.fn()
    vi.stubGlobal('print', imprimir)
    const t = montar()
    t.reservar({})
    await abrirDetalle(t)
    await t.usuario.click(dialogo().getByRole('button', { name: 'Ver comprobante' }))
    await vista()
    await elegir(t.usuario, dialogo().getByLabelText('Papel'), 'Hoja A4 (sale arriba, para cortar)')
    await waitFor(() => expect(dialogo().getByRole('button', { name: 'Imprimir' })).toBeEnabled())
    await t.usuario.click(dialogo().getByRole('button', { name: 'Imprimir' }))
    expect(dialogo().getByText(/Encabezados y pies de página/)).toBeVisible()
    expect(imprimir).not.toHaveBeenCalled()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Entendido, imprimir' }))
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1))
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
    await t.usuario.click(await screen.findByRole('button', { name: 'Ver comprobante' }))
    await vista()
    expect(dialogo().getByLabelText('Papel')).toHaveTextContent('Hoja A4 (sale arriba, para cortar)')
    await waitFor(() => expect(dialogo().getByRole('button', { name: 'Imprimir' })).toBeEnabled())
    await t.usuario.click(dialogo().getByRole('button', { name: 'Imprimir' }))
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(2))
    expect(dialogo().queryByText(/Encabezados y pies de página/)).toBeNull()
  })
})

describe('varias habitaciones', () => {
  const otra = (n: number) => dialogo().getByLabelText(`Habitación ${n}`)
  const agregar = (t: T) => t.usuario.click(dialogo().getByRole('button', { name: 'Agregar otra habitación' }))
  async function abrirVacia(t: T) {
    t.abrir()
    await screen.findByText('Entradas de hoy')
    await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
    await screen.findByText(/habitaciones libres/)
    await t.usuario.type(dialogo().getByLabelText('Nombre'), 'Ana Prueba')
    await elegir(t.usuario, dialogo().getByLabelText('Habitación'), hab('4'))
  }
  it('sugiere la suma de las tarifas, sin repetir, y manda el total', async () => {
    const t = montar()
    t.llamar('PATCH', '/api/habitaciones/4', { tarifa_base: 40_000 })
    t.llamar('PATCH', '/api/habitaciones/5', { tarifa_base: 60_001 })
    await abrirVacia(t)
    expect(dialogo().getByLabelText('Monto total ($)')).toHaveValue('40.000')
    await agregar(t)
    expect(dialogo().getByText(/Elegí la otra habitación/)).toBeVisible()
    await conLaLista(t.usuario, otra(2), (o) => expect(o[3]).toHaveAttribute('aria-disabled', 'true'))
    await elegir(t.usuario, otra(2), hab('5'))
    expect(dialogo().getByLabelText('Monto total ($)')).toHaveValue('100.001')
    expect(dialogo().getByText('El monto y la seña son el total de las 2 habitaciones.')).toBeVisible()
    expect(dialogo().getByText('Habitaciones 4 y 5 libres.')).toBeVisible()
    await guardar(t)
    expect(await within(await vista()).findByRole('article')).toHaveTextContent('4 · 5')
    const cuerpo = alta(t)
    expect(cuerpo).toMatchObject({ habitaciones: ['4', '5'], monto: 100_001 })
    expect(cuerpo).not.toHaveProperty('habitacion')
    await cerrarComprobante(t)
    const { reservas } = t.llamar<{ reservas: { monto: number; comprobante: number; grupo: number | null }[] }>('GET', '/api/reservas')
    expect(reservas.map((r) => [r.monto, r.comprobante])).toEqual([[50_001, 1], [50_000, 1]])
  })
  it('si a una le falta la tarifa no sugiere monto; al quitarla vuelve a ser una reserva común', async () => {
    const t = montar()
    t.llamar('PATCH', '/api/habitaciones/4', { tarifa_base: 40_000 })
    await abrirVacia(t)
    await agregar(t)
    await elegir(t.usuario, otra(2), hab('5'))
    expect(dialogo().getByLabelText('Monto total ($)')).toHaveValue('')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Quitar la habitación 2' }))
    expect(dialogo().getByLabelText('Monto total ($)')).toHaveValue('40.000')
    await guardar(t)
    await vista()
    expect(alta(t)).toMatchObject({ habitacion: '4' })
    expect(alta(t)).not.toHaveProperty('habitaciones')
  })
  it('un choque en una dice cuál, no guarda ninguna y no borra lo escrito', async () => {
    const t = montar()
    await abrirVacia(t)
    await agregar(t)
    await elegir(t.usuario, otra(2), hab('5'))
    await t.usuario.type(dialogo().getByLabelText('Monto total ($)'), '1001')
    t.reservar({ habitacion: '5', nombre: 'Se Adelantó' })
    await guardar(t)
    expect(await dialogo().findByText(/La 5 ya está tomada.*Se Adelantó/)).toBeVisible()
    expect(dialogo().getByLabelText('Nombre')).toHaveValue('Ana Prueba')
    expect(dialogo().getByLabelText('Monto total ($)')).toHaveValue('1.001')
    expect(otra(2)).toHaveTextContent(hab('5'))
    expect(t.llamar<{ reservas: unknown[] }>('GET', '/api/reservas').reservas).toHaveLength(1)
  })
  it('al cambiar las fechas avisa cuál dejó de estar libre', async () => {
    const t = montar()
    t.reservar({ habitacion: '5', nombre: 'Viene Después', entrada: '2027-01-11', salida: '2027-01-13' })
    await abrirVacia(t)
    await agregar(t)
    await elegir(t.usuario, otra(2), hab('5'))
    await t.usuario.type(dialogo().getByLabelText('Monto total ($)'), '1000')
    await t.usuario.clear(dialogo().getByLabelText('Salida'))
    await t.usuario.type(dialogo().getByLabelText('Salida'), '2027-01-12')
    expect(await dialogo().findByText(/La 5 ya está tomada.*Viene Después/)).toBeVisible()
    expect(dialogo().getByRole('button', { name: 'Guardar reserva' })).toBeDisabled()
  })
  it('el detalle muestra el grupo, su total, y salta a las otras; la edición es de una', async () => {
    const t = montar({ ruta: '#/reservas' })
    const { id } = t.llamar<{ id: number }>('POST', '/api/reservas', { nombre: 'Ana Prueba', entrada: HOY, salida: '2027-01-12', habitaciones: ['4', '5', '6'], monto: 100_001, sena: 10_000 })
    const otras = t.llamar<ReservaDetalle>('GET', `/api/reservas/${id}`).grupo_reservas
    t.llamar('POST', `/api/reservas/${otras[2]!.id}/cancelar`)
    t.abrir()
    expect((await screen.findAllByRole('row', { name: /Ana Prueba/ }))[0]).toHaveTextContent('Con otras habitaciones')
    await t.usuario.click(screen.getByRole('button', { name: 'Abrir la reserva de Ana Prueba, habitación 4' }))
    const g = within(await screen.findByRole('region', { name: 'Reservadas juntas' }))
    expect(g.getAllByRole('listitem').map((x) => llano(x.textContent))).toEqual([expect.stringMatching(/Habitación 5.*Reservada.*Saldo \$ 30.001/), expect.stringMatching(/Habitación 6.*Cancelada/)])
    expect(llano(g.getByText(/Total del grupo/).textContent)).toBe('Total del grupo: $ 66.668 · seña $ 6.667 · saldo $ 60.001')
    await t.usuario.click(g.getByRole('button', { name: 'Ver la 5' }))
    expect(await screen.findByRole('dialog', { name: 'Habitación 5' })).toBeVisible()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Editar' }))
    await screen.findByLabelText('Nombre')
    expect(dialogo().queryByRole('button', { name: 'Agregar otra habitación' })).toBeNull()
  })
})
