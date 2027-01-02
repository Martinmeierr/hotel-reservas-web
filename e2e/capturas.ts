/** Pantallazos de todas las pantallas con datos inventados. Uso: node e2e/capturas.ts <url> <carpeta> */
import { chromium, expect } from '@playwright/test'

const [url = 'http://127.0.0.1:5173', carpeta = 'capturas'] = process.argv.slice(2)
const navegador = await chromium.launch()
for (const tema of ['claro', 'oscuro'] as const) {
  for (const [equipo, viewport] of [['escritorio', { width: 1440, height: 900 }], ['celular', { width: 390, height: 844 }]] as const) {
    const contexto = await navegador.newContext({ viewport, deviceScaleFactor: equipo === 'celular' ? 2 : 1, locale: 'es-AR', colorScheme: tema === 'oscuro' ? 'dark' : 'light' })
    const p = await contexto.newPage()
    p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${tema} ${equipo}]`, m.text()))
    p.on('pageerror', (e) => console.log(`[${tema} ${equipo}]`, e.message))
    const foto = (n: string) => p.screenshot({ path: `${carpeta}/${n}-${tema}-${equipo}.png` })
    await p.goto(url)
    await p.getByLabel('Contraseña', { exact: true }).waitFor()
    await p.waitForTimeout(300)
    await foto('0-ingreso')
    await p.getByLabel('Contraseña', { exact: true }).fill(process.env.HOTEL_CLAVE ?? '12345')
    await p.getByRole('button', { name: 'Entrar' }).click()
    await p.getByRole('heading', { name: 'Faltan entrar hoy' }).waitFor()
    for (const [i, s] of ['tablero', 'planilla', 'reservas', 'limpieza', 'cobros', 'habitaciones'].entries()) {
      await p.goto(`${url}/#/${s}`)
      await expect(p.getByText('Cargando…')).toHaveCount(0)
      await p.waitForTimeout(500)
      await foto(`${i + 1}-${s}`)
    }
    await p.getByRole('button', { name: 'Nueva reserva' }).click()
    await p.getByLabel('Habitación', { exact: true }).click()
    await p.getByRole('option').nth(5).click({ timeout: 1500 }).catch(() => undefined)
    await p.waitForTimeout(500)
    await foto('7-alta')
    await p.keyboard.press('Escape')
    await p.goto(`${url}/#/tablero`)
    await p.locator('.row').first().click()
    await p.waitForTimeout(500)
    await foto('8-detalle')
    if (equipo === 'escritorio') {
      await p.keyboard.press('Escape')
      await p.getByRole('button', { name: 'Achicar el menú' }).click()
      await p.waitForTimeout(400)
      await foto('9-menu-achicado')
    }
    await contexto.close()
  }
}
await navegador.close()
