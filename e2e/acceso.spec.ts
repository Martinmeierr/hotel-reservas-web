import { API, dialogo, expect, test } from './apoyo.ts'

/** Van en orden: la segunda necesita la contraseña que dejó la primera. */
test.describe.configure({ mode: 'serial' })
const NUEVA = 'cuatro palabras bien raras'

test('cambiar la contraseña cierra las demás sesiones y la vieja deja de servir', async ({ page, browser, permitidos }) => {
  permitidos.push(/40[01]/)
  const ingresar = async (clave: string) => fetch(`${API}/api/sesion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clave }) })
  const { token: otro } = (await (await ingresar('12345')).json()) as { token: string }

  await page.goto('/')
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
  const d = dialogo(page)
  const guardar = d.getByRole('button', { name: 'Cambiar contraseña' })
  const llenar = async (actual: string, nueva: string, repetida: string) => {
    await d.getByLabel('Contraseña actual').fill(actual)
    await d.getByLabel('Contraseña nueva').fill(nueva)
    await d.getByLabel('Repetí la nueva').fill(repetida)
    await guardar.click()
  }
  await llenar('12345', 'once letras', 'once letras')
  await expect(d.getByRole('alert')).toContainText('12 caracteres')
  await llenar('12345', NUEVA, `${NUEVA}!`)
  await expect(d.getByRole('alert')).toContainText('no coinciden')
  await llenar('equivocada', NUEVA, NUEVA)
  await expect(d.getByRole('alert')).toContainText(/no es correcta|incorrecta/i)
  await llenar('12345', NUEVA, NUEVA)
  await expect(d).toHaveCount(0)

  // Esta sesión sigue; la otra no.
  await page.getByRole('link', { name: 'Cobros' }).click()
  await expect(page.getByText('Saldo por cobrar')).toBeVisible()
  expect((await fetch(`${API}/api/sesion`, { headers: { Authorization: `Bearer ${otro}` } })).status).toBe(401)
  expect((await ingresar('12345')).status).toBe(401)

  const limpio = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const p = await limpio.newPage()
  await p.goto(page.url())
  await p.getByLabel('Contraseña', { exact: true }).fill(NUEVA)
  await p.getByRole('button', { name: 'Entrar' }).click()
  await expect(p.getByRole('heading', { name: 'Cobros' })).toBeVisible()
  await limpio.close()
})

test('cinco fallos seguidos: cuenta regresiva, y ni la correcta entra mientras tanto', async ({ browser, baseURL }) => {
  const limpio = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const p = await limpio.newPage()
  await p.goto(baseURL ?? '')
  for (let i = 0; i < 5; i++) {
    await expect(p.getByRole('button', { name: 'Entrar' })).toBeEnabled()
    const r = p.waitForResponse((x) => x.url().endsWith('/api/sesion'))
    await p.getByLabel('Contraseña', { exact: true }).fill(`mala-${i}`)
    await p.keyboard.press('Enter')
    await r
    if (await p.getByRole('timer').isVisible()) break
  }
  // Si el quinto fallo todavía responde 401, el siguiente intento ya encuentra la espera.
  if (!(await p.getByRole('timer').isVisible())) {
    await p.getByLabel('Contraseña', { exact: true }).fill(NUEVA)
    await p.keyboard.press('Enter')
  }
  await expect(p.getByRole('timer')).toHaveText(/^(1:00|0:5\d)$/)
  await expect(p.getByRole('button', { name: 'Entrar' })).toBeDisabled()
  const antes = await p.getByRole('timer').textContent()
  await expect(p.getByRole('timer')).not.toHaveText(antes ?? '')
  const directo = await fetch(`${API}/api/sesion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clave: NUEVA }) })
  expect(directo.status).toBe(429)
  await limpio.close()
})
