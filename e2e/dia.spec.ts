import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { conReloj, descartar, dialogo, expect, pestana, test } from './apoyo.ts'

test('a medianoche todo pasa al día nuevo, sin recargar y sin perder el formulario', async ({ page }) => {
  const e = await conReloj(page, '2028-02-28T15:00:00')
  e.accion(e.reservar('5', 'Sale El Bisiesto', '2028-02-28', '2028-02-29'), 'checkin')
  e.reservar('4', 'Entra El Bisiesto', '2028-02-29', '2028-03-02')
  e.reloj.ahora = '2028-02-28T23:59:00'
  await page.clock.install()
  await page.goto('/#/planilla')
  const barra = page.getByRole('button', { name: /^Entra El Bisiesto/ })
  await expect(page.locator('.pl-dias .hoy')).toHaveText(/^28/)
  await expect(barra).not.toHaveAccessibleName(/entra hoy/)
  await page.getByRole('link', { name: 'Tablero' }).click()
  await expect(page.getByText('Hoy es lunes 28 de febrero de 2028.')).toBeVisible()
  await expect(page.getByRole('tabpanel')).not.toContainText('Entra El Bisiesto')

  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  await dialogo(page).getByLabel('Nombre', { exact: true }).fill('A Medio Cargar')
  await dialogo(page).getByLabel('Entrada', { exact: true }).fill('2028-03-05')
  e.reloj.ahora = '2028-02-29T00:00:00'
  await page.clock.fastForward(61_000)
  await expect(page.getByText('Hoy es martes 29 de febrero de 2028.')).toBeVisible()
  await expect(dialogo(page).getByLabel('Nombre', { exact: true })).toHaveValue('A Medio Cargar')
  await expect(dialogo(page).getByLabel('Entrada', { exact: true })).toHaveValue('05/03/2028')
  await page.keyboard.press('Escape')
  await descartar(page)

  await expect(page.getByRole('tab', { name: 'Faltan entrar: 1' })).toBeVisible()
  await expect(await pestana(page, 'Faltan entrar')).toContainText('Entra El Bisiesto')
  await expect(await pestana(page, 'Faltan salir')).toContainText('Sale El Bisiesto')
  await page.getByRole('link', { name: 'Planilla' }).click()
  await expect(page.locator('.pl-dias .hoy')).toHaveText(/^29/)
  await expect(barra).toHaveAccessibleName(/reservada, entra hoy/)
})

test('de madrugada el alta propone la noche que termina; a las 6 pasa sola a la que viene', async ({ page }) => {
  const e = await conReloj(page, '2027-01-05T01:00:00')
  await page.clock.install()
  await page.goto('/#/tablero')
  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  const [entrada, salida] = ['Entrada', 'Salida'].map((n) => dialogo(page).getByLabel(n, { exact: true })) as [ReturnType<Page['locator']>, ReturnType<Page['locator']>]
  const aviso = dialogo(page).getByText('Es la noche que está terminando.')
  await expect(entrada).toHaveValue('04/01/2027')
  await expect(salida).toHaveValue('05/01/2027')
  await expect(aviso).toBeVisible()
  await dialogo(page).getByRole('button', { name: /^Poner entrada el/ }).click()
  await expect(entrada).toHaveValue('05/01/2027')
  await expect(salida).toHaveValue('06/01/2027')
  await expect(aviso).toHaveCount(0)
  await page.keyboard.press('Escape')
  await descartar(page)

  await page.getByRole('link', { name: 'Habitaciones' }).click()
  await page.getByRole('button', { name: 'Bloquear por fechas' }).click()
  await expect(dialogo(page).locator('input[type=date]').first()).toHaveValue('2027-01-05')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Nueva reserva' }).click()
  await dialogo(page).getByLabel('Nombre', { exact: true }).fill('Sin Tocar Fechas')
  await expect(aviso).toBeVisible()
  e.reloj.ahora = '2027-01-05T06:00:00'
  await page.clock.fastForward(61_000)
  await expect(entrada).toHaveValue('05/01/2027')
  await expect(salida).toHaveValue('06/01/2027')
  await expect(dialogo(page).getByLabel('Nombre', { exact: true })).toHaveValue('Sin Tocar Fechas')
  await expect(aviso).toHaveCount(0)
})

test('un check-in olvidado: queda entre los que faltan y en los avisos, y se registra después de la salida', async ({ page }) => {
  const e = await conReloj(page, '2027-01-03T15:00:00')
  e.reservar('4', 'Nunca Ingresó', '2027-01-03', '2027-01-04')
  e.reloj.ahora = '2027-01-09T09:00:00'
  await page.goto('/#/tablero')
  await expect(page.getByRole('tab', { name: 'Avisos: 1' })).toBeVisible()
  await expect(await pestana(page, 'Avisos')).toContainText('Entrada atrasada')
  await (await pestana(page, 'Faltan entrar')).getByRole('button', { name: /Nunca Ingresó.*Atrasada/ }).click()
  await dialogo(page).getByRole('button', { name: 'Hacer check-in' }).click()
  await expect(dialogo(page).getByText('Alojado')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tabpanel')).toContainText('Ya ingresaron todos.')
  await expect(await pestana(page, 'Faltan salir')).toContainText(/Nunca Ingresó.*Atrasada/)
  await expect(await pestana(page, 'Alojados ahora')).toContainText('Nunca Ingresó')
})

test('las pestañas: teclado, número igual a la lista, y se recuerda al recargar', async ({ page }) => {
  const e = await conReloj(page, '2027-01-09T15:00:00')
  e.accion(e.reservar('1', 'Lucía Ficticia', '2027-01-09', '2027-01-13'), 'checkin')
  e.reservar('2', 'Tomás Inventado', '2027-01-09', '2027-01-10')
  await page.goto('/#/tablero')
  const primera = page.getByRole('tab', { name: 'Faltan entrar: 1' })
  await expect(primera).toHaveAttribute('aria-selected', 'true')
  const hechos = page.getByText('Ya ingresaron hoy · 1')
  const lucia = page.getByRole('button', { name: /Lucía Ficticia/ })
  await expect(lucia).toBeHidden()
  await hechos.click()
  await expect(lucia).toContainText('Ingresó a las 15:00')
  await primera.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  const alojados = page.getByRole('tab', { name: 'Alojados ahora: 1' })
  await expect(alojados).toBeFocused()
  await expect(page.getByRole('tabpanel', { name: 'Alojados ahora' })).toContainText(/Lucía Ficticia.*Entró hoy/)
  await page.reload()
  await expect(alojados).toHaveAttribute('aria-selected', 'true')
  await page.setViewportSize({ width: 390, height: 844 })
  const y = await page.getByRole('tab').evaluateAll((l) => l.map((x) => Math.round(x.getBoundingClientRect().top)))
  expect([y[0] === y[1], y[2] === y[3], (y[2] ?? 0) > (y[0] ?? 0)], 'dos filas de dos').toEqual([true, true, true])
  const debajo = await page.evaluate(() => document.querySelector('.rp')!.getBoundingClientRect().top >= document.querySelector('[role=tabpanel]')!.getBoundingClientRect().bottom)
  expect(debajo, 'la columna va debajo').toBe(true)
})

test('la planilla abierta cambia de día sola y no se mueve', async ({ page }) => {
  const e = await conReloj(page, '2027-01-04T23:59:00')
  e.reservar('4', 'Entra El Cinco', '2027-01-05', '2027-01-08')
  await page.clock.install()
  await page.goto('/#/planilla?desde=2026-12-20&hasta=2027-02-20')
  await expect(page.locator('.pl-dias .hoy')).toHaveText(/^4/)
  const marco = page.locator('.pl-wrap')
  await marco.evaluate((m) => (m.scrollLeft = 150))
  e.reloj.ahora = '2027-01-05T00:00:00'
  await page.clock.fastForward(61_000)
  await expect(page.locator('.pl-dias .hoy')).toHaveText(/^5/)
  await expect(page.getByRole('button', { name: /^Entra El Cinco, reservada, entra hoy/ })).toBeVisible()
  expect(await marco.evaluate((m) => m.scrollLeft)).toBe(150)
})

test('a las 8 sale uno, se limpia y entra el siguiente, que figura entre los que ya ingresaron', async ({ page }) => {
  const e = await conReloj(page, '2027-01-04T15:00:00')
  const madruga = e.reservar('4', 'Madruga', '2027-01-04', '2027-01-05')
  e.accion(madruga, 'checkin')
  e.reservar('4', 'Entra Temprano', '2027-01-05', '2027-01-07')
  e.reloj.ahora = '2027-01-05T08:00:00'
  await page.clock.install()
  await page.goto('/#/tablero')
  await (await pestana(page, 'Faltan salir')).getByRole('button', { name: /Madruga/ }).click()
  await dialogo(page).getByRole('button', { name: 'Hacer check-out' }).click()
  const confirmar = dialogo(page).getByRole('button', { name: /^Confirmar/ })
  await expect(confirmar).toHaveText(/sin cobrar$/)
  await confirmar.click()
  await expect(dialogo(page).getByText('Finalizada')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Limpieza', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Para limpiar ahora' }).getByRole('article', { name: 'Habitación 4' })).toContainText('Salió Madruga')
  expect(e.pedir<{ salida: string }>('GET', `reservas/${madruga}`).salida).toBe('2027-01-05')

  // El que entra no tiene que esperar ninguna hora: alcanza con que esté limpia.
  await page.getByRole('link', { name: 'Tablero' }).click()
  await expect(page.getByRole('tabpanel')).toContainText('Ya salieron todos.')
  await expect(page.getByRole('button', { name: /Madruga/ })).toContainText('Salió a las 8:00')
  const fila = (await pestana(page, 'Faltan entrar')).getByRole('button', { name: /Entra Temprano/ })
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
  await expect(fila).toContainText('Ingresó a las 8:00')
  await expect(fila.locator('.dot')).toHaveClass('dot t-aloj')
  await expect(page.getByText('Check-in hechos hoy')).toContainText('1 de 1')
  await page.getByRole('link', { name: 'Habitaciones' }).click()
  await expect(page.getByRole('article', { name: 'Habitación 4', exact: true }).getByText('Ocupada')).toBeVisible()
  await page.getByRole('link', { name: 'Planilla' }).click()
  await expect(page.getByRole('button', { name: /^Entra Temprano, alojado/ })).toHaveCSS('background-color', 'rgb(108, 199, 242)')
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
    const entradas = page.getByRole('tabpanel')
    await page.getByText('Ya ingresaron hoy · 1').click()
    await expect(entradas.locator('.t-entra')).toHaveCount(2)
    await expect(entradas.locator('.dot.t-aloj')).toHaveCount(1)
    expect([await fondo(entradas.locator('.t-entra').first()), await fondo(entradas.locator('.dot.t-aloj'))]).toEqual([verde, celeste])
    await expect(page.getByText('Check-in hechos hoy')).toBeVisible()
    await expect(page.getByText(/llegada/i)).toHaveCount(0)
    await revisar('tablero')
    await foto('tablero')
    for (const p of ['Faltan salir', 'Alojados ahora', 'Avisos'] as const) {
      await pestana(page, p)
      await revisar(p)
      await foto(p.replace(' ', '-').toLowerCase())
    }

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
