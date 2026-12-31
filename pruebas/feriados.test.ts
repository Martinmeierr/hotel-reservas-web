import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { diaSemana, diasEntre } from '../src/lib/fechas.ts'
import { feriadosEntre, pascua, sinPuentes, trasladar } from '../src/lib/feriados.ts'

const delAnio = (a: number) => feriadosEntre(`${a}-01-01`, `${a}-12-31`).map((f) => `${f.fecha.slice(5)} ${f.nombre}`)

describe('feriados', () => {
  it('2027, con los traslados de la ley', () => {
    expect(delAnio(2027)).toEqual([
      '01-01 Año Nuevo', '02-08 Carnaval', '02-09 Carnaval', '03-24 Memoria, Verdad y Justicia', '03-25 Jueves Santo (no laborable)', '03-26 Viernes Santo', '04-02 Veteranos de Malvinas',
      '05-01 Día del Trabajador', '05-25 Revolución de Mayo', '06-20 Belgrano', '06-21 Güemes', '07-09 Independencia', '08-16 San Martín', '10-11 Diversidad Cultural',
      // Cae sábado: sin una resolución que lo mueva, queda en su día.
      '11-20 Soberanía Nacional', '12-08 Inmaculada Concepción', '12-25 Navidad',
    ])
  })
  it('2026, con los puentes publicados y dos el mismo día', () => {
    expect(delAnio(2026)).toEqual([
      '01-01 Año Nuevo', '02-16 Carnaval', '02-17 Carnaval', '03-23 Puente turístico', '03-24 Memoria, Verdad y Justicia', '04-02 Veteranos de Malvinas y Jueves Santo (no laborable)', '04-03 Viernes Santo',
      '05-01 Día del Trabajador', '05-25 Revolución de Mayo', '06-15 Güemes', '06-20 Belgrano', '07-09 Independencia', '07-10 Puente turístico', '08-17 San Martín', '10-12 Diversidad Cultural',
      '11-23 Soberanía Nacional', '12-07 Puente turístico', '12-08 Inmaculada Concepción', '12-25 Navidad',
    ])
  })
  it('el rango cruza el año, incluye los dos extremos y avisa qué puentes faltan', () => {
    expect(feriadosEntre('2026-12-25', '2027-01-01').map((f) => f.fecha)).toEqual(['2026-12-25', '2027-01-01'])
    expect(feriadosEntre('2027-01-02', '2027-02-07')).toEqual([])
    expect(sinPuentes('2026-12-25', '2027-01-01')).toEqual([2027])
    expect(sinPuentes('2026-01-01', '2026-02-01')).toEqual([])
    expect(feriadosEntre('2000-01-01', '2000-12-31')).toEqual([])
  })
  it('Pascua de varios años', () => {
    expect([2000, 2024, 2025, 2026, 2027, 2028, 2038].map(pascua)).toEqual(['2000-04-23', '2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28', '2028-04-16', '2038-04-25'])
  })
  it('siempre: Pascua es domingo y un traslado de día hábil cae lunes, a 4 días o menos', async () => {
    await fc.assert(fc.property(fc.integer({ min: 2026, max: 2099 }), (a) => {
      expect(diaSemana(pascua(a))).toBe(0)
      for (const f of [`${a}-06-17`, `${a}-08-17`, `${a}-10-12`, `${a}-11-20`]) {
        const t = trasladar(f)
        if (diaSemana(f) % 6 !== 0) expect(diaSemana(t)).toBe(1)
        expect(Math.abs(diasEntre(f, t))).toBeLessThanOrEqual(4)
      }
    }))
  })
})
