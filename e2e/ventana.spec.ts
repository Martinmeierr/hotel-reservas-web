import { AxeBuilder } from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import type { Disponibilidad, Reserva } from '../src/api/tipos.ts'
import { numerica, sumarDias } from '../src/lib/fechas.ts'
import { anchoUtil, altaCerrada, elegir, expect, hab, habitacionAlta, test, unico, type Api } from './apoyo.ts'

/** Fechas que ninguna otra prueba usa. */
const LEJOS = 600
/** El ancho de un día en la planilla. */
const DIA = 34
const MUESTRAS = process.env.MUESTRAS
const muestra = async (p: Page, nombre: string) => { if (MUESTRAS) await p.screenshot({ path: `${MUESTRAS}/${nombre}.png` }) }

const caja = async (l: Locator) => (await l.boundingBox())!
/** La ventana del formulario; la pregunta de descartar es otro diálogo. */
const ventana = (p: Page) => p.getByRole('dialog').first()
const modal = (p: Page) => ventana(p).locator('.mdl-caja')
const cuerpo = (p: Page) => ventana(p).locator('.mdl-b')
const barra = (p: Page) => p.locator('.mdl-min')
const restaurar = (p: Page) => barra(p).getByRole('button', { name: /^Restaurar/ })
const pregunta = (p: Page) => p.getByRole('dialog', { name: '¿Descartar lo cargado?' })
const boton = (p: Page, nombre: string) => ventana(p).getByRole('button', { name: nombre, exact: true })
const campo = (p: Page, nombre: string) => ventana(p).getByLabel(nombre, { exact: true })
const masNueva = (p: Page) => p.getByRole('complementary').getByRole('button', { name: 'Nueva reserva' })
const columnas = (p: Page) => ventana(p).locator('.mdl-grp > .mdl-g').first().evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length)
const bloquea = (p: Page) => ventana(p).evaluate((d) => d.matches(':modal'))

async function planilla(page: Page, desde: string) {
  await page.goto(`/#/planilla?desde=${desde}&hasta=${sumarDias(desde, 41)}`)
  const marco = page.getByRole('region', { name: /^Planilla del/ })
  await expect(marco.locator('.pl-row')).toHaveCount(45)
  return marco
}
/** El casillero de una habitación, `n` días después del primero a la vista. */
const casillero = (p: Page, habitacion: string, n: number) => p.locator(`[data-habitacion="${habitacion}"] .pl-track`).click({ position: { x: n * DIA + 17, y: 10 } })

/** Arrastra la cabecera: toma el título y lo suelta en otro punto. */
async function arrastrar(page: Page, x: number, y: number) {
  const t = await caja(ventana(page).getByRole('heading', { level: 2 }))
  await page.mouse.move(t.x + 10, t.y + 10)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 6 })
  await page.mouse.up()
}

/** Entera dentro de la ventana del navegador, y con la cabecera a la vista. */
async function adentro(page: Page, donde = '') {
  const v = page.viewportSize()!
  const m = await caja(modal(page))
  expect(m.x, donde).toBeGreaterThanOrEqual(0)
  expect(m.y, donde).toBeGreaterThanOrEqual(0)
  expect(m.x + m.width, donde).toBeLessThanOrEqual(v.width)
  expect(m.y + m.height, donde).toBeLessThanOrEqual(v.height)
  expect((await caja(ventana(page).locator('.mdl-h'))).width, donde).toBeGreaterThanOrEqual(120)
}

/** Puede asomar por los costados y por abajo, con 120 px de cabecera a la vista; por arriba, no. */
async function alAlcance(page: Page, donde = '') {
  const v = page.viewportSize()!
  const h = await caja(ventana(page).locator('.mdl-h'))
  expect(Math.min(h.x + h.width, v.width) - Math.max(h.x, 0), donde).toBeGreaterThanOrEqual(120)
  expect(h.y, donde).toBeGreaterThanOrEqual(0)
  expect(h.y + h.height, donde).toBeLessThanOrEqual(v.height)
}

const adentroDeLosCostados = async (page: Page) => expect((await caja(modal(page))).x).toBeCloseTo(123, 0)

/** En cuántos renglones se lee. */
const renglones = (l: Locator) => l.evaluate((e) => {
  const r = document.createRange()
  r.selectNodeContents(e)
  return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size
})

/** Con `MUESTRAS`, además de las capturas quedan las medidas para la auditoría. */
const medir = async (page: Page, estado: string, l: Locator) => {
  if (!MUESTRAS) return
  const [v, m] = [page.viewportSize()!, await caja(l)]
  console.log(`MEDIDA\t${estado}\t${v.width}×${v.height}\t${Math.round(m.width)} × ${Math.round(m.height)}\tsin tapar ${await sinTapar(page, l)} %`)
}

/** Parte de la página que la ventana no tapa. */
const sinTapar = async (page: Page, l: Locator) => {
  const [v, m] = [page.viewportSize()!, await caja(l)]
  return Math.round(100 * (1 - (m.width * m.height) / (v.width * v.height)))
}

async function alta(page: Page, api: Api, dia = LEJOS) {
  await page.goto('/#/planilla')
  await masNueva(page).click()
  await campo(page, 'Entrada').fill(api.dia(dia))
}

/** Las dos habitaciones, la designación y todos los campos del formulario. */
async function cargarTodo(page: Page, tipo: string, habitaciones: [string, string], nombre: string) {
  await elegir(habitacionAlta(page), hab(habitaciones[0]))
  await boton(page, 'Agregar otra habitación').click()
  await elegir(campo(page, 'Habitación 2'), hab(habitaciones[1]))
  await elegir(campo(page, 'Designar como'), new RegExp(`^${tipo} · `))
  for (const [que, valor] of [['Nombre', nombre], ['Apellido', 'Gómez'], ['Teléfono', '11 5555-0142'], ['Pax', '3'], ['Código externo', 'AB-77'], ['Precio total de la estadía ($)', '120000'], ['Seña recibida ($)', '20000'], ['Notas', 'Llega tarde']] as const) await campo(page, que).fill(valor)
  await elegir(campo(page, 'Medio de la seña'), 'Transferencia')
  await elegir(campo(page, 'Por dónde llegó'), 'WhatsApp')
  await elegir(campo(page, 'Desayuno'), 'Sí')
  await campo(page, 'Desayunos por hab.').fill('2')
  await elegir(campo(page, 'Estacionamiento'), 'Auto')
  await ventana(page).getByText('Datos para el comprobante').click()
  for (const [que, valor] of [['Documento', '12345678'], ['Fecha de nacimiento', '1978-03-14'], ['Patente', 'ab123cd'], ['Hora de entrada', '16:30'], ['Hora de salida', '09:00']] as const) await campo(page, que).fill(valor)
}
/** Todo lo que se lee en el formulario. */
const valores = (p: Page) => ventana(p).locator('.mdl-b').evaluate((e) => [...e.querySelectorAll('input, .selector-valor')].map((i) => (i instanceof HTMLInputElement ? i.value : i.textContent)))

const reservasDe = async (api: Api, nombre: string) => (await api.pedir<{ reservas: (Reserva & { nombre: string })[] }>('GET', `/api/reservas?q=${encodeURIComponent(nombre)}`)).reservas

const ESTADOS = [
  { ancho: 1366, alto: 640, achicada: { alto: 608, sinTapar: 69 }, movida: null, centrada: 25 },
  { ancho: 1920, alto: 950, achicada: { alto: 918, sinTapar: 78 }, movida: 64, centrada: null },
  { ancho: 2560, alto: 1310, achicada: { alto: 1070, sinTapar: 86 }, movida: 80, centrada: null },
  { ancho: 1024, alto: 680, achicada: { alto: 648, sinTapar: 59 }, movida: null, centrada: null },
] as const

for (const e of ESTADOS) {
  const pantalla = `${e.ancho}×${e.alto}`
  test(`@webkit ${pantalla}: centrada, achicada, movida y minimizada`, async ({ page, api }) => {
    await page.setViewportSize({ width: e.ancho, height: e.alto })
    await api.vaciar('1')
    await alta(page, api)
    await elegir(habitacionAlta(page), hab('1'))
    await campo(page, 'Nombre').fill('Carlos Gómez')
    expect(await bloquea(page)).toBe(true)
    await medir(page, 'centrada', modal(page))
    if (e.centrada) expect(Math.abs((await sinTapar(page, modal(page))) - e.centrada)).toBeLessThanOrEqual(3)

    await boton(page, 'Achicar').click()
    expect(await bloquea(page)).toBe(false)
    const a = await caja(modal(page))
    expect(a.width).toBe(440)
    // Acoplada a la derecha, con el alto del contenido y sin pasarse de la pantalla.
    expect(a.x + a.width).toBe(await anchoUtil(page) - 16)
    expect(a.y).toBe(16)
    expect(a.height).toBeLessThanOrEqual(e.alto - 32)
    expect(a.height).toBeGreaterThanOrEqual(Math.min(e.achicada.alto, e.alto - 32) - 90)
    expect(await sinTapar(page, modal(page))).toBeGreaterThanOrEqual(e.achicada.sinTapar - 3)
    expect(await columnas(page)).toBe(2)
    await expect(boton(page, 'Guardar reserva')).toBeInViewport({ ratio: 1 })
    await expect(boton(page, 'Cancelar')).toBeInViewport({ ratio: 1 })
    await medir(page, 'achicada', modal(page))
    await muestra(page, `achicada-${pantalla}`)

    await boton(page, 'Agrandar').click()
    expect(await bloquea(page)).toBe(true)
    const titulo = await caja(ventana(page).getByRole('heading', { level: 2 }))
    await arrastrar(page, titulo.x + 30, titulo.y - 6)
    expect(await bloquea(page)).toBe(false)
    await adentro(page)
    expect((await caja(modal(page))).width).toBeGreaterThanOrEqual(Math.min(1120, await anchoUtil(page) - 48))
    if (e.movida) expect(Math.abs((await sinTapar(page, modal(page))) - e.movida)).toBeLessThanOrEqual(3)
    await medir(page, 'movida', modal(page))
    await muestra(page, `movida-${pantalla}`)

    await boton(page, 'Minimizar').click()
    await expect(restaurar(page)).toBeFocused()
    await expect(restaurar(page)).toHaveAccessibleName(/Restaurar Nueva reserva.*Hab\. 1.*Carlos Gómez/)
    await expect(habitacionAlta(page)).toBeHidden()
    const b = await caja(barra(page))
    expect(b.height).toBe(56)
    expect([await anchoUtil(page) - b.x - b.width, e.alto - b.y - b.height]).toEqual([20, 20])
    // La última fila de la planilla se puede llevar por encima de la barra.
    await expect(page.locator('.pl-row')).toHaveCount(45)
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    await page.getByRole('region', { name: /^Planilla del/ }).evaluate((m) => m.scrollTo(0, m.scrollHeight))
    const ultima = await caja(page.locator('.pl-row').last())
    expect(ultima.y + ultima.height).toBeLessThanOrEqual(b.y)
    await medir(page, 'minimizada', barra(page))
    await muestra(page, `minimizada-${pantalla}`)
    await restaurar(page).click()
    await expect(campo(page, 'Nombre')).toHaveValue('Carlos Gómez')
  })
}

test.describe('en un monitor de recepción', () => {
  test.use({ viewport: { width: 1366, height: 640 } })

  test('@webkit con la ventana corrida se usa el fondo; centrada, no', async ({ page, api }) => {
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective}`)))
    await api.vaciar('2')
    const marco = await planilla(page, api.dia(LEJOS))
    const x = () => marco.evaluate((m) => m.scrollLeft)
    await masNueva(page).click()
    const fondo = await caja(marco)
    await page.mouse.move(100, fondo.y + 40)
    await page.mouse.wheel(300, 300)
    await page.waitForTimeout(200)
    expect([await x(), await page.evaluate(() => scrollY)]).toEqual([0, 0])
    // El clic en el fondo cae en el diálogo, no en la planilla.
    expect(await page.evaluate(() => document.elementFromPoint(100, 300)?.tagName)).toBe('DIALOG')

    await boton(page, 'Achicar').click()
    expect(await page.evaluate(() => Boolean(document.elementFromPoint(400, 500)?.closest('.pl-wrap, main')))).toBe(true)
    await marco.evaluate((m) => m.scrollIntoView())
    const m = await caja(marco)
    await page.mouse.move(m.x + 200, m.y + 200)
    await page.mouse.wheel(300, 0)
    await expect.poll(x).toBeGreaterThan(0)
    await page.getByRole('link', { name: 'Reservas' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Reservas' })).toBeVisible()
    await expect(modal(page)).toBeVisible()
    await expect(page.locator('html')).toHaveCSS('overflow', 'visible')
  })

  test('@webkit se puede correr hasta asomar por los costados y por abajo, sin perder la cabecera', async ({ page, api }) => {
    await alta(page, api)
    const alto = 640
    for (const [x, y, donde] of [[-3000, 300, 'izquierda'], [3000, 300, 'derecha'], [600, -900, 'arriba'], [600, 2000, 'abajo']] as const) {
      await arrastrar(page, x, y)
      await alAlcance(page, donde)
      const [m, h] = [await caja(modal(page)), await caja(ventana(page).locator('.mdl-h'))]
      const botones = await caja(ventana(page).locator('.mdl-acciones'))
      if (donde === 'izquierda') expect(m.x + m.width).toBeCloseTo(120 + botones.width, 0)
      if (donde === 'derecha') expect(m.x).toBe(await anchoUtil(page) - 120)
      if (donde === 'arriba') expect(m.y).toBe(8)
      if (donde === 'abajo') expect(m.y).toBeCloseTo(alto - h.height - 8, 0)
      // Se vuelve a agarrar de lo que quedó a la vista.
      // Por la izquierda, de lo que asoma antes de los botones.
      const desde = donde === 'izquierda' ? botones.x - 40 : m.x + 10
      await page.mouse.move(desde, h.y + 10)
      await page.mouse.down()
      // Vuelve al medio, con el título otra vez a la vista.
      await page.mouse.move(desde + 123 - m.x, 100, { steps: 5 })
      await page.mouse.up()
      await adentroDeLosCostados(page)
    }
    await arrastrar(page, 3000, 2000)
    for (const [width, height] of [[900, 500], [700, 420], [1366, 640]] as const) {
      await page.setViewportSize({ width, height })
      await expect.poll(async () => (await caja(modal(page))).x <= width - 120, `${width}×${height}`).toBe(true)
      await alAlcance(page, `${width}×${height}`)
    }
  })

  test('@webkit achicada con el botón y al abrirse entra entera', async ({ page, api }) => {
    await alta(page, api)
    await arrastrar(page, 3000, 2000)
    await boton(page, 'Achicar').evaluate((e: HTMLButtonElement) => e.click())
    await adentro(page)
    await arrastrar(page, 3000, 2000)
    await alAlcance(page)
    await boton(page, 'Cerrar').evaluate((e: HTMLButtonElement) => e.click())
    await pregunta(page).getByRole('button', { name: 'Descartar' }).click()
    await masNueva(page).click()
    await adentro(page)
  })

  test('@webkit sólo arrastra la cabecera con el botón principal; doble clic la centra', async ({ page, api }) => {
    await alta(page, api)
    const centro = await caja(modal(page))
    // Un clic sin mover no la suelta, ni arrastrar un botón, ni el botón derecho, ni el cuerpo.
    await ventana(page).getByRole('heading', { level: 2 }).click()
    const b = await caja(boton(page, 'Minimizar'))
    const t = await caja(ventana(page).getByRole('heading', { level: 2 }))
    for (const [desde, button] of [[b, 'left'], [t, 'right'], [await caja(cuerpo(page)), 'left']] as const) {
      await page.mouse.move(desde.x + 5, desde.y + 2)
      await page.mouse.down({ button })
      await page.mouse.move(desde.x - 200, desde.y + 100, { steps: 4 })
      await page.mouse.up({ button })
      expect(await bloquea(page)).toBe(true)
      expect(await caja(modal(page))).toEqual(centro)
    }
    await arrastrar(page, 20, 60)
    expect(await bloquea(page)).toBe(false)
    expect((await caja(modal(page))).x).toBeLessThan(centro.x)
    await ventana(page).getByRole('heading', { level: 2 }).dblclick()
    expect(await bloquea(page)).toBe(true)
    expect(await caja(modal(page))).toEqual(centro)
  })

  test('@webkit se estira desde la esquina, las columnas se reacomodan y el lugar se recuerda', async ({ page, api }) => {
    await alta(page, api)
    await boton(page, 'Achicar').click()
    await arrastrar(page, 100, 40)
    const estirar = async (ancho: number, alto: number) => {
      const m = await caja(modal(page))
      await page.mouse.move(m.x + m.width - 3, m.y + m.height - 3)
      await page.mouse.down()
      await page.mouse.move(m.x + ancho - 3, m.y + alto - 3, { steps: 8 })
      await page.mouse.up()
    }
    await estirar(800, 500)
    await expect.poll(async () => (await caja(modal(page))).width).toBeCloseTo(800, -1)
    expect(await columnas(page)).toBe(4)
    await estirar(3000, 3000)
    await alAlcance(page)
    const grande = await caja(modal(page))
    expect(grande.width).toBeLessThanOrEqual(1366 - 32)
    expect(grande.height).toBeLessThanOrEqual(640 - 32)
    expect(await columnas(page)).toBe(6)
    // Con la esquina fuera de la pantalla no hay de dónde agarrarla: primero se corre.
    const [antes, punta] = [await caja(modal(page)), await caja(ventana(page).getByRole('heading', { level: 2 }))]
    await arrastrar(page, punta.x + 10 - antes.x + 8, punta.y + 10)
    await estirar(100, 100)
    expect((await caja(modal(page))).width).toBeLessThan(grande.width)
    const chica = await caja(modal(page))
    expect(chica.width).toBeGreaterThanOrEqual(360)
    expect(chica.height).toBeGreaterThanOrEqual(260)
    await expect(boton(page, 'Guardar reserva')).toBeInViewport({ ratio: 1 })
    await estirar(520, 420)
    await arrastrar(page, 300, 60)
    const dejada = await caja(modal(page))
    await boton(page, 'Cerrar').click()
    // Entrada quedó escrita: pregunta.
    await pregunta(page).getByRole('button', { name: 'Descartar' }).click()
    await masNueva(page).click()
    expect(await bloquea(page)).toBe(false)
    const otra = await caja(modal(page))
    expect([otra.x, otra.y, otra.width]).toEqual([dejada.x, dejada.y, dejada.width])
    // Lo recordado se ajusta a la ventana de ahora.
    await boton(page, 'Cerrar').click()
    await page.setViewportSize({ width: 700, height: 420 })
    await masNueva(page).click()
    await adentro(page)
  })

  test('@webkit mover, achicar, minimizar y cambiar de pantalla no pierden nada, y se guarda una sola reserva', async ({ page, api, tipoUnico }) => {
    const { nombre: tipo } = await api.crearTipo(tipoUnico('Doble Eco'), 2)
    await api.vaciar('3', '4')
    const nombre = unico('Todo Cargado')
    const altas: string[] = []
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/reservas')) altas.push(r.url()) })
    await alta(page, api, LEJOS + 20)
    await campo(page, 'Salida').fill(api.dia(LEJOS + 23))
    await cargarTodo(page, tipo, ['3', '4'], nombre)
    await campo(page, 'Patente').focus()
    const antes = await valores(page)
    // Safari desplaza hasta el campo un instante después de enfocarlo.
    await expect(campo(page, 'Patente')).toBeInViewport({ ratio: 1 })
    const desplazado = await cuerpo(page).evaluate((e) => e.scrollTop)
    expect(desplazado).toBeGreaterThan(0)

    const igual = async () => expect(await valores(page)).toEqual(antes)
    await boton(page, 'Minimizar').click()
    await restaurar(page).click()
    await expect(campo(page, 'Patente')).toBeFocused()
    expect(await cuerpo(page).evaluate((e) => e.scrollTop)).toBe(desplazado)
    expect(await bloquea(page)).toBe(true)
    await igual()
    await arrastrar(page, 300, 80)
    // La ventana libre puede ser un poco más alta: ahí queda menos para desplazar, pero no vuelve arriba.
    expect(await cuerpo(page).evaluate((e, antes) => e.scrollTop - Math.min(antes, e.scrollHeight - e.clientHeight), desplazado)).toBe(0)
    await igual()
    await boton(page, 'Achicar').click()
    await igual()
    await boton(page, 'Minimizar').click()
    await page.getByRole('link', { name: 'Habitaciones' }).click()
    await page.getByRole('link', { name: 'Reservas' }).click()
    await page.getByRole('link', { name: 'Planilla' }).click()
    // Cambiar de pantalla lleva el foco al contenido: se espera a que termine.
    await expect(page.getByRole('main')).toBeFocused()
    await restaurar(page).press('Enter')
    await expect(campo(page, 'Patente')).toBeFocused()
    await igual()
    await boton(page, 'Agrandar').click()
    await igual()

    await boton(page, 'Guardar reserva').click()
    await altaCerrada(page)
    expect(altas).toHaveLength(1)
    const hechas = await reservasDe(api, `${nombre} Gómez`)
    expect(hechas.map((r) => r.habitacion).sort()).toEqual(['3', '4'])
    const r = await api.ver(hechas.find((x) => x.habitacion === '3')!.id)
    expect(r).toMatchObject({ entrada: api.dia(LEJOS + 20), salida: api.dia(LEJOS + 23), telefono: '11 5555-0142', pax: 3, designacion: tipo, codigo_externo: 'AB-77', origen: 'whatsapp', notas: 'Llega tarde', desayuno: true, desayuno_personas: 2, estacionamiento: 'auto', documento: '12345678', fecha_nacimiento: '1978-03-14', patente: 'AB123CD', hora_entrada: '16:30', hora_salida: '09:00' })
    expect(hechas.reduce((s, x) => s + x.monto, 0)).toBe(120_000)
  })

  test('@webkit minimizada mientras guarda: termina y avisa una sola vez', async ({ page, api }) => {
    await api.vaciar('5')
    const nombre = unico('Guarda Minimizada')
    let soltar = () => {}
    const espera = new Promise<void>((r) => (soltar = r))
    let pedidos = 0
    await page.route('**/api/reservas', async (ruta) => {
      if (ruta.request().method() !== 'POST') return ruta.fallback()
      pedidos++
      await espera
      await ruta.fallback()
    })
    await alta(page, api, LEJOS + 30)
    await elegir(habitacionAlta(page), hab('5'))
    await campo(page, 'Nombre').fill(nombre)
    await campo(page, 'Precio total de la estadía ($)').fill('1000')
    await page.evaluate(() => {
      const vistos: string[] = []
      Object.assign(window, { vistos })
      new MutationObserver(() => {
        const t = document.querySelector('.toast')?.textContent
        if (t && vistos.at(-1) !== t) vistos.push(t)
      }).observe(document.body, { subtree: true, childList: true, characterData: true })
    })
    await boton(page, 'Guardar reserva').click()
    await boton(page, 'Minimizar').click()
    await expect(barra(page).getByRole('button', { name: 'Cerrar' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(barra(page)).toBeVisible()
    await expect(pregunta(page)).toHaveCount(0)
    soltar()
    // Al terminar se va la barra, y no aparece nada más.
    await expect(barra(page)).toHaveCount(0)
    await page.waitForTimeout(500)
    expect(await page.evaluate(() => (window as unknown as { vistos: string[] }).vistos)).toEqual(['Reserva guardada: habitación 5, 1 noche'])
    expect(pedidos).toBe(1)
    expect(await reservasDe(api, nombre)).toHaveLength(1)
    await altaCerrada(page)
  })

  test('@webkit cerrar pregunta sólo si hay algo cargado', async ({ page, api }) => {
    await api.vaciar('6')
    await planilla(page, api.dia(LEJOS))
    const cierres = [
      () => boton(page, 'Cerrar').click(),
      () => boton(page, 'Cancelar').click(),
      () => page.keyboard.press('Escape'),
    ]
    // Sin tocar nada, ni con lo que propone el casillero.
    for (const cerrar of cierres) {
      await casillero(page, '6', 2)
      await campo(page, 'Nombre').focus()
      await cerrar()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    for (const libre of [false, true]) {
      await masNueva(page).click()
      if (libre) await boton(page, 'Achicar').click()
      for (const cerrar of cierres) {
        await campo(page, 'Nombre').fill('A Medio Cargar')
        await cerrar()
        await expect(pregunta(page)).toBeVisible()
        await expect(pregunta(page).getByRole('button', { name: 'Seguir cargando' })).toBeFocused()
        expect((await caja(pregunta(page).locator('.mdl-caja'))).width).toBe(440)
        expect(await pregunta(page).evaluate((d) => d.matches(':modal'))).toBe(true)
        // Escape sobre la pregunta es seguir.
        await page.keyboard.press('Escape')
        await expect(pregunta(page)).toHaveCount(0)
        await expect(campo(page, 'Nombre')).toHaveValue('A Medio Cargar')
      }
      await boton(page, 'Cancelar').click()
      await pregunta(page).getByRole('button', { name: 'Descartar' }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    await muestra(page, 'sin-ventana')
  })

  test('@webkit con la ventana corrida, Escape cierra primero la lista, y con el foco en la página no la cierra', async ({ page, api }) => {
    await alta(page, api)
    await boton(page, 'Achicar').click()
    const lista = page.getByRole('listbox')
    await habitacionAlta(page).click()
    await expect(lista).toBeVisible()
    // La lista se sale de la ventana sin recortarse, y lo que se toca es la lista.
    const l = await caja(lista)
    expect(await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x!, y!)?.closest('[role=listbox]')), [l.x + l.width / 2, l.y + l.height - 4])).toBe(true)
    await page.keyboard.press('Escape')
    await expect(lista).toHaveCount(0)
    await expect(pregunta(page)).toHaveCount(0)
    await expect(modal(page)).toBeVisible()
    // Al arrastrar, la lista se cierra.
    await habitacionAlta(page).click()
    await arrastrar(page, 200, 100)
    await expect(lista).toHaveCount(0)
    await page.getByRole('button', { name: 'Este mes' }).focus()
    await page.keyboard.press('Escape')
    await expect(modal(page)).toBeVisible()
    await expect(pregunta(page)).toHaveCount(0)
  })

  test('@webkit todo con el teclado', async ({ page, api, browserName }) => {
    // Safari no pasa por los botones con Tab solo.
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
    await alta(page, api)
    await ventana(page).getByRole('button', { name: 'Achicar' }).focus()
    await page.keyboard.press('Enter')
    expect(await bloquea(page)).toBe(false)
    await boton(page, 'Minimizar').focus()
    await page.keyboard.press('Enter')
    await expect(restaurar(page)).toBeFocused()
    await page.keyboard.press(tab)
    await expect(barra(page).getByRole('button', { name: 'Cerrar' })).toBeFocused()
    await page.keyboard.press(`Shift+${tab}`)
    await page.keyboard.press('Space')
    await expect(campo(page, 'Entrada')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(pregunta(page)).toBeVisible()
    await page.keyboard.press(`Shift+${tab}`)
    await expect(pregunta(page).getByRole('button', { name: 'Descartar' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('@webkit una sola ventana: la que tiene algo cargado no se reemplaza', async ({ page, api, tipoUnico }) => {
    const { nombre: tipo } = await api.crearTipo(tipoUnico('Triple'), 3)
    await api.vaciar('7', '8')
    const nombre = unico('Ya Cargada')
    await api.reservar({ habitacion: '7', nombre, entrada: api.dia(LEJOS + 1), salida: api.dia(LEJOS + 3) })
    await planilla(page, api.dia(LEJOS))
    const otra = page.getByRole('button', { name: new RegExp(`^${nombre}`) })
    const aviso = page.locator('.toast').getByText('Primero guardá o cerrá la ventana que está abierta.')

    // Un alta minimizada: el botón sólo la restaura, y abrir una reserva avisa.
    await masNueva(page).click()
    await campo(page, 'Nombre').fill('En Curso')
    await boton(page, 'Minimizar').click()
    await masNueva(page).click()
    await expect(campo(page, 'Nombre')).toBeFocused()
    await expect(campo(page, 'Nombre')).toHaveValue('En Curso')
    await expect(aviso).toHaveCount(0)
    await boton(page, 'Minimizar').click()
    await otra.click()
    await expect(aviso).toBeVisible()
    await expect(campo(page, 'Nombre')).toHaveValue('En Curso')
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await boton(page, 'Cancelar').click()
    await pregunta(page).getByRole('button', { name: 'Descartar' }).click()

    // Sin cambios, se reemplaza.
    await otra.click()
    await boton(page, 'Minimizar').click()
    await masNueva(page).click()
    await expect(ventana(page)).toHaveAccessibleName('Nueva reserva')
    await boton(page, 'Cerrar').click()

    // Un pago a medio cargar también cuenta.
    await otra.click()
    await campo(page, 'Registrar pago ($)').fill('1000')
    await boton(page, 'Minimizar').click()
    await masNueva(page).click()
    await expect(campo(page, 'Registrar pago ($)')).toHaveValue('1.000')
    await expect(ventana(page)).toHaveAccessibleName('Habitación 7')
    await boton(page, 'Cerrar').click()
    await pregunta(page).getByRole('button', { name: 'Descartar' }).click()

    // Y un tipo en edición.
    await page.getByRole('link', { name: 'Habitaciones' }).click()
    await page.getByRole('button', { name: 'Tipos de habitación' }).click()
    const tarjeta = ventana(page).getByRole('listitem', { name: tipo })
    await tarjeta.getByRole('button', { name: 'Editar' }).click()
    await boton(page, 'Cerrar').click()
    // Abierta sin cambiar nada: no pregunta.
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: 'Tipos de habitación' }).click()
    await tarjeta.getByRole('button', { name: 'Editar' }).click()
    await tarjeta.getByLabel(`Nombre nuevo de ${tipo}`).fill(`${tipo} b`)
    await boton(page, 'Cerrar').click()
    await expect(pregunta(page)).toBeVisible()
    await pregunta(page).getByRole('button', { name: 'Seguir cargando' }).click()
    await boton(page, 'Minimizar').click()
    await page.getByRole('button', { name: 'Bloquear por fechas' }).click()
    await expect(aviso).toBeVisible()
    await expect(tarjeta.getByLabel(`Nombre nuevo de ${tipo}`)).toHaveValue(`${tipo} b`)
  })

  test('@webkit lo que se imprime: la planilla sin la ventana, y el comprobante como siempre', async ({ page, api }) => {
    await page.addInitScript(() => { window.print = () => {} })
    await api.vaciar('10')
    const nombre = unico('Para Imprimir')
    await api.reservar({ habitacion: '10', nombre, entrada: api.dia(LEJOS), salida: api.dia(LEJOS + 2) })
    await planilla(page, api.dia(LEJOS))
    await masNueva(page).click()
    await boton(page, 'Achicar').click()
    for (const paso of ['libre', 'minimizada']) {
      if (paso === 'minimizada') await boton(page, 'Minimizar').click()
      await page.emulateMedia({ media: 'print' })
      await expect(ventana(page), paso).toBeHidden()
      await expect(page.locator('.pl-hoja').first(), paso).toBeVisible()
      await page.emulateMedia({ media: null })
    }
    await restaurar(page).click()
    await boton(page, 'Cerrar').click()

    await page.getByRole('button', { name: new RegExp(`^${nombre}`) }).click()
    await boton(page, 'Ver comprobante').click()
    await expect(boton(page, 'Imprimir')).toBeEnabled()
    await expect(page.locator('.cmp-print')).toHaveCount(1)
    // Minimizado, imprimir la planilla no saca el comprobante.
    await boton(page, 'Minimizar').click()
    await expect(page.locator('.cmp-print')).toHaveCount(0)
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.pl-hoja').first()).toBeVisible()
    await page.emulateMedia({ media: null })
    await restaurar(page).click()
    // Corrido, su botón lo imprime igual.
    await boton(page, 'Achicar').click()
    await boton(page, 'Imprimir').click()
    await boton(page, 'Entendido, imprimir').click()
    await expect(page.locator('.cmp-print')).toHaveCount(1)
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.cmp-print .cmp')).toBeVisible()
    await expect(page.locator('.pl-wrap')).toBeHidden()
  })

  test('seis Escape seguidos no la dejan trabada', async ({ page, api }) => {
    await alta(page, api)
    await campo(page, 'Nombre').fill('Con Escape')
    for (let i = 0; i < 6; i++) await page.keyboard.press('Escape')
    if (await pregunta(page).isVisible()) await pregunta(page).getByRole('button', { name: 'Seguir cargando' }).click()
    await expect(campo(page, 'Nombre')).toHaveValue('Con Escape')
    await boton(page, 'Cerrar').click()
    await pregunta(page).getByRole('button', { name: 'Descartar' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('si el navegador cierra la pregunta por su cuenta, se puede volver a pedir', async ({ page, api }) => {
    await alta(page, api)
    await boton(page, 'Cerrar').click()
    // Lo que hace Chrome con un Escape repetido: la cierra sin pasar por «cancel». Acá no se puede provocar con el teclado.
    await pregunta(page).evaluate((d: HTMLDialogElement) => d.close())
    await expect(pregunta(page)).toHaveCount(0)
    await boton(page, 'Cerrar').click()
    await expect(pregunta(page)).toBeVisible()
    // Y si cierra la ventana misma, vuelve a abrirse sin la pregunta tapada detrás.
    await ventana(page).evaluate((d: HTMLDialogElement) => d.close())
    await expect(pregunta(page)).toHaveCount(0)
    await boton(page, 'Cerrar').click()
    await pregunta(page).getByRole('button', { name: 'Descartar' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  for (const [width, height] of [[455, 213], [640, 240]] as const) {
    test(`@webkit en una ventana de ${width}×${height} se llega a «Guardar» desplazando`, async ({ page, api }) => {
      await api.vaciar('22')
      await alta(page, api, LEJOS + 200)
      await page.setViewportSize({ width, height })
      // Los campos no quedan apretados en una rendija entre la cabecera y el pie: se desplaza todo junto.
      await expect.poll(() => cuerpo(page).evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0)
      // Con la rueda, como una persona: el navegador de la prueba puede desplazar hasta lo que está recortado.
      await page.mouse.move(width / 2, height / 2)
      await expect.poll(async () => {
        await page.mouse.wheel(0, 600)
        const b = await caja(boton(page, 'Guardar reserva'))
        return b.y >= 0 && b.y + b.height <= height && (await boton(page, 'Guardar reserva').evaluate((e) => {
          const r = e.getBoundingClientRect()
          return e.contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 3))
        }))
      }).toBe(true)
    })
  }

  test('«Guardar reserva» y «Seguir cargando» van en un renglón', async ({ page, api }) => {
    for (const [width, height] of [[360, 760], [390, 760], [1366, 640]] as const) {
      await page.setViewportSize({ width, height })
      await alta(page, api)
      expect(await renglones(boton(page, 'Guardar reserva')), `${width}`).toBe(1)
      expect(await modal(page).evaluate((e) => e.scrollWidth - e.clientWidth), `${width}`).toBeLessThanOrEqual(0)
      await boton(page, 'Cerrar').click()
      expect(await renglones(pregunta(page).getByRole('button', { name: 'Seguir cargando' })), `${width}`).toBe(1)
      await pregunta(page).getByRole('button', { name: 'Descartar' }).click()
    }
  })

  test('después de descargar el PDF, el comprobante no queda esperando para salir con otra cosa', async ({ page, api }) => {
    const h = (await api.pedir<Disponibilidad>('GET', `/api/disponibilidad?entrada=${api.dia(LEJOS + 210)}&salida=${api.dia(LEJOS + 212)}`)).habitaciones.find((x) => x.libre)!.numero
    const nombre = unico('Baja El PDF')
    await api.reservar({ habitacion: h, nombre, entrada: api.dia(LEJOS + 210), salida: api.dia(LEJOS + 212) })
    await planilla(page, api.dia(LEJOS + 208))
    await page.getByRole('button', { name: new RegExp(`^${nombre}`) }).click()
    await boton(page, 'Ver comprobante').click()
    await boton(page, 'Achicar').click()
    const descarga = page.waitForEvent('download')
    await boton(page, 'Descargar PDF').click()
    await descarga
    await expect(boton(page, 'Descargar PDF')).toBeEnabled()
    await expect(page.locator('.cmp-print')).toHaveCount(0)
  })

  test('al salir del sistema la ventana desaparece', async ({ page, api, permitidos }) => {
    permitidos.push(/401/)
    await alta(page, api)
    await boton(page, 'Achicar').click()
    // Se corta acá: la sesión de las pruebas es compartida y no hay que cerrarla en el servidor.
    await page.route('**/api/sesion', (r) => (r.request().method() === 'DELETE' ? r.fulfill({ status: 204 }) : r.fallback()))
    await page.getByRole('button', { name: 'Salir' }).click()
    await pregunta(page).getByRole('button', { name: 'Descartar' }).click()
    await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  for (const tema of ['light', 'dark'] as const) {
    test(`accesibilidad de la ventana en cada estado (${tema})`, async ({ page, api }) => {
      await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
      const revisar = async (donde: string) => {
        // Sólo la ventana y su barra: detrás, sin bloquear, está la planilla, que no es parte de este cambio.
        const { violations } = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
        expect.soft(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), donde).toEqual([])
        await muestra(page, `ventana-${donde}-${tema}`)
      }
      await api.vaciar('11')
      await alta(page, api)
      await elegir(habitacionAlta(page), hab('11'))
      await campo(page, 'Nombre').fill('Carlos Gómez')
      await revisar('centrada')
      await arrastrar(page, 100, 60)
      await revisar('movida')
      await boton(page, 'Achicar').click()
      await revisar('achicada')
      await boton(page, 'Minimizar').click()
      await revisar('minimizada')
      await barra(page).getByRole('button', { name: 'Cerrar' }).click()
      await revisar('pregunta')
    })
  }

  test.describe('un casillero de la planilla con «Nueva reserva» abierta', () => {
    const pie = (p: Page) => ventana(p).locator('.mdl-sum')
    const aIso = (f: string) => f.split('/').reverse().join('-')
    const estadia = async (p: Page) => [(await habitacionAlta(p).textContent())?.split(' · ')[0], aIso(await campo(p, 'Entrada').inputValue()), aIso(await campo(p, 'Salida').inputValue())]
    async function abrirCorrida(page: Page, desde: string) {
      await planilla(page, desde)
      await masNueva(page).click()
      await boton(page, 'Achicar').click()
    }

    test('@webkit completa habitación y entrada conservando las noches, cruzando mes y año', async ({ page, api }) => {
      await api.vaciar('1', '2')
      await abrirCorrida(page, '2027-01-28')
      await campo(page, 'Entrada').fill('2027-03-01')
      await campo(page, 'Salida').fill('2027-03-04')
      await campo(page, 'Nombre').fill('Tres Noches')
      await campo(page, 'Pax').fill('2')
      await campo(page, 'Notas').fill('Con cuna')
      await campo(page, 'Precio total de la estadía ($)').fill('5000')
      const donde = await caja(modal(page))
      await casillero(page, '1', 2)
      await expect.poll(() => estadia(page)).toEqual(['1', '2027-01-30', '2027-02-02'])
      await expect(pie(page)).toContainText(/Habitación 1 libre.*3 noches, del sáb 30\/1 al mar 2\/2/)
      await expect(page.locator('.toast')).toHaveText('Habitación 1, entrada sáb 30/1')
      for (const [que, valor] of [['Nombre', 'Tres Noches'], ['Pax', '2'], ['Notas', 'Con cuna'], ['Precio total de la estadía ($)', '5.000']] as const) await expect(campo(page, que)).toHaveValue(valor)
      // La ventana queda donde estaba, con lo que cambió a la vista.
      expect(await caja(modal(page))).toEqual(donde)
      await expect(habitacionAlta(page)).toBeInViewport({ ratio: 1 })

      // Ir a fin de año con la ventana abierta.
      await page.getByLabel('Desde').fill('2027-12-28')
      await page.getByLabel('Desde').press('Enter')
      await expect(page.getByRole('region', { name: /^Planilla del mar 28\/12/ })).toBeVisible()
      await cuerpo(page).evaluate((e) => e.scrollTo(0, e.scrollHeight))
      await casillero(page, '2', 3)
      await expect.poll(() => estadia(page)).toEqual(['2', '2027-12-31', '2028-01-03'])
      await expect(habitacionAlta(page)).toBeInViewport({ ratio: 1 })
    })

    test('@webkit minimizada se restaura completada; tres casilleros seguidos guardan una sola reserva', async ({ page, api }) => {
      await api.vaciar('3', '4', '5')
      const nombre = unico('Tres Clics')
      const desde = api.dia(LEJOS + 100)
      await abrirCorrida(page, desde)
      await campo(page, 'Nombre').fill(nombre)
      await campo(page, 'Precio total de la estadía ($)').fill('1000')
      await boton(page, 'Minimizar').click()
      await casillero(page, '3', 1)
      await expect(barra(page)).toHaveCount(0)
      await expect.poll(() => estadia(page)).toEqual(['3', sumarDias(desde, 1), sumarDias(desde, 2)])
      await casillero(page, '4', 3)
      await casillero(page, '5', 6)
      await expect.poll(() => estadia(page)).toEqual(['5', sumarDias(desde, 6), sumarDias(desde, 7)])
      await boton(page, 'Guardar reserva').click()
      await altaCerrada(page)
      const hechas = await reservasDe(api, nombre)
      expect(hechas.map((r) => [r.habitacion, r.entrada])).toEqual([['5', sumarDias(desde, 6)]])
    })

    test('@webkit con varias habitaciones completa la primera sin elegir, y si no, avisa sin cambiar nada', async ({ page, api }) => {
      await api.vaciar('6', '7', '8')
      const desde = api.dia(LEJOS + 120)
      await abrirCorrida(page, desde)
      await campo(page, 'Entrada').fill(api.dia(LEJOS + 130))
      const fechas = [api.dia(LEJOS + 130), api.dia(LEJOS + 131)]
      await elegir(habitacionAlta(page), hab('6'))
      await boton(page, 'Agregar otra habitación').click()
      await casillero(page, '7', 1)
      await expect(campo(page, 'Habitación 2')).toHaveText(/^7 · /)
      await expect.poll(() => estadia(page)).toEqual(['6', ...fechas])
      await expect(page.locator('.toast')).toHaveText('Habitación 7 agregada. Las fechas no cambiaron.')
      await casillero(page, '6', 2)
      await expect(page.locator('.toast')).toHaveText('La 6 ya está en esta reserva.')
      await casillero(page, '8', 2)
      await expect(page.locator('.toast')).toHaveText('Ya están elegidas todas las habitaciones: cambiala desde el formulario.')
      await expect.poll(() => estadia(page)).toEqual(['6', ...fechas])
      await expect(campo(page, 'Habitación 2')).toHaveText(/^7 · /)
    })

    test('@webkit designa y cuenta el Pax igual que eligiendo en el desplegable; si no está libre, lo dice', async ({ page, api, tipoUnico }) => {
      const [{ nombre: doble }, { nombre: chico }] = [await api.crearTipo(tipoUnico('Doble Std'), 2), await api.crearTipo(tipoUnico('Single'), 1)]
      await api.vaciar('10', '11', '13')
      await api.ponerTipo('10', doble)
      await api.ponerTipo('11', doble)
      const desde = api.dia(LEJOS + 140)
      await api.reservar({ habitacion: '13', nombre: 'La Ocupa', entrada: sumarDias(desde, 4), salida: sumarDias(desde, 6) })
      await abrirCorrida(page, desde)
      await casillero(page, '10', 1)
      await elegir(campo(page, 'Designar como'), new RegExp(`^${chico} · `))
      await expect(campo(page, 'Pax')).toHaveValue('1')
      await casillero(page, '11', 1)
      await expect(campo(page, 'Designar como')).toHaveText(new RegExp(`^${chico}`))
      await expect(campo(page, 'Pax')).toHaveValue('1')
      // Entra un día antes de la que está y dura una noche: libre. Con dos, choca.
      await campo(page, 'Salida').fill(sumarDias(desde, 3))
      await casillero(page, '13', 3)
      await expect(pie(page)).toContainText('La 13 ya está tomada')
    })

    test('mientras guarda no cambia; en edición vale la regla de una sola ventana; sin cambios en otra, abre un alta', async ({ page, api }) => {
      await api.vaciar('15', '16')
      const desde = api.dia(LEJOS + 160)
      const nombre = unico('En Edicion')
      await api.reservar({ habitacion: '15', nombre, entrada: sumarDias(desde, 1), salida: sumarDias(desde, 2) })
      let soltar = () => {}
      const espera = new Promise<void>((r) => (soltar = r))
      await page.route('**/api/reservas', async (ruta) => {
        if (ruta.request().method() !== 'POST') return ruta.fallback()
        await espera
        await ruta.fallback()
      })
      await abrirCorrida(page, desde)
      await casillero(page, '16', 4)
      await campo(page, 'Nombre').fill(unico('Guardando'))
      await campo(page, 'Precio total de la estadía ($)').fill('1000')
      await boton(page, 'Guardar reserva').click()
      await casillero(page, '16', 8)
      await expect(page.locator('.toast')).toHaveText('Esperá a que termine de guardar.')
      expect(await campo(page, 'Entrada').inputValue()).toBe(numerica(sumarDias(desde, 4)))
      soltar()
      await altaCerrada(page)

      // Un detalle sin cambios: el casillero abre un alta.
      await page.getByRole('button', { name: new RegExp(`^${nombre}`) }).click()
      await boton(page, 'Minimizar').click()
      await casillero(page, '16', 8)
      await expect(ventana(page)).toHaveAccessibleName('Nueva reserva')
      await boton(page, 'Cerrar').click()

      // Editando, no se completa: avisa y queda como estaba.
      await page.getByRole('button', { name: new RegExp(`^${nombre}`) }).click()
      await boton(page, 'Editar').click()
      await campo(page, 'Notas').fill('En curso')
      await boton(page, 'Minimizar').click()
      await casillero(page, '16', 8)
      await expect(page.locator('.toast')).toHaveText('Primero guardá o cerrá la ventana que está abierta.')
      await expect(ventana(page)).toHaveAccessibleName('Editar reserva')
      await expect(campo(page, 'Entrada')).toHaveValue(numerica(sumarDias(desde, 1)))
    })

    test('@webkit el final de un arrastre o de un desplazamiento no completa nada', async ({ page, api }) => {
      await api.vaciar('18')
      const desde = api.dia(LEJOS + 180)
      await abrirCorrida(page, desde)
      const pista = page.locator('[data-habitacion="18"] .pl-track')
      await pista.scrollIntoViewIfNeeded()
      const p = await caja(pista)
      await page.mouse.move(p.x + 20, p.y + 10)
      await page.mouse.down()
      await page.mouse.move(p.x + 200, p.y + 10, { steps: 5 })
      await page.mouse.up()
      await page.mouse.down()
      await page.getByRole('region', { name: /^Planilla del/ }).evaluate((m) => m.scrollBy(68, 0))
      await page.mouse.up()
      await expect(habitacionAlta(page)).toHaveText('Elegir habitación…')
      await expect(campo(page, 'Entrada')).toHaveValue(numerica(api.hoy))
    })
  })
})

test.describe('en el celular', () => {
  test.use({ viewport: { width: 390, height: 760 } })

  test('@webkit sólo se minimiza, y la barra ocupa el ancho', async ({ page, api }) => {
    await api.vaciar('19')
    await alta(page, api)
    await expect(ventana(page).getByRole('button', { name: 'Achicar' })).toBeHidden()
    await campo(page, 'Nombre').fill('Desde El Celular')
    // La cabecera no arrastra.
    await arrastrar(page, 200, 300)
    expect(await caja(modal(page))).toEqual({ x: 0, y: 0, width: 390, height: 760 })
    expect(await bloquea(page)).toBe(true)
    await boton(page, 'Minimizar').click()
    const b = await caja(barra(page))
    expect([b.x, b.width, 760 - b.y - b.height]).toEqual([12, 366, 12])
    await muestra(page, 'celular-minimizada')
    await restaurar(page).click()
    await expect(campo(page, 'Nombre')).toHaveValue('Desde El Celular')
    await muestra(page, 'celular-restaurada')
  })

  test('@webkit achicar el navegador con la ventana corrida la pone en pantalla completa, y agrandarlo la devuelve adentro', async ({ page, api }) => {
    await page.setViewportSize({ width: 1366, height: 640 })
    await alta(page, api)
    await boton(page, 'Achicar').click()
    await campo(page, 'Nombre').fill('Se Achica')
    await page.setViewportSize({ width: 390, height: 760 })
    await expect.poll(() => bloquea(page)).toBe(true)
    expect(await caja(modal(page))).toEqual({ x: 0, y: 0, width: 390, height: 760 })
    await expect(campo(page, 'Nombre')).toHaveValue('Se Achica')
    await page.setViewportSize({ width: 1024, height: 680 })
    await expect.poll(() => bloquea(page)).toBe(false)
    await alAlcance(page)
    await expect(campo(page, 'Nombre')).toHaveValue('Se Achica')
  })
})
