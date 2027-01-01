/** Recargo de los cobros que no son en efectivo: lo que se ve en «A cobrar» es lo que se manda y lo que queda. La seña no lleva. */
import { act, screen, waitFor, within } from '@testing-library/react'
import * as fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { anotarCobro } from '../src/api/cobrosPendientes.ts'
import type { Medio, ReservaDetalle } from '../src/api/tipos.ts'
import { legible } from '../src/lib/historial.ts'
import { leerPct, recargoDe, TOPE } from '../src/lib/plata.ts'
import { nombreMedio } from '../src/lib/textos.ts'
import { cerrarComprobante, elegir, hab, HOY, montar } from './ayuda.tsx'

const ventana = () => within(screen.getAllByRole('dialog')[0]!)
const boton = (name: string | RegExp) => ventana().getByRole('button', { name })
const campo = (name: string) => ventana().getByLabelText(name)
const llano = (t: string | null | undefined) => (t ?? '').replaceAll('\u00a0', ' ')
/** La cuenta del recargo, como «término valor». */
const cuenta = () => [...screen.getAllByRole('dialog')[0]!.querySelectorAll('.recargo dt')].map((dt) => llano(`${dt.textContent} ${dt.nextElementSibling?.textContent}`))
const TOTAL = 500_000
afterEach(() => vi.useRealTimers())

describe('la cuenta', () => {
  it.each([
    [100_000, 10, 10_000], [5, 10, 1], [4, 10, 0], [15, 10, 2], [1, 50, 1], [1, 49, 0], [333, 33, 110], [1000, 0, 0], [1000, 100, 1000], [50, 1, 1], [150, 7, 11],
  ])('recargo de %i al %i %% = %i', (importe, pct, r) => expect(recargoDe(importe, pct)).toBe(r))
  it('coincide con la cuenta hecha en enteros, hasta el tope', async () => {
    await fc.assert(fc.property(fc.integer({ min: 0, max: TOPE }), fc.integer({ min: 0, max: 100 }), (importe, pct) => {
      expect(recargoDe(importe, pct)).toBe(Number((BigInt(importe) * BigInt(pct) + 50n) / 100n))
    }), { numRuns: 2000 })
  })
  it.each([['0', 0], ['10', 10], [' 100 ', 100], ['', null], ['101', null], ['-1', null], ['10,5', null], ['10.5', null], ['1e1', null], ['diez', null]])('porcentaje «%s» → %j', (t, v) => expect(leerPct(t)).toBe(v))
})

async function detalle({ reserva = {}, ajuste, antes }: { reserva?: object; ajuste?: number; antes?: (t: ReturnType<typeof montar>) => void } = {}) {
  const t = montar({ ruta: '#/reservas' })
  if (ajuste !== undefined) t.llamar('PUT', '/api/ajustes', { recargo_pct: ajuste })
  const { id } = t.reservar({ monto: TOTAL, ...reserva })
  antes?.(t)
  t.abrir()
  await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))
  await ventana().findByText('Huésped')
  return {
    ...t, id,
    ver: () => t.llamar<ReservaDetalle>('GET', `/api/reservas/${id}`),
    mandados: (metodo: string) => t.pedidos.filter((p) => p.metodo === metodo && /\/(pagos|sena)$/.test(p.ruta)).map((p) => p.cuerpo as Record<string, unknown>),
    medio: (m: Medio, cual = 'Medio') => elegir(t.usuario, campo(cual), nombreMedio(m)),
    async escribir(etiqueta: string, v: string) {
      await t.usuario.clear(campo(etiqueta))
      if (v) await t.usuario.type(campo(etiqueta), v)
    },
  }
}

describe('registrar un pago', () => {
  it('en efectivo no hay recargo ni campo, y no se manda porcentaje', async () => {
    const t = await detalle()
    await t.escribir('Registrar pago ($)', '100000')
    expect(ventana().queryByLabelText('Recargo (%)')).toBeNull()
    await t.usuario.click(boton('Registrar pago'))
    await waitFor(() => expect(t.ver().pagado).toBe(100_000))
    expect(t.mandados('POST')[0]).not.toHaveProperty('recargo_pct')
    expect(t.ver().recargos).toBe(0)
  })

  it('la cuenta cambia con cada tecla, con el medio y con el porcentaje; se manda y se guarda lo que se ve', async () => {
    const t = await detalle()
    await t.escribir('Registrar pago ($)', '1')
    await t.medio('tarjeta')
    expect(campo('Recargo (%)')).toHaveValue('10')
    const pasos: string[] = []
    for (const tecla of ['0', '0', '0']) {
      await t.usuario.type(campo('Registrar pago ($)'), tecla)
      pasos.push(cuenta()[2]!)
    }
    expect(pasos).toEqual(['A cobrar $ 11', 'A cobrar $ 110', 'A cobrar $ 1.100'])
    await t.escribir('Registrar pago ($)', '100000')
    expect(cuenta()).toEqual(['Baja del saldo $ 100.000', 'Recargo 10 % por tarjeta $ 10.000', 'A cobrar $ 110.000'])
    await t.medio('mercado_pago')
    expect(cuenta()[1]).toBe('Recargo 10 % por Mercado Pago $ 10.000')
    await t.medio('otro')
    expect(cuenta()[1]).toBe('Recargo 10 % por otro medio $ 10.000')
    await t.escribir('Recargo (%)', '15')
    expect(cuenta()[2]).toBe('A cobrar $ 115.000')
    await t.medio('efectivo')
    expect(cuenta()).toEqual([])
    await t.medio('transferencia')
    await t.usuario.click(boton('Registrar pago'))
    await waitFor(() => expect(t.ver().pagado).toBe(100_000))
    expect(t.mandados('POST')[0]).toMatchObject({ importe: 100_000, medio: 'transferencia', recargo_pct: 15 })
    expect(t.ver().pagos[0]).toMatchObject({ importe: 100_000, recargo_pct: 15, recargo: 15_000 })
    expect(t.ver().saldo).toBe(400_000)
    await waitFor(() => expect(llano(ventana().getByRole('table', { name: 'Pagos' }).textContent)).toContain('+ $ 15.000 de recargo (15 %)'))
    await t.usuario.click(boton('Ver historial de cambios'))
    await waitFor(() => expect(llano(ventana().getByText('Se registró un pago').parentElement?.textContent)).toContain('Recargo (%): 15 % · Recargo: $ 15.000'))
  })

  it.each(['', '101', '2,5'])('con «%s» de recargo no se registra', async (v) => {
    const t = await detalle()
    await t.medio('tarjeta')
    await t.escribir('Recargo (%)', v)
    expect(ventana().getByText('El recargo va de 0 a 100, sin decimales.')).toBeVisible()
    expect(boton('Registrar pago')).toBeDisabled()
    expect(cuenta()).toEqual([])
  })

  it('propone el del ajuste', async () => {
    const t = await detalle({ ajuste: 25 })
    await t.medio('tarjeta')
    await waitFor(() => expect(campo('Recargo (%)')).toHaveValue('25'))
  })

  it('si el ajuste no se puede leer, propone 10 y lo dice', async () => {
    const t = await detalle({
      antes: (t) => { t.control.interceptar = (_, ruta) => (ruta === '/api/ajustes' ? { estado: 404, cuerpo: { error: 'no_existe', mensaje: 'No existe.' } } : undefined) },
    })
    await t.medio('tarjeta')
    expect(await ventana().findByText(/No se pudo leer el ajuste: se propone 10 %/)).toBeVisible()
    expect(campo('Recargo (%)')).toHaveValue('10')
    expect(boton('Registrar pago')).toBeEnabled()
  })

  it('si lo cambian desde otro lado mientras se cobra, el total que se lee no se mueve, y lo avisa', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const t = await detalle({ ajuste: 10 })
    await t.medio('tarjeta')
    await waitFor(() => expect(campo('Recargo (%)')).toHaveValue('10'))
    t.llamar('PUT', '/api/ajustes', { recargo_pct: 5 })
    await act(() => vi.advanceTimersByTimeAsync(31_000))
    expect(await ventana().findByText('Recién cambiaron el recargo del ajuste a 5 %. Si corresponde, cambialo acá.')).toBeVisible()
    expect(campo('Recargo (%)')).toHaveValue('10')
    await t.medio('efectivo')
    await t.medio('tarjeta')
    expect(campo('Recargo (%)'), 'al elegir de nuevo, el de ahora').toHaveValue('5')
  })

  it('una API anterior al recargo: no dice que se cobró lo que no quedó registrado', async () => {
    const t = await detalle({})
    await t.medio('tarjeta')
    t.control.interceptar = (metodo, ruta) => {
      if (metodo !== 'POST' || !ruta.endsWith('/pagos')) return undefined
      const { recargos: _r, ...vieja } = t.llamar<ReservaDetalle>('GET', ruta.replace('/pagos', ''))
      return { estado: 201, cuerpo: vieja }
    }
    await waitFor(() => expect(boton('Registrar pago')).toBeEnabled())
    await t.usuario.click(boton('Registrar pago'))
    const aviso = await screen.findByText(/^Pago registrado/)
    expect(aviso).not.toHaveTextContent('recargo')
  })

  it('mientras el ajuste no llegó, no deja cobrar con recargo (en efectivo sí)', async () => {
    const t = await detalle({
      antes: (t) => { t.control.interceptar = (_, ruta) => (ruta === '/api/ajustes' ? new Promise<never>(() => undefined) : undefined) },
    })
    expect(boton('Registrar pago')).toBeEnabled()
    await t.medio('tarjeta')
    expect(ventana().getByText('Leyendo el recargo del ajuste…')).toBeVisible()
    expect(campo('Recargo (%)')).toHaveValue('')
    expect(boton('Registrar pago')).toBeDisabled()
  })
})

describe('cobro en duda', () => {
  it('guarda el porcentaje y lo repite igual, aunque el ajuste haya cambiado', async () => {
    const t = await detalle()
    await t.escribir('Registrar pago ($)', '20000')
    await t.medio('tarjeta')
    await t.escribir('Recargo (%)', '15')
    t.control.interceptar = (metodo, ruta) => {
      if (metodo !== 'POST' || !ruta.endsWith('/pagos')) return undefined
      t.control.interceptar = undefined
      t.llamar(metodo, ruta, t.pedidos.at(-1)?.cuerpo)
      throw new TypeError('Failed to fetch')
    }
    await t.usuario.click(boton('Registrar pago'))
    expect(llano((await ventana().findByRole('alert')).textContent)).toContain('A cobrar: $ 23.000, con 15 % de recargo.')
    expect(sessionStorage.getItem('hotel-cobros')).toContain('"recargo_pct":15')
    t.llamar('PUT', '/api/ajustes', { recargo_pct: 30 })
    await t.usuario.click(boton('Verificar y registrar'))
    await waitFor(() => expect(t.mandados('POST')).toHaveLength(2))
    expect(t.mandados('POST')[1]).toEqual(t.mandados('POST')[0])
    await waitFor(() => expect(ventana().queryByRole('alert')).toBeNull())
    expect(t.ver()).toMatchObject({ pagado: 20_000, recargos: 3_000 })
  })

  it('uno guardado antes del recargo se repite sin porcentaje: no se le inventa', async () => {
    const t = await detalle()
    anotarCobro(t.id, { importe: 20_000, medio: 'tarjeta', operacion: 'vieja' }, 'duda')
    await t.usuario.click(await ventana().findByRole('button', { name: 'Verificar y registrar' }))
    await waitFor(() => expect(t.ver().pagado).toBe(20_000))
    expect(t.mandados('POST')[0]).toEqual({ importe: 20_000, medio: 'tarjeta', operacion: 'vieja' })
    expect(t.ver().recargos).toBe(0)
  })
})

describe('la seña no lleva recargo', () => {
  const editor = () => screen.queryByRole('form', { name: /Editar seña|Cargar seña/ })

  it.each(['transferencia', 'tarjeta'] as const)('cargarla y corregirla por %s no muestra ni manda recargo', async (m) => {
    const t = await detalle({ ajuste: 25 })
    for (const [abre, importe] of [['Cargar seña', '100000'], ['Editar seña', '120000']] as const) {
      await t.usuario.click(await ventana().findByRole('button', { name: abre }))
      await t.escribir('Monto de la seña ($)', importe)
      await t.medio(m, 'Medio de la seña')
      expect(ventana().queryByLabelText('Recargo (%)')).toBeNull()
      expect(cuenta()).toEqual([])
      await t.usuario.click(boton('Guardar seña'))
      await waitFor(() => expect(editor()).toBeNull())
    }
    expect(t.mandados('PUT')).toHaveLength(2)
    for (const cuerpo of t.mandados('PUT')) expect(cuerpo).not.toHaveProperty('recargo_pct')
    expect(t.ver()).toMatchObject({ sena: 120_000, recargos: 0, saldo: 380_000 })
    expect(llano(ventana().getByRole('table', { name: 'Pagos' }).textContent)).not.toContain('recargo')
  })

  it('en el alta tampoco, y un pago posterior por transferencia sí lo lleva, sin aparecer en el comprobante', async () => {
    const t = montar({ ruta: '#/reservas' })
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: 'Nueva reserva' }))
    await elegir(t.usuario, campo('Habitación'), hab('4'))
    await t.usuario.type(campo('Nombre'), 'Ana Prueba')
    await t.usuario.type(campo('Precio total de la estadía ($)'), '90000')
    await t.usuario.type(campo('Seña recibida ($)'), '30000')
    await elegir(t.usuario, campo('Medio de la seña'), 'Transferencia')
    expect(ventana().queryByLabelText('Recargo (%)')).toBeNull()
    await t.usuario.click(boton('Guardar reserva'))
    await cerrarComprobante(t)
    const alta = t.pedidos.find((p) => p.metodo === 'POST' && p.ruta === '/api/reservas')?.cuerpo as Record<string, unknown>
    expect(Object.keys(alta).filter((k) => k.includes('recargo'))).toEqual([])

    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))
    await elegir(t.usuario, await ventana().findByLabelText('Medio'), 'Transferencia')
    expect(cuenta()[2]).toBe('A cobrar $ 66.000')
    await t.usuario.click(boton('Registrar pago'))
    await waitFor(() => expect(llano(ventana().getByRole('table', { name: 'Pagos' }).textContent)).toContain('+ $ 6.000 de recargo (10 %)'))
    await t.usuario.click(boton('Ver comprobante'))
    const hoja = await within(await screen.findByRole('dialog', { name: /^Comprobante/ })).findByRole('article')
    await waitFor(() => expect(llano(hoja.textContent)).toContain('$ 90.000'))
    expect(llano(hoja.textContent)).not.toMatch(/[Rr]ecargo|66\.000|\$ 6\.000/)
  })

  it('lo anterior al recargo no dice nada de él', () => {
    const vieja = { importe: 5, medio: 'otro', es_sena: false }
    expect(legible({ fecha: HOY, entidad: 'pago', accion: 'INSERT', antes: null, despues: { ...vieja, recargo_pct: 0, recargo: 0 } }).detalles.join()).not.toContain('Recargo')
    expect(legible({ fecha: HOY, entidad: 'pago', accion: 'UPDATE', antes: vieja, despues: { ...vieja, recargo_pct: 0, recargo: 0 } }).detalles).toEqual([])
  })
})

describe('Cobros', () => {
  it('muestra los recargos del mes y de cada fila, y el ajuste se cambia sin tocar lo cobrado', async () => {
    const t = montar({ ruta: '#/cobros' })
    const { id } = t.reservar({ sena: 5_000, medio_sena: 'tarjeta' })
    t.llamar('POST', `/api/reservas/${id}/pagos`, { importe: 10_000, medio: 'tarjeta', recargo_pct: 10 })
    t.abrir()
    expect(llano((await screen.findByText('Recargos')).parentElement?.textContent)).toContain('$ 1.000')
    expect(llano(screen.getByRole('row', { name: /Ana Prueba/ }).textContent)).toContain('+ $ 1.000 de recargo')
    await t.usuario.click(await screen.findByRole('button', { name: 'Recargo: 10 %' }))
    const valor = await ventana().findByLabelText('Recargo (%)')
    expect(valor).toHaveValue('10')
    await t.usuario.clear(valor)
    await t.usuario.type(valor, '101')
    expect(boton('Guardar')).toBeDisabled()
    await t.usuario.clear(valor)
    await t.usuario.type(valor, '8')
    await t.usuario.click(boton('Guardar'))
    expect(await screen.findByRole('button', { name: 'Recargo: 8 %' })).toBeVisible()
    expect(t.pedidos.find((p) => p.metodo === 'PUT')?.cuerpo).toEqual({ recargo_pct: 8 })
    expect(llano(screen.getByText('Recargos').parentElement?.textContent)).toContain('$ 1.000')
  })
})
