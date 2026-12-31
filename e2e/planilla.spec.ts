import { mesDe, nombreMes, sumarMeses } from '../src/lib/fechas.ts'
import { dialogo, expect, habitacionAlta, test, unico } from './apoyo.ts'

test('las barras van de mediodía a mediodía y un recambio se toca', async ({ page, api }) => {
  await api.vaciar('19')
  const mes = sumarMeses(mesDe(api.hoy), 2)
  const [a, b] = [unico('Primera'), unico('Segunda')]
  await api.reservar({ habitacion: '19', nombre: a, entrada: `${mes}-05`, salida: `${mes}-08` })
  await api.reservar({ habitacion: '19', nombre: b, entrada: `${mes}-08`, salida: `${mes}-10` })
  await page.goto(`/#/planilla?mes=${mes}`)
  await expect(page.getByRole('heading', { name: nombreMes(mes) })).toBeVisible()
  const pista = page.locator('[data-habitacion="19"] .pl-track')
  const caja = async (l: ReturnType<typeof page.locator>) => (await l.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
  const [base, uno, dos] = [await caja(pista), await caja(page.getByRole('button', { name: new RegExp(`^${a}`) })), await caja(page.getByRole('button', { name: new RegExp(`^${b}`) }))]
  expect(uno.x - base.x).toBeCloseTo(4.5 * 34 + 1, 0)
  expect(uno.width).toBeCloseTo(3 * 34 - 3, 0)
  expect(dos.x - (uno.x + uno.width)).toBeCloseTo(3, 0)

  // Tocar la barra abre la reserva.
  await page.getByRole('button', { name: new RegExp(`^${a}`) }).click()
  await expect(dialogo(page).getByText(a)).toBeVisible()
  await page.keyboard.press('Escape')
  // Tocar un vacío abre el alta con la habitación y el día puestos.
  await pista.click({ position: { x: 14 * 34 + 10, y: 16 } })
  await expect(dialogo(page).getByLabel('Entrada', { exact: true })).toHaveValue(`${mes}-15`)
  await expect(dialogo(page).getByLabel('Salida', { exact: true })).toHaveValue(`${mes}-16`)
  await expect(habitacionAlta(page)).toHaveValue('19')
})

test('cambiar de mes y volver a hoy; el mes sobrevive a recargar', async ({ page, api }) => {
  const mes = mesDe(api.hoy)
  await page.goto('/#/planilla')
  await expect(page.getByRole('heading', { name: nombreMes(mes) })).toBeVisible()
  await expect(page.locator('.pl-head .hoy')).toHaveText(new RegExp(`^${Number(api.hoy.slice(8))}\\D`))
  await page.getByRole('button', { name: 'Mes siguiente' }).click()
  await expect(page.getByRole('heading', { name: nombreMes(sumarMeses(mes, 1)) })).toBeVisible()
  await expect(page.locator('.pl-head .hoy')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: nombreMes(sumarMeses(mes, 1)) })).toBeVisible()
  await page.getByRole('button', { name: 'Hoy', exact: true }).click()
  await expect(page.getByRole('heading', { name: nombreMes(mes) })).toBeVisible()
})

test('la columna de habitaciones y los días quedan fijos al desplazarse', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 })
  await page.goto('/#/planilla')
  const marco = page.getByRole('region', { name: /Planilla de/ })
  await expect(page.locator('.pl-row').first()).toBeVisible()
  await marco.evaluate((e) => e.scrollTo(300, 400))
  const m = await marco.boundingBox()
  const esquina = await page.locator('.pl-head .pl-lab').boundingBox()
  const etiqueta = await page.locator('[data-habitacion="28"] .pl-lab').boundingBox()
  expect(Math.abs((esquina?.x ?? 0) - (m?.x ?? 99))).toBeLessThan(4)
  expect(Math.abs((esquina?.y ?? 0) - (m?.y ?? 99))).toBeLessThan(4)
  expect(Math.abs((etiqueta?.x ?? 0) - (m?.x ?? 99))).toBeLessThan(4)
})

test('el mes entero se imprime en una sola hoja A4 apaisada', async ({ page }) => {
  await page.goto('/#/planilla?mes=2027-01')
  await expect(page.locator('.pl-row')).toHaveCount(45)
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1')
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  const [, ancho, alto] = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(pdf) ?? []
  expect(Number(ancho)).toBeCloseTo(842, -1)
  expect(Number(alto)).toBeCloseTo(595, -1)
  // Nada queda cortado: la grilla entra en los 283 × 196 mm útiles.
  await page.emulateMedia({ media: 'print' })
  const caja = await page.locator('.pl-wrap').evaluate((e) => ({ ancho: e.scrollWidth, alto: e.getBoundingClientRect().bottom - (document.querySelector('.pl-bar')?.getBoundingClientRect().top ?? 0) }))
  const mm = 96 / 25.4
  expect(caja.ancho).toBeLessThanOrEqual(283 * mm)
  expect(caja.alto).toBeLessThanOrEqual(196 * mm)
})
