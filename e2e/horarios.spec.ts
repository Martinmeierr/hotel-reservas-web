/** Salida tardía y entrada temprana: el recorrido, el choque y cómo se ve en cada pantalla. */
import AxeBuilder from '@axe-core/playwright'
import { mkdirSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { numerica, sumarDias } from '../src/lib/fechas.ts'
import { aviso, dialogo, elegir, expect, hab, habitacionAlta, test, unico } from './apoyo.ts'

const MUESTRAS = process.env.MUESTRAS
if (MUESTRAS) mkdirSync(MUESTRAS, { recursive: true })
// Comparten las habitaciones.
test.describe.configure({ mode: 'serial' })

const caja = async (l: Locator) => (await l.boundingBox())!
const SE_PISA = 'El horario se pisa con otra reserva.'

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
  test(`cambiar los horarios, el choque y dónde se ven (${vista.nombre})`, async ({ page, api, permitidos }) => {
    test.setTimeout(120_000)
    // El navegador anota el 409 del choque.
    permitidos.push(/409/)
    await page.setViewportSize({ width: vista.ancho, height: vista.alto })
    await page.emulateMedia({ colorScheme: vista.tema, reducedMotion: 'reduce' })
    await api.vaciar('129', '37', '38', '39')
    const [ines, laura, omar, raul] = [unico('Ines Paz'), unico('Laura Sol'), unico('Omar Rio'), unico('Raul Mar')]
    const tarde = await api.saleHoy('129', ines)
    await api.reservar({ habitacion: '37', nombre: laura, hora_entrada: '09:00' })
    const sale = await api.reservar({ habitacion: '38', nombre: omar, salida: api.dia(2) })
    await api.reservar({ habitacion: '38', nombre: raul, entrada: api.dia(2), salida: api.dia(4) })
    const d = dialogo(page)
    const revisar = async (estado: string, foco?: Locator) => {
      await foco?.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await accesible(page, estado)
      if (MUESTRAS) await page.screenshot({ path: `${MUESTRAS}/${estado}-${vista.nombre}.png` })
    }
    // Cambiar de pantalla no cierra la ventana: se recarga.
    const ir = async (ruta: string) => {
      await page.goto(ruta)
      await page.reload()
    }
    const detalle = async (nombre: string) => {
      await ir('/#/reservas')
      await page.getByLabel('Buscar reservas').fill(nombre)
      await page.getByRole('button', { name: new RegExp(`^Abrir la reserva de ${nombre}`) }).click()
      await expect(d.getByText('Huésped', { exact: true })).toBeVisible()
    }

    // El que se va hoy, hasta las 18 y cobrando.
    await detalle(ines)
    await d.getByRole('button', { name: 'Cambiar horarios' }).click()
    await expect(d.getByRole('switch', { name: 'Se cobra' })).toBeDisabled()
    await d.getByRole('button', { name: '18:00' }).click()
    await d.getByRole('switch', { name: 'Se cobra' }).check()
    await d.getByLabel('Importe adicional ($)').fill('15000')
    await expect(d.getByText(/se libera el .* a partir de las 18:00\./)).toBeVisible()
    await revisar('ventana')
    await d.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(d.getByText('Horario especial', { exact: true })).toBeVisible()
    expect(await api.ver(tarde.id)).toMatchObject({ hora_salida: '18:00', adicional: 15_000, saldo: 115_000 })
    await revisar('detalle-adicional')
    await d.getByRole('button', { name: 'Ver comprobante' }).click()
    await expect(d.getByRole('article')).toContainText(/Horario especial.*15\.000/)
    await revisar('comprobante')

    // El que se pisa con quien entra ese día.
    await detalle(omar)
    await d.getByRole('button', { name: 'Cambiar horarios' }).click()
    await d.getByRole('button', { name: '18:00' }).click()
    await d.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(d.getByText(SE_PISA)).toBeVisible()
    expect((await api.ver(sale.id)).hora_salida).toBe('10:00')
    await revisar('choque')
    const igual = d.getByRole('button', { name: 'Guardar igual' })
    await expect(igual).not.toHaveAttribute('aria-disabled', 'true')
    await igual.click()
    await aviso(page, /Horarios guardados/)
    await expect(d.getByText(SE_PISA)).toBeVisible()
    await revisar('detalle-choque')

    await ir('/#/tablero')
    const seccion = page.getByText('Horarios especiales de hoy')
    await expect(page.getByText(/sale a las 18:00/).first()).toBeVisible()
    await expect(page.getByText(/entra a las 9:00/)).toBeVisible()
    await revisar('tablero', seccion)
    await page.getByRole('button', { name: `${raul} entra 14:00` }).click()
    await expect(d.getByText(raul).first()).toBeVisible()
    await ir('/#/limpieza')
    await expect(page.getByText('A fondo · desde las 18:00')).toBeVisible()
    await revisar('limpieza', page.getByText('A fondo · desde las 18:00'))
    await ir('/#/habitaciones')
    await expect(page.getByText('Sale hoy · 18:00')).toBeVisible()
    await revisar('habitaciones', page.getByText('Sale hoy · 18:00'))
    await ir(`/#/planilla?desde=${api.dia(-3)}&hasta=${api.dia(10)}`)
    await revisar('planilla', page.locator('[data-habitacion="37"]'))

    // El formulario entero, con el mismo choque.
    await ir('/#/tablero')
    await page.getByRole('button', { name: /Nueva reserva/ }).first().click()
    await d.getByLabel('Entrada', { exact: true }).fill(api.dia(1))
    await d.getByLabel('Salida', { exact: true }).fill(api.dia(2))
    await elegir(habitacionAlta(page), hab('39'))
    await d.getByLabel('Nombre', { exact: true }).fill('Eva Luz')
    await d.getByLabel('Precio total de la estadía ($)').fill('50000')
    await d.getByLabel('Hora de salida').fill('18:00')
    await revisar('formulario')
    await api.reservar({ habitacion: '39', nombre: unico('Nora Fe'), entrada: api.dia(2), salida: api.dia(3) })
    await d.getByRole('button', { name: 'Guardar reserva' }).click()
    await expect(d.getByText(SE_PISA)).toBeVisible()
    await revisar('formulario-choque')
    await d.getByRole('button', { name: 'Cambiar la hora' }).click()
    await expect(d.getByLabel('Hora de salida')).toBeFocused()
    await d.getByLabel('Hora de salida').fill('12:00')
    await d.getByRole('button', { name: 'Guardar reserva' }).click()
    await expect(d).toHaveCount(0)
    await api.vaciar('129', '37', '38', '39')
  })
}

test('@webkit la planilla: la barra se estira el día de salida sin tapar a la que entra ni al casillero', async ({ page, api, browserName, permitidos }) => {
  // Lo anota WebKit al sacar una captura.
  if (browserName === 'webkit') permitidos.push(/Refused to apply a stylesheet/)
  await api.vaciar('36', '37', '38', '39')
  const [sola, sale, entra, noche] = [unico('Sola Uno'), unico('Sale Dos'), unico('Entra Tres'), unico('Noche Cuatro')]
  const d0 = api.dia(20)
  const dia = (n: number) => sumarDias(d0, n)
  await api.reservar({ habitacion: '36', nombre: sola, entrada: dia(2), salida: dia(5), hora_salida: '18:00' })
  await api.reservar({ habitacion: '37', nombre: sale, entrada: dia(2), salida: dia(5), hora_salida: '18:00' })
  await api.reservar({ habitacion: '37', nombre: entra, entrada: dia(5), salida: dia(8), hora_entrada: '09:00' })
  await api.reservar({ habitacion: '38', nombre: noche, entrada: dia(2), salida: dia(3), hora_entrada: '09:00', hora_salida: '18:00' })
  await api.reservar({ habitacion: '39', nombre: unico('Comun'), entrada: dia(2), salida: dia(5) })
  const fila = (h: string) => page.locator(`[data-habitacion="${h}"]`)
  const barra = (n: string) => page.getByRole('button', { name: new RegExp(`^${n}`) })
  const enPunto = (x: number, y: number) => page.evaluate(([x, y]) => { const e = document.elementFromPoint(x!, y!); return e?.closest('button')?.getAttribute('aria-label') ?? e?.className }, [x, y])

  for (const completa of [false, true]) {
    await page.goto(`/#/planilla?desde=${d0}&hasta=${dia(13)}`)
    await expect(page.locator('.pl-row')).toHaveCount(45)
    if (completa) await page.getByRole('button', { name: /^Pantalla completa/ }).click()
    await fila('38').evaluate((e) => e.scrollIntoView({ block: 'center' }))
    const w = (await caja(page.locator('.pl-dias .c').first())).width
    const pista = await caja(fila('36').locator('.pl-track'))

    // Se estira dentro del día de salida, sin llegar al siguiente.
    const cola = await caja(fila('36').locator('.cola'))
    const b = await caja(barra(sola))
    expect(cola.x).toBeLessThanOrEqual(b.x + b.width)
    expect(cola.x + cola.width - pista.x).toBeGreaterThan(5.8 * w)
    expect(cola.x + cola.width - pista.x).toBeLessThan(6 * w)
    expect([cola.y, cola.height]).toEqual([b.y, b.height])
    await expect(barra(sola)).toHaveAccessibleName(/, sale a las 18:00$/)

    // Con otra que entra ese día no se estira, y la que entra se toca desde su primer píxel.
    await expect(fila('37').locator('.cola')).toHaveCount(0)
    const e = await caja(barra(entra))
    expect(await enPunto(e.x + 2, e.y + 11)).toContain(entra)
    await expect(barra(entra)).toHaveAccessibleName(/, entra a las 9:00$/)

    // Las etiquetas entran enteras en su barra, también en una de una noche.
    for (const n of [sola, sale, entra, noche]) {
      const [de, horas] = [await caja(barra(n)), await barra(n).locator('.bar-hora').all()]
      expect(horas).toHaveLength(n === noche ? 2 : 1)
      for (const h of horas) {
        const c = await caja(h)
        expect(c.x, n).toBeGreaterThanOrEqual(de.x)
        expect(c.x + c.width, n).toBeLessThanOrEqual(de.x + de.width + 0.5)
        expect(c.y, n).toBeGreaterThanOrEqual(de.y)
        expect(c.y + c.height, n).toBeLessThanOrEqual(de.y + de.height + 0.5)
      }
    }
    // La de siempre no cambia.
    await expect(fila('39').locator('.bar > *')).toHaveCount(0)
    await expect(fila('39').locator('.bar')).toHaveCount(1)
    if (MUESTRAS) await page.screenshot({ path: `${MUESTRAS}/planilla-medidas-${completa ? 'completa' : 'normal'}-${browserName}.png` })

    // Tocar la parte estirada carga una reserva ese día, como el resto del casillero.
    await page.mouse.click(cola.x + cola.width - 3, cola.y + 11)
    await expect(dialogo(page).getByLabel('Entrada', { exact: true })).toHaveValue(numerica(dia(5)))
    await expect(habitacionAlta(page)).toHaveText(/^36 · /)
    await page.keyboard.press('Escape')
    await expect(dialogo(page)).toHaveCount(0)
  }

  // Con la salida fuera del rango, la barra se corta y no dice la hora; con la entrada afuera, tampoco.
  await page.goto(`/#/planilla?desde=${d0}&hasta=${dia(4)}`)
  await expect(barra(sola)).toHaveClass(/\bcr\b/)
  await expect(fila('36').locator('.cola, .bar-hora')).toHaveCount(0)
  await page.goto(`/#/planilla?desde=${dia(5)}&hasta=${dia(12)}`)
  await expect(barra(sola)).toHaveClass(/\bcl\b/)
  await expect(fila('36').locator('.cola')).toHaveCount(1)
  if (MUESTRAS && browserName === 'chromium') {
    await page.goto(`/#/planilla?desde=${d0}&hasta=${dia(13)}`)
    await expect(page.locator('.pl-row')).toHaveCount(45)
    await page.pdf({ path: `${MUESTRAS}/planilla-impresa.pdf`, preferCSSPageSize: true, printBackground: true })
  }
  await api.vaciar('36', '37', '38', '39')
})

test.describe('con el navegador en inglés', () => {
  test.use({ locale: 'en-US' })
  test('@webkit la hora se ve y se escribe en 24 horas', async ({ page, api }) => {
    await api.vaciar('129')
    const nombre = unico('Hora Entera')
    const r = await api.reservar({ habitacion: '129', nombre })
    await page.goto('/#/reservas')
    await page.getByLabel('Buscar reservas').fill(nombre)
    await page.getByRole('button', { name: new RegExp(`^Abrir la reserva de ${nombre}`) }).click()
    const d = dialogo(page)
    await d.getByRole('button', { name: 'Cambiar horarios' }).click()
    const campo = d.getByLabel('Hora de salida')
    await expect(campo).toHaveValue('10:00')
    // Un toque y se escribe encima.
    await campo.click()
    await page.keyboard.type('1830')
    await page.keyboard.press('Tab')
    await expect(campo).toHaveValue('18:30')
    if (MUESTRAS) await page.screenshot({ path: `${MUESTRAS}/hora-24-${test.info().project.name}.png` })
    await d.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(d.getByText('Huésped', { exact: true })).toBeVisible()
    expect((await api.ver(r.id)).hora_salida).toBe('18:30')
  })
  test('@webkit la fecha se ve y se escribe con el día primero, y el calendario sigue estando', async ({ page }) => {
    await page.goto('/#/reservas')
    await page.getByRole('button', { name: 'Nueva reserva' }).first().click()
    const d = dialogo(page)
    const entrada = d.getByLabel('Entrada', { exact: true })
    await entrada.click()
    await page.keyboard.type('5/3/28')
    await page.keyboard.press('Tab')
    await expect(entrada).toHaveValue('05/03/2028')
    const calendario = entrada.locator('xpath=..').locator('input[type=date]')
    await expect(calendario).toHaveValue('2028-03-05')
    // Lo que se toca sobre el ícono es el calendario.
    const c = await calendario.boundingBox()
    expect(await page.evaluate(([x, y]) => (document.elementFromPoint(x!, y!) as HTMLInputElement).type, [c!.x + c!.width / 2, c!.y + c!.height / 2])).toBe('date')
    await calendario.fill('2028-03-09')
    await expect(entrada).toHaveValue('09/03/2028')
    if (MUESTRAS) await page.screenshot({ path: `${MUESTRAS}/fecha-${test.info().project.name}.png` })
  })
})
