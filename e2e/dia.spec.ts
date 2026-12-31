import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { descartar, dialogo, expect, test } from './apoyo.ts'
import { crearSimulado } from './simulado/simulado.ts'

/**
 * Estas pruebas necesitan mover el reloj de la API sin molestar a las demás: cada una atiende sus pedidos
 * con su propia API en memoria, también cuando el resto corre contra la real.
 */
async function conReloj(page: Page, inicio: string) {
  const reloj = { ahora: inicio }
  const api = crearSimulado({ momento: () => new Date(`${reloj.ahora}-03:00`) })
  const { token } = api.atender('POST', '/api/sesion', { clave: '12345' }).cuerpo as { token: string }
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }
  await page.route((u) => u.pathname.startsWith('/api/'), async (r) => {
    const p = r.request()
    if (p.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': 'authorization, content-type' } })
    const u = new URL(p.url())
    const x = api.atender(p.method(), u.pathname + u.search, p.postDataJSON() ?? undefined, token)
    return r.fulfill({ status: x.estado, headers: cors, ...(x.cuerpo !== undefined && { json: x.cuerpo }) })
  })
  const pedir = <T = { id: number }>(metodo: string, ruta: string, cuerpo?: unknown): T => {
    const x = api.atender(metodo, `/api/${ruta}`, cuerpo, token)
    if (x.estado >= 400) throw new Error(JSON.stringify(x.cuerpo))
    return x.cuerpo as T
  }
  return {
    reloj, pedir,
    reservar: (habitacion: string, nombre: string, entrada: string, salida: string) => pedir('POST', 'reservas', { habitacion, nombre, entrada, salida, monto: 90_000, sena: 30_000, medio_sena: 'efectivo' }).id,
    accion: (id: number, a: string) => pedir('POST', `reservas/${id}/${a}`),
  }
}

test('a las 10 en punto todo pasa al día nuevo, sin recargar y sin perder el formulario', async ({ page }) => {
  const e = await conReloj(page, '2028-02-28T15:00:00')
  e.accion(e.reservar('5', 'Sale A La Mañana', '2028-02-28', '2028-02-29'), 'checkin')
  e.reservar('4', 'Entra El Bisiesto', '2028-02-29', '2028-03-02')
  e.reloj.ahora = '2028-02-29T09:58:00'
  await page.clock.install()
  await page.goto('/#/planilla')
  const barra = page.getByRole('button', { name: /^Entra El Bisiesto/ })
  await expect(page.locator('.pl-dias .hoy')).toHaveText(/^28/)
  await expect(barra).not.toHaveAccessibleName(/entra hoy/)
  await page.getByRole('link', { name: 'Tablero' }).click()
  await expect(page.getByText('Lunes, 28 de febrero de 2028. El día cambia a las 10:00.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Entradas de hoy' })).not.toContainText('Entra El Bisiesto')
  await expect(page.getByRole('region', { name: 'Entran después de las 10' })).toContainText('Entra El Bisiesto')

  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  await dialogo(page).getByLabel('Nombre', { exact: true }).fill('A Medio Cargar')
  await dialogo(page).getByLabel('Entrada', { exact: true }).fill('2028-03-05')
  e.reloj.ahora = '2028-02-29T10:00:00'
  await page.clock.fastForward(61_000)
  await expect(page.getByText('Martes, 29 de febrero de 2028.')).toBeVisible()
  await expect(page.getByText('El día cambia a las 10:00.')).toHaveCount(0)
  await expect(dialogo(page).getByLabel('Nombre', { exact: true })).toHaveValue('A Medio Cargar')
  await expect(dialogo(page).getByLabel('Entrada', { exact: true })).toHaveValue('2028-03-05')
  await page.keyboard.press('Escape')
  await descartar(page)

  const entradas = page.getByRole('region', { name: 'Entradas de hoy' })
  await expect(entradas).toContainText('faltan entrar 1 de 1')
  await expect(page.getByRole('region', { name: 'Salidas de hoy' })).toContainText('Sale A La Mañana')
  await page.getByRole('link', { name: 'Planilla' }).click()
  await expect(page.locator('.pl-dias .hoy')).toHaveText(/^29/)
  await expect(barra).toHaveAccessibleName(/reservada, entra hoy/)
})

test('de mañana, el alta avisa que la noche propuesta termina hoy; a las 10 pasa sola al día nuevo', async ({ page }) => {
  const e = await conReloj(page, '2027-01-05T09:30:00')
  await page.clock.install()
  await page.goto('/#/tablero')
  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  const [entrada, salida] = ['Entrada', 'Salida'].map((n) => dialogo(page).getByLabel(n, { exact: true })) as [ReturnType<Page['locator']>, ReturnType<Page['locator']>]
  await expect(entrada).toHaveValue('2027-01-04')
  await dialogo(page).getByRole('button', { name: /^Poner entrada el/ }).click()
  await expect(entrada).toHaveValue('2027-01-05')
  await expect(salida).toHaveValue('2027-01-06')
  await expect(dialogo(page).getByText('Esta noche termina hoy a las 10.')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await descartar(page)

  await page.getByRole('link', { name: 'Habitaciones' }).click()
  await page.getByRole('button', { name: 'Bloquear por fechas' }).click()
  await expect(dialogo(page).locator('input[type=date]').first()).toHaveValue('2027-01-05')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  await dialogo(page).getByLabel('Nombre', { exact: true }).fill('Sin Tocar Fechas')
  await expect(dialogo(page).getByText('Esta noche termina hoy a las 10.')).toBeVisible()
  e.reloj.ahora = '2027-01-05T10:00:00'
  await page.clock.fastForward(61_000)
  await expect(entrada).toHaveValue('2027-01-05')
  await expect(salida).toHaveValue('2027-01-06')
  await expect(dialogo(page).getByLabel('Nombre', { exact: true })).toHaveValue('Sin Tocar Fechas')
  await expect(dialogo(page).getByText('Esta noche termina hoy a las 10.')).toHaveCount(0)
})

test('la planilla abierta cambia de día sola y no se mueve', async ({ page }) => {
  const e = await conReloj(page, '2027-01-05T09:59:00')
  e.reservar('4', 'Entra El Cinco', '2027-01-05', '2027-01-08')
  await page.clock.install()
  await page.goto('/#/planilla?desde=2026-12-20&hasta=2027-02-20')
  await expect(page.locator('.pl-dias .hoy')).toHaveText(/^4/)
  const marco = page.locator('.pl-wrap')
  await marco.evaluate((m) => (m.scrollLeft = 150))
  e.reloj.ahora = '2027-01-05T10:00:00'
  await page.clock.fastForward(61_000)
  await expect(page.locator('.pl-dias .hoy')).toHaveText(/^5/)
  await expect(page.getByRole('button', { name: /^Entra El Cinco, reservada, entra hoy/ })).toBeVisible()
  expect(await marco.evaluate((m) => m.scrollLeft)).toBe(150)
})

test('a las 8 sale uno, se limpia y entra el siguiente; a las 10 figura como entrada hecha', async ({ page }) => {
  const e = await conReloj(page, '2027-01-04T15:00:00')
  const madruga = e.reservar('4', 'Madruga', '2027-01-04', '2027-01-05')
  e.accion(madruga, 'checkin')
  e.reservar('4', 'Entra Temprano', '2027-01-05', '2027-01-07')
  e.reloj.ahora = '2027-01-05T08:00:00'
  await page.clock.install()
  await page.goto('/#/tablero')
  const seVan = page.getByRole('region', { name: 'Se van esta mañana' })
  await expect(seVan).toContainText('faltan salir 1 de 1')
  await seVan.getByRole('button', { name: /Madruga/ }).click()
  await dialogo(page).getByRole('button', { name: 'Hacer check-out' }).click()
  const confirmar = dialogo(page).getByRole('button', { name: /^Confirmar/ })
  await expect(confirmar).toHaveText(/sin cobrar$/)
  await confirmar.click()
  await expect(dialogo(page).getByText('Finalizada')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Limpieza', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Para limpiar ahora' }).getByRole('article', { name: 'Habitación 4' })).toContainText('Salió Madruga')
  expect(e.pedir<{ salida: string }>('GET', `reservas/${madruga}`).salida).toBe('2027-01-05')

  // El que entra el 5 no tiene que esperar a las 10: alcanza con que esté limpia.
  await page.getByRole('link', { name: 'Tablero' }).click()
  await expect(seVan).toContainText('ya salió')
  const proximas = page.getByRole('region', { name: 'Entran después de las 10' })
  const fila = proximas.getByRole('button', { name: /Entra Temprano/ })
  await expect(proximas).toContainText('faltan entrar 1 de 1')
  await expect(fila.locator('.dot')).toHaveClass('dot t-entra')
  await fila.click()
  const checkin = dialogo(page).getByRole('button', { name: 'Hacer check-in' })
  await expect(checkin).toBeDisabled()
  await expect(dialogo(page).getByText('Falta marcarla como limpia en Limpieza.')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Limpieza', exact: true }).click()
  await page.getByRole('article', { name: 'Habitación 4', exact: true }).getByRole('button', { name: 'Marcar lista' }).click()
  await expect(page.getByRole('region', { name: 'Listas' }).getByRole('article', { name: 'Habitación 4', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Tablero' }).click()
  await expect(fila).toBeVisible()
  if (process.env.MUESTRAS) await page.screenshot({ path: `${process.env.MUESTRAS}/colores-tablero-a-las-8.png` })
  await fila.click()
  await checkin.click()
  await expect(dialogo(page).getByText('Alojado')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(fila).toContainText('ya ingresó')
  await expect(fila.locator('.dot')).toHaveClass('dot t-aloj')
  // La única del 4 es la de quien ya se fue: la temprana todavía no suma.
  await expect(page.getByText('Entradas hechas')).toContainText('1 de 1')
  await page.getByRole('link', { name: 'Habitaciones' }).click()
  await expect(page.getByRole('article', { name: 'Habitación 4', exact: true }).getByText('Ocupada')).toBeVisible()
  await page.getByRole('link', { name: 'Planilla' }).click()
  await expect(page.getByRole('button', { name: /^Entra Temprano, alojado/ })).toHaveCSS('background-color', 'rgb(108, 199, 242)')

  e.reloj.ahora = '2027-01-05T10:00:00'
  await page.clock.fastForward(61_000)
  await page.getByRole('link', { name: 'Tablero' }).click()
  await expect(page.getByRole('region', { name: 'Entradas de hoy' }).getByRole('button', { name: /Entra Temprano/ })).toContainText('ya ingresó')
  await expect(page.getByRole('region', { name: 'Salidas de hoy' }).getByRole('button', { name: /Madruga/ })).toContainText('ya salió')
  await expect(proximas).toHaveCount(0)
  await expect(page.getByText('Entradas hechas')).toContainText('1 de 1')
})

for (const tema of ['light', 'dark'] as const) {
  test(`reservada, entradas y alojado se distinguen y se leen (${tema})`, async ({ page }) => {
    const e = await conReloj(page, '2027-01-09T15:00:00')
    e.accion(e.reservar('1', 'Lucía Ficticia', '2027-01-09', '2027-01-13'), 'checkin')
    e.accion(e.reservar('2', 'Tomás Inventado', '2027-01-09', '2027-01-10'), 'checkin')
    e.reloj.ahora = '2027-01-10T11:00:00'
    e.accion(e.reservar('3', 'Rita Ejemplo', '2027-01-10', '2027-01-14'), 'checkin')
    for (const [h, n, desde, hasta] of [['4', 'Bruno Supuesto', '10', '13'], ['5', 'Elsa De Prueba', '10', '12'], ['6', 'Iván Imaginado', '12', '16'], ['7', 'Nora Simulada', '13', '18'], ['1', 'Hugo Hipotético', '15', '19']] as const) e.reservar(h, n, `2027-01-${desde}`, `2027-01-${hasta}`)
    e.pedir('POST', 'bloqueos', { habitacion: '8', desde: '2027-01-10', hasta: '2027-01-14', motivo: 'Pintura' })
    await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' })
    const nombreTema = tema === 'light' ? 'claro' : 'oscuro'
    const foto = async (n: string) => process.env.MUESTRAS && void (await page.screenshot({ path: `${process.env.MUESTRAS}/colores-${n}-${nombreTema}.png` }))
    const revisar = async (donde: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
      expect.soft(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), donde).toEqual([])
    }
    const fondo = (l: ReturnType<Page['locator']>) => l.evaluate((x) => getComputedStyle(x).backgroundColor)
    const [verde, celeste] = ['rgb(23, 128, 61)', 'rgb(108, 199, 242)']

    await page.goto('/#/tablero')
    const entradas = page.getByRole('region', { name: 'Entradas de hoy' })
    await expect(entradas.locator('.t-entra')).toHaveCount(2)
    await expect(entradas.locator('.t-aloj')).toHaveCount(1)
    expect([await fondo(entradas.locator('.t-entra').first()), await fondo(entradas.locator('.t-aloj'))]).toEqual([verde, celeste])
    await expect(page.getByText('Entradas hechas')).toBeVisible()
    await expect(page.getByText(/llegada/i)).toHaveCount(0)
    await revisar('tablero')
    await foto('tablero')

    for (const p of ['habitaciones', 'reservas', 'limpieza', 'cobros']) {
      await page.goto(`/#/${p}`)
      await expect(page.getByRole('status').filter({ hasText: 'Cargando' })).toHaveCount(0)
      await expect(page.getByText(/llegada/i)).toHaveCount(0)
      if (p === 'habitaciones') {
        const pastilla = (h: string) => page.getByRole('article', { name: `Habitación ${h}`, exact: true }).locator('.pill')
        await expect(pastilla('4')).toHaveText('Entra hoy')
        expect([await fondo(pastilla('4')), await fondo(pastilla('1'))]).toEqual([verde, celeste])
        await expect(pastilla('10')).toHaveClass('pill t-muted')
      }
      await revisar(p)
      await foto(p)
    }

    await page.goto('/#/planilla')
    const barra = (n: string) => page.locator('.pl-wrap').getByRole('button', { name: new RegExp(`^${n}`) })
    await expect(barra('Bruno')).toHaveAccessibleName(/entra hoy/)
    const [res, ent, alo] = [await fondo(barra('Iván')), await fondo(barra('Bruno')), await fondo(barra('Lucía'))]
    expect([ent, alo]).toEqual([verde, celeste])
    expect([verde, celeste]).not.toContain(res)
    for (const [l, color] of [['reservada', res], ['entradas', ent], ['alojado', alo]] as const) expect(await fondo(page.locator(`.legend .l-${l}`)), l).toBe(color)
    await revisar('planilla')
    await foto('planilla')

    // Impresa siempre sale en claro, con los mismos colores.
    await page.emulateMedia({ media: 'print', colorScheme: tema })
    const impresa = page.locator('.pl-hoja')
    await expect(impresa.getByText('Entradas', { exact: true })).toBeVisible()
    expect([await fondo(impresa.locator('.bar.entra').first()), await fondo(impresa.locator('.bar.e-alojado').first()), await fondo(impresa.locator('.bar.e-reservada:not(.entra)').first())]).toEqual([verde, celeste, 'color(srgb 0.903529 0.908235 0.968235)'])
    const { violations } = await new AxeBuilder({ page }).include('.pl-hoja').withRules(['color-contrast']).analyze()
    expect(violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)), 'impresa').toEqual([])
    if (process.env.MUESTRAS) await page.pdf({ path: `${process.env.MUESTRAS}/colores-impresa-${nombreTema}.pdf`, preferCSSPageSize: true, printBackground: true })

    // Al hacer el check-in pasa de verde a celeste.
    await page.emulateMedia({ media: 'screen', colorScheme: tema })
    await barra('Bruno').click()
    await dialogo(page).getByRole('button', { name: 'Hacer check-in' }).click()
    await expect(dialogo(page).getByText('Alojado')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.poll(() => fondo(barra('Bruno'))).toBe(celeste)
  })
}
