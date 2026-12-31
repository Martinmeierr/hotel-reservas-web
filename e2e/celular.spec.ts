import { aviso, cerrarComprobante, dialogo, expect, habitacionAlta, test, unico, elegir, hab } from './apoyo.ts'

test('ninguna pantalla desborda a lo ancho', async ({ page, api }) => {
  await api.vaciar('135')
  await api.reservar({ habitacion: '135', nombre: unico('Con Cochera'), desayuno: true, estacionamiento: 'camioneta' })
  for (const p of ['tablero', 'planilla', 'reservas', 'limpieza', 'cobros', 'habitaciones']) {
    await page.goto(`/#/${p}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Cargando' })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth), p).toBeLessThanOrEqual(390)
  }
})

test('limpieza desde el celular: botones grandes y a un toque', async ({ page, api }) => {
  await api.vaciar('33')
  const r = await api.saleHoy('33', unico('Salió Recién'))
  await api.accion(r.id, 'checkout')
  await page.goto('/')
  await page.getByRole('link', { name: 'Limpieza', exact: true }).tap()
  const boton = page.getByRole('article', { name: 'Habitación 33', exact: true }).getByRole('button', { name: 'Marcar lista' })
  expect((await boton.boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await boton.tap()
  await aviso(page, 'La 33 quedó lista')
})

test('cargar una reserva y hacer el check-in', async ({ page, api }) => {
  await api.vaciar('34')
  const nombre = unico('Desde El Celular')
  await page.goto('/')
  await page.getByRole('button', { name: 'Nueva reserva' }).tap()
  await elegir(habitacionAlta(page), hab('34'))
  await dialogo(page).getByLabel('Nombre', { exact: true }).fill(nombre)
  await dialogo(page).getByLabel('Precio total de la estadía ($)').fill('1000')
  await dialogo(page).getByRole('button', { name: 'Guardar reserva' }).tap()
  await cerrarComprobante(page)
  await page.getByRole('region', { name: 'Entradas de hoy' }).getByRole('button', { name: new RegExp(nombre) }).tap()
  // Pantalla completa.
  expect(await dialogo(page).locator('.mdl-caja').boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 })
  await dialogo(page).getByRole('button', { name: 'Hacer check-in' }).tap()
  await expect(dialogo(page).getByText('Alojado')).toBeVisible()
})

test('la pantalla actual queda a la vista en el menú y los pagos entran en el detalle', async ({ page, api }) => {
  await page.goto('/#/habitaciones')
  await expect(page.getByRole('link', { name: 'Habitaciones' })).toBeInViewport({ ratio: 0.99 })
  await api.vaciar('38')
  const nombre = unico('Paga En Partes')
  const r = await api.reservar({ habitacion: '38', nombre, monto: 9_000_000, sena: 1_000_000, medio_sena: 'transferencia' })
  await api.pedir('POST', `/api/reservas/${r.id}/pagos`, { importe: 1_250_000, medio: 'transferencia' })
  await page.goto('/#/tablero')
  await page.getByRole('region', { name: 'Entradas de hoy' }).getByRole('button', { name: new RegExp(nombre) }).tap()
  const pagos = page.getByRole('table', { name: 'Pagos' })
  await expect(pagos).toContainText('1.250.000')
  const entra = () => pagos.evaluate((t) => t.parentElement!.scrollWidth <= t.parentElement!.clientWidth)
  expect(await entra()).toBe(true)
  await pagos.getByRole('button', { name: 'Anular' }).first().tap()
  await expect(pagos.getByRole('button', { name: /Tocá de nuevo/ })).toBeVisible()
  expect(await entra()).toBe(true)
})

test('tipos de habitación desde el celular: entra en la pantalla y se maneja a un toque', async ({ page, api, tipoUnico }) => {
  const { nombre } = await api.crearTipo(tipoUnico('Cuádruple Superior Con Vista Al Patio'))
  await page.goto('/#/habitaciones')
  await page.getByRole('button', { name: 'Tipos de habitación' }).tap()
  const d = dialogo(page)
  const fila = d.getByRole('listitem', { name: nombre, exact: true })
  await fila.getByRole('button', { name: 'Editar' }).tap()
  await expect(d.getByLabel(`Nombre nuevo de ${nombre}`)).toBeFocused()
  expect(await d.locator('.mdl-b').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
  await fila.getByRole('button', { name: 'Cancelar' }).tap()
  await fila.getByRole('button', { name: 'Borrar' }).tap()
  await d.getByRole('button', { name: 'Tocá de nuevo para confirmar' }).tap()
  await expect(fila).toHaveCount(0)
})

test('celular: alta de dos habitaciones y su comprobante, sin que nada se salga de la pantalla', async ({ page, api, tipoUnico }) => {
  const [doble, triple] = [await api.crearTipo(tipoUnico('Doble Std'), 2), await api.crearTipo(tipoUnico('Triple Con Vista Al Patio'), 3)]
  await api.vaciar('33', '34')
  const nombre = unico('Grupo Celular')
  await page.goto('/')
  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  const d = dialogo(page)
  const entra = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const parte of ['.mdl-caja', '.mdl-b']) expect(await d.locator(parte).evaluate((e) => e.scrollWidth <= e.clientWidth), parte).toBe(true)
  }
  const muestra = async (n: string) => { if (process.env.MUESTRAS) await page.screenshot({ path: `${process.env.MUESTRAS}/celular-${n}.png` }) }
  await d.getByLabel('Entrada', { exact: true }).fill(api.dia(130))
  await d.getByLabel('Salida', { exact: true }).fill(api.dia(132))
  await elegir(habitacionAlta(page), hab('33'))
  await d.getByRole('button', { name: 'Agregar otra habitación' }).click()
  await elegir(d.getByLabel('Habitación 2', { exact: true }), hab('34'))
  await elegir(d.getByLabel('Designar como', { exact: true }), new RegExp(`^${doble.nombre} · `))
  await elegir(d.getByLabel('Designar la habitación 2 como'), new RegExp(`^${triple.nombre} · `))
  await expect(d.getByLabel('Pax', { exact: true })).toHaveValue('5')
  await entra()
  await muestra('alta')
  await d.getByLabel('Nombre', { exact: true }).fill(nombre)
  await d.getByLabel('Precio total de la estadía ($)').fill('120000')
  await d.getByText('Datos para el comprobante').click()
  await entra()
  await d.getByLabel('Patente').scrollIntoViewIfNeeded()
  await muestra('alta-opcionales')
  await d.getByRole('button', { name: 'Guardar reserva' }).click()
  // Mismas fechas: un solo papel para las dos, y sin decir cuáles son.
  await expect(d.getByRole('article')).toHaveCount(1)
  await expect(d.getByRole('article')).not.toContainText(/\b3[34]\b/)
  await entra()
  await muestra('comprobante')
  await cerrarComprobante(page)
  await page.goto('/#/reservas')
  await page.getByLabel('Buscar reservas').fill(nombre)
  await page.getByRole('button', { name: `Abrir la reserva de ${nombre}, habitación 33` }).click()
  await expect(d.getByText('Reservadas juntas')).toBeVisible()
  await entra()
  await d.getByText('Reservadas juntas').scrollIntoViewIfNeeded()
  await muestra('detalle-grupo')
})

test('la planilla en el celular: los controles entran y la grilla se desplaza sola', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto('/#/planilla?desde=2027-01-20&hasta=2027-03-20')
    await expect(page.locator('.pl-row')).toHaveCount(45)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    const m = page.getByRole('region', { name: /^Planilla del/ })
    expect(await m.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true)
    // iOS agranda la pantalla al enfocar un campo con letra de menos de 16 px.
    for (const c of ['Desde', 'Hasta']) {
      const campo = page.getByLabel(c, { exact: true })
      expect(await campo.evaluate((e) => Number.parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16)
      expect((await campo.boundingBox())?.height).toBeGreaterThanOrEqual(40)
    }
    if (process.env.MUESTRAS) await page.screenshot({ path: `${process.env.MUESTRAS}/celular-${colorScheme}.png`, fullPage: true })
  }
})

test('celular: los selectores abren el desplegable del teléfono, con el campo cerrado igual al del sistema', async ({ page, api }) => {
  await api.vaciar('35')
  await api.reservar({ habitacion: '35', nombre: 'Laura Núñez', entrada: api.dia(410), salida: api.dia(413) }).catch(() => undefined)
  await page.goto('/')
  await page.getByRole('button', { name: 'Nueva reserva' }).tap()
  await dialogo(page).getByLabel('Entrada', { exact: true }).fill(api.dia(410))
  const campo = habitacionAlta(page)
  await expect(campo.locator('option', { hasText: '(ocupada: Laura Núñez)' })).toBeDisabled()
  expect(await campo.evaluate((e) => e.tagName)).toBe('SELECT')
  await expect(campo).toHaveCSS('height', '44px')
  await expect(campo).toHaveCSS('font-size', '16px')
  await expect(campo).toHaveCSS('padding-left', '14px')
  await expect(campo).toHaveCSS('appearance', 'none')
  await expect(campo).toHaveCSS('border-top-style', 'solid')
  await expect(campo).toHaveText(/Elegir habitación…/)
  if (process.env.MUESTRAS) await page.screenshot({ path: `${process.env.MUESTRAS}/celular-selectores.png` })
})
