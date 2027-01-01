/** La planilla expandida a toda la ventana. */
import AxeBuilder from '@axe-core/playwright'
import { mkdirSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { sumarDias } from '../src/lib/fechas.ts'
import { describirRango } from '../src/lib/planilla.ts'
import { aviso, dialogo, expect, habitacionAlta, test, unico } from './apoyo.ts'

/* En orden: varias pruebas usan las mismas habitaciones, cada una con sus fechas. */
test.describe.configure({ mode: 'default' })

const MUESTRAS = process.env.MUESTRAS
if (MUESTRAS) mkdirSync(MUESTRAS, { recursive: true })
const muestra = async (p: Page, nombre: string) => { if (MUESTRAS) await p.screenshot({ path: `${MUESTRAS}/${nombre}.png` }) }

/* Con las barras de desplazamiento de verdad (Playwright las esconde): en Windows y Linux le sacan 15 px a la grilla. */
test.use({ viewport: { width: 1366, height: 768 }, launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })

const marco = (p: Page) => p.getByRole('region', { name: /^Planilla del/ })
const completa = (p: Page) => p.getByRole('button', { name: /^Pantalla completa/ })
const caja = async (l: Locator) => (await l.boundingBox())!
const esta = (p: Page, si: boolean) => expect(completa(p)).toHaveAttribute('aria-pressed', String(si))
const ventana = (p: Page) => dialogo(p).first()
const boton = (p: Page, nombre: string) => ventana(p).getByRole('button', { name: nombre, exact: true })
const campo = (p: Page, nombre: string) => ventana(p).getByLabel(nombre, { exact: true })
const pregunta = (p: Page) => p.getByRole('dialog', { name: '¿Descartar lo cargado?' })
const nueva = (p: Page) => p.getByRole('button', { name: '+ Nueva reserva', exact: true })

async function abrir(page: Page, desde: string, dias = 42) {
  await page.goto(`/#/planilla?desde=${desde}&hasta=${sumarDias(desde, dias - 1)}`)
  await expect(page.locator('.pl-row')).toHaveCount(45)
}
async function expandir(page: Page) {
  await completa(page).click()
  await esta(page, true)
}

/** El ancho de un día tal como se dibuja. */
const ancho = async (p: Page) => (await caja(p.locator('.pl-dias .c').first())).width
/** Primer día y primera habitación a la vista, contando fracciones. */
const mirando = async (p: Page) => {
  const w = await ancho(p)
  return marco(p).evaluate((m, w) => [m.scrollLeft / w, m.scrollTop / 32] as const, w)
}
const desplazar = (p: Page, dia: number, fila: number) => ancho(p).then((w) => marco(p).evaluate(async (m, [x, y]) => {
  m.scrollTo(x!, y!)
  // El aviso del desplazamiento sale con el cuadro siguiente: nadie cambia el tamaño antes de eso.
  await new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo)))
}, [dia * w, fila * 32]))
async function enElMismoLugar(p: Page, dia: number, fila: number, donde: string) {
  await expect.poll(async () => (await mirando(p))[0], donde).toBeCloseTo(dia, 1)
  expect((await mirando(p))[1], donde).toBeCloseTo(fila, 1)
}

/** Habitaciones y días que se ven enteros sin desplazar. */
const enteros = (p: Page) => marco(p).evaluate((m) => {
  const r = m.getBoundingClientRect()
  const [derecha, abajo] = [r.x + m.clientLeft + m.clientWidth, r.y + m.clientTop + m.clientHeight]
  const arriba = m.querySelector('.pl-head')!.getBoundingClientRect().bottom
  const lado = m.querySelector('.pl-head .pl-lab')!.getBoundingClientRect().right
  const caben = (s: string, f: (c: DOMRect) => boolean) => [...m.querySelectorAll(s)].filter((e) => f(e.getBoundingClientRect())).length
  return {
    habitaciones: caben('.pl-row', (c) => c.top >= arriba - 0.5 && c.bottom <= abajo + 0.5),
    dias: caben('.pl-dias .c', (c) => c.left >= lado - 0.5 && c.right <= derecha + 0.5),
  }
})
/** Lo que se usa de los renglones: cuántas líneas ocupa cada fila de controles. */
const lineas = (p: Page) => p.locator('.pl-bar').evaluateAll((l) => l.map((b) => {
  const hijos = [...b.querySelectorAll(':scope > :not(.pl-derecha), :scope > .pl-derecha > *')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 1)
  const centros = hijos.map((r) => r.y + r.height / 2).sort((a, c) => a - c)
  return centros.filter((c, i) => i === 0 || c - centros[i - 1]! > 12).length
}))

for (const [width, height] of [[1366, 768], [1920, 1080], [1024, 768]] as const) {
  test(`@webkit ${width}×${height}: el botón en la esquina, y expandida ocupa la ventana`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await abrir(page, '2029-01-05')
    const alaDerecha = async (donde: string) => {
      const [b, m] = [await caja(completa(page)), await caja(marco(page))]
      expect(b.x + b.width, donde).toBeCloseTo(m.x + m.width, 0)
      expect(b.y + b.height, donde).toBeLessThanOrEqual(m.y)
      expect(b.height, donde).toBe(32)
    }
    await alaDerecha('normal')
    await expect(completa(page)).toHaveCSS('font-weight', '600')
    await expect(completa(page)).toHaveAttribute('title', /toda la ventana/)
    await expect(completa(page)).toHaveText('Pantalla completa')
    const leyenda = page.locator('.legend')
    await expect(leyenda).toHaveCount(1)
    expect((await caja(leyenda)).y).toBeGreaterThan((await caja(marco(page))).y + (await caja(marco(page))).height)
    const antes = await enteros(page)
    await muestra(page, `normal-${width}`)

    await expandir(page)
    await expect(completa(page)).toHaveText('Pantalla completa: SalirEsc')
    await expect(completa(page)).toHaveAttribute('title', /vista normal/)
    await alaDerecha('completa')
    for (const oculto of ['.sb', '.vh', '.pl-pie', '.feriados']) await expect(page.locator(oculto), oculto).toBeHidden()
    await expect(page.getByRole('heading', { level: 1, name: 'Planilla' })).toBeVisible()
    await expect(leyenda).toHaveCount(1)
    expect((await caja(leyenda)).y).toBeLessThan((await caja(marco(page))).y)
    await expect(nueva(page)).toBeVisible()
    // Toda la ventana, sin que la página se desplace ni quede la franja de la barra.
    const [m, util] = [await caja(marco(page)), await page.evaluate(() => [document.documentElement.clientWidth, innerWidth, document.documentElement.scrollHeight, innerHeight])]
    expect(util[0]).toBe(width)
    expect(util[2]).toBe(height)
    expect(m.x).toBeGreaterThanOrEqual(12)
    expect(m.x).toBeLessThanOrEqual(16)
    expect(width - m.x - m.width).toBe(m.x)
    expect(height - m.y - m.height).toBeGreaterThanOrEqual(12)
    expect(height - m.y - m.height).toBeLessThanOrEqual(16)
    const v = await enteros(page)
    console.log(`MEDIDA ${width}×${height}: normal ${antes.habitaciones} hab × ${antes.dias} días; completa ${v.habitaciones} hab × ${v.dias} días de ${await ancho(page)} px; renglones ${(await lineas(page)).join('+')}`)
    expect(v.habitaciones).toBeGreaterThan(antes.habitaciones)
    if (width === 1366) {
      expect(v.habitaciones).toBeGreaterThanOrEqual(18)
      expect(await lineas(page)).toEqual([1, 1])
      expect(await ancho(page)).toBe(34)
    }
    if (width === 1920) {
      expect(v.dias).toBe(42)
      expect(await marco(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      // Llena el ancho: lo que sobra no alcanza para un píxel más por día.
      expect(await marco(page).evaluate((e) => e.clientWidth - e.querySelector('.pl')!.getBoundingClientRect().width)).toBeLessThan(42)
    }
    await muestra(page, `completa-${width}`)
    await page.emulateMedia({ colorScheme: 'dark' })
    await muestra(page, `completa-oscuro-${width}`)
  })
}

test('@webkit «Salir» y Esc vuelven; el foco queda en el botón y se maneja con el teclado', async ({ page, browserName }) => {
  await abrir(page, '2029-01-05')
  await completa(page).focus()
  for (const tecla of ['Enter', 'Space']) {
    await page.keyboard.press(tecla)
    await esta(page, true)
    await expect(completa(page)).toBeFocused()
    await page.keyboard.press(tecla)
    await esta(page, false)
    await expect(completa(page)).toBeFocused()
  }
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await esta(page, false)
  await expect(completa(page)).toBeFocused()
  await expandir(page)
  await completa(page).click()
  await esta(page, false)
  await expect(page.locator('.vh')).toBeVisible()
  // Con Tab no se llega a nada de lo que está oculto.
  await expandir(page)
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press(tab)
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest('.sb, .vh')))).toBe(false)
  }
})

test('@webkit cambiar las fechas no saca del modo; recargar, el atrás a otro módulo y volver abren en normal', async ({ page }) => {
  await page.goto('/#/reservas')
  await abrir(page, '2029-01-05')
  await expandir(page)
  await page.getByRole('button', { name: 'Avanzar 7 días' }).click()
  await expect(page.getByRole('region', { name: `Planilla del ${describirRango({ desde: '2029-01-12', hasta: '2029-02-22' })}`, exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Mes que viene' }).click()
  await esta(page, true)
  await page.goBack()
  await esta(page, true)
  await page.reload()
  await esta(page, false)

  await expandir(page)
  await page.evaluate(() => { location.hash = '#/reservas' })
  await expect(page.getByRole('heading', { level: 1, name: 'Reservas' })).toBeVisible()
  await expect(page.locator('.sb')).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('overflow', 'visible')
  await page.goBack()
  await esta(page, false)
  await expandir(page)
  await page.goForward()
  await expect(page.getByRole('heading', { level: 1, name: 'Reservas' })).toBeVisible()
  await expect(page.locator('.sb')).toBeVisible()
  await page.goBack()
  await esta(page, false)
})

test('@webkit la posición se conserva al expandir, al salir y al cambiar el tamaño', async ({ page }) => {
  await abrir(page, '2029-01-05', 90)
  await desplazar(page, 20, 9)
  await enElMismoLugar(page, 20, 9, 'normal')
  await expandir(page)
  await enElMismoLugar(page, 20, 9, 'expandida')
  await page.keyboard.press('Escape')
  await enElMismoLugar(page, 20, 9, 'de vuelta')

  // Con los días estirados.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await abrir(page, '2029-01-05', 50)
  await desplazar(page, 5, 4.5)
  await expandir(page)
  await enElMismoLugar(page, 0, 4.5, 'entra todo: el borde manda')
  expect(await ancho(page)).toBeGreaterThan(34)
  await completa(page).click()
  await enElMismoLugar(page, 5, 4.5, 'al salir vuelve a lo que se miraba')

  await expandir(page)
  await page.setViewportSize({ width: 1100, height: 700 })
  await expect.poll(() => ancho(page)).toBe(34)
  await enElMismoLugar(page, 5, 4.5, 'achicada')
  await desplazar(page, 7, 12)
  await enElMismoLugar(page, 7, 12, 'desplazada a mano')
  await page.setViewportSize({ width: 1400, height: 800 })
  await enElMismoLugar(page, 7, 12, 'agrandada')
  await page.setViewportSize({ width: 900, height: 600 })
  await enElMismoLugar(page, 7, 12, 'más chica')
  await completa(page).click()
  await enElMismoLugar(page, 7, 12, 'normal otra vez')
  // Un rango nuevo, expandida, empieza por el principio.
  await expandir(page)
  await page.getByRole('button', { name: 'Avanzar 7 días' }).click()
  await expect.poll(() => marco(page).evaluate((m) => m.scrollLeft)).toBe(0)
  await completa(page).click()
  await expect.poll(() => marco(page).evaluate((m) => m.scrollLeft)).toBe(0)
})

test('@webkit al agrandar o achicar la ventana los días se reacomodan', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await abrir(page, '2029-01-05', 30)
  await expandir(page)
  const esperado = () => marco(page).evaluate((m) => Math.max(34, Math.min(64, Math.floor((m.clientWidth - 58) / 30))))
  for (const [width, height] of [[1920, 1080], [1500, 900], [1100, 700], [2560, 1310], [1600, 2000]] as const) {
    await page.setViewportSize({ width, height })
    await expect.poll(async () => (await ancho(page)) - (await esperado()), `${width}×${height}`).toBe(0)
    if (width > 1100) expect(await marco(page).evaluate((m) => m.scrollWidth - m.clientWidth), `${width}`).toBe(0)
  }
  await completa(page).click()
  await expect.poll(() => ancho(page)).toBe(34)
})

test('@webkit con días estirados, un casillero abre el alta de ese día y esa habitación', async ({ page, api }) => {
  await api.vaciar('36', '1', '2')
  for (const [habitacion, entrada, salida] of [['1', '2029-03-02', '2029-03-09'], ['2', '2029-03-09', '2029-03-12']] as const) await api.reservar({ habitacion, nombre: unico('Barra Estirada'), entrada, salida })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await abrir(page, '2029-03-01', 30)
  await expandir(page)
  const [b, p] = [await caja(page.locator('[data-habitacion="1"] .bar')), await caja(page.locator('[data-habitacion="1"] .pl-track'))]
  expect(b.x - p.x).toBeCloseTo(1.5 * (await ancho(page)) + 1, 0)
  expect(b.width).toBeCloseTo(7 * (await ancho(page)) - 3, 0)
  await muestra(page, 'completa-estirada-1920')
  await api.vaciar('1', '2')
  const w = await ancho(page)
  expect(w).toBeGreaterThan(50)
  const pista = page.locator('[data-habitacion="36"] .pl-track')
  for (const n of [0, 14, 29]) {
    // Los dos bordes del casillero.
    for (const x of [n * w + 3, (n + 1) * w - 3]) {
      await pista.click({ position: { x, y: 16 } })
      await expect(campo(page, 'Entrada')).toHaveValue(sumarDias('2029-03-01', n))
      await expect(habitacionAlta(page)).toHaveText(/^36 · /)
      await page.keyboard.press('Escape')
      await expect(dialogo(page)).toHaveCount(0)
      await esta(page, true)
    }
  }
})

test('@webkit con una ventana centrada, Esc es para ella: cierra, o pregunta, y la planilla sigue expandida', async ({ page, api }) => {
  await api.vaciar('36')
  await abrir(page, '2029-04-01')
  await expandir(page)
  // Con el teclado: Safari no le da el foco a un botón que se toca, y no habría a dónde devolverlo.
  await nueva(page).focus()
  await page.keyboard.press('Enter')
  await expect(ventana(page)).toHaveAccessibleName('Nueva reserva')
  await page.keyboard.press('Escape')
  await expect(dialogo(page)).toHaveCount(0)
  await esta(page, true)
  await expect(nueva(page)).toBeFocused()

  await nueva(page).click()
  await campo(page, 'Nombre').fill('A Medio Cargar')
  await page.keyboard.press('Escape')
  await expect(pregunta(page)).toBeVisible()
  await esta(page, true)
  await page.keyboard.press('Escape')
  await expect(pregunta(page)).toHaveCount(0)
  await expect(campo(page, 'Nombre')).toHaveValue('A Medio Cargar')
  await esta(page, true)
  await boton(page, 'Cancelar').click()
  await pregunta(page).getByRole('button', { name: 'Descartar' }).click()

  // Mantenerla apretada no hace una segunda cosa.
  await nueva(page).click()
  await page.keyboard.down('Escape')
  await expect(dialogo(page)).toHaveCount(0)
  for (let i = 0; i < 3; i++) await page.keyboard.down('Escape')
  await page.keyboard.up('Escape')
  await esta(page, true)
  await page.keyboard.press('Escape')
  await esta(page, false)
})

test('@webkit Esc apretado sin soltar hace una sola cosa, también con algo cargado o una lista abierta', async ({ page }) => {
  await abrir(page, '2029-04-01')
  await expandir(page)
  const mantener = async () => { for (let i = 0; i < 5; i++) await page.keyboard.down('Escape'); await page.keyboard.up('Escape') }
  for (const libre of [false, true]) {
    await nueva(page).click()
    if (libre) await boton(page, 'Achicar').click()
    await habitacionAlta(page).click()
    await expect(page.getByRole('listbox')).toBeVisible()
    await mantener()
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(boton(page, 'Cerrar')).toBeVisible()
    await campo(page, 'Nombre').fill('Tecla Trabada')
    await mantener()
    await expect(pregunta(page)).toBeVisible()
    await esta(page, true)
    await pregunta(page).getByRole('button', { name: 'Descartar' }).click()
    await expect(dialogo(page)).toHaveCount(0)
  }
})

test('@webkit al salir el foco no se pierde, aunque estuviera en un botón que ya no está', async ({ page }) => {
  await abrir(page, '2029-04-01')
  await expandir(page)
  await nueva(page).focus()
  await page.keyboard.press('Escape')
  await esta(page, false)
  await expect(completa(page)).toBeFocused()
  // La ventana que se abrió desde ahí, cerrada cuando el botón ya no existe.
  await expandir(page)
  await nueva(page).focus()
  await page.keyboard.press('Enter')
  await boton(page, 'Minimizar').click()
  await page.keyboard.press('Escape')
  await esta(page, false)
  await page.locator('.mdl-min').getByRole('button', { name: 'Cerrar' }).focus()
  await page.keyboard.press('Enter')
  await expect(dialogo(page)).toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
})

test('tras un rango que no se pudo cargar, volver al anterior deja la grilla donde estaba', async ({ page, permitidos }) => {
  permitidos.push(/ERR_|Failed to (load|fetch)/)
  await abrir(page, '2029-04-01', 90)
  await expandir(page)
  await desplazar(page, 20, 10)
  await enElMismoLugar(page, 20, 10, 'antes')
  await page.route(/api\/planilla\?.*2029-04-08/, (r) => r.abort('connectionreset'))
  await page.getByRole('button', { name: 'Avanzar 7 días' }).click()
  await expect(marco(page)).toHaveCount(0, { timeout: 20_000 })
  await page.getByRole('button', { name: 'Retroceder 7 días' }).click()
  await enElMismoLugar(page, 20, 10, 'al volver')
  await page.setViewportSize({ width: 1300, height: 700 })
  await enElMismoLugar(page, 20, 10, 'al cambiar el tamaño')
})

test('@webkit con la lista o el calendario abiertos, Esc cierra sólo eso', async ({ page, browserName }) => {
  await abrir(page, '2029-04-01')
  await expandir(page)
  for (const libre of [false, true]) {
    await nueva(page).click()
    if (libre) await boton(page, 'Achicar').click()
    await habitacionAlta(page).click()
    await expect(page.getByRole('listbox')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(ventana(page)).toBeVisible()
    await esta(page, true)
    await boton(page, 'Cerrar').click()
  }
  // El calendario de la planilla, abierto con el teclado y con su botón.
  const desde = page.getByLabel('Desde', { exact: true })
  const abierto = () => desde.evaluate((e) => { try { return e.matches(':open') } catch { return null } })
  if (browserName !== 'chromium') return
  await desde.click({ position: { x: (await caja(desde)).width - 20, y: 16 } })
  const habia = await abierto()
  console.log(`MEDIDA calendario abierto: ${habia}`)
  await page.keyboard.press('Escape')
  await esta(page, true)
  expect(await abierto()).not.toBe(true)
})

test('@webkit con una ventana libre: queda por encima, Esc la cierra y la planilla sigue expandida', async ({ page, api }) => {
  await api.vaciar('37')
  await abrir(page, '2029-05-01')
  await expandir(page)
  await nueva(page).click()
  await boton(page, 'Achicar').click()
  const m = await caja(ventana(page).locator('.mdl-caja'))
  expect(await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x!, y!)?.closest('.mdl-caja')), [m.x + 40, m.y + 120])).toBe(true)
  await muestra(page, 'completa-libre-1366')
  // Con el foco adentro.
  await campo(page, 'Entrada').focus()
  await page.keyboard.press('Escape')
  await expect(dialogo(page)).toHaveCount(0)
  await esta(page, true)

  // Con el foco en la página, también es para la ventana. Ya se abre achicada: la recuerda.
  await nueva(page).click()
  await completa(page).focus()
  await page.keyboard.press('Escape')
  await expect(dialogo(page)).toHaveCount(0)
  await esta(page, true)

  await nueva(page).click()
  await campo(page, 'Nombre').fill('Sin Guardar')
  await page.locator('[data-habitacion="37"] .pl-track').click({ position: { x: 3 * 34 + 17, y: 10 } })
  await completa(page).focus()
  await page.keyboard.down('Escape')
  await expect(pregunta(page)).toBeVisible()
  await page.keyboard.up('Escape')
  await esta(page, true)
  await page.keyboard.press('Escape')
  await expect(pregunta(page)).toHaveCount(0)
  await expect(campo(page, 'Nombre')).toHaveValue('Sin Guardar')
  await esta(page, true)
})

test('@webkit con una minimizada, Esc sale sin tocarla, y no tapa la última habitación', async ({ page }) => {
  await abrir(page, '2029-05-01')
  await expandir(page)
  await nueva(page).click()
  await campo(page, 'Nombre').fill('En La Barra')
  await boton(page, 'Minimizar').click()
  const restaurar = page.getByRole('button', { name: /^Restaurar/ })
  await expect(restaurar).toBeFocused()
  await marco(page).evaluate((m) => m.scrollTo(0, m.scrollHeight))
  const tapa = async () => (await caja(page.locator('.pl-row').last())).y + 32 - (await caja(page.locator('.mdl-min'))).y
  await expect.poll(async () => { await marco(page).evaluate((m) => m.scrollTo(0, m.scrollHeight)); return tapa() }).toBeLessThanOrEqual(0)
  await muestra(page, 'completa-minimizada-1366')

  // Con el foco en la barra, y mantenida: sale y la ventana queda igual.
  await restaurar.focus()
  await page.keyboard.down('Escape')
  await esta(page, false)
  await page.keyboard.down('Escape')
  await page.keyboard.down('Escape')
  await page.keyboard.up('Escape')
  await expect(restaurar).toBeVisible()
  await expect(pregunta(page)).toHaveCount(0)
  // Y con el foco en la página.
  await expandir(page)
  await page.keyboard.press('Escape')
  await esta(page, false)
  await restaurar.click()
  await expect(campo(page, 'Nombre')).toHaveValue('En La Barra')
  await boton(page, 'Cancelar').click()
  await pregunta(page).getByRole('button', { name: 'Descartar' }).click()

  // Cerrando desde la barra sin nada cargado no queda ventana, y Esc vuelve a salir.
  await expandir(page)
  await nueva(page).click()
  await boton(page, 'Minimizar').click()
  await boton(page, 'Cerrar').click()
  await page.keyboard.press('Escape')
  await esta(page, false)
})

test('@webkit una barra abre la reserva y los avisos se ven por encima', async ({ page, api }) => {
  await api.vaciar('39')
  const nombre = unico('Expandida')
  await api.reservar({ habitacion: '39', nombre, entrada: '2029-06-03', salida: '2029-06-06' })
  await abrir(page, '2029-06-01')
  await expandir(page)
  await page.getByRole('button', { name: new RegExp(`^${nombre}`) }).click()
  await expect(dialogo(page).getByText(nombre).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialogo(page)).toHaveCount(0)
  await esta(page, true)
  await page.getByLabel('Desde', { exact: true }).fill('2029-09-01')
  await aviso(page, 'Moví la otra fecha para mantener el rango en orden')
  const t = await caja(page.locator('.toast'))
  expect(await page.evaluate(([x, y]) => getComputedStyle(document.querySelector('.toast')!).zIndex === '50' && x! > 0 && y! > 0, [t.x, t.y])).toBe(true)
})

test('@webkit impresa sale igual desde las dos vistas, y al volver sigue donde estaba', async ({ page, browserName, permitidos }) => {
  // Para sacar la foto, Playwright mete en WebKit una hoja de estilos que la CSP rechaza.
  if (browserName === 'webkit') permitidos.push(/Refused to apply a stylesheet/)
  await abrir(page, '2029-01-05', 60)
  const impresa = async () => {
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.pl-hoja')).toHaveCount(2)
    const foto = await page.screenshot({ fullPage: true, caret: 'initial' })
    await page.emulateMedia({ media: null })
    await expect(page.locator('.pl-hoja')).toHaveCount(0)
    return foto
  }
  const normal = await impresa()
  await expandir(page)
  await desplazar(page, 10, 6)
  await expect(completa(page)).toBeVisible()
  expect((await impresa()).equals(normal)).toBe(true)
  await esta(page, true)
  await enElMismoLugar(page, 10, 6, 'después de imprimir')
})

test('accesibilidad expandida y normal, en los dos temas', async ({ page }) => {
  await abrir(page, '2029-01-05')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    for (const vista of ['normal', 'completa']) {
      if (vista === 'completa') await expandir(page)
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), `${vista} ${colorScheme}`).toEqual([])
    }
    await completa(page).click()
  }
})
