import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { crearSimulado } from '../e2e/simulado/simulado.ts'
import type { Planilla } from '../src/api/tipos.ts'
import { diasEntre, sumarDias } from '../src/lib/fechas.ts'
import { anchoDia, atajos, cambiarDesde, cambiarHasta, columnaDe, correr, describirRango, hojasDeImpresion, largo, leerRango, MAX_DIAS, mesesDe, posicionBarra, type Rango } from '../src/lib/planilla.ts'

const HOY = '2026-12-31'
const r = (desde: string, hasta: string): Rango => ({ desde, hasta })
const enero = [r('2027-01-01', '2027-01-31').desde, 31] as const

/** Fechas de todo el período que se acepta, con sus bordes. */
const fecha = fc.oneof(fc.integer({ min: 0, max: 36_524 }), fc.integer({ min: 0, max: 130 }), fc.integer({ min: 36_394, max: 36_524 })).map((n) => sumarDias('2000-01-01', n))
const rango = fc.tuple(fecha, fc.integer({ min: 1, max: MAX_DIAS })).map(([desde, dias]) => {
  const hasta = sumarDias(desde, dias - 1)
  return hasta > '2099-12-31' ? r(sumarDias('2099-12-31', 1 - dias), '2099-12-31') : r(desde, hasta)
})
const valido = (x: Rango) => {
  expect(x.desde >= '2000-01-01' && x.hasta <= '2099-12-31', JSON.stringify(x)).toBe(true)
  expect(largo(x)).toBeGreaterThanOrEqual(1)
  expect(largo(x)).toBeLessThanOrEqual(MAX_DIAS)
}

describe('barras de la planilla', () => {
  it('va de mediodía a mediodía', () => {
    expect(posicionBarra(...enero, '2027-01-03', '2027-01-05')).toEqual({ izquierda: 2.5, ancho: 2, cortaAntes: false, cortaDespues: false })
  })
  it('un recambio se toca en el mismo casillero, sin pisarse', () => {
    const a = posicionBarra(...enero, '2027-01-03', '2027-01-05')
    const b = posicionBarra(...enero, '2027-01-05', '2027-01-06')
    expect((a?.izquierda ?? 0) + (a?.ancho ?? 0)).toBe(b?.izquierda)
  })
  it('del 31/1 al 7/2 es una sola, sin cortes', () => {
    expect(posicionBarra('2027-01-24', 29, '2027-01-31', '2027-02-07')).toEqual({ izquierda: 7.5, ancho: 7, cortaAntes: false, cortaDespues: false })
  })
  it('corta en los bordes del rango', () => {
    expect(posicionBarra(...enero, '2026-12-30', '2027-01-01')).toEqual({ izquierda: 0, ancho: 0.5, cortaAntes: true, cortaDespues: false })
    expect(posicionBarra(...enero, '2027-01-31', '2027-02-04')).toEqual({ izquierda: 30.5, ancho: 0.5, cortaAntes: false, cortaDespues: true })
    expect(posicionBarra(...enero, '2026-12-01', '2027-03-01')).toEqual({ izquierda: 0, ancho: 31, cortaAntes: true, cortaDespues: true })
  })
  it('no dibuja lo que no toca el rango', () => {
    expect(posicionBarra(...enero, '2026-12-28', '2026-12-31')).toBeNull()
    expect(posicionBarra(...enero, '2027-02-01', '2027-02-03')).toBeNull()
  })
  it('nunca se sale, y repartida en hojas suma sus noches', async () => {
    await fc.assert(fc.property(rango, fc.integer({ min: -70, max: 130 }), fc.integer({ min: 1, max: 60 }), (x, corrida, noches) => {
      const entrada = sumarDias(x.desde, corrida)
      const salida = sumarDias(entrada, noches)
      const entera = posicionBarra(x.desde, largo(x), entrada, salida)
      let total = 0
      let sigue: boolean | null = null
      for (const h of hojasDeImpresion(x)) {
        const p = posicionBarra(h.desde, h.dias, entrada, salida)
        if (sigue !== null) expect(p?.cortaAntes ?? false).toBe(sigue)
        sigue = p?.cortaDespues ?? (sigue === null ? null : false)
        if (!p) continue
        expect(p.izquierda).toBeGreaterThanOrEqual(0)
        expect(p.ancho).toBeGreaterThan(0)
        expect(p.izquierda + p.ancho).toBeLessThanOrEqual(h.dias)
        total += p.ancho
      }
      expect(total).toBe(entera?.ancho ?? 0)
      if (entera && !entera.cortaAntes && !entera.cortaDespues) expect(total).toBe(noches)
    }), { numRuns: 500 })
  })
  it('ubica el día de un clic, incluso justo en el borde', () => {
    expect(columnaDe(0, 34, 31)).toBe(0)
    expect(columnaDe(33.9, 34, 31)).toBe(0)
    expect(columnaDe(34, 34, 31)).toBe(1)
    expect(columnaDe(-1, 34, 31)).toBe(0)
    expect(columnaDe(34 * 31, 34, 31)).toBe(30)
  })
})

describe('ancho de cada día en pantalla completa', () => {
  /** Lo que ocupa la grilla: la columna «Hab.» y los días. */
  const grilla = (util: number, dias: number) => 58 + anchoDia(util, dias) * dias

  it.each([[1316, 42, 34], [1869, 42, 43], [1854, 42, 42], [358, 42, 34], [1869, 7, 64], [0, 1, 34], [58 + 34 * 42, 42, 34], [57 + 35 * 42, 42, 34], [58 + 35 * 42, 42, 35], [58 + 64 * 42, 42, 64], [5000, 120, 41]])('%i px útiles y %i días: %i px', (util, dias, w) => {
    expect(anchoDia(util, dias)).toBe(w)
  })
  const util = fc.integer({ min: 0, max: 10_000 })
  const dias = fc.integer({ min: 1, max: MAX_DIAS })
  it('entero, entre 34 y 64', async () => {
    await fc.assert(fc.property(util, dias, (u, d) => {
      const w = anchoDia(u, d)
      expect(Number.isInteger(w) && w >= 34 && w <= 64).toBe(true)
    }), { numRuns: 1000 })
  })
  it('si el rango entra no desborda, y sólo sobra un píxel por día salvo en el máximo', async () => {
    await fc.assert(fc.property(util, dias, (u, d) => {
      fc.pre(58 + 34 * d <= u)
      expect(grilla(u, d)).toBeLessThanOrEqual(u)
      if (anchoDia(u, d) < 64) expect(u - grilla(u, d)).toBeLessThan(d)
    }), { numRuns: 1000 })
  })
  it('con más lugar nunca se achica, y con más días nunca se agranda', async () => {
    await fc.assert(fc.property(util, dias, fc.integer({ min: 0, max: 500 }), (u, d, mas) => {
      expect(anchoDia(u + mas, d)).toBeGreaterThanOrEqual(anchoDia(u, d))
      expect(anchoDia(u, d + 1)).toBeLessThanOrEqual(anchoDia(u, d))
    }), { numRuns: 1000 })
  })
})

describe('rango que se ve', () => {
  const leer = (q: string) => leerRango(new URLSearchParams(q), HOY)
  const inicial = r('2026-12-24', '2027-02-03')

  it('por defecto, seis semanas desde una atrás', () => {
    expect(leer('')).toEqual(inicial)
    expect(largo(inicial)).toBe(42)
    expect(describirRango(inicial)).toBe('jue 24/12 al mié 3/2')
  })
  it('lee la dirección, y un enlace viejo abre su mes', () => {
    expect(leer('desde=2027-01-24&hasta=2027-02-21')).toEqual(r('2027-01-24', '2027-02-21'))
    expect(leer('desde=2027-01-24&hasta=2027-01-24')).toEqual(r('2027-01-24', '2027-01-24'))
    expect(leer('mes=2028-02')).toEqual(r('2028-02-01', '2028-02-29'))
  })
  it.each(['desde=2027-01-24', 'hasta=2027-01-24', 'desde=2027-02-30&hasta=2027-03-05', 'desde=2027-02-05&hasta=2027-02-01', 'desde=2027-01-01&hasta=2027-05-01', 'desde=0002-01-01&hasta=0002-01-05', 'desde=2100-01-01&hasta=2100-01-05', 'mes=2027-13', 'mes=1999-12', 'mes=2100-01', 'mes=2027-01&desde=2027-01-05', 'desde=&hasta='])('con «%s» abre el de siempre', (q) => {
    expect(leer(q)).toEqual(inicial)
  })
  it('atajos', () => {
    expect(atajos(HOY).map((a) => [a.nombre, a.rango.desde, a.rango.hasta])).toEqual([
      ['Desde hoy, 6 semanas', '2026-12-24', '2027-02-03'],
      ['Este mes', '2026-12-01', '2026-12-31'],
      ['Mes que viene', '2027-01-01', '2027-01-31'],
      ['Dos meses', '2026-12-01', '2027-01-31'],
    ])
  })
  it('si quedan cruzadas se corre la otra y se conserva el largo', () => {
    expect(cambiarDesde(inicial, '2027-03-01')).toEqual({ rango: r('2027-03-01', '2027-04-11'), aviso: 'Moví la otra fecha para mantener el rango en orden' })
    expect(cambiarHasta(inicial, '2026-12-01')).toEqual({ rango: r('2026-10-21', '2026-12-01'), aviso: 'Moví la otra fecha para mantener el rango en orden' })
  })
  it('pasado el máximo se ajusta la que no se tocó', () => {
    expect(cambiarHasta(inicial, '2027-12-31')).toEqual({ rango: r('2027-09-03', '2027-12-31'), aviso: 'Se ven hasta 120 días: ajusté la otra fecha' })
    expect(cambiarDesde(inicial, '2026-01-01')).toEqual({ rango: r('2026-01-01', '2026-04-30'), aviso: 'Se ven hasta 120 días: ajusté la otra fecha' })
    expect(cambiarHasta(r('2027-01-01', '2027-01-31'), '2027-04-30')).toEqual({ rango: r('2027-01-01', '2027-04-30'), aviso: '' })
  })
  it('para cualquier cambio: manda la que se tocó, queda ordenado y dentro del máximo', async () => {
    await fc.assert(fc.property(rango, fecha, (x, f) => {
      const [a, b] = [cambiarDesde(x, f), cambiarHasta(x, f)]
      valido(a.rango)
      valido(b.rango)
      expect([a.rango.desde, b.rango.hasta]).toEqual([f, f])
      // Sólo avisa si la otra se movió.
      expect(a.aviso !== '').toBe(a.rango.hasta !== x.hasta)
      expect(b.aviso !== '').toBe(b.rango.desde !== x.desde)
      // Cruzadas, conserva el largo, salvo que no quede lugar hasta el borde.
      if (f > x.hasta && sumarDias(f, largo(x) - 1) <= '2099-12-31') expect(largo(a.rango)).toBe(largo(x))
      if (f < x.desde && sumarDias(f, 1 - largo(x)) >= '2000-01-01') expect(largo(b.rango)).toBe(largo(x))
    }), { numRuns: 500 })
  })
  it('correr conserva el largo y no se sale del período', async () => {
    expect(correr(inicial, 7)).toEqual(r('2026-12-31', '2027-02-10'))
    expect(correr(r('2099-12-01', '2099-12-28'), 7)).toEqual(r('2099-12-04', '2099-12-31'))
    expect(correr(r('2000-01-03', '2000-01-09'), -7)).toEqual(r('2000-01-01', '2000-01-07'))
    await fc.assert(fc.property(rango, fc.constantFrom(-7, 7), (x, n) => {
      const y = correr(x, n)
      valido(y)
      expect(largo(y)).toBe(largo(x))
      expect(Math.abs(diasEntre(x.desde, y.desde))).toBeLessThanOrEqual(7)
    }), { numRuns: 500 })
  })
})

describe('encabezado de meses', () => {
  const ver = (desde: string, dias: number) => mesesDe(desde, dias).map((m) => [m.nombre, m.inicio, m.dias])
  it('entero, abreviado o nada según lo que se ve', () => {
    expect(ver('2026-12-28', 42)).toEqual([['Dic', 0, 4], ['Enero 2027', 4, 31], ['Febrero 2027', 35, 7]])
    expect(ver('2026-12-27', 7)).toEqual([['Diciembre 2026', 0, 5], ['Ene', 5, 2]])
    expect(ver('2027-01-31', 2)).toEqual([['', 0, 1], ['', 1, 1]])
  })
  it('febrero bisiesto', () => {
    expect(ver('2028-02-01', 30)).toEqual([['Febrero 2028', 0, 29], ['', 29, 1]])
    expect(ver('2027-02-01', 29)).toEqual([['Febrero 2027', 0, 28], ['', 28, 1]])
  })
  it('los meses cubren el rango sin huecos', async () => {
    await fc.assert(fc.property(rango, (x) => {
      const l = mesesDe(x.desde, largo(x))
      let i = 0
      for (const m of l) {
        expect(m.inicio).toBe(i)
        if (i) expect(sumarDias(x.desde, i).slice(8)).toBe('01')
        i += m.dias
      }
      expect(i).toBe(largo(x))
    }), { numRuns: 300 })
  })
})

describe('hojas de impresión', () => {
  it.each([[1, [1]], [31, [31]], [42, [42]], [45, [45]], [46, [23, 23]], [91, [31, 30, 30]], [120, [40, 40, 40]]])('%i días', (dias, hojas) => {
    expect(hojasDeImpresion(r('2027-01-01', sumarDias('2027-01-01', dias - 1))).map((h) => h.dias)).toEqual(hojas)
  })
  it('son seguidas y ninguna pasa de 45', async () => {
    await fc.assert(fc.property(rango, (x) => {
      let d = x.desde
      for (const h of hojasDeImpresion(x)) {
        expect(h.desde).toBe(d)
        expect(h.dias).toBeLessThanOrEqual(45)
        d = sumarDias(d, h.dias)
      }
      expect(d).toBe(sumarDias(x.hasta, 1))
    }), { numRuns: 300 })
  })
})

describe('contrato de la planilla (simulado)', () => {
  const api = crearSimulado({ momento: () => new Date(`${HOY}T15:00:00-03:00`), ahora: () => 0 })
  const { token } = api.atender('POST', '/api/sesion', { clave: '12345' }).cuerpo as { token: string }
  const pedir = (q: string) => api.atender('GET', `/api/planilla${q}`, undefined, token)
  const alta = (habitacion: string, entrada: string, salida: string) => api.atender('POST', '/api/reservas', { habitacion, nombre: 'Ana Prueba', entrada, salida, monto: 1000 }, token)
  alta('1', '2027-01-31', '2027-02-07')

  it('sin parámetros, el rango por defecto; por mes, además el mes', () => {
    const p = pedir('').cuerpo as Planilla
    expect(p).toMatchObject({ hoy: HOY, desde: '2026-12-28', hasta: '2027-02-07' })
    expect(p).not.toHaveProperty('mes')
    expect(p.barras.map((b) => [b.entrada, b.salida])).toEqual([['2027-01-31', '2027-02-07']])
    expect(pedir('?mes=2027-02').cuerpo).toMatchObject({ mes: '2027-02', desde: '2027-02-01', hasta: '2027-02-28', barras: [{ entrada: '2027-01-31' }] })
  })
  it('hasta es inclusive, y la salida en el primer día todavía se ve', () => {
    const cuantas = (d: string, h: string) => (pedir(`?desde=${d}&hasta=${h}`).cuerpo as Planilla).barras.length
    expect([cuantas('2027-01-01', '2027-01-30'), cuantas('2027-01-01', '2027-01-31'), cuantas('2027-02-07', '2027-02-10'), cuantas('2027-02-08', '2027-02-10')]).toEqual([0, 1, 1, 0])
  })
  it.each(['desde=2027-01-01', 'hasta=2027-01-01', 'desde=2027-02-30&hasta=2027-03-01', 'desde=2027-01-02&hasta=2027-01-01', 'desde=2027-01-01&hasta=2027-05-01', 'mes=2027-01&desde=2027-01-01', 'mes=2027-13'])('rechaza %s', (q) => {
    expect(pedir(`?${q}`)).toMatchObject({ estado: 400, cuerpo: { error: 'dato_invalido' } })
  })
  it('un parámetro vacío es como no mandarlo', () => {
    expect(pedir('?desde=&hasta=&mes=').cuerpo).toMatchObject({ desde: '2026-12-28', hasta: '2027-02-07' })
  })
  it('acepta 120 días justos', () => expect(pedir('?desde=2027-01-01&hasta=2027-04-30').estado).toBe(200))
})
