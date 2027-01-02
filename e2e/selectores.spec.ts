import { AxeBuilder } from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import type { Disponibilidad } from '../src/api/tipos.ts'
import { abrirReserva, conLaLista, dialogo, elegir, expect, hab, habitacionAlta, test, unico, type Api } from './apoyo.ts'

/** Fechas que ninguna otra prueba usa. */
const LEJOS = 400
const NO_LIBRES = [
  { numero: '15', motivo: 'fuera_de_servicio', nombre: null },
  { numero: '16', motivo: 'bloqueada', nombre: 'Pintura' },
  { numero: '18', motivo: 'ocupada', nombre: 'Laura Núñez' },
] as const

/** El alta con la lista de habitaciones fija: lo que cargan las otras pruebas no la cambia. */
async function alta(page: Page, api: Api) {
  await page.route('**/api/disponibilidad?*', async (ruta) => {
    const respuesta = await ruta.fetch()
    const { noches, habitaciones } = (await respuesta.json()) as Disponibilidad
    await ruta.fulfill({
      response: respuesta,
      json: {
        noches,
        habitaciones: habitaciones.map((h) => {
          const no = NO_LIBRES.find((x) => x.numero === h.numero)
          const choque = no?.nombre && { habitacion: h.numero, reserva_id: no.motivo === 'ocupada' ? 1 : null, entrada: api.dia(LEJOS), salida: api.dia(LEJOS + 3), nombre: no.nombre }
          return { ...h, libre: !no, motivo: no?.motivo ?? null, choque: choque || null }
        }),
      },
    })
  })
  await page.goto('/#/reservas')
  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  await dialogo(page).getByLabel('Entrada', { exact: true }).fill(api.dia(LEJOS))
  await expect(dialogo(page).getByText(/42 habitaciones libres/)).toBeVisible()
  return habitacionAlta(page)
}

/** Una reserva para abrir su detalle. Cada navegador usa sus propios días: corren a la vez. */
async function reserva(api: Api, nombre: string) {
  const desde = LEJOS + (test.info().project.name === 'webkit' ? 10 : 0)
  await api.reservar({ habitacion: '11', nombre, entrada: api.dia(desde), salida: api.dia(desde + 2) })
}

const lista = (p: Page) => p.getByRole('listbox')
const cajaModal = (p: Page) => dialogo(p).locator('.mdl-caja')
const cuerpo = (p: Page) => dialogo(p).locator('.mdl-b')
const resaltada = (p: Page) => lista(p).locator('[data-focus]')
const caja = async (l: Locator) => (await l.boundingBox())!
/** La lista se ubica un instante después de montarse, siempre antes de dibujarse: se mide con el cuadro ya en pantalla. */
const cajaLista = async (p: Page) => {
  await lista(p).evaluate(() => new Promise<void>((listo) => requestAnimationFrame(() => requestAnimationFrame(() => listo()))))
  return caja(lista(p))
}
const estilo = (l: Locator, ...props: string[]) => l.evaluate((e, ps) => Object.fromEntries(ps.map((p) => [p, getComputedStyle(e).getPropertyValue(p)])), props)
/** El color de una variable del tema, como lo devuelve el navegador. */
const color = (p: Page, variable: string) => p.evaluate((v) => {
  const e = document.body.appendChild(document.createElement('i'))
  e.style.color = `var(${v})`
  const c = getComputedStyle(e).color
  e.remove()
  return c
}, variable)

/** Contraste entre el borde del campo y el fondo del contenedor donde está. */
const contraste = (campo: Locator) => campo.evaluate((e) => {
  const luz = (c: string) => {
    const [r = 0, g = 0, b = 0] = c.match(/[\d.]+/g)!.map(Number).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  let fondo = e.parentElement!
  while (getComputedStyle(fondo).backgroundColor === 'rgba(0, 0, 0, 0)') fondo = fondo.parentElement!
  const [a, b] = [luz(getComputedStyle(e).borderTopColor), luz(getComputedStyle(fondo).backgroundColor)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
})

/** Entera a la vista y por encima de todo: en sus cuatro bordes lo que se toca es la lista. */
async function sinRecorte(page: Page) {
  const l = await cajaLista(page)
  const vista = page.viewportSize()!
  expect(l.x).toBeGreaterThanOrEqual(0)
  expect(l.y).toBeGreaterThanOrEqual(0)
  expect(l.x + l.width).toBeLessThanOrEqual(vista.width)
  expect(l.y + l.height).toBeLessThanOrEqual(vista.height)
  const puntos = [[l.x + l.width / 2, l.y + 3], [l.x + l.width / 2, l.y + l.height - 3], [l.x + 3, l.y + l.height / 2], [l.x + l.width - 3, l.y + l.height / 2]]
  expect(await page.evaluate((ps) => ps.map(([x, y]) => Boolean(document.elementFromPoint(x!, y!)?.closest('[role=listbox]'))), puntos)).toEqual([true, true, true, true])
}

test('@webkit con el teclado: se abre con Enter, Espacio o flecha, se recorre, se elige y Escape cierra sólo la lista', async ({ page, api }) => {
  const campo = await alta(page, api)
  await dialogo(page).getByLabel('Nombre', { exact: true }).fill('A Medio Cargar')
  await campo.focus()
  for (const tecla of ['Enter', ' ', 'ArrowDown']) {
    await page.keyboard.press(tecla)
    await expect(lista(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(lista(page)).toHaveCount(0)
    await expect(campo).toBeFocused()
    await expect(campo).toHaveText('Elegir habitación…')
  }
  await expect(dialogo(page).getByLabel('Nombre', { exact: true })).toHaveValue('A Medio Cargar')

  await page.keyboard.press('Enter')
  await expect(resaltada(page)).toContainText(/^1 · /)
  await page.keyboard.press('End')
  await expect(resaltada(page)).toContainText(/^140 · /)
  await page.keyboard.press('Home')
  await expect(resaltada(page)).toContainText(/^1 · /)
  await page.keyboard.type('32')
  await expect(resaltada(page)).toContainText(/^32 · /)
  await expect(resaltada(page)).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(lista(page)).toHaveCount(0)
  await expect(campo).toHaveText(/^32 · /)
  await expect(campo).toBeFocused()

  // La 15 (fuera de servicio), la 16 (bloqueada) y la 18 (ocupada) se saltean, con las flechas y al escribirlas.
  await page.keyboard.press('Enter')
  await expect(resaltada(page)).toContainText(/^32 · /)
  await page.keyboard.press('Home')
  await page.keyboard.type('13')
  await expect(resaltada(page)).toContainText(/^13 · /)
  await page.keyboard.press('ArrowDown')
  await expect(resaltada(page)).toContainText(/^19 · /)
  await page.keyboard.press('ArrowUp')
  await expect(resaltada(page)).toContainText(/^13 · /)
  await page.waitForTimeout(400)
  await page.keyboard.type('15')
  await expect(resaltada(page)).not.toContainText(/^15 · /)
  await page.keyboard.press('Escape')
  await expect(campo).toHaveText(/^32 · /)
})

test('un clic afuera cierra sólo la lista; otro clic en el campo, también', async ({ page, api }) => {
  const campo = await alta(page, api)
  await dialogo(page).getByLabel('Nombre', { exact: true }).fill('A Medio Cargar')
  await campo.click()
  await dialogo(page).getByRole('heading', { name: 'Nueva reserva' }).click()
  await expect(lista(page)).toHaveCount(0)
  await campo.click()
  await expect(lista(page)).toBeVisible()
  await campo.click()
  await expect(lista(page)).toHaveCount(0)
  await campo.click()
  await page.mouse.click(5, 5)
  await expect(lista(page)).toHaveCount(0)
  await expect(dialogo(page).getByLabel('Nombre', { exact: true })).toHaveValue('A Medio Cargar')
})

test('las que no se pueden elegir quedan atenuadas y con el motivo a la derecha', async ({ page, api }) => {
  const campo = await alta(page, api)
  await conLaLista(campo, async (l) => {
    for (const [n, motivo] of [['15', 'Fuera de servicio'], ['16', 'Bloqueada: Pintura'], ['18', 'Ocupada: Laura Núñez']] as const) {
      const o = l.getByRole('option', { name: hab(n) })
      await o.scrollIntoViewIfNeeded()
      await expect(o.locator('small')).toHaveText(motivo)
      await expect(o).toBeDisabled()
      expect((await estilo(o, 'opacity')).opacity).toBe('0.65')
      const [fila, aviso] = [await caja(o), await caja(o.locator('small'))]
      expect(fila.x + fila.width - (aviso.x + aviso.width)).toBeCloseTo(10, 0)
    }
    await l.getByRole('option', { name: hab('18') }).click({ force: true })
    await expect(l).toBeVisible()
  })
  await expect(campo).toHaveText('Elegir habitación…')
})

test.describe('medidas y estados', () => {
  // Con un píxel por punto, ningún navegador puede dibujar el borde de 1,5 px.
  test.use({ deviceScaleFactor: 2 })

  /** Chrome dibuja (y devuelve) los 1,5 px como 1 px; Safari, enteros. */
  const borde = (navegador: string) => (navegador === 'webkit' ? 1.5 : 1)

  for (const tema of ['light', 'dark'] as const) {
    test(`@webkit las de la especificación (${tema})`, async ({ page, api, browserName }) => {
      await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
      const campo = await alta(page, api)
      // El foco quedó en «Entrada», recién escrita.
      await dialogo(page).getByRole('heading', { name: 'Nueva reserva' }).click()
      const ancho = `${borde(browserName)}px`
      const [linea, accent, muted, ink, panel, pop] = await Promise.all(['--field-line', '--accent', '--muted', '--ink', '--panel', '--pop'].map((v) => color(page, v)))
      expect(linea).toBe(tema === 'light' ? 'rgb(133, 140, 160)' : 'rgb(110, 116, 134)')
      expect(pop).toBe(tema === 'light' ? 'rgb(255, 255, 255)' : 'rgb(39, 42, 51)')
      expect(panel).not.toBe(linea)

      expect((await caja(campo)).height).toBe(44)
      expect(await estilo(campo, 'padding-left', 'padding-right', 'border-top-left-radius', 'border-top-width', 'border-top-color', 'border-top-style', 'font-size', 'font-weight', 'color'))
        .toEqual({ 'padding-left': '14px', 'padding-right': '12px', 'border-top-left-radius': '10px', 'border-top-width': ancho, 'border-top-color': linea, 'border-top-style': 'solid', 'font-size': '14px', 'font-weight': '400', color: muted })
      expect(await contraste(campo)).toBeGreaterThanOrEqual(3)
      const flecha = campo.locator('svg')
      expect(await caja(flecha)).toMatchObject({ width: 18, height: 18 })
      // A 12 px del borde, por dentro de él.
      expect((await caja(campo)).x + (await caja(campo)).width - (await caja(flecha)).x - 18 - borde(browserName)).toBeCloseTo(12, 1)
      expect(await estilo(flecha, 'stroke-width', 'color')).toEqual({ 'stroke-width': '1.8px', color: muted })
      const etiqueta = dialogo(page).locator('label', { hasText: /^Habitación$/ })
      expect(await estilo(etiqueta, 'font-size', 'font-weight')).toEqual({ 'font-size': '12.5px', 'font-weight': '500' })
      expect((await caja(campo)).y - (await caja(etiqueta)).y - (await caja(etiqueta)).height).toBeCloseTo(5, 0)

      await campo.hover()
      await expect(campo).toHaveCSS('border-top-color', ink!)

      // Los campos de texto y de fecha: mismo borde, mismo alto y el texto a la misma distancia.
      for (const nombre of ['Entrada', 'Nombre', 'Precio total de la estadía ($)']) {
        const otro = dialogo(page).getByLabel(nombre, { exact: true })
        expect(await estilo(otro, 'border-top-width', 'border-top-color', 'padding-left'), nombre).toEqual({ 'border-top-width': ancho, 'border-top-color': linea, 'padding-left': '14px' })
        expect((await caja(otro)).height, nombre).toBe(44)
      }
      const nombre = dialogo(page).getByLabel('Nombre', { exact: true })
      await nombre.hover()
      await expect(nombre).toHaveCSS('border-top-color', ink!)
      await nombre.focus()
      await expect(nombre).toHaveCSS('border-top-color', accent!)

      const formulario = await caja(dialogo(page).getByRole('button', { name: 'Guardar reserva' }))
      const scroll = await cuerpo(page).evaluate((e) => e.scrollTop)
      await campo.click()
      await expect(campo).toHaveCSS('border-top-color', accent!)
      expect((await estilo(campo, 'box-shadow'))['box-shadow']).toContain('0px 0px 0px 3px')
      await expect(flecha).toHaveCSS('color', accent!)
      await expect(flecha).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)')

      // Abrirla no corre nada de lo que hay debajo.
      expect(await caja(dialogo(page).getByRole('button', { name: 'Guardar reserva' }))).toEqual(formulario)
      expect(await cuerpo(page).evaluate((e) => e.scrollTop)).toBe(scroll)
      const [c, l] = [await caja(campo), await cajaLista(page)]
      expect(l.width).toBeCloseTo(c.width, 0)
      expect(l.x).toBeCloseTo(c.x, 0)
      expect(l.y - (c.y + c.height)).toBeCloseTo(6, 0)
      expect(l.height).toBeCloseTo(262, 0)
      expect(await estilo(lista(page), 'background-color', 'border-top-width', 'border-top-left-radius', 'padding-top', 'row-gap', 'box-shadow', 'font-family'))
        .toMatchObject({ 'background-color': pop, 'border-top-width': '1px', 'border-top-left-radius': '14px', 'padding-top': '6px', 'row-gap': '2px', 'font-family': expect.stringContaining('Poppins') })
      expect((await estilo(lista(page), 'box-shadow'))['box-shadow']).toContain(`rgba(0, 0, 0, ${tema === 'light' ? '0.16' : '0.5'}) 0px 12px 32px`)
      // 45 habitaciones, seis a la vista y scroll propio.
      const opciones = lista(page).getByRole('option')
      await expect(opciones).toHaveCount(45)
      expect(await lista(page).evaluate((e) => [...e.children].filter((o) => (o as HTMLElement).offsetTop + (o as HTMLElement).offsetHeight <= e.clientHeight).length)).toBe(6)
      expect(await lista(page).evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true)
      expect((await caja(opciones.first())).height).toBe(40)
      expect(await estilo(opciones.first(), 'border-top-left-radius', 'padding-left')).toEqual({ 'border-top-left-radius': '8px', 'padding-left': '10px' })
      // La lista resalta cuando el puntero se mueve, no porque haya quedado debajo de él.
      const segunda = await caja(opciones.nth(1))
      await page.mouse.move(segunda.x + 20, segunda.y + 10)
      await page.mouse.move(segunda.x + 60, segunda.y + 20, { steps: 5 })
      await expect(opciones.nth(1)).toHaveCSS('background-color', await color(page, '--side'))
      await opciones.nth(1).click()
      await campo.click()
      await expect(opciones.nth(1)).toHaveCSS('font-weight', '600')
      await expect(opciones.nth(1).locator('svg')).toHaveCSS('color', accent!)
      await sinRecorte(page)
      await page.keyboard.press('Escape')

      await expect(campo).toHaveCSS('font-weight', '500')
      const origen = dialogo(page).getByLabel('Medio de la seña')
      await expect(origen).toBeDisabled()
      expect(await estilo(origen, 'opacity', 'border-top-style', 'cursor')).toEqual({ opacity: '0.5', 'border-top-style': 'dashed', cursor: 'not-allowed' })
      await origen.hover({ force: true })
      await expect(origen).toHaveCSS('border-top-color', linea!)
    })
  }
})

test('@webkit sin lugar debajo, la lista abre hacia arriba y no se recorta', async ({ page, api }) => {
  const nombre = unico('Lista Arriba')
  await reserva(api, nombre)
  await page.setViewportSize({ width: 1000, height: 520 })
  await abrirReserva(page, nombre)
  const medio = dialogo(page).getByLabel('Medio')
  await medio.evaluate((e) => e.scrollIntoView({ block: 'end' }))
  // Al ras del borde, el propio clic de la prueba puede correr un píxel: se mide después de ese acomodo.
  await medio.click({ trial: true })
  const antes = await caja(medio)
  await medio.click()
  await expect(lista(page)).toBeVisible()
  // La lista se ve un instante antes de quedar en su lugar: se mide ya acomodada.
  await expect(async () => {
    const [c, l] = [await caja(medio), await cajaLista(page)]
    expect(c).toEqual(antes)
    // Con un píxel de gracia: según dónde caiga el campo, el navegador redondea.
    expect(Math.abs(c.y - (l.y + l.height) - 6)).toBeLessThanOrEqual(1)
    await sinRecorte(page)
  }).toPass({ timeout: 2_000 })
})

test('dentro de un diálogo corto la lista se sale de él sin recortarse ni estirarlo', async ({ page }) => {
  await page.goto('/#/habitaciones')
  await page.getByRole('button', { name: 'Bloquear por fechas' }).click()
  const campo = dialogo(page).getByLabel('Habitación', { exact: true })
  const [antes, alto] = [await caja(cajaModal(page)), await cuerpo(page).evaluate((e) => e.scrollHeight)]
  await campo.click()
  await expect(lista(page).getByRole('option')).toHaveCount(45)
  await sinRecorte(page)
  expect((await cajaLista(page)).height).toBeCloseTo(262, 0)
  expect(await caja(cajaModal(page))).toEqual(antes)
  expect(await cuerpo(page).evaluate((e) => e.scrollHeight)).toBe(alto)
})

test('@webkit en una caja que recorta y contiene (overflow hidden, container-type) la lista no se recorta ni se corre', async ({ page, api }) => {
  await page.setViewportSize({ width: 1366, height: 640 })
  const campo = await alta(page, api)
  // La caja del diálogo recorta y contiene, y el cuerpo tiene scroll propio; más baja, para que el campo se pueda desplazar.
  await expect(cajaModal(page)).toHaveCSS('overflow', 'hidden')
  await expect(cajaModal(page)).toHaveCSS('container-type', 'inline-size')
  await cajaModal(page).evaluate((e) => Object.assign((e as HTMLElement).style, { maxHeight: '420px', transform: 'translateZ(0)' }))
  const pegada = async () => {
    const [c, l] = [await caja(campo), await cajaLista(page)]
    expect(l.x).toBeCloseTo(c.x, 0)
    expect(l.width).toBeCloseTo(c.width, 0)
    // Debajo del campo o, si no entra, arriba: siempre a 6 px.
    expect(Math.min(Math.abs(l.y - (c.y + c.height) - 6), Math.abs(c.y - (l.y + l.height) - 6))).toBeLessThan(1)
    await sinRecorte(page)
  }
  await campo.click()
  await expect(lista(page)).toBeFocused()
  await pegada()
  expect((await cajaLista(page)).height).toBeCloseTo(262, 0)
  // Si el cuerpo se desplaza con la lista abierta, la lista sigue al campo.
  const antes = (await caja(campo)).y
  await cuerpo(page).evaluate((e) => e.scrollBy(0, 40))
  await expect.poll(async () => (await caja(campo)).y).toBeCloseTo(antes - 40, 0)
  await expect.poll(async () => {
    const [c, l] = [await caja(campo), await cajaLista(page)]
    return Math.round(l.y - (c.y + c.height))
  }).toBe(6)
  await pegada()
})

test('abrir la lista no agrega estilos en línea ni viola la política de seguridad', async ({ page, api }) => {
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`)))
  const campo = await alta(page, api)
  const estilos = () => page.locator('style').count()
  const antes = await estilos()
  await campo.click()
  await page.keyboard.type('32')
  expect(await estilos()).toBe(antes)
  await page.keyboard.press('Enter')
})

for (const tema of ['light', 'dark'] as const) {
  test(`accesibilidad con la lista abierta (${tema})`, async ({ page, api }) => {
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
    const revisar = async (campo: Locator, donde: string) => {
      await campo.click()
      await expect(lista(page)).toBeVisible()
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      expect.soft(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), donde).toEqual([])
      if (process.env.MUESTRAS) await page.screenshot({ path: `${process.env.MUESTRAS}/${donde}-${tema}.png` })
      await page.keyboard.press('Escape')
      await expect(lista(page)).toHaveCount(0)
    }
    const campo = await alta(page, api)
    await revisar(campo, 'habitacion')
    await elegir(campo, hab('32'))
    await revisar(dialogo(page).getByLabel('Por dónde llegó'), 'origen')
    await page.goto('/#/reservas')
    await page.reload()
    await revisar(page.getByLabel('Filtrar por estado'), 'filtro')
  })
}
