import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Tablero } from '../src/api/tipos.ts'
import { montar } from './ayuda.tsx'

const pestana = (n: string) => screen.findByRole('tab', { name: new RegExp(`^${n}`) })
const panel = () => screen.getByRole('tabpanel')
const filas = (en: HTMLElement) => within(en).queryAllByRole('button').map((b) => b.textContent)

/** Hoy es el 10: uno entró, uno falta, uno sigue, uno se va, uno ya se fue, y dos atrasados. */
function escena() {
  const t = montar()
  const r = (habitacion: string, nombre: string, entrada: string, salida: string, extra: object = {}) => t.reservar({ habitacion, nombre, entrada, salida, monto: 0, ...extra }).id
  const hacer = (id: number, a: string) => t.llamar('POST', `/api/reservas/${id}/${a}`)
  t.reloj.momento = '2027-01-05T15:00:00'
  hacer(r('5', 'Diego Sigue', '2027-01-05', '2027-01-15'), 'checkin')
  hacer(r('13', 'Inés Sale', '2027-01-05', '2027-01-10', { hora_salida: '18:00' }), 'checkin')
  const seFue = r('22', 'Raúl Ya Salió', '2027-01-05', '2027-01-10')
  hacer(seFue, 'checkin')
  hacer(r('6', 'Nora No Salió', '2027-01-05', '2027-01-08'), 'checkin')
  r('7', 'Olga Olvidada', '2027-01-06', '2027-01-08')
  t.reloj.momento = '2027-01-10T07:20:00'
  hacer(r('4', 'Stella Entró', '2027-01-10', '2027-01-12'), 'checkin')
  r('19', 'Carmen Falta', '2027-01-10', '2027-01-12', { monto: 328_000, pax: 2, sena: 1_000, medio_sena: 'efectivo' })
  t.reloj.momento = '2027-01-10T09:05:00'
  hacer(seFue, 'checkout')
  return t
}

describe('las pestañas del Tablero', () => {
  it('cada una con su número, que coincide con su lista; lo hecho va aparte y plegado', async () => {
    const t = escena()
    t.abrir()
    await pestana('Faltan entrar')
    expect(screen.getAllByRole('tab').map((x) => x.getAttribute('aria-label'))).toEqual(['Faltan entrar: 2', 'Faltan salir: 2', 'Alojados ahora: 4', 'Avisos: 3'])
    expect(panel()).toHaveAccessibleName('Faltan entrar hoy')
    expect(panel()).toHaveTextContent('Reservas con entrada hoy que todavía no hicieron el check-in.')
    const hechos = panel().querySelector('details')!
    expect(hechos).not.toHaveAttribute('open')
    expect(hechos).toHaveTextContent(/^Ya ingresaron hoy · 1.*Stella Entró.*Ingresó a las 7:20.*Alojado$/)
    const pendientes = filas(panel()).filter((f) => !hechos.textContent.includes(f ?? ''))
    expect(pendientes[0]).toMatch(/Olga Olvidada.*enía que entrar el .*6\/1.*Atrasada/)
    expect(pendientes[1]).toMatch(/Carmen Falta2 personas · 2 noches · entra a las 14:00A cobrar \$\s327\.000/)

    await t.usuario.click(await pestana('Faltan salir'))
    expect(panel()).toHaveAccessibleName('Faltan salir hoy')
    expect(panel()).toHaveTextContent(/Huéspedes con salida hoy que siguen en la habitación\..*Nora No Salió.*Atrasada.*Inés Sale.*ale a las 18:00.*Salida tardía.*Ya salieron hoy · 1.*Raúl Ya Salió.*Salió a las 9:05/)

    await t.usuario.click(await pestana('Alojados ahora'))
    expect(filas(panel()).map((f) => /(Entró hoy|Sale hoy|Sigue|Atrasada)$/.exec(f ?? '')?.[0])).toEqual(['Entró hoy', 'Sigue', 'Atrasada', 'Sale hoy'])
    expect(panel()).toHaveTextContent(/Stella EntróSe queda hasta el .*12\/1.*Inés SaleSale hoy a las 18:00/)

    await t.usuario.click(await pestana('Avisos'))
    expect(panel()).toHaveTextContent(/Lo que necesita que alguien haga algo hoy\..*Entrada atrasadaOlga Olvidada.*Salida atrasadaNora No Salió.*Inés Sale/)
    expect(panel()).not.toHaveTextContent(/Ya salieron/)
  })

  it('sin pendientes lo dice y abre lo hecho; sin nadie, también lo dice', async () => {
    const t = montar()
    const { id } = t.reservar({ entrada: '2027-01-10', nombre: 'Única Entrada' })
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    t.abrir()
    expect(await pestana('Faltan entrar')).toHaveAccessibleName('Faltan entrar: 0')
    expect(panel()).toHaveTextContent('Ya ingresaron todos.')
    expect(panel().querySelector('details')).toHaveAttribute('open')
    await t.usuario.click(await pestana('Faltan salir'))
    expect(panel()).toHaveTextContent('Hoy no sale nadie.')
  })

  it('se recorren con las flechas, anuncian la elegida, y se recuerda', async () => {
    const t = montar()
    const { unmount } = t.abrir()
    const primera = await pestana('Faltan entrar')
    expect(primera).toHaveAttribute('aria-selected', 'true')
    primera.focus()
    await t.usuario.keyboard('{ArrowLeft}')
    expect(await pestana('Avisos')).toHaveFocus()
    await t.usuario.keyboard('{Home}{ArrowRight}{ArrowRight}')
    expect(await pestana('Alojados ahora')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('tab').filter((x) => x.tabIndex === 0)).toHaveLength(1)
    expect(localStorage.getItem('hotel-tablero')).toBe('alojados')
    unmount()
    t.abrir()
    expect(await pestana('Alojados ahora')).toHaveAttribute('aria-selected', 'true')
  })

  it('la columna: los nombres nuevos y la ocupación', async () => {
    const t = escena()
    t.abrir()
    await pestana('Faltan entrar')
    const columna = screen.getByRole('complementary', { name: 'Resumen del día' })
    for (const x of [/Habitaciones ocupadas4 de/, /Check-in hechos hoy1 de 3/, /Check-out hechos hoy1 de 3/, /Limpiezas hechas hoy/]) expect(columna).toHaveTextContent(x)
    expect(within(columna).getByRole('img', { name: /Ocupación por noche/ })).toBeVisible()
    expect(t.llamar<Tablero>('GET', '/api/tablero').avance.ocupadas).toBe(4)
  })

  it('un ingreso registrado después de la salida es un solo aviso: el de la salida', async () => {
    const t = montar()
    t.reloj.momento = '2027-01-05T15:00:00'
    const { id } = t.reservar({ entrada: '2027-01-05', salida: '2027-01-07', nombre: 'Olga Olvidada' })
    t.reloj.momento = '2027-01-10T15:00:00'
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    t.abrir()
    await t.usuario.click(await screen.findByRole('tab', { name: 'Avisos: 1' }))
    expect(filas(panel())).toHaveLength(1)
    expect(panel()).toHaveTextContent('Salida atrasada')
  })

  it('el grupo de lo hecho no se cierra solo mientras se lo mira, y se abre al hacerse lo último', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const t = montar()
      const entrar = (habitacion: string) => t.llamar('POST', `/api/reservas/${t.reservar({ habitacion, entrada: '2027-01-10', nombre: `Huésped ${habitacion}` }).id}/checkin`)
      entrar('4')
      t.abrir()
      const fila = await screen.findByRole('button', { name: /Huésped 4/ })
      fila.focus()
      const falta = t.reservar({ habitacion: '5', entrada: '2027-01-10', nombre: 'Huésped 5' }).id
      await act(() => vi.advanceTimersByTimeAsync(31_000))
      expect(await screen.findByRole('tab', { name: 'Faltan entrar: 1' })).toBeVisible()
      expect(panel().querySelector('details')).toHaveAttribute('open')
      expect(fila).toHaveFocus()
      await t.usuario.click(screen.getByText(/^Ya ingresaron hoy/))
      expect(panel().querySelector('details')).not.toHaveAttribute('open')
      t.llamar('POST', `/api/reservas/${falta}/checkin`)
      await act(() => vi.advanceTimersByTimeAsync(31_000))
      await waitFor(() => expect(panel().querySelector('details')).toHaveAttribute('open'))
    } finally {
      vi.useRealTimers()
    }
  })
})
