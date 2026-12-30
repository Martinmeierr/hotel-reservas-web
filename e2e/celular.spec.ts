import { aviso, dialogo, expect, habitacionAlta, test, unico } from './apoyo.ts'

test('ninguna pantalla desborda a lo ancho', async ({ page }) => {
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
  await dialogo(page).getByRole('button', { name: 'Guardar reserva' }).tap()
  await page.getByRole('region', { name: 'Llegadas de hoy' }).getByRole('button', { name: new RegExp(nombre) }).tap()
  const caja = await dialogo(page).boundingBox()
  expect(caja?.width).toBeLessThanOrEqual(390)
  await dialogo(page).getByRole('button', { name: 'Hacer check-in' }).tap()
  await expect(dialogo(page).getByText('Alojado')).toBeVisible()
})
