import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import type { RespuestaPanaderia } from './simulado/panaderia.ts'
import { Api, API, dialogo, expect, test, unico } from './apoyo.ts'

const MUESTRAS = process.env.MUESTRAS
const muestra = async (p: Page, nombre: string) => { if (MUESTRAS) await p.screenshot({ path: `${MUESTRAS}/${nombre}.png` }) }
// La panadería de mentira sólo está en el simulado: contra la API real no se prueba, para no pedir nada.
test.skip(process.env.HOTEL_E2E !== 'simulado', 'sólo contra la API simulada')
// Comparten los pedidos del día.
test.describe.configure({ mode: 'serial' })

const panaderia = (api: Api, d: { configurada?: boolean; respuesta?: RespuestaPanaderia; figura?: boolean; olvidar?: boolean }) =>
  fetch(`${API}/_prueba/panaderia`, { method: 'POST', headers: { Authorization: `Bearer ${api.token}` }, body: JSON.stringify(d) })

/** Una sesión propia: la panadería queda configurada sólo para esta pantalla. */
async function sesionPropia(page: Page) {
  const r = await fetch(`${API}/api/sesion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clave: '12345', dispositivo: 'panaderia' }) })
  const { token } = (await r.json()) as { token: string }
  await page.addInitScript((t) => localStorage.setItem('hotel-token', t), token)
  const api = new Api(token)
  const s = await api.pedir<{ hoy: string }>('GET', '/api/sesion')
  api.hoy = s.hoy
  await panaderia(api, { configurada: true, respuesta: 'ok', figura: true, olvidar: true })
  return api
}

async function accesible(page: Page, donde: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect.soft(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), donde).toEqual([])
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${donde}: a lo ancho`).toBeLessThanOrEqual(0)
  const cuerpo = page.locator('dialog .mdl-b')
  if (await cuerpo.count()) expect.soft(await cuerpo.evaluate((e) => e.scrollWidth - e.clientWidth), `${donde}: la ventana`).toBeLessThanOrEqual(0)
}

const VISTAS = [
  { nombre: 'claro', tema: 'light', ancho: 1366, alto: 820 },
  { nombre: 'oscuro', tema: 'dark', ancho: 1366, alto: 820 },
  { nombre: 'celular-claro', tema: 'light', ancho: 390, alto: 844 },
  { nombre: 'celular-oscuro', tema: 'dark', ancho: 390, alto: 844 },
] as const

for (const vista of VISTAS) {
  test(`pedido a la panadería (${vista.nombre})`, async ({ page }) => {
    await page.setViewportSize({ width: vista.ancho, height: vista.alto })
    await page.emulateMedia({ colorScheme: vista.tema, reducedMotion: 'reduce' })
    const api = await sesionPropia(page)
    await api.vaciar('32', '33')
    await api.reservar({ habitacion: '32', nombre: unico('Pan Uno'), desayuno: true, pax: 12 })

    const revisar = async (estado: string) => {
      await accesible(page, estado)
      await muestra(page, `${estado}-${vista.nombre}`)
    }
    const franja = page.getByRole('region', { name: 'Medialunas' })
    const d = dialogo(page)
    const enviar = d.getByRole('button', { name: /Enviar/ })
    const cerrar = () => d.getByRole('button', { name: 'Cerrar' }).first().click()
    const mandar = async () => {
      await enviar.click()
      await expect(enviar).toHaveText('¿Enviar? Tocá de nuevo')
      await expect(enviar).not.toHaveAttribute('aria-disabled', 'true')
      await enviar.click()
      await expect(d).toHaveCount(0)
    }
    const armar = franja.getByRole('button', { name: /Armar pedido|Pedir la diferencia/ })
    await page.goto('/#/tablero')

    await revisar('franja-antes')
    await panaderia(api, { respuesta: 'sin_respuesta', figura: false })
    await armar.click()
    await expect(d.getByRole('textbox', { name: 'Medialunas de manteca (docenas)' })).toBeVisible()
    await revisar('ventana')
    await d.getByRole('switch', { name: 'Pedir pan' }).check()
    await d.getByRole('textbox', { name: 'Pan sin marcar (kg)' }).fill('3')
    await enviar.click()
    await revisar('ventana-confirmar')
    await expect(enviar).not.toHaveAttribute('aria-disabled', 'true')
    await enviar.click()
    await expect(d).toHaveCount(0)
    await expect(franja.getByText('No sabemos si el pedido llegó')).toBeVisible()
    await revisar('franja-sin-respuesta')
    await panaderia(api, { respuesta: 'demora' })
    const no = franja.getByRole('button', { name: /No llegó/ })
    await no.click()
    await expect(no).not.toHaveAttribute('aria-disabled', 'true')
    await franja.getByRole('button', { name: /¿No llegó\?/ }).click()
    await expect(franja.getByText('El pedido no se guardó')).toBeVisible()
    await expect(franja).toBeFocused()
    await revisar('franja-rechazado')
    await armar.click()
    await mandar()
    await expect(franja.getByText('Pedido en cola para enviar')).toBeVisible()
    await revisar('franja-en-cola')
    await panaderia(api, { respuesta: 'ok' })
    // Con algo en camino se refresca solo.
    await expect(franja.getByText(/^Pedido enviado hoy a las/)).toBeVisible()
    await revisar('franja-enviado')
    await franja.getByRole('button', { name: 'Ver pedido' }).click()
    await d.getByRole('button', { name: 'Historial de pedidos' }).click()
    await expect(d.getByRole('table', { name: 'Historial de pedidos' })).toBeVisible()
    await revisar('historial')
    await d.getByRole('table', { name: 'Historial de pedidos' }).scrollIntoViewIfNeeded()
    await muestra(page, `historial-tabla-${vista.nombre}`)
    await cerrar()

    await franja.getByRole('button', { name: 'Hacer otro pedido' }).click()
    await expect(d.getByRole('textbox', { name: 'Medialunas de manteca (docenas)' })).toHaveValue('0')
    await expect(enviar).toBeDisabled()
    await revisar('ventana-otro')
    await d.getByRole('switch', { name: 'Pedir pan' }).check()
    await d.getByRole('textbox', { name: 'Pan sin marcar (kg)' }).fill('1,5')
    await mandar()
    await expect(franja.getByText(/1,5 kg de pan \(en 2 pedidos\)/)).toBeVisible()
    await revisar('franja-dos-pedidos')

    await api.reservar({ habitacion: '33', nombre: unico('Pan Dos'), desayuno: true, pax: 30 })
    await page.reload()
    await expect(franja.getByText(/^Faltan \d+ docenas$/)).toBeVisible()
    await revisar('franja-diferencia')
    await franja.getByRole('button', { name: 'Pedir la diferencia' }).click()
    await expect(enviar).toBeEnabled()
    await revisar('ventana-diferencia')
    await cerrar()
    await franja.getByRole('button', { name: 'Ver pedido' }).waitFor()
    await panaderia(api, { configurada: false })
    await api.vaciar('32', '33')
  })
}
