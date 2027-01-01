import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Reserva } from '../src/api/tipos.ts'
import { buscarEncabezado, columnaPorNoche, leerFecha, leerFilas, leerHabitacion, leerImporte, leerTexto, mapearColumnas, textoSeguro, type Hoja } from '../src/lib/excel.ts'
import { unzipSync, zipSync } from 'fflate'
import { armarArchivo, leerArchivo } from '../src/lib/excelArchivo.ts'
import { sumarDias } from '../src/lib/fechas.ts'

const utc = (s: string) => new Date(`${s}T00:00:00Z`)

describe('columnas', () => {
  it('reconoce los títulos del Excel del hotel', () => {
    expect(mapearColumnas(['Fila', 'Nombre y Apellido', 'SEÑA', 'Monto', 'Teléfono', 'Rango de fechas', 'Entrada', 'Salida'])).toEqual({ habitacion: 0, nombre: 1, sena: 2, monto: 3, telefono: 4, entrada: 6, salida: 7 })
  })
  it('tolera variantes', () => {
    expect(mapearColumnas(['Nº de habitación', 'Huésped', 'Monto seña', 'Monto total', 'Fecha de entrada', 'Fecha de salida', 'Cel.', 'Observaciones'])).toEqual({ habitacion: 0, nombre: 1, sena: 2, monto: 3, entrada: 4, salida: 5, telefono: 6, notas: 7 })
    expect(mapearColumnas(['HAB', 'Nombre', 'Apellido', 'Check-in', 'Check-out'])).toEqual({ habitacion: 0, nombre: 1, apellido: 2, entrada: 3, salida: 4 })
  })
  it('no usa «rango de fechas (desde - hasta)» como entrada', () => {
    expect(mapearColumnas(['Rango (desde hasta)', 'Hab', 'Nombre'])).toEqual({ habitacion: 1, nombre: 2 })
  })
  it('desayuno, estacionamiento y origen no le sacan la columna a otro campo, ni al revés', () => {
    expect(mapearColumnas(['NOMBRE', 'HABITACION', 'ENTRADA', 'SALIDA', 'DESAYUNO', 'PARKING', 'TOTAL', 'SEÑA', 'RESTA', 'N° HAB.', 'TELEFONO', 'Origen'])).toEqual({
      nombre: 0, entrada: 2, salida: 3, desayuno: 4, estacionamiento: 5, monto: 6, sena: 7, habitacion: 9, telefono: 10, origen: 11,
    })
    for (const t of ['Parking', 'Cochera', 'Estac.', 'Estacionamiento', 'Con cochera']) expect(mapearColumnas(['Hab', t]), t).toEqual({ habitacion: 0, estacionamiento: 1 })
    expect(mapearColumnas(['Hab', '¿Desayuno?'])).toEqual({ habitacion: 0, desayuno: 1 })
    expect(mapearColumnas(['Precio cochera', 'Total desayuno', 'Seña parking', 'N° cochera', 'Ciudad de origen'])).toEqual({})
    expect(mapearColumnas(['Total cochera', 'Teléfono de origen', 'Monto total'])).toEqual({ telefono: 1, monto: 2 })
  })
  it('un precio por noche no es el monto total', () => {
    for (const t of ['Precio por noche', 'Tarifa', 'Tarifa diaria', 'Monto x noche', 'Valor noche', 'Precio/noche', 'Total noches', 'Noches']) {
      expect(mapearColumnas(['Hab', t]), t).toEqual({ habitacion: 0 })
      expect(columnaPorNoche(['Hab', t]), t).toBe(t === 'Total noches' || t === 'Noches' ? -1 : 1)
    }
    expect(mapearColumnas(['Tarifa', 'Total noches', 'Total'])).toEqual({ monto: 2 })
    expect(columnaPorNoche(['Precio', 'Monto total', 'Nombre'])).toBe(-1)
  })
  it('encuentra el encabezado debajo de un título', () => {
    expect(buscarEncabezado([['Reservas enero'], [null], ['Fila', 'Nombre y apellido', 'Entrada', 'Salida'], ['4', 'Ana', 1, 2]])).toBe(2)
    expect(buscarEncabezado([['4', 'Ana Total', '05/01/2027']])).toBe(-1)
    expect(buscarEncabezado([])).toBe(-1)
  })
})

describe('celdas', () => {
  it('lee fechas de Excel, números de serie y texto', () => {
    for (const c of [utc('2027-01-05'), new Date('2027-01-05T14:30:00Z'), new Date('2027-01-04T23:59:59.999Z'), 46392, 46392.75, '05/01/2027', '5/1/27', '05-01-2027', '5.1.2027', '05/01/2027 14:00', '2027-01-05', '2027-01-05T00:00:00']) expect(leerFecha(c), String(c)).toBe('2027-01-05')
  })
  it('no inventa fechas', () => {
    for (const c of ['31/02/2027', '01/13/2027', '05/01', 'mañana', '', null, true, 5, 129, NaN, new Date(NaN), '05/01/1927', '5/1/027']) expect(leerFecha(c), String(c)).toBeNull()
  })
  it('lee habitaciones escritas de varias formas', () => {
    for (const [c, r] of [[129, '129'], ['129', '129'], ['Hab. 129', '129'], ['Habitación 4', '4'], ['04', '4'], ['nº 7', '7'], ['4 bis', '4 bis'], [null, '']] as const) expect(leerHabitacion(c)).toBe(r)
  })
  it('lee importes y distingue vacío de ilegible', () => {
    expect(leerImporte(null)).toBeUndefined()
    expect(leerImporte(' ')).toBeUndefined()
    expect(leerImporte(48000)).toBe(48000)
    expect(leerImporte(48000.0000000001)).toBe(48000)
    expect(leerImporte('$ 48.000')).toBe(48000)
    for (const c of [-5, 10.5, 'no pagó', Infinity, true]) expect(leerImporte(c)).toBeNull()
  })
  it('un teléfono guardado como número no sale en notación científica', () => {
    expect(leerTexto(5491155550000)).toBe('5491155550000')
    expect(leerTexto(1e21)).toBe('1000000000000000000000')
  })
})

describe('filas', () => {
  const hoja: Hoja = [
    ['Fila', 'Nombre y apellido', 'Seña', 'Monto', 'Teléfono', 'Entrada', 'Salida'],
    [4, 'Ana  Prueba ', 10000, 50000, 1155550000, utc('2027-01-05'), utc('2027-01-08')],
    [null, '  ', null, null, null, null, null],
    [5, 9613, null, null, null, '05/01/2027', '06/01/2027'],
    [6, null, 'x', 'y', null, utc('2027-01-08'), utc('2027-01-08')],
    [null, 'Sin nada', null, null, null, 'pronto', null],
  ]
  const { filas, rechazadas } = leerFilas(hoja, 0, mapearColumnas(hoja[0] ?? []))
  it('arma las filas con el número que muestra Excel', () => {
    expect(filas).toEqual([
      { fila: 2, habitacion: '4', nombre: 'Ana Prueba', telefono: '1155550000', entrada: '2027-01-05', salida: '2027-01-08', monto: 50000, sena: 10000 },
      { fila: 4, habitacion: '5', nombre: '9613', entrada: '2027-01-05', salida: '2027-01-06' },
    ])
  })
  it('explica cada rechazo y saltea las vacías', () => {
    expect(rechazadas.map((r) => r.fila)).toEqual([5, 6])
    expect(rechazadas[0]?.motivo).toBe('Falta el nombre; la salida tiene que ser posterior a la entrada; no se entiende el monto «y»; no se entiende la seña «x»')
    expect(rechazadas[1]?.motivo).toBe('Falta la habitación; no se entiende la entrada «pronto»; falta la salida')
  })
  it('canceladas y no-show no entran, y se informan', () => {
    const h: Hoja = [['Hab', 'Nombre', 'Entrada', 'Salida', 'Estado'], ...['Cancelada', 'CANCELÓ', 'Anulada', 'No se presentó', 'No-show', 'no vino', 'Reservada', 'Confirmada', null].map((e) => [4, 'Ana', '05/01/2027', '06/01/2027', e])]
    const r = leerFilas(h, 0, mapearColumnas(h[0] ?? []))
    expect(r.filas.map((f) => f.fila)).toEqual([8, 9, 10])
    expect(r.rechazadas.map((x) => x.motivo)).toEqual([...Array<string>(3).fill('Está cancelada: no se importa'), ...Array<string>(3).fill('No se presentó: no se importa')])
  })
  it('multiplica el precio por noche si se lo piden', () => {
    const h: Hoja = [['Hab', 'Nombre', 'Entrada', 'Salida', 'Tarifa'], [4, 'Ana', '05/01/2027', '08/01/2027', 50000], [5, 'Beto', '05/01/2027', '06/01/2027', 'cara']]
    const r = leerFilas(h, 0, mapearColumnas(h[0] ?? []), 4)
    expect(r.filas[0]?.monto).toBe(150000)
    expect(r.rechazadas[0]?.motivo).toMatch(/no se entiende el monto «cara»/i)
    expect(leerFilas(h, 0, mapearColumnas(h[0] ?? [])).filas[0]).not.toHaveProperty('monto')
  })
  const EXTRAS = ['Hab', 'Nombre', 'Entrada', 'Salida', 'Desayuno', 'Parking', 'Origen']
  const conExtras = (...x: Hoja[number]) => {
    const h: Hoja = [EXTRAS, [4, 'Ana', '05/01/2027', '06/01/2027', ...x]]
    return leerFilas(h, 0, mapearColumnas(EXTRAS))
  }
  it.each([
    ['SI', true], ['sí', true], ['NO', false], ['SI X 1', true], ['Si x 2', true], [true, true], [false, false], [null, undefined], [' ', undefined], ['-', undefined],
  ])('desayuno %j → %j', (c, v) => {
    const { filas, rechazadas } = conExtras(c)
    expect(rechazadas).toEqual([])
    expect(filas[0]?.desayuno).toBe(v)
    expect('desayuno' in (filas[0] ?? {})).toBe(v !== undefined)
  })
  it.each([['SI X 1', 1], ['si x 2', 2], ['SI', undefined], ['NO', undefined], [true, undefined]])('desayuno %j → para %j', (c, v) => {
    const [f] = conExtras(c).filas
    expect(f?.desayuno_personas).toBe(v)
    expect('desayuno_personas' in (f ?? {})).toBe(v !== undefined)
  })
  it('más de 50 desayunos no es un dato creíble: se rechaza la fila', () => {
    expect(conExtras('SI X 50').filas[0]?.desayuno_personas).toBe(50)
    expect(conExtras('SI X 51').rechazadas[0]?.motivo).toBe('No se entiende el desayuno «SI X 51»')
  })
  it('el apellido en otra columna viaja separado; si es lo único que hay, es el nombre', () => {
    const h: Hoja = [['Hab', 'Nombre', 'Apellido', 'Entrada', 'Salida'], [4, 'Ana', 'Gómez', '05/01/2027', '06/01/2027'], [5, 'Beto', null, '05/01/2027', '06/01/2027'], [6, null, 'Sosa', '05/01/2027', '06/01/2027']]
    const r = leerFilas(h, 0, mapearColumnas(h[0] ?? []))
    expect(r.filas).toEqual([{ fila: 2, habitacion: '4', nombre: 'Ana', apellido: 'Gómez', entrada: '2027-01-05', salida: '2027-01-06' }, { fila: 3, habitacion: '5', nombre: 'Beto', entrada: '2027-01-05', salida: '2027-01-06' }, { fila: 4, habitacion: '6', nombre: 'Sosa', entrada: '2027-01-05', salida: '2027-01-06' }])
  })
  it('la hora de entrada no se confunde con la fecha', () => {
    expect(mapearColumnas(['Hora de entrada', 'Hora de salida', 'Fecha de entrada', 'Fecha de salida'])).toEqual({ entrada: 2, salida: 3 })
  })
  it.each([
    ['SI A', 'auto'], ['SI AUTO', 'auto'], ['SI X 1A', 'auto'], ['SI X 2 AUTOS', 'auto'], ['Auto', 'auto'], ['SI M', 'moto'], ['Moto', 'moto'], ['SI C', 'camioneta'], ['Camioneta', 'camioneta'],
    ['SI', 'si'], ['SI X 1', 'si'], ['NO', 'no'], [true, 'si'], [false, 'no'], [null, undefined], ['-', undefined],
  ])('estacionamiento %j → %j', (c, v) => {
    const { filas, rechazadas } = conExtras(null, c)
    expect(rechazadas).toEqual([])
    expect(filas[0]?.estacionamiento).toBe(v)
  })
  it.each([
    ['WhatsApp', 'whatsapp'], ['TELÉFONO', 'telefono'], ['Mostrador', 'mostrador'], ['Plataforma', 'plataforma'], ['Otro', 'otro'], ['Booking', 'booking'], ['BOOKING.COM', 'booking'], ['Booking.com', 'booking'], [null, undefined],
  ])('origen %j → %j', (c, v) => {
    const { filas, rechazadas } = conExtras(null, null, c)
    expect(rechazadas).toEqual([])
    expect(filas[0]?.origen).toBe(v)
  })
  it('lo que no se entiende en esas columnas rechaza la fila y dice cuál', () => {
    expect(conExtras('tal vez', 'SI Z', 'Un primo').rechazadas).toEqual([{ fila: 2, motivo: 'No se entiende el desayuno «tal vez»; no se entiende el estacionamiento «SI Z»; no se entiende el origen «Un primo»' }])
    for (const c of ['SI NO', 'NO SI', 'SI X 0', '???', 3]) expect(conExtras(c).rechazadas, String(c)).toHaveLength(1)
    for (const c of ['NO AUTO', 'SI A M', 'A', '???', 3]) expect(conExtras(null, c).rechazadas, String(c)).toHaveLength(1)
    for (const c of [true, 3, '???']) expect(conExtras(null, null, c).rechazadas, String(c)).toHaveLength(1)
    expect(conExtras('#REF!').rechazadas[0]?.motivo).toBe('Desayuno: la celda tiene un error de Excel (#REF!)')
  })
  it('una fila que sólo tiene el cero de una fórmula arrastrada cuenta como vacía', () => {
    const h: Hoja = [['Hab', 'Nombre', 'Entrada', 'Salida', 'Total', 'Resta'], [null, null, null, null, null, 0], [null, null, null, null, 0, 0], [null, null, null, null, null, 7]]
    expect(leerFilas(h, 0, mapearColumnas(h[0] ?? [])).rechazadas.map((x) => x.fila)).toEqual([3, 4])
  })
  it('ninguna fila con datos se pierde en silencio', async () => {
    const celda = fc.oneof(fc.constant(null), fc.string(), fc.double(), fc.boolean(), fc.date())
    await fc.assert(fc.property(fc.array(fc.array(celda, { minLength: 7, maxLength: 7 })), (datos) => {
      const r = leerFilas([hoja[0] ?? [], ...datos], 0, mapearColumnas(hoja[0] ?? []))
      const conDatos = datos.filter((f) => f.some((c) => c !== null && !(typeof c === 'string' && c.trim() === ''))).length
      expect(r.filas.length + r.rechazadas.length).toBe(conDatos)
      for (const f of r.filas) expect(f.salida > f.entrada && f.nombre !== '' && f.habitacion !== '').toBe(true)
    }), { numRuns: 300 })
  })
})

const reserva = (r: Partial<Reserva>): Reserva => ({
  id: 1, habitacion: '4', nombre: 'Ana Prueba', telefono: '', documento: '', entrada: '2027-01-05', salida: '2027-01-08', noches: 3, monto: 50000, sena: 10000,
  pagado: 10000, saldo: 40000, estado: 'reservada', origen: null, codigo_externo: '', notas: '', atrasada: false, recargos: 0, grupo: null, comprobante: 1, apellido: '', fecha_nacimiento: null, patente: '', pax: null,
  hora_entrada: null, hora_salida: null, desayuno_personas: null, ...r,
})
const leerHoja = async (f: File) => (await leerArchivo(f))[0]?.hoja ?? []
const aFile = (b: Blob) => new File([b], 'reservas.xlsx')

describe('archivo .xlsx', () => {
  it('neutraliza fórmulas y respeta teléfonos', () => {
    for (const t of ['=1+1', '+cmd|x', '-2+3', '@SUM(A1)', ' =1', '\t=1']) expect(textoSeguro(t)).toBe(`'${t}`)
    for (const t of ['+54 11 5555-0000', 'Ana-María', 'a=b', '']) expect(textoSeguro(t)).toBe(t)
    expect(textoSeguro('a\u0000b\u0007')).toBe('ab')
  })
  it('lo exportado se puede volver a importar tal cual', async () => {
    const hoja = await leerHoja(aFile(await armarArchivo([
      reserva({ apellido: 'Gómez', desayuno_personas: 2, fecha_nacimiento: '1978-03-14', patente: 'AB123CD', pax: 3, designacion: 'Doble Std', hora_entrada: '14:00', hora_salida: '10:00', comprobante: 124, telefono: '+54 11 5555-0000', notas: '=HYPERLINK("http://x","y")', origen: 'whatsapp', desayuno: true, estacionamiento: 'camioneta' }),
      reserva({ habitacion: '129', nombre: '-Beto & <Cía> "ñ"', entrada: '2026-12-31', salida: '2027-01-01', monto: 0, sena: 0, desayuno: false, estacionamiento: 'si' }),
      ...(['no', 'auto', 'moto', null] as const).map((estacionamiento, i) => reserva({ habitacion: String(5 + i), estacionamiento, desayuno: null })),
    ])))
    expect(hoja[0]?.slice(0, 6)).toEqual(['Habitación', 'Nombre', 'Apellido', 'Teléfono', 'Documento', 'Entrada'])
    const de = (t: string) => hoja[1]?.[hoja[0]?.indexOf(t) ?? -1]
    expect([de('Comprobante'), (de('Fecha de nacimiento') as Date).toISOString().slice(0, 10), de('Patente'), de('Pax'), de('Designación'), de('Hora de entrada'), de('Hora de salida'), de('Desayuno')]).toEqual([124, '1978-03-14', 'AB123CD', 3, 'Doble Std', '14:00', '10:00', 'Sí x 2'])
    expect(hoja[1]?.[hoja[0]?.indexOf('Notas') ?? -1]).toBe(`'=HYPERLINK("http://x","y")`)
    const i = buscarEncabezado(hoja)
    expect(leerFilas(hoja, i, mapearColumnas(hoja[i] ?? []))).toEqual({
      rechazadas: [],
      filas: [
        { fila: 2, habitacion: '4', nombre: 'Ana Prueba', apellido: 'Gómez', desayuno_personas: 2, telefono: '+54 11 5555-0000', entrada: '2027-01-05', salida: '2027-01-08', monto: 50000, sena: 10000, desayuno: true, estacionamiento: 'camioneta', origen: 'whatsapp', notas: '=HYPERLINK("http://x","y")' },
        { fila: 3, habitacion: '129', nombre: '-Beto & <Cía> "ñ"', entrada: '2026-12-31', salida: '2027-01-01', monto: 0, sena: 0, desayuno: false, estacionamiento: 'si' },
        ...['no', 'auto', 'moto', undefined].map((estacionamiento, i) => ({ fila: 4 + i, habitacion: String(5 + i), nombre: 'Ana Prueba', entrada: '2027-01-05', salida: '2027-01-08', monto: 50000, sena: 10000, ...(estacionamiento && { estacionamiento }) })),
      ],
    })
  })
  it('las fechas sobreviven la ida y vuelta, sea cual sea el día', async () => {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 20000 }), fc.integer({ min: 1, max: 90 }), async (d, n) => {
      const entrada = sumarDias('2020-01-01', d)
      const salida = sumarDias(entrada, n)
      const hoja = await leerHoja(aFile(await armarArchivo([reserva({ entrada, salida })])))
      expect([leerFecha(hoja[1]?.[5] ?? null), leerFecha(hoja[1]?.[6] ?? null)]).toEqual([entrada, salida])
    }), { numRuns: 60 })
  })
  it('una celda con error de fórmula rechaza la fila en vez de contar como vacía', async () => {
    const partes = unzipSync(new Uint8Array(await (await armarArchivo([reserva({ monto: 77001 }), reserva({ sena: 77002 }), reserva({ habitacion: '5' })])).arrayBuffer()))
    const ruta = Object.keys(partes).find((k) => /worksheets\/sheet1\.xml$/.test(k)) ?? ''
    const xml = new TextDecoder().decode(partes[ruta]).replace(/<c ([^>]*?)(?: t="n")?><v>7700[12]<\/v>/g, '<c $1 t="e"><f>1/0</f><v>#DIV/0!</v>')
    expect(xml.match(/t="e"/g)).toHaveLength(2)
    partes[ruta] = new TextEncoder().encode(xml)
    const hoja = await leerHoja(aFile(new Blob([zipSync(partes)])))
    const r = leerFilas(hoja, 0, mapearColumnas(hoja[0] ?? []))
    expect(r.filas.map((f) => f.habitacion)).toEqual(['5'])
    expect(r.rechazadas).toEqual([{ fila: 2, motivo: 'Monto: la celda tiene un error de Excel (#DIV/0!)' }, { fila: 3, motivo: 'Seña: la celda tiene un error de Excel (#DIV/0!)' }])
  })
  it('explica cuando el archivo no sirve', async () => {
    await expect(leerArchivo(new File(['hola'], 'x.xlsx'))).rejects.toThrow(/\.xlsx/)
    await expect(leerArchivo(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'x.xlsx'))).rejects.toThrow(/5 MB/)
  })
})
