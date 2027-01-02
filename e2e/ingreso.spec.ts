import { expect, test } from './apoyo.ts'

test.describe('sin sesión', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('ninguna pantalla se ve sin ingresar', async ({ page }) => {
    for (const p of ['tablero', 'planilla', 'reservas', 'limpieza', 'cobros', 'habitaciones']) {
      await page.goto(`/#/${p}`)
      await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible()
      await expect(page.getByRole('navigation')).toHaveCount(0)
    }
  })

  test('contraseña incorrecta, ingreso, y salir', async ({ page, permitidos }) => {
    permitidos.push(/401/)
    await page.goto('/#/cobros')
    await expect(page.getByLabel('Contraseña', { exact: true })).toBeFocused()
    await page.getByLabel('Contraseña', { exact: true }).fill('no-es-esta')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByRole('alert')).toHaveText('Contraseña incorrecta')
    await page.getByLabel('Contraseña', { exact: true }).fill('12345')
    await page.keyboard.press('Enter')
    // Vuelve a la pantalla que se había pedido.
    await expect(page.getByRole('heading', { name: 'Cobros' })).toBeVisible()

    const token = await page.evaluate(() => localStorage.getItem('hotel-token'))
    const salida = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().endsWith('/api/sesion'))
    await page.getByRole('button', { name: 'Salir' }).click()
    await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible()
    expect((await salida).status()).toBe(204)
    // El token viejo ya no sirve ni volviendo a ponerlo.
    await page.evaluate((t) => localStorage.setItem('hotel-token', t ?? ''), token)
    await page.reload()
    await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible()
  })
})

test('una sesión que vence en medio del uso vuelve al ingreso', async ({ page, permitidos }) => {
  permitidos.push(/401/)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Faltan entrar hoy' })).toBeVisible()
  await page.route('**/api/cobros', (r) => r.fulfill({ status: 401, headers: { 'Access-Control-Allow-Origin': '*' }, json: { error: 'sin_sesion', mensaje: 'Hay que ingresar de nuevo.' } }))
  await page.getByRole('link', { name: 'Cobros' }).click()
  await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('hotel-token'))).toBeNull()
})
