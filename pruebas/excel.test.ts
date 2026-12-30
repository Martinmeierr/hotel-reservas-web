import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Reserva } from '../src/api/tipos.ts'
import { buscarEncabezado, leerFecha, leerFilas, leerHabitacion, leerImporte, leerTexto, mapearColumnas, textoSeguro, type Hoja } from '../src/lib/excel.ts'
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
  pagado: 10000, saldo: 40000, estado: 'reservada', origen: null, codigo_externo: '', notas: '', atrasada: false, ...r,
})
const aFile = (b: Blob) => new File([b], 'reservas.xlsx')

describe('archivo .xlsx', () => {
  it('neutraliza fórmulas y respeta teléfonos', () => {
    for (const t of ['=1+1', '+cmd|x', '-2+3', '@SUM(A1)', ' =1', '\t=1']) expect(textoSeguro(t)).toBe(`'${t}`)
    for (const t of ['+54 11 5555-0000', 'Ana-María', 'a=b', '']) expect(textoSeguro(t)).toBe(t)
    expect(textoSeguro('a\u0000b\u0007')).toBe('ab')
  })
  it('lo exportado se puede volver a importar tal cual', async () => {
    const hoja = await leerArchivo(aFile(await armarArchivo([
      reserva({ telefono: '+54 11 5555-0000', notas: '=HYPERLINK("http://x","y")', origen: 'whatsapp' }),
      reserva({ habitacion: '129', nombre: '-Beto & <Cía> "ñ"', entrada: '2026-12-31', salida: '2027-01-01', monto: 0, sena: 0 }),
    ])))
    expect(hoja[0]?.slice(0, 6)).toEqual(['Habitación', 'Nombre y apellido', 'Teléfono', 'Documento', 'Entrada', 'Salida'])
    expect(hoja[1]?.[14]).toBe(`'=HYPERLINK("http://x","y")`)
    const i = buscarEncabezado(hoja)
    expect(leerFilas(hoja, i, mapearColumnas(hoja[i] ?? []))).toEqual({
      rechazadas: [],
      filas: [
        { fila: 2, habitacion: '4', nombre: 'Ana Prueba', telefono: '+54 11 5555-0000', entrada: '2027-01-05', salida: '2027-01-08', monto: 50000, sena: 10000, notas: '=HYPERLINK("http://x","y")' },
        { fila: 3, habitacion: '129', nombre: '-Beto & <Cía> "ñ"', entrada: '2026-12-31', salida: '2027-01-01', monto: 0, sena: 0 },
      ],
    })
  })
  it('las fechas sobreviven la ida y vuelta, sea cual sea el día', async () => {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 20000 }), fc.integer({ min: 1, max: 90 }), async (d, n) => {
      const entrada = sumarDias('2020-01-01', d)
      const salida = sumarDias(entrada, n)
      const hoja = await leerArchivo(aFile(await armarArchivo([reserva({ entrada, salida })])))
      expect([leerFecha(hoja[1]?.[4] ?? null), leerFecha(hoja[1]?.[5] ?? null)]).toEqual([entrada, salida])
    }), { numRuns: 60 })
  })
  it('explica cuando el archivo no sirve', async () => {
    await expect(leerArchivo(new File(['hola'], 'x.xlsx'))).rejects.toThrow(/\.xlsx/)
    await expect(leerArchivo(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'x.xlsx'))).rejects.toThrow(/5 MB/)
  })
})
