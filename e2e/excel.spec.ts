import { readSheet } from 'read-excel-file/node'
import escribir from 'write-excel-file/node'
import { leerFecha } from '../src/lib/excel.ts'
import { numerica, sumarDias } from '../src/lib/fechas.ts'
import type { Reserva } from '../src/api/tipos.ts'
import { dialogo, expect, test, unico } from './apoyo.ts'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const fecha = (s: string) => ({ type: Date, value: new Date(`${s}T00:00:00Z`), format: 'dd/mm/yyyy' })

test('importar: vista previa sin guardar, rechazos explicados, y repetir no duplica', async ({ page, api }) => {
  await api.vaciar('27', '28')
  const [a, b, c] = [unico('Excel Uno'), unico('Excel Dos'), unico('Excel Pasada')]
  const buffer = await escribir([
    [{ value: 'Reservas del verano' }],
    ['Fila', 'Nombre y apellido', 'Seña', 'Monto', 'Teléfono', 'Rango de fechas', 'Entrada', 'Salida'].map((value) => ({ value })),
    [{ value: 27 }, { value: a }, { value: 20000 }, { value: 90000 }, { value: 1155550001 }, null, fecha(api.dia(40)), fecha(api.dia(43))],
    [{ value: '28' }, { value: b }, null, { value: '$ 50.000' }, null, null, { value: numerica(api.dia(40)) }, { value: numerica(api.dia(41)) }],
    [{ value: 27 }, { value: 'Choca Con Uno' }, null, { value: 1000 }, null, null, fecha(api.dia(42)), fecha(api.dia(44))],
    [{ value: 28 }, { value: 'Fecha Rara' }, null, null, null, null, { value: '31/02/2027' }, fecha(api.dia(44))],
    [{ value: 28 }, { value: c }, null, null, null, null, fecha(api.dia(-60)), fecha(api.dia(-58))],
  ], {}).toBuffer()
  const archivo = { name: 'planilla.xlsx', mimeType: XLSX, buffer }

  await page.goto('/#/reservas')
  await page.getByRole('button', { name: 'Importar Excel' }).click()
  const d = dialogo(page)
  await d.getByLabel('Archivo .xlsx con las reservas').setInputFiles(archivo)
  await expect(d.getByText('Van a entrar 3 reservas.')).toBeVisible()
  await expect(d.getByLabel('Habitación *')).toHaveValue('0')
  const rechazos = d.getByRole('region', { name: 'Filas rechazadas' })
  await expect(rechazos.getByRole('row').filter({ hasText: /^5/ })).toBeVisible()
  await expect(rechazos.getByRole('row').filter({ hasText: /^6/ })).toContainText('31/02/2027')
  // Hasta acá no se guardó nada.
  expect((await api.pedir<{ reservas: Reserva[] }>('GET', `/api/reservas?estado=todas&q=${encodeURIComponent(a)}`)).reservas).toEqual([])

  await d.getByRole('button', { name: 'Importar 3 reservas' }).click()
  await expect(d.getByText('Se importaron 3 reservas.')).toBeVisible()
  await d.getByRole('button', { name: 'Listo' }).click()
  const [uno] = (await api.pedir<{ reservas: Reserva[] }>('GET', `/api/reservas?q=${encodeURIComponent(a)}`)).reservas
  expect(uno).toMatchObject({ habitacion: '27', entrada: api.dia(40), salida: api.dia(43), monto: 90000, sena: 20000, saldo: 70000, telefono: '1155550001', estado: 'reservada' })
  const [vieja] = (await api.pedir<{ reservas: Reserva[] }>('GET', `/api/reservas?estado=todas&q=${encodeURIComponent(c)}`)).reservas
  expect(vieja?.estado).toBe('finalizada')

  await page.getByRole('button', { name: 'Importar Excel' }).click()
  await d.getByLabel('Archivo .xlsx con las reservas').setInputFiles(archivo)
  await expect(d.getByText('No entra ninguna fila.')).toBeVisible()
  await expect(d.getByRole('button', { name: 'Importar', exact: true })).toBeDisabled()
})

test('importar: columnas sin título se indican a mano, y un archivo cualquiera se rechaza', async ({ page, api, permitidos }) => {
  permitidos.push(/No se pudo leer el Excel/)
  await api.vaciar('29')
  const nombre = unico('Sin Título')
  const buffer = await escribir([[{ value: nombre }, { value: 29 }, fecha(api.dia(40)), fecha(api.dia(41))]], {}).toBuffer()
  await page.goto('/#/reservas')
  await page.getByRole('button', { name: 'Importar Excel' }).click()
  const d = dialogo(page)
  const campo = d.getByLabel('Archivo .xlsx con las reservas')
  await campo.setInputFiles({ name: 'foto.xlsx', mimeType: XLSX, buffer: Buffer.from('no soy un excel') })
  await expect(d.getByRole('alert')).toContainText('No se pudo leer el archivo')
  await campo.setInputFiles({ name: 'sin-titulos.xlsx', mimeType: XLSX, buffer })
  await expect(d.getByText('No encontré los títulos de las columnas.')).toBeVisible()
  await d.getByLabel('Nombre y apellido *').selectOption('0')
  await d.getByLabel('Habitación *').selectOption('1')
  await d.getByLabel('Entrada *').selectOption('2')
  await d.getByLabel('Salida *').selectOption('3')
  await expect(d.getByText('Van a entrar 1 reserva.')).toBeVisible()
})

test('exportar: baja un .xlsx con todas las reservas, sin fórmulas activas', async ({ page, api, tipoUnico }) => {
  await api.vaciar('30')
  const { nombre: designacion } = await api.crearTipo(tipoUnico('Doble Std'), 2)
  const nombre = `=1+1 ${unico('Fórmula')}`
  await api.reservar({ habitacion: '30', nombre, entrada: api.dia(8), salida: api.dia(11), monto: 123_456, telefono: '+54 11 5555-0000', desayuno: true, desayuno_personas: 2, estacionamiento: 'moto', apellido: 'Prueba', patente: 'ab123cd', designacion, pax: 2, fecha_nacimiento: '1978-03-14' })
  await page.goto('/#/reservas')
  const bajada = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar a Excel' }).click()
  const archivo = await bajada
  expect(archivo.suggestedFilename()).toBe(`reservas-${api.hoy}.xlsx`)
  const hoja = await readSheet(await archivo.path())
  const titulos = hoja[0] ?? []
  const fila = hoja.find((f) => f[1] === `'${nombre}`)
  const de = (t: string) => fila?.[titulos.indexOf(t)] ?? null
  expect(leerFecha(de('Entrada'))).toBe(api.dia(8))
  expect(leerFecha(de('Salida'))).toBe(api.dia(11))
  expect([de('Habitación'), de('Teléfono'), de('Monto'), de('Estado'), de('Desayuno'), de('Estacionamiento')]).toEqual(['30', '+54 11 5555-0000', 123_456, 'Reservada', 'Sí x 2', 'Moto'])
  expect([de('Apellido'), de('Patente'), de('Pax'), de('Designación'), de('Hora de entrada'), (de('Fecha de nacimiento') as Date).toISOString().slice(0, 10)]).toEqual(['Prueba', 'AB123CD', 2, designacion, '14:00', '1978-03-14'])
  const { reservas } = await api.pedir<{ reservas: Reserva[] }>('GET', '/api/exportar')
  expect(hoja.length - 1).toBeGreaterThan(0)
  expect(reservas.some((r) => r.nombre === nombre)).toBe(true)
})

/** Texto que casi no se comprime: con más de 300 kB por hoja, las librerías pasan a usar un worker, y la CSP no lo deja. */
const largo = (n: number) => Array.from({ length: n }, () => Math.random().toString(36).slice(2, 10)).join(' ')

test('importar 2000 filas con notas largas', async ({ page, api }) => {
  test.slow()
  const habitaciones = (await api.pedir<{ habitaciones: { numero: string }[] }>('GET', '/api/habitaciones')).habitaciones.map((h) => h.numero)
  const filas = Array.from({ length: 2000 }, (_, i) => {
    const entrada = sumarDias('2060-01-01', Math.floor(i / habitaciones.length) * 3)
    return [{ value: habitaciones[i % habitaciones.length] ?? '' }, { value: `Huésped ${i}` }, fecha(entrada), fecha(sumarDias(entrada, 2)), { value: 1000 + i }, { value: largo(45) }]
  })
  const buffer = await escribir([['Habitación', 'Nombre', 'Entrada', 'Salida', 'Monto', 'Notas'].map((value) => ({ value })), ...filas], {}).toBuffer()
  expect(buffer.length).toBeGreaterThan(512 * 1024)
  await page.goto('/#/reservas')
  await page.getByRole('button', { name: 'Importar Excel' }).click()
  await dialogo(page).getByLabel('Archivo .xlsx con las reservas').setInputFiles({ name: 'grande.xlsx', mimeType: XLSX, buffer })
  await expect(dialogo(page).getByText('Van a entrar 2000 reservas.')).toBeVisible({ timeout: 60_000 })
})

test('exportar 2000 reservas con notas largas', async ({ page, api }) => {
  await api.vaciar('30')
  const r = await api.reservar({ habitacion: '30', nombre: unico('Muchas') })
  await page.route('**/api/exportar', (ruta) => ruta.fulfill({ json: { reservas: Array.from({ length: 2000 }, (_, i) => ({ ...r, id: i, notas: largo(45) })) }, headers: { 'Access-Control-Allow-Origin': '*' } }))
  await page.goto('/#/reservas')
  const bajada = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar a Excel' }).click()
  expect(await readSheet(await (await bajada).path())).toHaveLength(2001)
})

test('importar desayuno, estacionamiento y origen como los escribe el hotel', async ({ page, api }) => {
  await api.vaciar('131', '132', '133')
  const [a, b, c] = [unico('Con Todo'), unico('Con Moto'), unico('Raro')]
  const fila = (h: number, nombre: string, desayuno: string | null, parking: string | null, origen: string | null) =>
    [{ value: nombre }, { value: 'DOBLE' }, fecha(api.dia(50)), fecha(api.dia(52)), ...[desayuno, parking].map((value) => value === null ? null : { value }), { value: 80_000 }, { value: h }, origen === null ? null : { value: origen }]
  const buffer = await escribir([
    [{ value: 'RESERVAS' }],
    ['NOMBRE', 'HABITACION', 'ENTRADA', 'SALIDA', 'DESAYUNO', 'PARKING', 'TOTAL', 'N° HAB.', 'ORIGEN'].map((value) => ({ value })),
    fila(131, a, 'SI X 1', 'SI X 1A', 'Booking'),
    fila(132, b, 'NO', 'SI M', null),
    fila(133, c, 'SI', 'SI Z', null),
  ], {}).toBuffer()
  await page.goto('/#/reservas')
  await page.getByRole('button', { name: 'Importar Excel' }).click()
  const d = dialogo(page)
  await d.getByLabel('Archivo .xlsx con las reservas').setInputFiles({ name: 'hotel.xlsx', mimeType: XLSX, buffer })
  await expect(d.getByText('Van a entrar 2 reservas.')).toBeVisible()
  const previa = d.getByRole('table', { name: 'Vista previa' })
  await expect(previa.getByRole('row').filter({ hasText: a })).toContainText(/Sí \(1\)\s*Auto/)
  await expect(previa.getByRole('row').filter({ hasText: b })).toContainText(/No\s*Moto/)
  await expect(d.getByRole('region', { name: 'Filas rechazadas' })).toContainText('No se entiende el estacionamiento «SI Z»')
  await d.getByRole('button', { name: 'Importar 2 reservas' }).click()
  await expect(d.getByText('Se importaron 2 reservas.')).toBeVisible()
  const de = async (n: string) => (await api.pedir<{ reservas: Reserva[] }>('GET', `/api/reservas?q=${encodeURIComponent(n)}`)).reservas[0]
  expect(await de(a)).toMatchObject({ habitacion: '131', desayuno: true, estacionamiento: 'auto', origen: 'plataforma' })
  expect(await de(b)).toMatchObject({ habitacion: '132', desayuno: false, estacionamiento: 'moto', origen: null })
})
