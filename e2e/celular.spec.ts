import { aviso, dialogo, expect, habitacionAlta, test, unico } from './apoyo.ts'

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
  await habitacionAlta(page).selectOption('34')
  await dialogo(page).getByLabel('Nombre y apellido').fill(nombre)
  await dialogo(page).getByLabel('Monto total ($)').fill('1000')
  await dialogo(page).getByRole('button', { name: 'Guardar reserva' }).tap()
  await page.getByRole('region', { name: 'Llegadas de hoy' }).getByRole('button', { name: new RegExp(nombre) }).tap()
  const caja = await dialogo(page).boundingBox()
  expect(caja?.width).toBeLessThanOrEqual(390)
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
  await page.getByRole('region', { name: 'Llegadas de hoy' }).getByRole('button', { name: new RegExp(nombre) }).tap()
  const pagos = page.getByRole('table', { name: 'Pagos' })
  await expect(pagos).toContainText('1.250.000')
  const entra = () => pagos.evaluate((t) => t.parentElement!.scrollWidth <= t.parentElement!.clientWidth)
  expect(await entra()).toBe(true)
  await pagos.getByRole('button', { name: 'Anular' }).first().tap()
  await expect(pagos.getByRole('button', { name: /Tocá de nuevo/ })).toBeVisible()
  expect(await entra()).toBe(true)
})
