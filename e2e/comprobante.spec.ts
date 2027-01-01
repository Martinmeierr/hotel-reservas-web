import AxeBuilder from '@axe-core/playwright'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { numeroComprobante, tituloComprobante } from '../src/lib/comprobante.ts'
import { numerica } from '../src/lib/fechas.ts'
import { abrirReserva, altaCerrada, type Api, aviso, comprobante, dialogo, expect, habitacionAlta, test, unico, elegir, conLaLista, hab } from './apoyo.ts'

/* En orden y con habitaciones que ningún otro archivo usa: «vaciar» cancela lo que haya, también lo de otra prueba en marcha. */
test.describe.configure({ mode: 'default' })

/** Con MUESTRAS=carpeta deja ahí las capturas y los PDF. */
const MUESTRAS = process.env.MUESTRAS
if (MUESTRAS) mkdirSync(MUESTRAS, { recursive: true })
const nombreDe = (n: string) => (MUESTRAS ? n : unico(n))

/** Lo que dice poppler de un PDF: es una lectura independiente de quien lo escribió. */
function leerPdf(ruta: string) {
  const correr = (c: string, ...a: string[]) => execFileSync(c, a, { encoding: 'utf8' })
  const info = correr('pdfinfo', ruta)
  const [, ancho, alto] = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(info) ?? []
  return {
    paginas: Number(/Pages:\s+(\d+)/.exec(info)?.[1]), ancho: Number(ancho), alto: Number(alto),
    texto: correr('pdftotext', '-layout', ruta, '-').replaceAll('\u00a0', ' '),
    fuentes: correr('pdffonts', ruta).split('\n').slice(2).filter(Boolean),
    /** «ancho alto» de cada imagen incrustada. */
    imagenes: correr('pdfimages', '-list', ruta).split('\n').slice(2).filter(Boolean).map((l) => l.trim().split(/\s+/).slice(3, 5).join(' ')),
    info,
  }
}
const mm = (n: number) => (n / 25.4) * 72

/** Lo que nunca va en el papel, en el PDF, en sus metadatos ni en el nombre del archivo. */
const NUNCA = [/N°/, /PAX/i, /HAB\./, /×/, /Documento no válido/i, /nacimiento/i, /patente/i, /Sí \(/]

/** Imprime de verdad y baja el PDF; los dos tienen que decir lo mismo. */
async function sacar(page: Page, muestra: string, textos: (string | RegExp)[], { paginas = 1, alto = 99, nunca = [] as RegExp[] } = {}) {
  await expect(comprobante(page).getByRole('button', { name: 'Imprimir' })).toBeEnabled()
  await page.evaluate(() => document.fonts.ready)
  const impreso = test.info().outputPath('impreso.pdf')
  await page.pdf({ path: impreso, preferCSSPageSize: true, printBackground: true })
  const espera = page.waitForEvent('download')
  await comprobante(page).getByRole('button', { name: 'Descargar PDF' }).click()
  const bajada = await espera
  const pdf = test.info().outputPath('bajado.pdf')
  await bajada.saveAs(pdf)
  for (const [ruta, altoHoja] of [[impreso, alto], [pdf, 99]] as const) {
    const p = leerPdf(ruta)
    expect.soft(p.paginas, ruta).toBe(paginas)
    expect.soft(Math.abs(p.ancho - mm(210)), `${ruta} ancho ${p.ancho}`).toBeLessThan(1.5)
    expect.soft(Math.abs(p.alto - mm(altoHoja)), `${ruta} alto ${p.alto}`).toBeLessThan(1.5)
    // Según el sistema, el espaciado entre letras llega como espacios: «PAG AD O».
    for (const t of textos) {
      if (typeof t === 'string') expect.soft(p.texto.replace(/\s/g, ''), ruta).toContain(t.replace(/\s/g, ''))
      else expect.soft(p.texto, ruta).toMatch(t)
    }
    for (const t of ['Tablero', 'Cerrar', 'Imprimir', 'Papel']) expect.soft(p.texto, ruta).not.toContain(t)
    for (const t of [...NUNCA, ...nunca]) {
      expect.soft(p.texto, ruta).not.toMatch(t)
      expect.soft(p.info, `${ruta} metadatos`).not.toMatch(t)
      expect.soft(bajada.suggestedFilename()).not.toMatch(t)
    }
    // El logo y la firma, entera: 900 × 639.
    expect.soft(p.imagenes, ruta).toContain('900 639')
    // El título del PDF es el nombre del archivo: «Guardar como PDF» y «Descargar» dicen lo mismo.
    expect.soft(/^Title:\s+(.*)$/m.exec(p.info)?.[1], `${ruta} título`).toBe(bajada.suggestedFilename().replace(/\.pdf$/, ''))
    expect.soft(p.fuentes.join('\n')).toMatch(/LibreBaskerville/)
    expect.soft(p.fuentes.join('\n')).toMatch(/SourceSans3/)
    for (const f of p.fuentes) expect.soft(f, 'embebida y con texto').toMatch(/\byes\s+\w+\s+yes\b/)
  }
  if (muestra === 'extremo') expect.soft(leerPdf(pdf).texto, 'los puntos suspensivos también van en el PDF').toMatch(/Montenegro.*…/)
  if (MUESTRAS) {
    await comprobante(page).screenshot({ path: join(MUESTRAS, `${muestra}-vista.png`) })
    await comprobante(page).locator('.cmp').first().screenshot({ path: join(MUESTRAS, `${muestra}-hoja.png`) })
    copyFileSync(impreso, join(MUESTRAS, `${muestra}-impreso.pdf`))
    await bajada.saveAs(join(MUESTRAS, `${muestra}-descargado.pdf`))
  }
  return bajada.suggestedFilename()
}
const hoja = (p: Page, n = 0) => comprobante(p).getByRole('article').nth(n)
/** Nada se sale de su renglón ni de la hoja. */
const desbordes = (p: Page) => hoja(p).evaluate((h) => {
  const b = h.getBoundingClientRect()
  return [...h.querySelectorAll<HTMLElement>('*')].filter((e) => {
    const r = e.getBoundingClientRect()
    return !e.matches('.cmp-sello') && (r.right > b.right - 39 * (b.width / 794) || r.bottom > b.bottom - 35 * (b.width / 794) || (e.scrollWidth > e.clientWidth && e.clientWidth > 0 && !e.matches('.v')))
  }).map((e) => e.className || e.tagName)
})

for (const tema of ['light', 'dark'] as const) {
  test(`desde el detalle se abre; se imprime y se baja en una hoja de 210 × 99 (${tema})`, async ({ page, api }) => {
    const habitacion = '130'
    await api.vaciar(habitacion)
    const nombre = nombreDe('Carlos')
    await page.emulateMedia({ colorScheme: tema })
    await page.goto('/')
    await page.getByRole('button', { name: 'Nueva reserva' }).click()
    const d = dialogo(page)
    await d.getByLabel('Entrada', { exact: true }).fill(api.dia(60))
    await d.getByLabel('Salida', { exact: true }).fill(api.dia(64))
    await elegir(habitacionAlta(page), hab(habitacion))
    await d.getByLabel('Nombre', { exact: true }).fill(nombre)
    await d.getByLabel('Apellido').fill('Gómez')
    await d.getByLabel('Teléfono').fill('11 5555-0142')
    await d.getByLabel('Precio total de la estadía ($)').fill('260000')
    await d.getByLabel('Seña recibida ($)').fill('80000')
    await elegir(d.getByLabel('Desayuno', { exact: true }), 'Sí')
    await d.getByLabel('Desayuno para cuántos').fill('1')
    await elegir(d.getByLabel('Estacionamiento'), 'Auto')
    // A la vista, sin abrir los datos opcionales.
    await d.getByLabel('Pax').fill('1')
    await d.getByText('Datos para el comprobante').click()
    await d.getByLabel('Documento').fill('12345678')
    await d.getByLabel('Fecha de nacimiento').fill('1978-03-14')
    await d.getByLabel('Patente').fill('ab 123 cd')
    await expect(d.getByLabel('Hora de entrada')).toHaveValue('14:00')
    await d.getByRole('button', { name: 'Guardar reserva' }).click()
    await altaCerrada(page)
    await abrirReserva(page, `${nombre} Gómez`)
    await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
    await expect(hoja(page)).toBeVisible()
    const [r] = (await api.pedir<{ reservas: { comprobante: number }[] }>('GET', `/api/reservas?q=${encodeURIComponent(`${nombre} Gómez`)}`)).reservas.slice(-1)
    const numero = numeroComprobante(r?.comprobante ?? 0)
    expect(await desbordes(page)).toEqual([])
    // El comprobante es papel: claro también con el tema oscuro.
    expect(await hoja(page).evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color])).toEqual(['rgb(254, 254, 254)', 'rgb(15, 23, 42)'])
    const archivo = await sacar(page, tema === 'light' ? 'normal' : 'normal-tema-oscuro', [
      'Hotel La Argentina', 'Comprobante de reserva', nombre, 'Gómez', '12.345.678', '11 5555-0142', numerica(api.dia(60)), '14:00', numerica(api.dia(64)), '10:00', 'incluido',
      '4 noches', 'Saldo $ 180.000', '$ 80.000', '$ 260.000', 'Hotel La Argentina · Recepción', 'Av. San Martín 270, San Clemente del Tuyú · 11 6364 1038', `Emitido el ${numerica(api.fecha)}`,
    ], { nunca: [new RegExp(numero), /\b130\b/, /14\/03\/1978/, /AB 123 CD/, /65\.000/] })
    expect(archivo).toBe(`Comprobante - ${nombre} Gómez - ${numerica(api.dia(60)).replaceAll('/', '-')}.pdf`)
    await comprobante(page).getByRole('button', { name: 'Cerrar' }).click()
    // Cerrarlo vuelve al detalle.
    await expect(dialogo(page).getByText('Huésped', { exact: true })).toBeVisible()
  })

  test(`accesibilidad del comprobante, del alta con todo abierto y del grupo (${tema})`, async ({ page, api }) => {
    const [a, b] = ['139', '140']
    await api.vaciar(a, b)
    const nombre = unico('Axe Grupo')
    await api.pedir('POST', '/api/reservas', { habitaciones: [a, b], nombre, entrada: api.dia(90), salida: api.dia(92), monto: 100_000 })
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
    const revisar = async (donde: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      expect.soft(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), donde).toEqual([])
    }
    await page.goto('/#/reservas')
    await page.getByLabel('Buscar reservas').fill(nombre)
    await page.getByRole('button', { name: `Abrir la reserva de ${nombre}, habitación ${a}` }).click()
    await expect(dialogo(page).getByText('Reservadas juntas')).toBeVisible()
    await revisar('detalle de un grupo')
    await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
    await expect(comprobante(page).getByRole('button', { name: 'Imprimir' })).toBeEnabled()
    await comprobante(page).getByRole('button', { name: 'Imprimir' }).click()
    await expect(comprobante(page).getByText('Encabezados y pies de página')).toBeVisible()
    await revisar('comprobante')
    await page.keyboard.press('Escape')
    await dialogo(page).getByRole('button', { name: 'Editar', exact: true }).click()
    // También en la edición los datos del comprobante vienen plegados.
    await expect(dialogo(page).getByLabel('Patente')).toBeHidden()
    await dialogo(page).getByText('Datos para el comprobante').click()
    await expect(dialogo(page).getByLabel('Patente')).toBeVisible()
    await revisar('edición')
  })
}

test('caso extremo: nombre larguísimo y $ 1.250.000', async ({ page, api }) => {
  await api.vaciar('129')
  const largo = 'Maximiliano Bartolomé Constantino Estéba'
  expect(largo).toHaveLength(40)
  const apellido = 'Fernández de la Reguera y Montenegro Paz de Bustamante Goyeneche'
  const r = await api.reservar({
    habitacion: '129', nombre: largo, apellido, documento: '87654321', telefono: '+54 9 11 5555-0142', patente: 'AB123CD', pax: 12, desayuno: true, desayuno_personas: 12,
    estacionamiento: 'camioneta', entrada: api.dia(70), salida: api.dia(71), monto: 1_250_000, sena: 1_250_000, medio_sena: 'transferencia', fecha_nacimiento: '1978-03-14',
  })
  await abrirReserva(page, `${largo} Fernández`)
  await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(hoja(page)).toContainText('PAGADO')
  expect(await desbordes(page)).toEqual([])
  // Los importes entran enteros en su celda; el nombre se corta sin empujar nada.
  expect(await hoja(page).locator('.is-amount').evaluateAll((l) => l.every((e) => e.scrollWidth <= e.clientWidth))).toBe(true)
  expect(await hoja(page).locator('.cmp-row').evaluateAll((l) => new Set(l.map((e) => Math.round(e.getBoundingClientRect().height))).size)).toBe(1)
  const archivo = await sacar(page, 'extremo', ['1 noche', '$ 1.250.000', 'Saldo $ 0', 'PAGADO', 'Maximiliano Bartolomé', '87.654.321', 'Fernández de la Reguera'], { nunca: [new RegExp(numeroComprobante(r.comprobante)), /\b129\b/] })
  expect(archivo).toBe(`${tituloComprobante(largo, apellido, api.dia(70))}.pdf`)
  await api.accion(r.id, 'cancelar')
})

test('campos vacíos: queda la raya para completar a mano, y en A4 sale arriba', async ({ page, api }) => {
  await api.vaciar('130')
  const nombre = nombreDe('Sin Datos')
  await api.reservar({ habitacion: '130', nombre, entrada: api.dia(60), salida: api.dia(63), monto: 100_000 })
  await abrirReserva(page, nombre)
  await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(hoja(page)).toBeVisible()
  const rayas = hoja(page).locator('.cmp-col').first().locator('.v')
  expect(await rayas.evaluateAll((l) => l.map((e) => [Math.round(e.getBoundingClientRect().height), getComputedStyle(e).borderBottomWidth]))).toEqual(Array(4).fill([20, '1px']))
  await expect(hoja(page)).toContainText(/3 noches\$\s100\.000/)
  await sacar(page, 'vacio', [nombre, '3 noches', 'Saldo $ 100.000'])
  await elegir(comprobante(page).getByLabel('Papel'), 'Hoja A4 (sale arriba, para cortar)')
  await sacar(page, 'vacio-a4', [nombre], { alto: 297 })
  // El papel elegido se recuerda.
  await page.reload()
  await abrirReserva(page, nombre)
  await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(comprobante(page).getByLabel('Papel')).toHaveText('Hoja A4 (sale arriba, para cortar)')
})

test('cancelada: se puede ver igual, y va marcada', async ({ page, api }) => {
  await api.vaciar('130')
  const nombre = nombreDe('Carla Anulada')
  const r = await api.reservar({ habitacion: '130', nombre, entrada: api.dia(60), salida: api.dia(62) })
  await api.accion(r.id, 'cancelar')
  await abrirReserva(page, nombre, 'Canceladas')
  await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(hoja(page).getByText('CANCELADA', { exact: true })).toBeVisible()
  await sacar(page, 'cancelada', [nombre])
})

test('cambio de habitación: un solo papel con toda la estadía, sin números de habitación', async ({ page, api }) => {
  await api.vaciar('130', '139')
  const nombre = nombreDe('Marta Muda')
  const r = await api.reservar({ habitacion: '130', nombre, entrada: api.dia(80), salida: api.dia(84), monto: 200_000, sena: 50_000, medio_sena: 'efectivo' })
  await api.pedir('POST', `/api/reservas/${r.id}/cambio`, { habitacion: '139', desde: api.dia(82) })
  await abrirReserva(page, nombre)
  await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(comprobante(page).getByRole('article')).toHaveCount(1)
  expect(await desbordes(page)).toEqual([])
  await sacar(page, 'cambio-de-habitacion', [numerica(api.dia(80)), numerica(api.dia(84)), '4 noches', '$ 200.000'], { nunca: [/\b13[09]\b/, /Importes/] })
})

test('grupo: alta de dos habitaciones, un solo comprobante, y al cancelar una dejan de sumarse sus importes', async ({ page, api, permitidos }) => {
  permitidos.push(/409/)
  await api.vaciar('130', '139', '140')
  const nombre = nombreDe('Gloria Grupo')
  await page.goto('/')
  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  const d = dialogo(page)
  await d.getByLabel('Entrada', { exact: true }).fill(api.dia(100))
  await d.getByLabel('Salida', { exact: true }).fill(api.dia(103))
  await elegir(habitacionAlta(page), hab('139'))
  await d.getByRole('button', { name: 'Agregar otra habitación' }).click()
  await conLaLista(d.getByLabel('Habitación 2', { exact: true }), async (lista) => {
    await expect(lista.getByRole('option', { name: hab('139') })).toBeDisabled()
    await expect(lista.getByRole('option', { name: hab('139') })).toContainText('Ya elegida en esta reserva')
  })
  await elegir(d.getByLabel('Habitación 2', { exact: true }), hab('140'))
  await d.getByLabel('Nombre', { exact: true }).fill(nombre)
  await d.getByLabel('Precio total de la estadía ($)').fill('300001')
  await d.getByLabel('Seña recibida ($)').fill('100000')
  await expect(d.getByText('Habitaciones 139 y 140 libres.')).toBeVisible()
  // Alguien toma una de las dos justo antes: no se guarda ninguna.
  const otro = await api.reservar({ habitacion: '140', nombre: unico('Se Adelantó'), entrada: api.dia(101), salida: api.dia(102) })
  await d.getByRole('button', { name: 'Guardar reserva' }).click()
  await expect(d.getByRole('status')).toContainText('La 140 ya está tomada')
  await expect(d.getByLabel('Nombre', { exact: true })).toHaveValue(nombre)
  const cargadas = async () => (await api.pedir<{ reservas: { id: number; monto: number; comprobante: number }[] }>('GET', `/api/reservas?q=${encodeURIComponent(nombre)}`)).reservas
  expect(await cargadas()).toEqual([])
  await api.accion(otro.id, 'cancelar')
  await elegir(d.getByLabel('Habitación 2', { exact: true }), hab('130'))
  await d.getByRole('button', { name: 'Guardar reserva' }).click()
  await aviso(page, 'Reserva guardada: habitaciones 139 y 130, 3 noches')

  const l = await cargadas()
  expect(l.map((r) => r.monto).sort()).toEqual([150_000, 150_001])
  const numero = numeroComprobante(l[0]?.comprobante ?? 0)
  await altaCerrada(page)
  await page.goto('/#/reservas')
  await page.getByLabel('Buscar reservas').fill(nombre)
  await page.getByRole('button', { name: `Abrir la reserva de ${nombre}, habitación 139` }).click()
  await d.getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(comprobante(page).getByRole('article')).toHaveCount(1)
  expect(await desbordes(page)).toEqual([])
  const sinNumeros = [new RegExp(numero), /\b1[34]0\b/, /\b139\b/]
  await sacar(page, 'grupo', ['3 noches', '$ 300.001', 'Saldo $ 200.001', '$ 100.000'], { nunca: sinNumeros })
  await comprobante(page).getByRole('button', { name: 'Cerrar' }).click()
  await d.getByRole('button', { name: 'Cerrar' }).click()

  await page.goto('/#/reservas')
  await page.getByLabel('Buscar reservas').fill(nombre)
  await expect(page.getByRole('row').filter({ hasText: nombre })).toHaveCount(2)
  await expect(page.getByRole('row').filter({ hasText: nombre }).first()).toContainText('Con otras habitaciones')
  await page.getByRole('button', { name: `Abrir la reserva de ${nombre}, habitación 139` }).click()
  await d.getByRole('button', { name: 'Ver la 130' }).click()
  await expect(d.getByRole('heading', { name: 'Habitación 130' })).toBeVisible()
  await d.getByRole('button', { name: 'Cancelar reserva' }).click()
  await d.getByRole('button', { name: 'Tocá de nuevo para confirmar' }).click()
  await expect(d.getByText('Cancelada', { exact: true })).toBeVisible()
  await d.getByRole('button', { name: 'Ver comprobante' }).click()
  // Abierto desde la cancelada, es el de ella.
  await expect(hoja(page).getByText('CANCELADA', { exact: true })).toBeVisible()
  await expect(hoja(page)).toContainText(/TOTAL\$\s150\.000/)
  await sacar(page, 'grupo-desde-la-cancelada', ['Saldo $ 100.000'], { nunca: sinNumeros })
  await comprobante(page).getByRole('button', { name: 'Cerrar' }).click()
  await d.getByRole('button', { name: 'Ver la 139' }).click()
  await d.getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(hoja(page).getByText('CANCELADA', { exact: true })).toHaveCount(0)
  await sacar(page, 'grupo-con-una-cancelada', ['$ 150.001', '$ 50.000', 'Cancelada una habitación: seña de $ 50.000 no incluida'], { nunca: sinNumeros })
})

test('grupo con fechas distintas: un papel por cada par de fechas, con los importes del grupo aclarados', async ({ page, api }) => {
  await api.vaciar('130', '139', '140')
  const nombre = nombreDe('Fechas Distintas')
  const r = await api.pedir<{ grupo_reservas: { id: number }[] }>('POST', '/api/reservas', { habitaciones: ['130', '139', '140'], nombre, entrada: api.dia(120), salida: api.dia(124), monto: 300_000 })
  await api.pedir('PATCH', `/api/reservas/${r.grupo_reservas[2]!.id}`, { salida: api.dia(122) })
  await page.goto('/#/reservas')
  await page.getByLabel('Buscar reservas').fill(nombre)
  await page.getByRole('button', { name: `Abrir la reserva de ${nombre}, habitación 130` }).click()
  await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(comprobante(page).getByRole('article')).toHaveCount(2)
  await expect(hoja(page, 0)).toContainText('4 noches')
  await expect(hoja(page, 1)).toContainText('2 noches')
  expect(await desbordes(page)).toEqual([])
  await sacar(page, 'grupo-fechas-distintas', ['4 noches', '2 noches', '$ 300.000', 'Importes del grupo completo: se cobran una sola vez'], { paginas: 2, nunca: [/\b(130|139|140)\b/] })
})

test('las notas entran sin mover nada, solas o las dos juntas, con los importes más largos', async ({ page, api }) => {
  await api.vaciar('130')
  const r = await api.reservar({ habitacion: '130', nombre: nombreDe('Notas Largas'), entrada: api.dia(140), salida: api.dia(143), monto: 1_250_000 })
  const g = (habitacion: string, i: number, mas: object = {}) => ({ ...r, id: i ? 9_000_000 + i : r.id, habitacion, grupo: 1, tramos: r.tramos.map((t) => ({ ...t, habitacion })), ...mas })
  let grupo: ReturnType<typeof g>[] = []
  await page.route(/\/api\/reservas\/\d+(\/historial)?$/, async (ruta) => {
    const x = grupo.find((y) => ruta.request().url().endsWith(`/${y.id}`))
    await ruta.fulfill({ json: x ? { ...x, grupo_reservas: grupo } : { cambios: [] }, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  const medir = async (otras: ReturnType<typeof g>[]) => {
    grupo = [g('130', 0), ...otras]
    await page.goto('/#/reservas')
    await page.reload()
    await page.getByLabel('Buscar reservas').fill(r.nombre)
    await page.getByRole('button', { name: `Abrir la reserva de ${r.nombre}` }).click()
    await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
    await expect(comprobante(page).getByRole('button', { name: 'Imprimir' })).toBeEnabled()
    await page.evaluate(() => document.fonts.ready)
    expect(await desbordes(page)).toEqual([])
    return hoja(page).evaluate((h) => {
      const total = h.querySelector('.cmp-total')!.getBoundingClientRect().top
      const trazo = h.querySelector('.cmp-firma img')!.getBoundingClientRect()
      const tapada = (e: Element) => {
        const t = document.createRange()
        t.selectNodeContents(e)
        const r = t.getBoundingClientRect()
        // Con dos píxeles de gracia: ahí el dibujo y la letra no llegan al borde de su caja.
        return r.right > trazo.left && r.left < trazo.right && r.bottom - 2 > trazo.top
      }
      return {
        filas: [...h.querySelectorAll<HTMLElement>('.cmp-row, .cmp-sign, .cmp-foot, .cmp-rule')].map((e) => [e.offsetTop, e.offsetHeight]),
        notas: [...h.querySelectorAll<HTMLElement>('.cmp-nota')].map((e) => ({ texto: e.textContent.replaceAll('\u00a0', ' '), entra: e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().bottom <= total && !tapada(e) })),
      }
    })
  }
  const cancelada = { estado: 'cancelada', sena: 1_250_000 }
  const limpia = await medir([])
  for (const [otras, notas] of [
    [[g('131', 1, cancelada)], ['Cancelada una habitación: seña de $ 1.250.000 no incluida']],
    [[g('131', 1, { ...cancelada, estado: 'no_show' })], ['No se presentó una habitación: seña de $ 1.250.000 no incluida']],
    [[g('131', 1, cancelada), g('132', 2, cancelada), g('133', 3, cancelada)], ['Canceladas 3 habitaciones: señas por $ 3.750.000 no incluidas']],
    [['131', '132', '133', '135'].map((h, i) => g(h, i + 1, { ...cancelada, estado: i ? 'cancelada' : 'no_show' })), ['No cuentan 4 habitaciones: señas por $ 5.000.000 no incluidas']],
    [[g('139', 1, { salida: api.dia(142) }), g('131', 2, cancelada), g('132', 3, cancelada), g('133', 4, cancelada)], ['Canceladas 3 habitaciones: señas por $ 3.750.000 no incluidas', 'Importes del grupo completo: se cobran una sola vez']],
  ] as const) {
    const m = await medir([...otras])
    expect(m.notas).toEqual(notas.map((texto) => ({ texto, entra: true })))
    expect(m.filas).toEqual(limpia.filas)
  }
  await sacar(page, 'grupo-dos-notas', ['Canceladas 3 habitaciones', 'Importes del grupo completo'], { paginas: 2, nunca: [/\b13[0-9]\b/] })
})

test('si no se pudieron actualizar los datos, ni Ctrl+P saca una hoja vieja', async ({ page, api, permitidos }) => {
  permitidos.push(/403/)
  await api.vaciar('130')
  const nombre = nombreDe('Hoja Vieja')
  await api.reservar({ habitacion: '130', nombre, entrada: api.dia(60), salida: api.dia(61) })
  await abrirReserva(page, nombre)
  await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(comprobante(page).getByRole('button', { name: 'Imprimir' })).toBeEnabled()
  await comprobante(page).getByRole('button', { name: 'Cerrar' }).click()
  await page.route(/\/api\/reservas\/\d+$/, (r) => r.fulfill({ status: 403, json: { error: 'x', mensaje: 'Falló.' }, headers: { 'Access-Control-Allow-Origin': '*' } }))
  await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(comprobante(page).getByText('Esto puede estar desactualizado.')).toBeVisible()
  await expect(comprobante(page).getByRole('button', { name: 'Imprimir' })).toBeDisabled()
  const ruta = test.info().outputPath('ctrl-p.pdf')
  await page.pdf({ path: ruta, preferCSSPageSize: true })
  expect(leerPdf(ruta).texto).not.toContain('Emitido el')
})

test('si se publicó una versión nueva con la pestaña abierta, dice que recargue; sin internet, dice eso', async ({ page, api, permitidos }) => {
  permitidos.push(/404|ERR_|Failed to (load|fetch)/)
  await api.vaciar('130')
  const nombre = unico('Pestaña Vieja')
  await api.reservar({ habitacion: '130', nombre, entrada: api.dia(60), salida: api.dia(61) })
  await page.route(/\/(excelArchivo|comprobantePdf)\.ts/, (r) => r.fulfill({ status: 404, body: '' }))
  await page.goto('/#/reservas')
  await page.getByRole('button', { name: 'Exportar a Excel' }).click()
  await aviso(page, /Hay una versión nueva del sistema\. Recargá la página/)
  await page.getByRole('button', { name: 'Importar Excel' }).click()
  await dialogo(page).getByLabel('Archivo .xlsx con las reservas').setInputFiles({ name: 'x.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('x') })
  await expect(dialogo(page).getByRole('alert')).toContainText('Hay una versión nueva del sistema. Recargá la página')
  await page.keyboard.press('Escape')
  await abrirReserva(page, nombre)
  await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
  await comprobante(page).getByRole('button', { name: 'Descargar PDF' }).click()
  await expect(comprobante(page).getByRole('alert')).toContainText('Hay una versión nueva del sistema. Recargá la página')
  await page.context().setOffline(true)
  await comprobante(page).getByRole('button', { name: 'Descargar PDF' }).click()
  await expect(comprobante(page).getByRole('alert')).toContainText('No hay conexión. Revisá internet')
})

/* ---------- Designar como otro tipo: de ahí sale el Pax ---------- */
test.describe('designación', () => {
  const designar = (page: Page, n = 1) => dialogo(page).getByLabel(n === 1 ? 'Designar como' : `Designar la habitación ${n} como`, { exact: true })
  const pax = (page: Page) => dialogo(page).getByLabel('Pax', { exact: true })
  const guardar = (page: Page) => dialogo(page).getByRole('button', { name: 'Guardar reserva' }).click()
  const paxGuardadoEs = async (page: Page, n: string) => {
    await expect(hoja(page)).not.toContainText('PAX')
    await comprobante(page).getByRole('button', { name: 'Cerrar' }).click()
    await expect(dialogo(page).getByText('Pax', { exact: true }).locator('+ dd')).toHaveText(n)
  }
  const editar = async (page: Page) => {
    await dialogo(page).getByRole('button', { name: 'Editar', exact: true }).click()
    await expect(designar(page)).toBeEnabled()
  }
  /** La 130 y la 139, de a cuatro personas, y dos tipos para designarlas. */
  const preparar = async (api: Api, tipoUnico: (n: string) => string) => {
    await api.vaciar('130', '139')
    const cuadruple = await api.crearTipo(tipoUnico('Cuádruple Superior'), 4)
    for (const h of ['130', '139']) await api.pedir('PATCH', `/api/habitaciones/${h}`, { tipo: cuadruple.nombre, capacidad: 4 })
    return { cuadruple: cuadruple.nombre, doble: (await api.crearTipo(tipoUnico('Doble Std'), 2)).nombre, triple: (await api.crearTipo(tipoUnico('Triple'), 3)).nombre }
  }

  test('designar una cuádruple como doble: queda PAX 2 y el comprobante no lo dice; después se corrige y se quita', async ({ page, api, tipoUnico }) => {
    const { cuadruple, doble, triple } = await preparar(api, tipoUnico)
    const nombre = nombreDe('Dora Designada')
    await page.goto('/')
    await page.getByRole('button', { name: 'Nueva reserva' }).click()
    const d = dialogo(page)
    await d.getByLabel('Entrada', { exact: true }).fill(api.dia(160))
    await d.getByLabel('Salida', { exact: true }).fill(api.dia(162))
    await expect(designar(page)).toBeDisabled()
    await elegir(habitacionAlta(page), hab('130'))
    await expect(designar(page)).toHaveText(`Lo que es (${cuadruple})`)
    await conLaLista(designar(page), (lista) => expect(lista.getByRole('option', { name: `${doble} · 2 pers.`, exact: true })).toBeVisible())
    await elegir(designar(page), new RegExp(`^${doble} · `))
    await expect(pax(page)).toHaveValue('2')
    await d.getByLabel('Nombre', { exact: true }).fill(nombre)
    await d.getByLabel('Precio total de la estadía ($)').fill('90000')
    if (MUESTRAS) await d.screenshot({ path: join(MUESTRAS, 'alta-designada.png') })
    await guardar(page)
    await altaCerrada(page)
    await abrirReserva(page, nombre)
    await dialogo(page).getByRole('button', { name: 'Ver comprobante' }).click()
    await expect(hoja(page)).not.toContainText(doble)
    await sacar(page, 'designada', [nombre], { nunca: [/\b130\b/] })
    await comprobante(page).getByRole('button', { name: 'Cerrar' }).click()
    await expect(d.getByText('Designada como', { exact: true }).locator('+ dd')).toHaveText(doble)
    if (MUESTRAS) await d.screenshot({ path: join(MUESTRAS, 'detalle-designada.png') })
    // A mano: vale lo escrito, aunque la designación diga otra cosa.
    await editar(page)
    await pax(page).fill('3')
    await expect(d.getByText('Según la designación serían 2. Vale lo escrito.')).toBeVisible()
    await guardar(page)
    await expect(d.getByText('Pax', { exact: true }).locator('+ dd')).toHaveText('3')
    // Quitarla no toca lo escrito a mano.
    await editar(page)
    await elegir(designar(page), /^Lo que es/)
    await expect(pax(page)).toHaveValue('3')
    // Y volver a designar completa otra vez: vale lo último.
    await elegir(designar(page), new RegExp(`^${triple} · `))
    await expect(pax(page)).toHaveValue('3')
    await elegir(designar(page), new RegExp(`^${doble} · `))
    await expect(pax(page)).toHaveValue('2')
    await guardar(page)
    await expect(d.getByText('Pax', { exact: true }).locator('+ dd')).toHaveText('2')
    // Quitarla vacía el Pax que había puesto.
    await editar(page)
    await elegir(designar(page), /^Lo que es/)
    await expect(pax(page)).toHaveValue('')
    await guardar(page)
    await expect(d.getByText('Designada como')).toHaveCount(0)
    await expect(d.getByText('Pax', { exact: true }).locator('+ dd')).toHaveText('Sin cargar')
    await d.getByRole('button', { name: 'Ver historial de cambios' }).click()
    await expect(d.getByText(new RegExp(`Designación.*${doble}.*lo que es`)).first()).toBeVisible()
  })

  test('dos habitaciones con designaciones distintas: se suman, y editar una deja bien el comprobante desde las dos', async ({ page, api, tipoUnico }) => {
    const { doble, triple } = await preparar(api, tipoUnico)
    const nombre = nombreDe('Gina Grupo')
    await page.goto('/')
    await page.getByRole('button', { name: 'Nueva reserva' }).click()
    const d = dialogo(page)
    await d.getByLabel('Entrada', { exact: true }).fill(api.dia(170))
    await d.getByLabel('Salida', { exact: true }).fill(api.dia(172))
    await elegir(habitacionAlta(page), hab('130'))
    await elegir(designar(page), new RegExp(`^${doble} · `))
    await d.getByRole('button', { name: 'Agregar otra habitación' }).click()
    await elegir(d.getByLabel('Habitación 2', { exact: true }), hab('139'))
    await expect(pax(page)).toHaveValue('6')
    await elegir(designar(page, 2), new RegExp(`^${triple} · `))
    await expect(pax(page)).toHaveValue('5')
    await expect(d.getByText('Según la designación (2 + 3). Se puede corregir.')).toBeVisible()
    await d.getByLabel('Nombre', { exact: true }).fill(nombre)
    await d.getByLabel('Precio total de la estadía ($)').fill('200000')
    if (MUESTRAS) await d.screenshot({ path: join(MUESTRAS, 'alta-dos-designadas.png') })
    await guardar(page)
    await altaCerrada(page)

    await page.goto('/#/reservas')
    await page.getByLabel('Buscar reservas').fill(nombre)
    await page.getByRole('button', { name: `Abrir la reserva de ${nombre}, habitación 139` }).click()
    await expect(d.getByText('Designada como', { exact: true }).locator('+ dd')).toHaveText(triple)
    await editar(page)
    await elegir(designar(page), new RegExp(`^${doble} · `))
    await expect(pax(page)).toHaveValue('4')
    await guardar(page)
    for (const otra of ['130', '139']) {
      await d.getByRole('button', { name: 'Ver comprobante' }).click()
      await paxGuardadoEs(page, '4')
      if (otra === '130') await d.getByRole('button', { name: 'Ver la 130' }).click()
      await expect(d.getByRole('heading', { name: 'Habitación 130' })).toBeVisible()
    }
  })

  test('un tipo sin personas no completa el Pax y dice por qué', async ({ page, api, tipoUnico }) => {
    await preparar(api, tipoUnico)
    const { nombre: vacio } = await api.crearTipo(tipoUnico('Depto'))
    await page.goto('/')
    await page.getByRole('button', { name: 'Nueva reserva' }).click()
    await dialogo(page).getByLabel('Entrada', { exact: true }).fill(api.dia(180))
    await elegir(habitacionAlta(page), hab('130'))
    await elegir(designar(page), new RegExp(`^${vacio} · `))
    await expect(pax(page)).toHaveValue('')
    await expect(dialogo(page).getByText(`No se completa solo: falta cargar las personas de «${vacio}».`)).toBeVisible()
    if (MUESTRAS) await dialogo(page).screenshot({ path: join(MUESTRAS, 'alta-tipo-sin-personas.png') })
  })

  test('editar una de antes sin tocar nada no le cambia el Pax ni manda nada', async ({ page, api, tipoUnico }) => {
    await preparar(api, tipoUnico)
    for (const [h, p] of [['130', 3], ['139', undefined]] as const) {
      const nombre = nombreDe(`Vieja ${h}`)
      const r = await api.reservar({ habitacion: h, nombre, entrada: api.dia(190), salida: api.dia(192), ...(p && { pax: p }) })
      const cambios: string[] = []
      page.on('request', (x) => { if (x.method() === 'PATCH') cambios.push(x.url()) })
      await abrirReserva(page, nombre)
      await editar(page)
      await expect(pax(page)).toHaveValue(p ? String(p) : '')
      await guardar(page)
      await expect(dialogo(page).getByText('Huésped', { exact: true })).toBeVisible()
      expect(cambios).toEqual([])
      expect((await api.ver(r.id)).pax).toBe(p ?? null)
      await page.keyboard.press('Escape')
      await expect(dialogo(page)).toHaveCount(0)
    }
  })

  test('las personas de un tipo se cambian en Tipos y no tocan lo ya reservado', async ({ page, api, tipoUnico }) => {
    const { doble } = await preparar(api, tipoUnico)
    const r = await api.reservar({ habitacion: '130', nombre: nombreDe('Ya Reservada'), entrada: api.dia(200), salida: api.dia(202), designacion: doble })
    expect(r).toMatchObject({ designacion: doble, pax: 2 })
    await page.goto('/#/habitaciones')
    await page.getByRole('button', { name: 'Tipos de habitación' }).click()
    const fila = dialogo(page).getByRole('listitem', { name: doble, exact: true })
    await expect(fila).toContainText('2 personas')
    if (MUESTRAS) await dialogo(page).screenshot({ path: join(MUESTRAS, 'tipos.png') })
    await fila.getByRole('button', { name: 'Editar' }).click()
    if (MUESTRAS) await dialogo(page).screenshot({ path: join(MUESTRAS, 'tipos-editar.png') })
    await fila.getByLabel('Personas').fill('1')
    await fila.getByLabel('Personas').press('Enter')
    await expect(fila).toContainText('1 persona')
    expect(await api.ver(r.id)).toMatchObject({ designacion: doble, pax: 2 })
  })

  test('un tipo designado no se borra, y dice en cuántas reservas está', async ({ page, api, tipoUnico, permitidos }) => {
    permitidos.push(/409/)
    const { doble } = await preparar(api, tipoUnico)
    await api.reservar({ habitacion: '139', nombre: nombreDe('Con Designación'), entrada: api.dia(210), salida: api.dia(212), designacion: doble })
    await page.goto('/#/habitaciones')
    await page.getByRole('button', { name: 'Tipos de habitación' }).click()
    const fila = dialogo(page).getByRole('listitem', { name: doble, exact: true })
    await fila.getByRole('button', { name: 'Borrar' }).click()
    await dialogo(page).getByRole('button', { name: 'Tocá de nuevo para confirmar' }).click()
    await expect(fila.getByRole('alert')).toContainText(/1 reserva/)
  })
})
