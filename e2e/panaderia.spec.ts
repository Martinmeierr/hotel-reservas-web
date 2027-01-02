import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import type { RespuestaPanaderia } from './simulado/panaderia.ts'
import { conReloj, dialogo, expect, test } from './apoyo.ts'

const MUESTRAS = process.env.MUESTRAS
const muestra = async (p: Page, nombre: string) => { if (MUESTRAS) await p.screenshot({ path: `${MUESTRAS}/${nombre}.png` }) }

/** Con una API en memoria propia: nadie más cambia las medialunas, y nunca se le pide nada a la panadería real. */
async function propia(page: Page) {
  const e = await conReloj(page, '2027-01-05T15:00:00')
  const poner = (d: { respuesta: RespuestaPanaderia; figura?: boolean }) => Object.assign(e.panaderia, d)
  e.panaderia.sesiones.add(e.token)
  poner({ respuesta: 'ok', figura: true })
  return { poner, reservar: (habitacion: string, nombre: string, pax: number) => e.pedir('POST', 'reservas', { habitacion, nombre, entrada: '2027-01-05', salida: '2027-01-07', monto: 100_000, desayuno: true, pax }) }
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
    const e = await propia(page)
    e.reservar('32', 'Pan Uno', 12)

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
    e.poner({ respuesta: 'sin_respuesta', figura: false })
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
    e.poner({ respuesta: 'demora' })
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
    e.poner({ respuesta: 'ok' })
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

    e.reservar('33', 'Pan Dos', 30)
    await page.reload()
    await expect(franja.getByText(/^Faltan \d+ docenas$/)).toBeVisible()
    await revisar('franja-diferencia')
    await franja.getByRole('button', { name: 'Pedir la diferencia' }).click()
    await expect(enviar).toBeEnabled()
    await revisar('ventana-diferencia')
    await cerrar()
  })
}
