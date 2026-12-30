import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { diasDelMes, sumarDias } from '../src/lib/fechas.ts'
import { columnaDe, posicionBarra } from '../src/lib/planilla.ts'

describe('barras de la planilla', () => {
  it('va de mediodía a mediodía', () => {
    expect(posicionBarra('2027-01', '2027-01-03', '2027-01-05')).toEqual({ izquierda: 2.5, ancho: 2, cortaAntes: false, cortaDespues: false })
  })
  it('un recambio se toca en el mismo casillero, sin pisarse', () => {
    const a = posicionBarra('2027-01', '2027-01-03', '2027-01-05')
    const b = posicionBarra('2027-01', '2027-01-05', '2027-01-06')
    expect((a?.izquierda ?? 0) + (a?.ancho ?? 0)).toBe(b?.izquierda)
  })
  it('corta en los bordes del mes', () => {
    expect(posicionBarra('2027-01', '2026-12-30', '2027-01-01')).toEqual({ izquierda: 0, ancho: 0.5, cortaAntes: true, cortaDespues: false })
    expect(posicionBarra('2027-01', '2027-01-31', '2027-02-04')).toEqual({ izquierda: 30.5, ancho: 0.5, cortaAntes: false, cortaDespues: true })
    expect(posicionBarra('2027-01', '2026-12-01', '2027-03-01')).toEqual({ izquierda: 0, ancho: 31, cortaAntes: true, cortaDespues: true })
  })
  it('no dibuja lo que no toca el mes', () => {
    expect(posicionBarra('2027-01', '2026-12-28', '2026-12-31')).toBeNull()
    expect(posicionBarra('2027-01', '2027-02-01', '2027-02-03')).toBeNull()
  })
  it('nunca se sale del mes, y partida en dos meses suma sus noches', async () => {
    await fc.assert(fc.property(fc.integer({ min: 0, max: 364 }), fc.integer({ min: 1, max: 60 }), (d, noches) => {
      const entrada = sumarDias('2027-01-01', d)
      const salida = sumarDias(entrada, noches)
      let total = 0
      for (let m = 0; m < 15; m++) {
        const mes = `${2027 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`
        const p = posicionBarra(mes, entrada, salida)
        if (!p) continue
        expect(p.izquierda).toBeGreaterThanOrEqual(0)
        expect(p.ancho).toBeGreaterThan(0)
        expect(p.izquierda + p.ancho).toBeLessThanOrEqual(diasDelMes(mes))
        total += p.ancho
      }
      expect(total).toBe(noches)
    }), { numRuns: 300 })
  })
  it('ubica el día de un clic, incluso justo en el borde', () => {
    expect(columnaDe(0, 34, '2027-01')).toBe(0)
    expect(columnaDe(33.9, 34, '2027-01')).toBe(0)
    expect(columnaDe(34, 34, '2027-01')).toBe(1)
    expect(columnaDe(-1, 34, '2027-01')).toBe(0)
    expect(columnaDe(34 * 31, 34, '2027-01')).toBe(30)
  })
})
