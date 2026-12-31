import AxeBuilder from '@axe-core/playwright'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { numerica } from '../src/lib/fechas.ts'
import { abrirReserva, type Api, aviso, comprobante, dialogo, elegir, expect, test, unico } from './apoyo.ts'

/* Con habitaciones que ningún otro archivo usa. */
test.describe.configure({ mode: 'default' })

/** Con MUESTRAS=carpeta deja ahí las capturas. */
const MUESTRAS = process.env.MUESTRAS
if (MUESTRAS) mkdirSync(MUESTRAS, { recursive: true })
const HABITACION = '40'

const d = (p: Page) => dialogo(p)
const dato = (p: Page, que: string) => d(p).getByText(que, { exact: true }).locator('+ dd')
const editor = (p: Page) => d(p).getByRole('form', { name: /Editar seña|Cargar seña/ })
const monto = (p: Page) => d(p).getByLabel('Monto de la seña ($)')
const guardar = (p: Page) => d(p).getByRole('button', { name: 'Guardar seña' })
const abrirEditor = (p: Page) => d(p).getByRole('button', { name: /^(Editar|Cargar) seña$/ }).click()

async function preparar(api: Api, datos: object = { sena: 20_000, medio_sena: 'efectivo' }) {
  await api.vaciar(HABITACION)
  const nombre = MUESTRAS ? 'Martin Prueba' : unico('Seña')
  const r = await api.reservar({ habitacion: HABITACION, nombre, entrada: api.dia(5), salida: api.dia(9), monto: 65_000, ...datos })
  return { nombre, r }
}

test('el circuito completo: corregir, cargar, quitar, y que se vea en todos lados', async ({ page, api }) => {
  const { nombre, r } = await preparar(api)
  await abrirReserva(page, nombre)
  await expect(dato(page, 'Seña')).toContainText(`Efectivo · ${numerica(api.fecha)}`)
  await abrirEditor(page)
  await monto(page).fill('30000')
  await expect(editor(page)).toContainText(/Saldo nuevo: \$\s35\.000/)
  await elegir(d(page).getByLabel('Medio de la seña'), 'Transferencia')
  await guardar(page).click()
  await aviso(page, /Seña guardada: \$\s30\.000/)
  await expect(dato(page, 'Saldo')).toContainText(/35\.000/)
  await expect(d(page).getByRole('table', { name: 'Pagos' }).getByRole('button', { name: 'Anular' })).toHaveCount(0)

  await d(page).getByRole('button', { name: 'Ver comprobante' }).click()
  await expect(comprobante(page).getByRole('article')).toContainText(/Saldo \$\s35\.000\$\s30\.000/)
  await comprobante(page).getByRole('button', { name: 'Cerrar' }).click()

  await abrirEditor(page)
  await monto(page).fill('0')
  await guardar(page).click()
  await d(page).getByRole('button', { name: /¿Quitar la seña\? Tocá de nuevo/ }).click()
  await expect(dato(page, 'Saldo')).toContainText(/65\.000/)
  await abrirEditor(page)
  await monto(page).fill('20000')
  await expect(editor(page)).toContainText('Elegí el medio de pago')
  await elegir(d(page).getByLabel('Medio de la seña'), 'Efectivo')
  await guardar(page).click()
  await expect(dato(page, 'Saldo')).toContainText(/45\.000/)

  await d(page).getByRole('button', { name: 'Ver historial de cambios' }).click()
  await expect(d(page).getByText(/Importe: \$\s20\.000 → \$\s30\.000 · Medio: Efectivo → Transferencia/)).toBeVisible()
  await expect(d(page).getByText(/Importe: \$\s30\.000 → sin seña/)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.goto('/#/cobros')
  await expect(page.getByRole('row').filter({ hasText: nombre })).toContainText(/\$\s45\.000/)
  expect(await api.ver(r.id)).toMatchObject({ sena: 20_000, saldo: 45_000 })
})

test('otra persona la cambia mientras se edita: avisa, y se guarda sobre el valor nuevo', async ({ page, api, permitidos }) => {
  permitidos.push(/409/)
  const { nombre, r } = await preparar(api)
  await abrirReserva(page, nombre)
  await abrirEditor(page)
  await monto(page).fill('30000')
  await api.pedir('PUT', `/api/reservas/${r.id}/sena`, { importe: 25_000, medio: 'tarjeta', anterior: 20_000 })
  await guardar(page).click()
  await expect(editor(page).getByRole('alert')).toContainText(/La seña cambió mientras la editabas: ahora es de \$ 25\.000\. Revisala y volvé a guardar\./)
  await expect(dato(page, 'Seña')).toContainText(/25\.000Tarjeta/)
  await expect(monto(page)).toHaveValue('30.000')
  expect((await api.ver(r.id)).sena).toBe(25_000)
  await guardar(page).click()
  await expect(dato(page, 'Seña')).toContainText(/30\.000/)
  expect((await api.ver(r.id)).sena).toBe(30_000)
})

test('se corta la red después de guardar: lo comprueba sin mandarlo de nuevo', async ({ page, api, permitidos }) => {
  permitidos.push(/ERR_|Failed to (load|fetch)/)
  const { nombre, r } = await preparar(api)
  await abrirReserva(page, nombre)
  await abrirEditor(page)
  await monto(page).fill('30000')
  let envios = 0
  await page.route(/\/sena$/, async (ruta) => {
    if (ruta.request().method() !== 'PUT') return ruta.continue()
    envios++
    await ruta.fetch()
    await ruta.abort('connectionreset')
  })
  await guardar(page).click()
  await aviso(page, /Seña guardada/)
  await expect(editor(page)).toHaveCount(0)
  expect(envios).toBe(1)
  expect((await api.ver(r.id)).sena).toBe(30_000)
})

test('cancelada: se corrige con confirmación', async ({ page, api }) => {
  const { nombre, r } = await preparar(api)
  await api.accion(r.id, 'cancelar')
  await abrirReserva(page, nombre, 'Canceladas')
  await abrirEditor(page)
  await monto(page).fill('15000')
  await guardar(page).click()
  await d(page).getByRole('button', { name: /está cancelada\. ¿Guardar igual\? Tocá de nuevo/ }).click()
  await expect(dato(page, 'Seña')).toContainText(/15\.000/)
  expect((await api.ver(r.id)).sena).toBe(15_000)
})

test('mientras se imprime, la página se llama como el archivo; después vuelve', async ({ page, api }) => {
  const { nombre } = await preparar(api)
  // `print` de Chromium sin ventana no frena: así también se comprueba ese caso.
  await page.addInitScript(() => {
    window.print = () => { (window as unknown as { titulo: string }).titulo = document.title }
  })
  await abrirReserva(page, nombre)
  await d(page).getByRole('button', { name: 'Ver comprobante' }).click()
  const titulo = `Comprobante - ${nombre} - ${numerica(api.dia(5)).replaceAll('/', '-')}`
  await expect(page.getByRole('dialog', { name: titulo })).toBeVisible()
  const antes = await page.title()
  await comprobante(page).getByRole('button', { name: 'Imprimir' }).click()
  await comprobante(page).getByRole('button', { name: 'Entendido, imprimir' }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { titulo?: string }).titulo)).toBe(titulo)
  expect(await page.title()).toBe(titulo)
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  expect(await page.title()).toBe(antes)
})

for (const tema of ['light', 'dark'] as const) {
  for (const [ancho, alto] of [[1366, 640], [390, 760]] as const) {
    test(`el editor entra y es accesible (${tema}, ${ancho}×${alto})`, async ({ page, api, permitidos }) => {
      permitidos.push(/409/)
      await page.setViewportSize({ width: ancho, height: alto })
      await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
      const revisar = async (donde: string) => {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
        expect.soft(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), donde).toEqual([])
        expect.soft(await d(page).locator('.mdl-b').evaluate((e) => e.scrollWidth <= e.clientWidth), `${donde}: sin desplazarse de costado`).toBe(true)
      }
      const foto = async (que: string) => {
        if (MUESTRAS) await page.screenshot({ path: join(MUESTRAS, `${que}-${tema}-${ancho}x${alto}.png`) })
      }
      const { nombre, r } = await preparar(api)
      await abrirReserva(page, nombre)
      await revisar('en reposo')
      await foto('sena-reposo')
      await abrirEditor(page)
      await monto(page).fill('30000')
      await expect(guardar(page)).toBeInViewport()
      await revisar('editando')
      await foto('sena-editando')
      await api.pedir('PUT', `/api/reservas/${r.id}/sena`, { importe: 25_000, medio: 'tarjeta', anterior: 20_000 })
      await guardar(page).click()
      await expect(editor(page).getByRole('alert')).toBeVisible()
      await revisar('error')
      await foto('sena-error')
      await d(page).getByRole('button', { name: 'Cancelar', exact: true }).click()
      await abrirEditor(page)
      await monto(page).fill('0')
      await guardar(page).click()
      await d(page).getByRole('button', { name: /Tocá de nuevo/ }).click()
      await expect(d(page).getByRole('button', { name: 'Cargar seña' })).toBeVisible()
      await foto('sena-sin')
      await api.accion(r.id, 'cancelar')
      await page.keyboard.press('Escape')
      await abrirReserva(page, nombre, 'Canceladas')
      await abrirEditor(page)
      await monto(page).fill('10000')
      await elegir(d(page).getByLabel('Medio de la seña'), 'Efectivo')
      await guardar(page).click()
      await revisar('cancelada')
      await foto('sena-cancelada')
    })
  }
}
