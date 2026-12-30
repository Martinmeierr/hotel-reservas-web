import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { leerPesos, miles, pesos, TOPE } from '../src/lib/plata.ts'

describe('plata', () => {
  it('lee importes escritos a mano', () => {
    for (const [t, n] of [['48000', 48000], ['48.000', 48000], ['$ 1.234.567', 1234567], ['48.000,00', 48000], [' 0 ', 0], ['48000,0', 48000]] as const) expect(leerPesos(t), t).toBe(n)
  })
  it('rechaza lo dudoso en vez de adivinar', () => {
    for (const t of ['', '100.5', '48.00', '1,000', '48,50', '-100', '1e5', 'mil', '1.0000', '.500', '9'.repeat(20)]) expect(leerPesos(t), t).toBeNull()
  })
  it('lo que muestra se puede volver a leer', async () => {
    await fc.assert(fc.property(fc.integer({ min: 0, max: TOPE }), (n) => {
      expect(leerPesos(miles(n))).toBe(n)
      expect(leerPesos(pesos(n))).toBe(n)
      expect(leerPesos(String(n))).toBe(n)
    }), { numRuns: 500 })
  })
})
