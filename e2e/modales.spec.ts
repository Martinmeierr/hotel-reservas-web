import { AxeBuilder } from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import type { Disponibilidad } from '../src/api/tipos.ts'
import { abrirReserva, anchoUtil, dialogo, elegir, expect, hab, habitacionAlta, test, unico, type Api } from './apoyo.ts'

/** Área de página de cada pantalla del informe, y lo que se espera de un diálogo grande. */
const PANTALLAS = [
  { ancho: 1366, alto: 640, columnas: 6 },
  { ancho: 1920, alto: 950, columnas: 6 },
  { ancho: 2560, alto: 1310, columnas: 6 },
  { ancho: 1024, alto: 680, columnas: 4 },
  { ancho: 390, alto: 760, columnas: 1 },
] as const
const CHICO = 600
/** Fechas que ninguna otra prueba usa. */
const LEJOS = 500
const MUESTRAS = process.env.MUESTRAS

const caja = async (l: Locator) => (await l.boundingBox())!
const modal = (p: Page) => dialogo(p).locator('.mdl-caja')
const cuerpo = (p: Page) => dialogo(p).locator('.mdl-b')
const columnas = (grilla: Locator) => grilla.evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length)
/** Las otras pruebas dejan habitaciones tomadas hoy que no se pueden liberar: se elige una que esté libre. */
const habitacionLibre = async (api: Api) => (await api.pedir<Disponibilidad>('GET', `/api/disponibilidad?entrada=${api.hoy}&salida=${api.dia(3)}`)).habitaciones.find((h) => h.libre)!.numero
const muestra = async (p: Page, nombre: string) => { if (MUESTRAS) await p.screenshot({ path: `${MUESTRAS}/${nombre}.png` }) }

/** Dentro de la ventana, sin desbordar a lo ancho y con los botones indicados a la vista. */
async function entra(page: Page, donde: string, botones: Locator[]) {
  const v = page.viewportSize()!
  const m = await caja(modal(page))
  expect(m.width, donde).toBeLessThanOrEqual(v.width)
  expect(m.height, donde).toBeLessThanOrEqual(v.height)
  if (v.width <= CHICO) expect(m, donde).toEqual({ x: 0, y: 0, width: v.width, height: v.height })
  else {
    expect(m.y, donde).toBeGreaterThanOrEqual(24)
    expect(m.y + m.height, donde).toBeLessThanOrEqual(v.height - 24)
    // Centrado.
    expect(Math.abs(m.x - (await anchoUtil(page) - m.x - m.width)), donde).toBeLessThan(2)
    expect(Math.abs(m.y - (v.height - m.y - m.height)), donde).toBeLessThan(2)
  }
  expect(await cuerpo(page).evaluate((e) => e.scrollWidth - e.clientWidth), `${donde}: a lo ancho`).toBeLessThanOrEqual(0)
  for (const boton of botones) {
    await expect(boton, donde).toBeInViewport({ ratio: 1 })
    const b = await caja(boton)
    expect(b.y + b.height, donde).toBeLessThanOrEqual(m.y + m.height)
  }
  if (MUESTRAS) console.log(`MEDIDA\t${donde}\t${v.width}×${v.height}\t${Math.round(m.width)} × ${Math.round(m.height)}\tscroll ${await cuerpo(page).evaluate((e) => e.scrollHeight - e.clientHeight)}`)
}

/** Cabecera y pie no se mueven al desplazar el cuerpo. */
async function quietos(page: Page) {
  const partes = [dialogo(page).locator('.mdl-h'), dialogo(page).locator('.mdl-f')]
  const antes = await Promise.all(partes.map(caja))
  await cuerpo(page).evaluate((e) => e.scrollTo(0, e.scrollHeight))
  expect(await Promise.all(partes.map(caja))).toEqual(antes)
  await cuerpo(page).evaluate((e) => e.scrollTo(0, 0))
}

/** Los campos que comparten renglón empiezan a la misma altura y miden lo mismo. */
async function filasAlineadas(page: Page) {
  const filas = await dialogo(page).locator('.mdl-g').evaluateAll((grillas) => grillas.flatMap((g) => {
    const campos = [...g.querySelectorAll<HTMLElement>(':scope > .f')].map((f) => ({
      arriba: Math.round(f.getBoundingClientRect().top),
      control: f.querySelector('input, .selector')?.getBoundingClientRect(),
    })).filter((c) => c.control && c.control.height > 0)
    return [...new Set(campos.map((c) => c.arriba))].map((a) => campos.filter((c) => c.arriba === a).map((c) => [Math.round(c.control!.top), Math.round(c.control!.height)].join()))
  }))
  for (const fila of filas) expect(new Set(fila).size, fila.join(' / ')).toBe(1)
}

/** Ningún desplegable corta lo que tiene elegido. */
const sinCortes = async (page: Page) => expect(
  await dialogo(page).locator('.selector-valor').evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent)),
).toEqual([])

async function abrirAlta(page: Page, api: Api, dia = LEJOS) {
  await page.goto('/#/reservas')
  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  await dialogo(page).getByLabel('Entrada', { exact: true }).fill(api.dia(dia))
}
const guardar = (p: Page) => dialogo(p).getByRole('button', { name: 'Guardar reserva' })
const cancelar = (p: Page) => dialogo(p).getByRole('button', { name: 'Cancelar', exact: true })

for (const { ancho, alto, columnas: esperadas } of PANTALLAS) {
  const pantalla = `${ancho}×${alto}`
  test.describe(pantalla, () => {
    test.use({ viewport: { width: ancho, height: alto } })

    test('nueva reserva: columnas, medidas, pie fijo y sin desplazarse en el monitor de recepción', async ({ page, api }) => {
      await api.vaciar('1', '2')
      await abrirAlta(page, api)
      await elegir(habitacionAlta(page), hab('1'))
      await dialogo(page).getByLabel('Nombre', { exact: true }).fill('Carlos')
      await dialogo(page).getByLabel('Apellido').fill('Gómez')
      await dialogo(page).getByLabel('Precio total de la estadía ($)').fill('65000')
      await dialogo(page).getByLabel('Seña recibida ($)').fill('20000')
      await expect(dialogo(page).getByRole('status').filter({ hasText: 'Habitación 1 libre' })).toContainText(/1 noche.*Saldo a cobrar: \$\s45\.000/)

      for (const g of await dialogo(page).locator('.mdl-grp > .mdl-g').all()) expect(await columnas(g)).toBe(esperadas)
      await entra(page, 'Nueva reserva', [guardar(page), cancelar(page)])
      const m = await caja(modal(page))
      if (ancho >= 1366) {
        expect(m.width).toBe(1120)
        // El alto es el del contenido: el mismo en 1366 que en 2560, con margen para otra letra.
        expect(m.height).toBeLessThanOrEqual(592)
        expect(m.height).toBeGreaterThan(480)
        expect(await cuerpo(page).evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0)
        await expect(dialogo(page).getByText('Datos para el comprobante')).toBeInViewport({ ratio: 1 })
      }
      if (ancho === 1024) expect(m.width).toBe(await anchoUtil(page) - 48)
      await filasAlineadas(page)
      await quietos(page)
      await muestra(page, `alta-${pantalla}`)
      if (ancho <= CHICO) {
        // Los botones se reparten todo el ancho del pie.
        const [a, b] = [await caja(cancelar(page)), await caja(guardar(page))]
        expect(a.y + a.height / 2).toBeCloseTo(b.y + b.height / 2, 0)
        expect(a.width + b.width).toBeGreaterThan(ancho - 60)
      }

      // Con desayuno para algunos tampoco aparece el desplazamiento.
      await elegir(dialogo(page).getByLabel('Desayuno', { exact: true }), 'Sí')
      if (ancho >= 1366) expect(await cuerpo(page).evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0)
      await filasAlineadas(page)

      // Segunda habitación: con su designación al lado si entra, y «Quitar» alineado.
      await dialogo(page).getByRole('button', { name: 'Agregar otra habitación' }).click()
      await elegir(dialogo(page).getByLabel('Habitación 2', { exact: true }), hab('2'))
      const otra = await caja(dialogo(page).getByLabel('Habitación 2', { exact: true }))
      const quitar = await caja(dialogo(page).getByRole('button', { name: 'Quitar la habitación 2' }))
      expect(quitar.y).toBeCloseTo(otra.y, 0)
      expect(quitar.height).toBeCloseTo(otra.height, 0)
      const como = dialogo(page).getByLabel('Designar la habitación 2 como')
      if ((await como.count()) && ancho > CHICO) expect((await caja(como)).y).toBeCloseTo(otra.y, 0)
      await filasAlineadas(page)
      await entra(page, 'Nueva reserva, dos habitaciones', [guardar(page)])
      await dialogo(page).getByLabel('Desayunos por hab.').scrollIntoViewIfNeeded()
      await muestra(page, `alta-dos-${pantalla}`)

      // Lo opcional, abierto: el cuerpo crece y se desplaza; los botones quedan.
      await dialogo(page).getByText('Datos para el comprobante').click()
      await entra(page, 'Nueva reserva, todo abierto', [guardar(page), cancelar(page)])
      await quietos(page)
    })

    test('los valores largos no se cortan y lo que dice del Pax queda junto a su grupo', async ({ page, api, tipoUnico }) => {
      const { nombre: largo } = await api.crearTipo(tipoUnico('Cuádruple Eco Sector Patio'), 4)
      await api.vaciar('3')
      await api.ponerTipo('3', largo)
      // Para que haya como qué designarla.
      await api.crearTipo(tipoUnico('Doble Eco'), 2)
      await abrirAlta(page, api)
      await elegir(habitacionAlta(page), hab('3'))
      await elegir(dialogo(page).getByLabel('Por dónde llegó'), 'Plataforma')
      await elegir(dialogo(page).getByLabel('Estacionamiento'), 'Camioneta')
      // Sin el sufijo que hace único al tipo, los textos son los del informe.
      const como = dialogo(page).getByLabel('Designar como', { exact: true })
      const escribir = (campo: Locator, texto: string) => campo.locator('.selector-valor').evaluate((e, t) => { e.textContent = t }, texto)
      await escribir(habitacionAlta(page), '3 · Cuádruple Eco Sector Patio')
      for (const texto of ['Lo que es (Cuádruple Eco Sector Patio)', 'Cuádruple Eco Sector Patio · 4 pers.']) {
        await escribir(como, texto)
        await sinCortes(page)
      }

      await page.reload()
      await abrirAlta(page, api)
      await elegir(habitacionAlta(page), hab('3'))
      const pax = dialogo(page).getByLabel('Pax', { exact: true })
      await expect(pax).toHaveAttribute('placeholder', 'Cuántas personas')
      await expect(pax).not.toHaveAttribute('aria-describedby')
      await api.vaciar('4')
      const { nombre: vacio } = await api.crearTipo(tipoUnico('Depto'))
      await page.reload()
      await abrirAlta(page, api)
      await elegir(habitacionAlta(page), hab('4'))
      await elegir(dialogo(page).getByLabel('Designar como', { exact: true }), new RegExp(`^${vacio} · `))
      await expect(pax).toHaveAccessibleDescription(`No se completa solo: falta cargar las personas de «${vacio}».`)
      await expect(dialogo(page).getByText(/^No se completa solo/)).toBeVisible()
      await filasAlineadas(page)
      await entra(page, 'Nueva reserva, con aviso del Pax', [guardar(page)])
      if (ancho >= 1366) expect(await cuerpo(page).evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0)
      await api.ponerTipo('3', 'Sin definir')
    })

    test('detalle, registrar pago, cambiar de habitación, edición y comprobante', async ({ page, api }) => {
      const h = await habitacionLibre(api)
      const nombre = unico('Modal Detalle')
      await api.reservar({ habitacion: h, nombre, telefono: '11 5555-0142', monto: 90_000, sena: 20_000, medio_sena: 'efectivo', notas: 'Llega tarde' })
      await abrirReserva(page, nombre)
      const d = dialogo(page)
      const principal = d.getByRole('button', { name: 'Hacer check-in' })
      await entra(page, 'Detalle de reserva', [principal, d.getByRole('button', { name: 'Cerrar' })])
      if (ancho > 700) expect((await caja(modal(page))).width).toBe(640)
      await quietos(page)
      await muestra(page, `detalle-${pantalla}`)
      await d.getByLabel('Registrar pago ($)').scrollIntoViewIfNeeded()
      await muestra(page, `pago-${pantalla}`)

      await d.getByRole('button', { name: 'Cambiar de habitación' }).click()
      expect(await columnas(d.locator('.mdl-g'))).toBe(ancho <= CHICO ? 1 : 2)
      await entra(page, 'Cambiar de habitación', [d.getByRole('button', { name: 'Cambiar habitación' })])
      await filasAlineadas(page)
      await muestra(page, `cambio-${pantalla}`)
      await d.getByRole('button', { name: 'Volver' }).click()

      await d.getByRole('button', { name: 'Editar', exact: true }).click()
      await expect(d.locator('details')).not.toHaveAttribute('open')
      expect(await columnas(d.locator('.mdl-grp > .mdl-g').first())).toBe(esperadas)
      await entra(page, 'Editar reserva', [d.getByRole('button', { name: 'Guardar reserva' })])
      await filasAlineadas(page)
      await muestra(page, `edicion-${pantalla}`)
      // La validación de un dato plegado lo abre y lo enfoca.
      await d.getByText('Datos para el comprobante').click()
      await d.getByLabel('Fecha de nacimiento').fill('1899-12-31')
      await d.getByText('Datos para el comprobante').click()
      await d.getByRole('button', { name: 'Guardar reserva' }).click()
      await expect(d.locator('details')).toHaveAttribute('open')
      await expect(d.getByLabel('Fecha de nacimiento')).toBeFocused()
      await expect(d.getByRole('status').filter({ hasText: 'Revisá la fecha de nacimiento' })).toBeInViewport()
      // Cerrar la edición, que tiene un dato cambiado, pregunta y vuelve al detalle.
      await d.getByRole('button', { name: 'Cerrar' }).click()
      await page.getByRole('button', { name: 'Descartar' }).click()
      await d.getByRole('button', { name: 'Cerrar' }).click()

      await abrirReserva(page, nombre)
      await d.getByRole('button', { name: 'Ver comprobante' }).click()
      await expect(d.getByRole('button', { name: 'Imprimir' })).toBeEnabled()
      await entra(page, 'Comprobante', [d.getByRole('button', { name: 'Imprimir' }), d.getByRole('button', { name: 'Cerrar' })])
      // El papel no se achica en escritorio.
      if (ancho > CHICO) expect((await caja(d.locator('.cmp-marco'))).width).toBeCloseTo(794, 0)
      await muestra(page, `comprobante-${pantalla}`)
    })

    test('habitaciones: tipos en tarjetas, editar habitación, bloquear y ver un bloqueo', async ({ page, api, tipoUnico }) => {
      const nombres = [tipoUnico('Cuádruple Eco Sector Patio'), tipoUnico('Cuádruple Std'), tipoUnico('Depto x 5')]
      for (const n of nombres) await api.crearTipo(n, 4)
      await page.goto('/#/habitaciones')
      const d = dialogo(page)

      await page.getByRole('button', { name: 'Tipos de habitación' }).click()
      await expect(d.getByRole('listitem', { name: nombres[0]! })).toBeVisible()
      await entra(page, 'Tipos de habitación', [d.getByRole('button', { name: 'Agregar' }), d.getByRole('button', { name: 'Cerrar' })])
      const lista = d.getByRole('list', { name: 'Tipos cargados' })
      expect(await columnas(lista)).toBe(ancho >= 1366 ? 3 : ancho <= CHICO ? 1 : 3)
      if (ancho >= 1366) expect((await caja(modal(page))).width).toBe(1120)
      const fija = await caja(d.getByRole('button', { name: 'Agregar' }))
      await cuerpo(page).evaluate((e) => e.scrollTo(0, e.scrollHeight))
      expect(await caja(d.getByRole('button', { name: 'Agregar' }))).toEqual(fija)
      await cuerpo(page).evaluate((e) => e.scrollTo(0, 0))
      await muestra(page, `tipos-${pantalla}`)
      // Se edita dentro de la tarjeta, sin salirse de ella.
      const tarjeta = d.getByRole('listitem', { name: nombres[0]! })
      await tarjeta.getByRole('button', { name: 'Editar' }).click()
      expect(await tarjeta.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
      await muestra(page, `tipos-editando-${pantalla}`)
      await d.getByRole('button', { name: 'Cerrar' }).click()

      await page.getByRole('button', { name: 'Editar la 8', exact: true }).click()
      await entra(page, 'Editar habitación', [d.getByRole('button', { name: 'Guardar' }), d.getByRole('button', { name: 'Cancelar' })])
      await filasAlineadas(page)
      await muestra(page, `habitacion-${pantalla}`)
      await d.getByRole('button', { name: 'Crear un tipo' }).click()
      await entra(page, 'Editar habitación, creando un tipo', [d.getByRole('button', { name: 'Guardar' })])
      await d.getByRole('button', { name: 'Cerrar' }).click()

      await page.getByRole('button', { name: 'Bloquear por fechas' }).click()
      await entra(page, 'Bloquear por fechas', [d.getByRole('button', { name: 'Bloquear', exact: true }), d.getByRole('button', { name: 'Cancelar' })])
      expect(await columnas(d.locator('.mdl-g'))).toBe(ancho <= CHICO ? 1 : 2)
      await filasAlineadas(page)
      await muestra(page, `bloquear-${pantalla}`)
    })

    test('ver un bloqueo, cambiar la contraseña e importar', async ({ page, api, permitidos }) => {
      permitidos.push(/No se pudo leer el Excel/)
      const h = await habitacionLibre(api)
      await api.pedir('POST', '/api/bloqueos', { habitacion: h, desde: api.hoy, hasta: api.dia(3), motivo: 'Pintura' })
      const d = dialogo(page)
      await page.goto('/#/planilla')
      await page.locator(`[data-habitacion="${h}"]`).getByRole('button', { name: /^Pintura/ }).click()
      await entra(page, 'Ver bloqueo', [d.getByRole('button', { name: 'Quitar bloqueo' }), d.getByRole('button', { name: 'Cerrar' })])
      await muestra(page, `bloqueo-${pantalla}`)
      await d.getByRole('button', { name: 'Cerrar' }).click()

      await page.goto('/#/tablero')
      await page.getByRole('button', { name: /contraseña/i }).click()
      await entra(page, 'Cambiar contraseña', [d.getByRole('button', { name: 'Cambiar contraseña' }), d.getByRole('button', { name: 'Cancelar' })])
      await filasAlineadas(page)
      await muestra(page, `clave-${pantalla}`)
      await d.getByRole('button', { name: 'Cambiar contraseña' }).click()
      await expect(d.getByRole('alert')).toBeInViewport()
      await d.getByRole('button', { name: 'Cerrar' }).click()

      await page.goto('/#/reservas')
      await page.getByRole('button', { name: /Importar/ }).click()
      await d.getByLabel('Archivo .xlsx con las reservas').setInputFiles({ name: 'roto.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('no es un excel') })
      // El error va al pie, a la vista sin buscarlo.
      await expect(d.getByRole('alert')).toBeInViewport()
      await entra(page, 'Importar', [d.getByRole('button', { name: 'Importar' }), d.getByRole('button', { name: 'Cancelar' })])
      if (ancho >= 1366) expect((await caja(modal(page))).width).toBe(1120)
      await muestra(page, `importar-${pantalla}`)
    })
  })
}

test('con un diálogo abierto la página de fondo no se desplaza ni se corre', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 640 })
  await page.goto('/#/habitaciones')
  await expect(page.getByRole('article').first()).toBeVisible()
  await page.mouse.move(683, 320)
  await page.mouse.wheel(0, 300)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
  const [antes, donde] = [await page.evaluate(() => scrollY), await caja(page.getByRole('main'))]
  await page.getByRole('button', { name: 'Tipos de habitación' }).evaluate((b: HTMLElement) => b.click())
  await expect(dialogo(page)).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('overflow', 'hidden')
  await expect(page.locator('html')).toHaveCSS('scrollbar-gutter', 'stable')
  for (const [x, y] of [[5, 5], [683, 320]] as const) {
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, 2000)
    await page.mouse.wheel(0, -2000)
    await page.mouse.wheel(0, 2000)
  }
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => scrollY)).toBe(antes)
  expect(await caja(page.getByRole('main'))).toEqual(donde)
  await dialogo(page).getByRole('button', { name: 'Cerrar' }).click()
  await expect(page.locator('html')).toHaveCSS('overflow', 'visible')
  expect(await page.evaluate(() => scrollY)).toBe(antes)
})

test('entre la medianoche y las 10 el aviso se ve en la cabecera, sin desplazarse', async ({ page, api }) => {
  await page.setViewportSize({ width: 1366, height: 640 })
  // Como a la madrugada: el día del hotel es el anterior al del calendario.
  await page.route('**/api/sesion', async (ruta) => {
    const respuesta = await ruta.fetch()
    await ruta.fulfill({ response: respuesta, json: { ...((await respuesta.json()) as object), hoy: api.dia(0), fecha: api.dia(1) } })
  })
  await page.goto('/#/reservas')
  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  const aviso = dialogo(page).getByText('Esta noche termina hoy a las 10.')
  await expect(aviso).toBeInViewport({ ratio: 1 })
  await elegir(habitacionAlta(page), /^\d+ · [^(]*$/).catch(() => undefined)
  await entra(page, 'Nueva reserva de madrugada', [guardar(page), dialogo(page).getByRole('button', { name: /^Poner entrada/ })])
  await cuerpo(page).evaluate((e) => e.scrollTo(0, e.scrollHeight))
  await expect(aviso).toBeInViewport({ ratio: 1 })
  await muestra(page, 'alta-madrugada')
})

test.describe('en el celular, con el teclado abierto', () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true })
  test('el campo que se escribe sigue a la vista y «Guardar» también', async ({ page, api }) => {
    await abrirAlta(page, api)
    const campo = dialogo(page).getByLabel('Notas')
    await campo.focus()
    // Con «resizes-content», al abrirse el teclado la ventana se achica.
    await page.setViewportSize({ width: 390, height: 420 })
    await expect(campo).toBeInViewport({ ratio: 1 })
    // El pie puede pasar a dos renglones al llegar la disponibilidad: se acomoda un instante después.
    await expect(async () => {
      const [c, cabeza, pie] = [await caja(campo), await caja(dialogo(page).locator('.mdl-h')), await caja(dialogo(page).locator('.mdl-f'))]
      expect(c.y).toBeGreaterThanOrEqual(cabeza.y + cabeza.height)
      expect(c.y + c.height).toBeLessThanOrEqual(pie.y)
    }).toPass({ timeout: 3_000 })
    await expect(guardar(page)).toBeInViewport({ ratio: 1 })
  })

  test('si el mensaje del pie crece, no tapa el campo que se escribe', async ({ page, api }) => {
    await page.setViewportSize({ width: 390, height: 420 })
    await abrirAlta(page, api)
    const campo = dialogo(page).getByLabel('Notas')
    const pie = dialogo(page).locator('.mdl-f')
    const libre = async () => { const [c, f] = [await caja(campo), await caja(pie)]; return f.y - c.y - c.height }
    await expect(dialogo(page).getByRole('status').first()).not.toBeEmpty()
    await campo.focus()
    // Apoyado justo arriba del pie, que es donde lo taparía.
    await campo.evaluate((e) => e.scrollIntoView({ block: 'end' }))
    await expect.poll(libre).toBeGreaterThanOrEqual(0)
    await pie.evaluate((e) => { e.style.paddingTop = '52px' })
    await expect.poll(libre).toBeGreaterThanOrEqual(0)
    // Si la persona se fue a mirar otra cosa, no la trae de vuelta.
    await cuerpo(page).evaluate((e) => e.scrollTo(0, 0))
    await pie.evaluate((e) => { e.style.paddingTop = '72px' })
    await page.waitForTimeout(200)
    expect(await cuerpo(page).evaluate((e) => e.scrollTop)).toBe(0)
  })
})

for (const tema of ['light', 'dark'] as const) {
  test(`accesibilidad de los diálogos (${tema})`, async ({ page, api }) => {
    await page.setViewportSize({ width: 1366, height: 640 })
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
    await api.vaciar('31')
    const nombre = unico(`Axe Modales ${tema}`)
    await api.reservar({ habitacion: '31', nombre, monto: 50_000 })
    const d = dialogo(page)
    const revisar = async (donde: string) => {
      await expect(d.getByText('Cargando…')).toHaveCount(0)
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      expect.soft(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), donde).toEqual([])
      await muestra(page, `tema-${donde}-${tema}`)
    }
    const cerrar = () => d.getByRole('button', { name: 'Cerrar' }).click()

    await abrirAlta(page, api)
    await elegir(habitacionAlta(page), /^31 · /)
    await revisar('alta')
    await cerrar()
    await page.getByRole('button', { name: 'Descartar' }).click()
    await abrirReserva(page, nombre)
    await revisar('detalle')
    await d.getByRole('button', { name: 'Cambiar de habitación' }).click()
    await revisar('cambio')
    await d.getByRole('button', { name: 'Volver' }).click()
    await d.getByRole('button', { name: 'Editar', exact: true }).click()
    await revisar('edicion')
    await cerrar()
    await cerrar()
    await abrirReserva(page, nombre)
    await d.getByRole('button', { name: 'Ver comprobante' }).click()
    await expect(d.getByRole('button', { name: 'Imprimir' })).toBeEnabled()
    await revisar('comprobante')
    await cerrar()
    await cerrar()

    await page.goto('/#/habitaciones')
    await page.getByRole('button', { name: 'Tipos de habitación' }).click()
    await revisar('tipos')
    await cerrar()
    await page.getByRole('button', { name: 'Editar la 8', exact: true }).click()
    await revisar('habitacion')
    await cerrar()
    await page.getByRole('button', { name: 'Bloquear por fechas' }).click()
    await revisar('bloquear')
    await cerrar()
    await api.vaciar('32')
    await api.pedir('POST', '/api/bloqueos', { habitacion: '32', desde: api.hoy, hasta: api.dia(3), motivo: 'Pintura' })
    await page.goto('/#/planilla')
    await page.locator('[data-habitacion="32"] .bar').first().click()
    await revisar('bloqueo')
    await cerrar()
    await page.goto('/#/tablero')
    await page.getByRole('button', { name: /contraseña/i }).click()
    await revisar('clave')
    await cerrar()
    await page.goto('/#/reservas')
    await page.getByRole('button', { name: /Importar/ }).click()
    await revisar('importar')
    await api.vaciar('31', '32')
  })
}
