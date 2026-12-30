import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { corta, diasDelMes, diasEntre, diaSemana, esFecha, esMes, fechaUtil, larga, momento, nombreMes, numerica, rangoUtil, sumarDias, sumarMeses } from '../src/lib/fechas.ts'

const fecha = fc.date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date('2099-12-31T00:00:00Z'), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10))

describe('fechas', () => {
  it('no depende del huso del dispositivo (la prueba corre en Los Ángeles)', () => {
    expect(new Date('2027-01-01T00:00:00Z').getDate()).toBe(31)
    expect(corta('2027-01-01')).toBe('vie 1/1')
    expect(larga('2026-12-30')).toMatch(/^Miércoles, 30 de diciembre de 2026$/)
    expect(diaSemana('2027-01-03')).toBe(0)
  })
  it('valida fechas de calendario', () => {
    expect(esFecha('2028-02-29')).toBe(true)
    for (const mala of ['2027-02-29', '2027-13-01', '2027-00-10', '2027-1-1', '01/01/2027', '', '2027-04-31', '2027-01-01T00:00']) expect(esFecha(mala), mala).toBe(false)
    expect(fechaUtil('0002-01-01')).toBe(false)
    expect(rangoUtil('2027-01-02', '2027-01-02')).toBe(false)
  })
  it('cruza meses, años y bisiestos', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(sumarDias('2028-02-28', 1)).toBe('2028-02-29')
    expect(diasEntre('2026-12-30', '2027-01-02')).toBe(3)
    expect(sumarMeses('2026-12', 1)).toBe('2027-01')
    expect(sumarMeses('2027-01', -1)).toBe('2026-12')
    expect(diasDelMes('2028-02')).toBe(29)
    expect(diasDelMes('2027-02')).toBe(28)
  })
  it('muestra textos', () => {
    expect(nombreMes('2027-01')).toBe('Enero de 2027')
    expect(numerica('2027-01-05')).toBe('05/01/2027')
    expect(momento('2027-01-01T02:30:00Z')).toBe('31/12/2026 23:30')
    expect(momento('cualquier cosa')).toBe('cualquier cosa')
    expect(esMes('2027-13')).toBe(false)
  })
  it('sumar y contar días son inversas', async () => {
    await fc.assert(fc.property(fecha, fc.integer({ min: -4000, max: 4000 }), (f, n) => {
      const g = sumarDias(f, n)
      expect(esFecha(g)).toBe(true)
      expect(diasEntre(f, g)).toBe(n)
      expect(sumarDias(g, -n)).toBe(f)
      expect(g > f).toBe(n > 0)
    }), { numRuns: 500 })
  })
})
