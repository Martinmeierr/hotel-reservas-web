import AxeBuilder from '@axe-core/playwright'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { numerica, diaSemana, sumarDias, sumarMeses } from '../src/lib/fechas.ts'
import { describirRango, hojasDeImpresion } from '../src/lib/planilla.ts'
import { aviso, dialogo, expect, habitacionAlta, test, unico } from './apoyo.ts'

/* En orden: varias pruebas usan la 19. */
test.describe.configure({ mode: 'default' })

const MUESTRAS = process.env.MUESTRAS
if (MUESTRAS) mkdirSync(MUESTRAS, { recursive: true })

const marco = (p: Page) => p.getByRole('region', { name: /^Planilla del/ })
const desde = (p: Page) => p.getByLabel('Desde', { exact: true })
const hasta = (p: Page) => p.getByLabel('Hasta', { exact: true })
const abrir = async (p: Page, d?: string, h?: string) => {
  await p.goto(d ? `/#/planilla?desde=${d}&hasta=${h}` : '/#/planilla')
  await expect(p.locator('.pl-row')).toHaveCount(45)
}
/** Lo que muestran los campos y lo que se dibujó. */
async function seVe(p: Page, d: string, h: string) {
  await expect(desde(p)).toHaveValue(numerica(d))
  await expect(hasta(p)).toHaveValue(numerica(h))
  await expect(p.getByRole('region', { name: `Planilla del ${describirRango({ desde: d, hasta: h })}`, exact: true })).toBeVisible()
}
const caja = async (l: ReturnType<Page['locator']>) => (await l.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
/** El próximo 31 de enero. */
const finDeEnero = (hoy: string) => {
  const d = `${hoy.slice(0, 4)}-01-31`
  return d > hoy ? d : `${Number(hoy.slice(0, 4)) + 1}-01-31`
}

test('una estadía del 31/1 al 7/2 es una sola barra que cruza la línea del mes', async ({ page, api }) => {
  await api.vaciar('19')
  const entrada = finDeEnero(api.hoy)
  const nombre = unico('Cruza Meses')
  await api.reservar({ habitacion: '19', nombre, entrada, salida: sumarDias(entrada, 7) })
  await abrir(page, sumarDias(entrada, -7), sumarDias(entrada, 21))
  const barra = page.getByRole('button', { name: new RegExp(`^${nombre}`) })
  await expect(barra).toHaveCount(1)
  await expect(barra).not.toHaveClass(/\bc[lr]\b/)
  await barra.scrollIntoViewIfNeeded()
  const pista = await caja(page.locator('[data-habitacion="19"] .pl-track'))
  const b = await caja(barra)
  expect(b.x - pista.x).toBeCloseTo(7.5 * 34 + 1, 0)
  expect(b.width).toBeCloseTo(7 * 34 - 3, 0)
  expect(b.height).toBe(22)
  // La línea del cambio de mes va de punta a punta y pasa por debajo de la barra.
  const linea = page.locator('.pl-cols .mb')
  await expect(linea).toHaveCount(1)
  const l = await caja(linea)
  expect(l.x - pista.x).toBeCloseTo(8 * 34 - 1, 0)
  expect(l.width).toBe(2)
  expect(l.height).toBeCloseTo((await caja(page.locator('.pl'))).height, 0)
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.className, [l.x + 1, b.y + 11])).toContain('bar')
  await expect(page.locator('.pl-meses')).toHaveText(new RegExp(`Enero ${entrada.slice(0, 4)}\\s*Febrero ${entrada.slice(0, 4)}`))
})

test('un recambio se toca; tocar una barra abre la reserva y un vacío abre el alta con el día correcto', async ({ page, api }) => {
  await api.vaciar('19')
  const mes = sumarMeses(api.hoy.slice(0, 7), 2)
  const [a, b] = [unico('Primera'), unico('Segunda')]
  await api.reservar({ habitacion: '19', nombre: a, entrada: `${mes}-05`, salida: `${mes}-08` })
  await api.reservar({ habitacion: '19', nombre: b, entrada: `${mes}-08`, salida: `${mes}-10` })
  await page.goto(`/#/planilla?mes=${mes}`)
  const barra = (n: string) => page.getByRole('button', { name: new RegExp(`^${n}`) })
  await expect(barra(a)).toBeVisible()
  const [uno, dos] = [await caja(barra(a)), await caja(barra(b))]
  expect(dos.x - (uno.x + uno.width)).toBeCloseTo(3, 0)
  await barra(a).click()
  await expect(dialogo(page).getByText(a)).toBeVisible()
  await page.keyboard.press('Escape')

  // De año a año y con un 29 de febrero: 2028 es bisiesto.
  for (const [d, n, dia] of [[`${mes}-01`, 14, `${mes}-15`], ['2027-12-20', 11, '2027-12-31'], ['2027-12-20', 12, '2028-01-01'], ['2028-02-20', 9, '2028-02-29'], ['2028-02-20', 10, '2028-03-01']] as const) {
    await abrir(page, d, sumarDias(d, 27))
    await seVe(page, d, sumarDias(d, 27))
    const pista = page.locator('[data-habitacion="19"] .pl-track')
    await pista.click({ position: { x: n * 34 + 17, y: 30 } })
    await expect(dialogo(page).getByLabel('Entrada', { exact: true })).toHaveValue(numerica(dia))
    await expect(dialogo(page).getByLabel('Salida', { exact: true })).toHaveValue(numerica(sumarDias(dia, 1)))
    await expect(habitacionAlta(page)).toHaveText(/^19 · /)
    await page.keyboard.press('Escape')
  }
})

test('al entrar se ve desde una semana atrás, con hoy a la vista; también al volver de otro lado', async ({ page, api }) => {
  await abrir(page)
  await seVe(page, api.dia(-7), api.dia(34))
  await expect.poll(() => marco(page).evaluate((e) => e.scrollLeft)).toBe(0)
  await expect(page.locator('.pl-dias .hoy')).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: 'Mes que viene' }).click()
  await page.getByRole('link', { name: 'Tablero' }).click()
  await page.getByRole('link', { name: 'Planilla' }).click()
  await seVe(page, api.dia(-7), api.dia(34))
  // En el celular no entran los siete: arranca cerca de hoy, y lo de antes queda a la izquierda.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await seVe(page, api.dia(-7), api.dia(34))
  await expect(page.locator('.pl-dias .hoy')).toBeInViewport({ ratio: 1 })
})

test('rango inicial, botones de 7 días y atajos; sobrevive a recargar', async ({ page, api }) => {
  await abrir(page)
  await seVe(page, api.dia(-7), api.dia(34))
  await expect(page.locator('.rinfo')).toHaveText(`42 días · ${describirRango({ desde: api.dia(-7), hasta: api.dia(34) })}`)
  await expect(page.locator('.pl-dias .hoy')).toHaveText(new RegExp(`^${Number(api.hoy.slice(8))}\\D`))
  await page.getByRole('button', { name: 'Avanzar 7 días' }).click()
  await seVe(page, api.dia(0), api.dia(41))
  await expect(page.locator('.pl-dias .hoy')).toHaveCount(1)
  await page.reload()
  await seVe(page, api.dia(0), api.dia(41))
  await page.getByRole('button', { name: 'Retroceder 7 días' }).click()
  await page.getByRole('button', { name: 'Retroceder 7 días' }).click()
  await seVe(page, api.dia(-14), api.dia(27))
  const mes = api.hoy.slice(0, 7)
  const fin = (m: string) => sumarDias(`${sumarMeses(m, 1)}-01`, -1)
  for (const [atajo, d, h] of [['Este mes', `${mes}-01`, fin(mes)], ['Mes que viene', `${sumarMeses(mes, 1)}-01`, fin(sumarMeses(mes, 1))], ['Dos meses', `${mes}-01`, fin(sumarMeses(mes, 1))], ['Desde hoy, 6 semanas', api.dia(-7), api.dia(34)]] as const) {
    await page.getByRole('button', { name: atajo }).click()
    await seVe(page, d, h)
  }
  await page.goBack()
  await seVe(page, `${mes}-01`, fin(sumarMeses(mes, 1)))
  // Un rango que no se entiende abre el de siempre, y en los bordes del período no hay a dónde correrse.
  await page.goto('/#/planilla?desde=2027-02-30&hasta=9')
  await seVe(page, api.dia(-7), api.dia(34))
  await abrir(page, '2099-12-10', '2099-12-31')
  await expect(page.getByRole('button', { name: 'Avanzar 7 días' })).toBeDisabled()
})

test('elegir una fecha se aplica sola; cruzadas o demasiado largas, se ajusta la otra', async ({ page }) => {
  await abrir(page, '2027-03-01', '2027-03-20')
  // fill() cambia el campo sin teclado, como el calendario del navegador.
  await hasta(page).fill('2027-03-31')
  await seVe(page, '2027-03-01', '2027-03-31')
  await desde(page).fill('2027-05-01')
  await aviso(page, 'Moví la otra fecha para mantener el rango en orden')
  await seVe(page, '2027-05-01', '2027-05-31')
  await hasta(page).fill('2027-04-10')
  await seVe(page, '2027-03-11', '2027-04-10')
  await hasta(page).fill('2027-12-31')
  await aviso(page, 'Se ven hasta 120 días: ajusté la otra fecha')
  await seVe(page, '2027-09-03', '2027-12-31')
  await desde(page).fill('2027-01-01')
  await seVe(page, '2027-01-01', '2027-04-30')
  await desde(page).fill('')
  await desde(page).blur()
  await seVe(page, '2027-01-01', '2027-04-30')
})

test.describe('con el navegador en inglés', () => {
test.use({ locale: 'en-US' })
test('@webkit escribir la fecha a mano, el día primero: lo que está a medio tipear no mueve nada', async ({ page }) => {
  /** Se escribe encima: al entrar queda todo elegido. */
  const teclas = (f: string) => [...numerica(f)]

  await abrir(page, '2027-03-01', '2027-03-31')
  await seVe(page, '2027-03-01', '2027-03-31')
  const pedidos: string[] = []
  page.on('request', (r) => r.url().includes('/api/planilla') && r.method() === 'GET' && pedidos.push(r.url()))
  const intermedios = new Set<string>()
  /** Tecla por tecla, como una persona. Devuelve lo que fue diciendo el campo. */
  async function escribir(campo: ReturnType<typeof desde>, f: string) {
    const direccion = page.url()
    const otra = campo === d ? h : d
    const otraAntes = await otra.inputValue()
    await campo.focus()
    for (const t of teclas(f)) {
      await page.keyboard.press(t)
      intermedios.add(await campo.inputValue())
      expect(page.url()).toBe(direccion)
      await expect(otra).toHaveValue(otraAntes)
    }
    await expect(campo).toHaveValue(numerica(f))
  }
  const [d, h] = [desde(page), hasta(page)]
  await escribir(d, '2027-03-15')
  await page.waitForTimeout(300)
  expect(pedidos).toEqual([])
  expect(intermedios).toContain('15/03/202')
  await page.keyboard.press('Enter')
  await seVe(page, '2027-03-15', '2027-03-31')
  expect(pedidos).toHaveLength(1)
  await escribir(h, '2027-04-12')
  await h.blur()
  await seVe(page, '2027-03-15', '2027-04-12')
  expect(pedidos).toHaveLength(2)

  // Escrita y sin salir del campo, tocar un botón parte de lo recién escrito.
  await escribir(d, '2027-03-20')
  await page.getByRole('button', { name: 'Avanzar 7 días' }).click()
  await seVe(page, '2027-03-27', '2027-04-19')

  // Vaciarlo no rompe nada, y al salir vuelve la vigente.
  const antes = page.url()
  await d.focus()
  await page.keyboard.press('Backspace')
  await expect(d).toHaveValue('')
  expect(page.url()).toBe(antes)
  await d.blur()
  await seVe(page, '2027-03-27', '2027-04-19')
  // Y después de deshacer, no reaparece un borrador viejo.
  await page.goBack()
  await seVe(page, '2027-03-20', '2027-04-12')
})
})

test('el desplazamiento: hoy a la vista al abrir, al principio al cambiar, y quieto con un refresco o un diálogo', async ({ page, api }) => {
  await api.vaciar('19')
  await page.setViewportSize({ width: 1000, height: 700 })
  await abrir(page, api.dia(-60), api.dia(40))
  const x = () => marco(page).evaluate((e) => e.scrollLeft)
  expect(await x()).toBe(58 * 34)
  const [m, hoy] = [await caja(marco(page)), await caja(page.locator('.pl-dias .hoy'))]
  expect(hoy.x).toBeGreaterThan(m.x + 58)
  expect(hoy.x + 34).toBeLessThan(m.x + m.width)

  await page.getByRole('button', { name: 'Avanzar 7 días' }).click()
  await seVe(page, api.dia(-53), api.dia(47))
  await expect.poll(x).toBe(0)
  await marco(page).evaluate((e) => e.scrollTo(700, 300))
  // Un cambio hecho desde un diálogo refresca los datos.
  const nombre = unico('Refresco')
  await api.reservar({ habitacion: '19', nombre, entrada: api.dia(1), salida: api.dia(3) })
  const respuesta = page.waitForResponse((r) => r.url().includes('/api/planilla'))
  await page.locator('[data-habitacion="19"] .pl-track').click({ position: { x: 25 * 34, y: 30 } })
  await page.keyboard.press('Escape')
  await expect(dialogo(page)).toHaveCount(0)
  await page.waitForTimeout(5100)
  // Volver a la pestaña trae los datos de nuevo.
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange', { bubbles: true })) })
  await respuesta
  await expect(page.getByRole('button', { name: new RegExp(`^${nombre}`) })).toHaveCount(1)
  expect(await x()).toBe(700)
  // El atajo del rango que ya se ve lleva al principio.
  await page.getByRole('button', { name: 'Desde hoy' }).click()
  await seVe(page, api.dia(-7), api.dia(34))
  await marco(page).evaluate((e) => e.scrollTo(300, 0))
  await page.getByRole('button', { name: 'Desde hoy' }).click()
  await expect.poll(x).toBe(0)
})

test('mientras llega el rango nuevo, la grilla vieja sigue con sus fechas', async ({ page, api }) => {
  await api.vaciar('19')
  const nombre = unico('Quieta')
  await api.reservar({ habitacion: '19', nombre, entrada: api.dia(2), salida: api.dia(4) })
  await abrir(page, api.dia(0), api.dia(30))
  await seVe(page, api.dia(0), api.dia(30))
  const barra = page.getByRole('button', { name: new RegExp(`^${nombre}`) })
  const x = async () => (await caja(barra)).x - (await caja(page.locator('[data-habitacion="19"] .pl-track'))).x
  const antes = await x()
  let soltar = () => {}
  const espera = new Promise<void>((r) => { soltar = r })
  await page.route(/\/api\/planilla/, async (r) => { await espera; await r.continue() })
  await page.getByRole('button', { name: 'Retroceder 7 días' }).click()
  await expect(desde(page)).toHaveValue(numerica(api.dia(-7)))
  await expect(page.locator('.pl-wrap.viejo')).toBeVisible()
  expect(await x()).toBe(antes)
  await expect(page.getByRole('region', { name: `Planilla del ${describirRango({ desde: api.dia(0), hasta: api.dia(30) })}`, exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Imprimir el rango' })).toBeDisabled()
  soltar()
  await seVe(page, api.dia(-7), api.dia(23))
  expect(await x()).toBeCloseTo(antes + 7 * 34, 0)
})

test('habitaciones, meses y días quedan fijos al desplazarse, y el nombre del mes acompaña', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 })
  await abrir(page, '2027-01-20', '2027-03-20')
  await marco(page).evaluate((e) => e.scrollTo(700, 400))
  const m = await caja(marco(page))
  const esquina = await caja(page.locator('.pl-head .pl-lab'))
  const etiqueta = await caja(page.locator('[data-habitacion="28"] .pl-lab'))
  const febrero = await caja(page.getByText('Febrero 2027', { exact: true }))
  expect(Math.abs(esquina.x - m.x)).toBeLessThan(4)
  expect(Math.abs(esquina.y - m.y)).toBeLessThan(4)
  expect(Math.abs(etiqueta.x - m.x)).toBeLessThan(4)
  expect(febrero.x - (m.x + 58)).toBeLessThan(14)
  expect(febrero.x - (m.x + 58)).toBeGreaterThan(4)
})

test('los feriados se ven en la grilla y abajo dice cuáles son', async ({ page }) => {
  await abrir(page, '2027-02-01', '2027-03-31')
  const dias = marco(page).locator('.c.fer')
  await expect(dias).toHaveText([/^8/, /^9/, /^24/, /^25/, /^26/])
  await expect(dias.first()).toHaveAttribute('title', 'Carnaval')
  await expect(marco(page).locator('.pl-cols .fer')).toHaveCount(5)
  const lista = page.locator('.feriados')
  await expect(lista).toContainText('lun 8/2 Carnaval · mar 9/2 Carnaval · mié 24/3 Memoria, Verdad y Justicia · jue 25/3 Jueves Santo (no laborable) · vie 26/3 Viernes Santo.')
  await expect(lista).toContainText('Faltan los días puente de 2027')
  for (const tema of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), tema).toEqual([])
    if (MUESTRAS) await page.screenshot({ path: join(MUESTRAS, `feriados-${tema}.png`) })
  }
  await abrir(page, '2027-01-02', '2027-02-07')
  await expect(lista).toContainText('ninguno en estos días')

  // Los 45 días con más feriados: impresos, la lista entra igual en la hoja.
  await abrir(page, '2026-03-20', '2026-05-03')
  await seVe(page, '2026-03-20', '2026-05-03')
  await page.emulateMedia({ media: 'print', colorScheme: 'light' })
  const hoja = page.locator('.pl-hoja')
  await expect(hoja.locator('.feriados')).toContainText('lun 23/3 Puente turístico')
  await expect(hoja.locator('.feriados')).toContainText('vie 1/5 Día del Trabajador')
  expect((await caja(hoja)).height).toBeLessThanOrEqual((191 * 96) / 25.4)
})

test('accesibilidad de la planilla en los dos temas', async ({ page }) => {
  await abrir(page, '2027-01-20', '2027-03-20')
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), colorScheme).toEqual([])
  }
})

test('imprimir: hasta 45 días en una hoja; con más, varias, enteras y con las barras que siguen', async ({ page, api }) => {
  await api.vaciar('19')
  const inicio = api.dia(1)
  const nombre = unico('Larga')
  // De la 10ª noche a la 90ª: cruza todas las hojas del rango de 120 días.
  await api.reservar({ habitacion: '19', nombre, entrada: sumarDias(inicio, 10), salida: sumarDias(inicio, 90) })
  for (const [dias, hojas] of [[31, 1], [42, 1], [45, 1], [46, 2], [120, 3]] as const) {
    const fin = sumarDias(inicio, dias - 1)
    await abrir(page, inicio, fin)
    await seVe(page, inicio, fin)
    const lugar = await marco(page).evaluate((e) => { e.scrollTo(200, 100); return [e.scrollLeft, e.scrollTop] })
    await expect(page.locator('.pl-hoja')).toHaveCount(0)
    const ruta = test.info().outputPath(`${dias}.pdf`)
    await page.pdf({ path: ruta, preferCSSPageSize: true, printBackground: true })
    if (MUESTRAS) await page.pdf({ path: join(MUESTRAS, `impresa-${dias}-dias.pdf`), preferCSSPageSize: true, printBackground: true })
    const info = execFileSync('pdfinfo', [ruta], { encoding: 'utf8' })
    expect(Number(/Pages:\s+(\d+)/.exec(info)?.[1]), `${dias} días`).toBe(hojas)
    const [, ancho, alto] = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(info) ?? []
    expect(Number(ancho)).toBeCloseTo(842, -1)
    expect(Number(alto)).toBeCloseTo(595, -1)
    const partes = hojasDeImpresion({ desde: inicio, hasta: fin })
    for (const [i, h] of partes.entries()) {
      const texto = execFileSync('pdftotext', ['-layout', '-f', String(i + 1), '-l', String(i + 1), ruta, '-'], { encoding: 'utf8' })
      // Sin espacios: según las letras del sistema, el lector de PDF parte las palabras.
      const junto = texto.replace(/\s+/g, '')
      for (const t of ['Hab.', 'Reservada', nombre.slice(0, 5)]) expect(junto, `${dias} días, hoja ${i + 1}`).toContain(t)
      // Todas las habitaciones y todos los días, en cada hoja.
      expect(texto.match(/^\s*(\d{1,3})\b/gm)?.map((x) => x.trim()), `${dias} días, hoja ${i + 1}`).toEqual(expect.arrayContaining(['1', '40', '129', '140']))
      const numeros = Array.from({ length: h.dias }, (_, n) => String(Number(sumarDias(h.desde, n).slice(8)))).join('')
      expect(junto).toContain(numeros)
      expect(junto).not.toContain('Imprimir')
    }
    // La grilla en hojas no queda en la página, y el desplazamiento sigue donde estaba.
    await expect(page.locator('.pl-hoja')).toHaveCount(0)
    await expect(page.locator('.pl-row')).toHaveCount(45)
    expect(await marco(page).evaluate((e) => [e.scrollLeft, e.scrollTop])).toEqual(lugar)

    // Medidas: cada hoja entra en los 283 × 196 mm útiles, con margen para otra letra.
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.pl-hoja')).toHaveCount(hojas)
    const medidas = await page.locator('.pl-hoja').evaluateAll((l) => l.map((e) => {
      const g = e.querySelector('.pl')?.getBoundingClientRect()
      return { ancho: g?.width ?? 999, titulo: (e.querySelector('.pl-titulo')?.scrollWidth ?? 999) - (e.querySelector('.pl-titulo')?.clientWidth ?? 0), alto: e.getBoundingClientRect().height, filas: e.querySelectorAll('.pl-row').length, cortes: [...e.querySelectorAll('[data-habitacion="19"] .bar')].map((b) => ['cl', 'cr'].filter((c) => b.classList.contains(c)).join(' ')) }
    }))
    const mm = 96 / 25.4
    for (const x of medidas) {
      expect(x.ancho).toBeLessThanOrEqual(282.5 * mm)
      expect(x.titulo).toBeLessThanOrEqual(0)
      expect(x.alto).toBeLessThanOrEqual(191 * mm)
      expect(x.filas).toBe(45)
    }
    expect(medidas.map((x) => x.cortes)).toEqual(hojas === 1 ? [['cr']] : hojas === 2 ? [['cr'], ['cl cr']] : [['cr'], ['cl cr'], ['cl']])
    await page.emulateMedia({ media: null })
    await expect(page.locator('.pl-hoja')).toHaveCount(0)
  }
})

test('fuera del día hábil: los fines de semana van sombreados también después del cambio de mes', async ({ page }) => {
  await abrir(page, '2027-01-25', '2027-02-14')
  const base = await caja(page.locator('[data-habitacion="1"] .pl-track'))
  const columnas = await page.locator('.pl-cols .we').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().x))
  expect(columnas.map((x) => Math.round((x - base.x) / 34))).toEqual(Array.from({ length: 21 }, (_, i) => i).filter((i) => diaSemana(sumarDias('2027-01-25', i)) % 6 === 0))
})
