import AxeBuilder from '@axe-core/playwright'
import { larga } from '../src/lib/fechas.ts'
import { dialogo, expect, habitacionAlta, test, unico, elegir, hab } from './apoyo.ts'

const PANTALLAS = ['tablero', 'planilla', 'reservas', 'limpieza', 'cobros', 'habitaciones']

test('tema y menú achicado se recuerdan', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const fondo = () => page.locator('.panel').evaluate((e) => getComputedStyle(e).backgroundColor)
  await expect(page.getByRole('heading', { name: 'Tablero' })).toBeVisible()
  expect(await fondo()).toBe('rgb(255, 255, 255)')
  await page.getByRole('button', { name: 'Ver tema oscuro' }).click()
  await page.getByRole('button', { name: 'Achicar el menú' }).click()
  expect(await fondo()).toBe('rgb(25, 26, 32)')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Agrandar el menú' })).toBeVisible()
  expect(await fondo()).toBe('rgb(25, 26, 32)')
  await expect.poll(async () => (await page.locator('.sb').boundingBox())?.width).toBe(92)
  // Achicado sigue diciendo el nombre de cada ítem.
  await page.getByRole('link', { name: 'Cobros' }).click()
  await expect(page.getByRole('heading', { name: 'Cobros' })).toBeVisible()
  await page.getByRole('button', { name: 'Ver tema claro' }).click()
  await page.getByRole('button', { name: 'Agrandar el menú' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Achicar el menú' })).toBeVisible()
  expect(await fondo()).toBe('rgb(255, 255, 255)')
})

test('sin elección guardada sigue el tema del sistema', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Ver tema claro' })).toBeVisible()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.getByRole('button', { name: 'Ver tema oscuro' })).toBeVisible()
})

test('la fecha sale de la API aunque el reloj del equipo esté mal, y el tablero se refresca solo', async ({ page, api }) => {
  await api.vaciar('31')
  await page.clock.install({ time: new Date('2031-05-05T12:00:00Z') })
  await page.goto('/')
  await expect(page.getByText(larga(api.hoy))).toBeVisible()
  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  await expect(dialogo(page).getByLabel('Entrada', { exact: true })).toHaveValue(api.hoy)
  await page.keyboard.press('Escape')
  const nombre = unico('Cargada Afuera')
  await api.reservar({ habitacion: '31', nombre })
  await expect(page.getByText(nombre)).toHaveCount(0)
  await page.clock.fastForward(31_000)
  await expect(page.getByRole('region', { name: 'Entradas de hoy' }).getByText(nombre)).toBeVisible()
})

test('Escape cierra el diálogo y el foco vuelve a donde estaba', async ({ page }) => {
  await page.goto('/#/reservas')
  const boton = page.getByRole('button', { name: 'Nueva reserva' })
  await expect(boton).toBeEnabled()
  await boton.focus()
  await page.keyboard.press('Enter')
  await expect(dialogo(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialogo(page)).toHaveCount(0)
  await expect(boton).toBeFocused()
})

test('sin conexión: avisa y se recupera al reintentar', async ({ page, permitidos }) => {
  permitidos.push(/ERR_FAILED/)
  await page.route('**/api/cobros', (r) => r.abort())
  await page.goto('/#/cobros')
  await expect(page.getByRole('alert')).toContainText('No hay conexión con el servidor', { timeout: 15_000 })
  await page.unroute('**/api/cobros')
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByText('Saldo por cobrar')).toBeVisible()
})

for (const tema of ['light', 'dark'] as const) {
  test(`accesibilidad en las seis pantallas y los diálogos (${tema})`, async ({ page, api, tipoUnico }) => {
    const { nombre: tipo } = await api.crearTipo(tipoUnico('Tipo'), 2)
    const habitacion = tema === 'light' ? '39' : '40'
    await api.vaciar(habitacion)
    const nombre = unico('Para Mirar')
    const r = await api.reservar({ habitacion, nombre, sena: 1000, medio_sena: 'efectivo', desayuno: true, estacionamiento: 'auto', designacion: tipo })
    await api.accion(r.id, 'checkin')
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
    const revisar = async (donde: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      expect.soft(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), donde).toEqual([])
    }
    for (const p of PANTALLAS) {
      await page.goto(`/#/${p}`)
      await expect(page.getByRole('status').filter({ hasText: 'Cargando' })).toHaveCount(0)
      await revisar(p)
    }
    await page.goto('/#/reservas')
    await page.getByRole('button', { name: 'Nueva reserva' }).click()
    await revisar('alta')
    await dialogo(page).getByLabel('Entrada', { exact: true }).fill(api.dia(220))
    await elegir(habitacionAlta(page), hab(habitacion))
    await elegir(dialogo(page).getByLabel('Designar como', { exact: true }), new RegExp(`^${tipo} · `))
    await dialogo(page).getByRole('button', { name: 'Agregar otra habitación' }).click()
    await revisar('alta con designación')
    if (process.env.MUESTRAS) await dialogo(page).screenshot({ path: `${process.env.MUESTRAS}/alta-${tema}.png` })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: `Abrir la reserva de ${nombre}` }).click()
    await expect(dialogo(page).getByText('Huésped', { exact: true })).toBeVisible()
    await revisar('detalle')
    await dialogo(page).getByRole('button', { name: 'Editar' }).click()
    await dialogo(page).getByLabel('Monto total ($)').fill('')
    await expect(dialogo(page).getByText(/Falta el monto/)).toBeVisible()
    await revisar('edición con error')
    await page.goto('/#/reservas')
    await page.reload()
    await page.getByRole('button', { name: 'Importar Excel' }).click()
    await revisar('importar')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
    await revisar('contraseña')
    await page.keyboard.press('Escape')
    await page.goto('/#/habitaciones')
    await page.getByRole('button', { name: 'Tipos de habitación' }).click()
    await dialogo(page).getByRole('button', { name: 'Agregar' }).click()
    await dialogo(page).getByRole('listitem', { name: tipo, exact: true }).getByRole('button', { name: 'Editar' }).click()
    await revisar('tipos')
    if (process.env.MUESTRAS) await dialogo(page).screenshot({ path: `${process.env.MUESTRAS}/tipos-${tema}.png` })
    await page.reload()
    await page.getByRole('button', { name: `Editar la ${habitacion}`, exact: true }).click()
    await dialogo(page).getByRole('button', { name: 'Crear un tipo' }).click()
    await revisar('editar habitación')
  })
}
