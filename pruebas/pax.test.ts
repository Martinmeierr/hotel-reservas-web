import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { AYUDA_PAX, ayudaPax, completarPax, contar, escribirPax, paxGuardado, type Linea, type Pax } from '../src/lib/pax.ts'

const TIPOS = [
  { nombre: 'Doble Std', personas: 2 }, { nombre: 'Triple', personas: 3 }, { nombre: 'Cuádruple Superior', personas: 4 },
  { nombre: 'Salón', personas: 50 }, { nombre: 'Sin Personas', personas: null },
]
const HABITACIONES = [{ numero: '23', capacidad: 4 }, { numero: '10', capacidad: 2 }, { numero: '4', capacidad: null }]
const cuenta = (...l: [habitacion: string, designacion?: string][]) => contar(l.map(([habitacion, designacion = '']) => ({ habitacion, designacion })), TIPOS, HABITACIONES)
const solo = (texto: string): Pax => ({ texto, modo: 'solo' })
const guardado = (texto: string): Pax => ({ texto, modo: 'guardado' })
const NADA = cuenta(['23'])

describe('la cuenta', () => {
  it.each([
    ['la 23 designada doble son dos', cuenta(['23', 'Doble Std']), 2],
    ['sin designar no hay nada que completar, aunque se sepa la capacidad', cuenta(['23'], ['10']), null],
    ['la que no tiene designación cuenta por su capacidad', cuenta(['23', 'Doble Std'], ['10']), 4],
    ['cada una con la suya', cuenta(['23', 'Doble Std'], ['10', 'Triple']), 5],
    ['tipo sin personas', cuenta(['23', 'Sin Personas']), null],
    ['si a una le falta el número, ninguna', cuenta(['23', 'Doble Std'], ['4']), null],
    ['más de 50 no entra en Pax', cuenta(['23', 'Salón'], ['10']), null],
    ['justo 50', cuenta(['23', 'Salón']), 50],
    ['un tipo que ya no está', cuenta(['23', 'Borrado']), null],
  ])('%s', (_, c, total) => expect(c.total).toBe(total))
  it('dice qué falta, una vez cada cosa', () => {
    expect(cuenta(['23', 'Sin Personas'], ['4'], ['10', 'Sin Personas'], ['']).faltan).toEqual(['cargar las personas de «Sin Personas»', 'cargar la capacidad de la 4', 'elegir la otra habitación'])
  })
})

describe('cuándo se completa y cuándo se respeta', () => {
  const doble = cuenta(['23', 'Doble Std'])
  const triple = cuenta(['23', 'Triple'])
  const sinPersonas = cuenta(['23', 'Sin Personas'])
  it('designar completa, y también pisa uno escrito antes: vale lo último', () => {
    expect(completarPax(solo(''), NADA, doble, true)).toEqual(solo('2'))
    expect(completarPax(escribirPax('4'), NADA, doble, true)).toMatchObject(solo('2'))
    expect(completarPax(guardado('4'), NADA, doble, true)).toMatchObject(solo('2'))
    expect(completarPax(solo('2'), doble, triple, true)).toEqual(solo('3'))
  })
  it('quitar vacía el que puso la cuenta y no toca el escrito a mano', () => {
    expect(completarPax(solo('2'), doble, NADA, false).texto).toBe('')
    expect(completarPax(escribirPax('3'), doble, NADA, false).texto).toBe('3')
  })
  it('designar y arrepentirse devuelve el que había, aunque se pase por varios tipos', () => {
    for (const p of [escribirPax('4'), guardado('4')]) {
      const paso = completarPax(completarPax(completarPax(p, NADA, doble, true), doble, sinPersonas, true), sinPersonas, triple, true)
      expect(paso).toMatchObject(solo('3'))
      expect(completarPax(paso, triple, NADA, false)).toEqual(p)
      // Lo que se escribe en el medio es lo último que hizo la persona.
      expect(completarPax(escribirPax('7'), triple, NADA, false).texto).toBe('7')
    }
  })
  it('escrito a mano, vale aunque sea el mismo número', () => {
    expect(completarPax(escribirPax('2'), doble, NADA, false).texto).toBe('2')
  })
  it('en una ya guardada, es de la cuenta si coincide con ella', () => {
    expect(completarPax(guardado('2'), doble, NADA, false).texto).toBe('')
    expect(completarPax(guardado('3'), doble, NADA, false).texto).toBe('3')
  })
  it('si la API dice que lo puso la designación, manda eso', () => {
    expect(completarPax(paxGuardado({ pax: 3, pax_calculado: false }), doble, NADA, false).texto).toBe('3')
    // Las personas del tipo cambiaron después de guardarla: igual lo había puesto la designación.
    expect(completarPax(paxGuardado({ pax: 1, pax_calculado: true }), doble, NADA, false).texto).toBe('')
    // Al volver a elegir la misma, la API lo anota como escrito: coincide con la cuenta, así que es de ella.
    expect(completarPax(paxGuardado({ pax: 2, pax_calculado: false }), doble, NADA, false).texto).toBe('')
    expect(paxGuardado({ pax: 2 })).toEqual(guardado('2'))
  })
  it('un vacío guardado se completa al designar, y uno borrado a mano no vuelve solo', () => {
    expect(completarPax(paxGuardado({ pax: null, pax_calculado: false }), NADA, doble, true).texto).toBe('2')
    expect(completarPax(paxGuardado({ pax: null, pax_calculado: false }), cuenta(['23', 'Doble Std'], ['10']), cuenta(['23', 'Doble Std'], ['23']), false).texto).toBe('')
  })
  it('cambiar de habitación no trae las personas nuevas de un tipo si la cuenta no se movió', () => {
    expect(completarPax(paxGuardado({ pax: 1, pax_calculado: true }), doble, cuenta(['10', 'Doble Std']), false).texto).toBe('1')
  })
  it('a un tipo sin personas: el de la cuenta anterior ya no vale, el escrito sí', () => {
    expect(completarPax(solo('2'), doble, sinPersonas, true).texto).toBe('')
    expect(completarPax(escribirPax('3'), doble, sinPersonas, true).texto).toBe('3')
  })
  it('una reserva de antes, sin designación, no pierde su Pax al cambiar de habitación', () => {
    expect(completarPax(guardado('3'), NADA, cuenta(['10']), false).texto).toBe('3')
  })
})

describe('lo que dice el campo', () => {
  it.each([
    [solo(''), NADA, AYUDA_PAX],
    [solo('2'), cuenta(['23', 'Doble Std']), 'Según la designación. Se puede corregir.'],
    [solo('4'), cuenta(['23', 'Doble Std'], ['10']), 'Según la designación (2 + 2). Se puede corregir.'],
    [escribirPax('3'), cuenta(['23', 'Doble Std']), 'Según la designación serían 2. Vale lo escrito.'],
    [solo(''), cuenta(['23', 'Sin Personas']), 'No se completa solo: falta cargar las personas de «Sin Personas».'],
    [solo(''), cuenta(['23', 'Salón'], ['10']), 'No se completa solo: suman más de 50.'],
  ])('%j', (p, c, texto) => expect(ayudaPax(p, c)).toBe(texto))
})

describe('propiedades', () => {
  const linea = fc.record({ habitacion: fc.constantFrom('23', '10', '4', ''), designacion: fc.constantFrom('', ...TIPOS.map((t) => t.nombre)) })
  const paso = fc.oneof(
    fc.record({ que: fc.constant('designar' as const), i: fc.nat(9), a: fc.constantFrom('', ...TIPOS.map((t) => t.nombre)) }),
    fc.record({ que: fc.constant('mover' as const), i: fc.nat(9), a: fc.constantFrom('23', '10', '4') }),
    fc.record({ que: fc.constant('agregar' as const) }),
    fc.record({ que: fc.constant('quitar' as const), i: fc.nat(9) }),
    fc.record({ que: fc.constant('escribir' as const), t: fc.constantFrom('', '1', '2', '3', '4', '7', '50') }),
  )
  type Paso = typeof paso extends fc.Arbitrary<infer P> ? P : never
  const correr = (lineas: Linea[], p: Pax, pasos: Paso[], cada: (antes: Pax, despues: Pax, l: Linea[], x: Paso) => void) => {
    const c = (l: Linea[]) => contar(l, TIPOS, HABITACIONES)
    for (const x of pasos) {
      const antes = p
      const previas = lineas
      if (x.que === 'escribir') p = escribirPax(x.t)
      else {
        const i = 'i' in x ? x.i % lineas.length : 0
        if (x.que === 'agregar') lineas = [...lineas, { habitacion: '', designacion: '' }]
        else if (x.que === 'quitar') lineas = i ? lineas.filter((_, j) => j !== i) : lineas
        else lineas = lineas.map((l, j) => (j !== i ? l : x.que === 'designar' ? { ...l, designacion: x.a } : { ...l, habitacion: x.a }))
        p = completarPax(p, c(previas), c(lineas), x.que === 'designar' && x.a !== '')
      }
      cada(antes, p, lineas, x)
    }
    return p
  }
  const inicio = fc.array(linea, { minLength: 1, maxLength: 4 })
  const pasos = fc.array(paso, { maxLength: 25 })

  it('el que puso la cuenta es siempre la cuenta de ahora, o vacío si no se puede contar', () =>
    fc.assert(fc.property(inicio, pasos, (l, ps) => {
      correr(l, solo(String(contar(l, TIPOS, HABITACIONES).total ?? '')), ps, (_, p, ls) => {
        if (p.modo === 'solo') expect(p.texto).toBe(String(contar(ls, TIPOS, HABITACIONES).total ?? ''))
      })
    }), { numRuns: 1000 }))
  it('lo escrito a mano sólo lo cambia designar o volver a escribir', () =>
    fc.assert(fc.property(inicio, pasos, (l, ps) => {
      correr(l, solo(''), ps, (antes, p, _, x) => {
        if (antes.modo === 'mano' && x.que !== 'escribir' && !(x.que === 'designar' && x.a)) expect(p).toEqual(antes)
      })
    }), { numRuns: 1000 }))
  it('después de designar, si se puede contar, vale la cuenta venga de donde venga', () =>
    fc.assert(fc.property(inicio, pasos, fc.constantFrom('solo', 'mano', 'guardado'), fc.constantFrom('', '1', '9'), (l, ps, modo, texto) => {
      correr(l, { texto, modo }, ps, (_, p, ls, x) => {
        const { total } = contar(ls, TIPOS, HABITACIONES)
        if (x.que === 'designar' && x.a && total !== null) expect(p).toMatchObject(solo(String(total)))
      })
    }), { numRuns: 1000 }))
  it('una guardada sin designación y con Pax lo conserva mientras nadie designe ni escriba', () =>
    fc.assert(fc.property(fc.array(fc.constantFrom('23', '10', '4'), { minLength: 1, maxLength: 4 }), fc.integer({ min: 1, max: 50 }), pasos, (hs, n, ps) => {
      const callados = ps.filter((x) => x.que !== 'escribir' && !(x.que === 'designar' && x.a))
      expect(correr(hs.map((habitacion) => ({ habitacion, designacion: '' })), guardado(String(n)), callados, () => undefined).texto).toBe(String(n))
    }), { numRuns: 1000 }))
  it('el orden de las habitaciones no cambia la cuenta, y siempre entra en Pax', () =>
    fc.assert(fc.property(inicio, (l) => {
      const { total } = contar(l, TIPOS, HABITACIONES)
      expect(contar([...l].reverse(), TIPOS, HABITACIONES).total).toBe(total)
      if (total !== null) expect(total >= 1 && total <= 50).toBe(true)
    }), { numRuns: 1000 }))
})
