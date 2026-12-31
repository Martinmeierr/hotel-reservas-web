/** Datos inventados, los mismos del prototipo, para desarrollar y sacar capturas. */
import { sumarDias } from '../../src/lib/fechas.ts'
import type { Simulado } from './simulado.ts'

const TIPOS: [tipo: string, personas: number, tarifa: number][] = [['Doble', 2, 48000], ['Matrimonial', 2, 52000], ['Triple', 3, 64000], ['Doble', 2, 48000], ['Cuádruple', 4, 78000]]
const NOMBRES = 'Patricia Carlos María José Silvia Rafael Tatiana Juan Milagros Andrea Lorena Ángel Graciela Pablo Carmen Viviana Thiago Marcela Fabricio Romina Claudio Stella Mario Laura Jaqueline Valeria Manuel Eduardo Leandro Érica Omar Enrique'.split(' ')
const APELLIDOS = 'Gómez Fernández Rodríguez López Sosa Acosta Benítez Medina Herrera Ruiz Aguirre Giménez Molina Castro Ortiz Núñez Luna Cabrera Ríos Vera Ojeda Peralta Godoy Villalba'.split(' ')
const SERVICIOS = [{}, { desayuno: true, estacionamiento: 'auto' }, { desayuno: false, estacionamiento: 'no' }, { desayuno: true, estacionamiento: 'moto' }, { desayuno: true }]

export function sembrar(s: Simulado, hoy: string, token: string) {
  let a = 20270101
  const azar = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const uno = (l: string[]) => l[Math.floor(azar() * l.length)] ?? ''
  const api = (m: string, r: string, c?: unknown) => s.atender(m, r, c, token).cuerpo as { id: number } | undefined
  api('POST', '/api/bloqueos', { habitacion: '13', desde: sumarDias(hoy, -1), hasta: sumarDias(hoy, 3), motivo: 'Pintura' })
  api('POST', '/api/bloqueos', { habitacion: '136', desde: sumarDias(hoy, 5), hasta: sumarDias(hoy, 9), motivo: 'Arreglo del aire' })
  for (const [nombre, personas] of new Map(TIPOS.map(([t, p]) => [t, p]))) api('POST', '/api/tipos', { nombre, personas })
  s.datos.habitaciones.forEach((h, i) => {
    const [tipo, capacidad, tarifa] = TIPOS[i % 5] ?? ['Doble', 2, 48000]
    Object.assign(h, { tipo, capacidad, tarifa_base: tarifa })
    let d = sumarDias(hoy, -9 + Math.floor(azar() * 4))
    while (d < sumarDias(hoy, 40)) {
      if (azar() >= 0.66) {
        d = sumarDias(d, 1 + Math.floor(azar() * 3))
        continue
      }
      const noches = 1 + Math.floor(azar() * azar() * 7)
      const salida = sumarDias(d, noches)
      const monto = noches * tarifa
      const q = azar()
      const sena = q < 0.2 && d >= hoy ? 0 : q < 0.8 ? Math.round((monto * 0.3) / 1000) * 1000 : monto
      const r = api('POST', '/api/reservas', { habitacion: h.numero, nombre: `${uno(NOMBRES)} ${uno(APELLIDOS)}`, telefono: `11 5555-${String(Math.floor(azar() * 1e4)).padStart(4, '0')}`, entrada: d, salida, monto, sena, medio_sena: 'transferencia', ...SERVICIOS[(Number(h.numero) + noches) % SERVICIOS.length] })
      if (r?.id && d <= hoy) {
        const reserva = s.datos.reservas.find((x) => x.id === r.id)
        const tramo = s.datos.tramos.find((x) => x.reserva_id === r.id)
        const termino = salida < hoy || (salida === hoy && azar() < 0.45)
        if (reserva && tramo && (d < hoy || azar() < 0.3)) {
          if (azar() < 0.55 && sena < monto) api('POST', `/api/reservas/${r.id}/pagos`, { importe: monto - sena, medio: 'efectivo' })
          tramo.ocupada_el = 0.1
          reserva.estado = 'alojado'
          if (termino) {
            reserva.estado = 'finalizada'
            tramo.liberada_el = salida === hoy ? 0.5 : -1
            tramo.libero_dia = salida
          }
        }
      }
      d = sumarDias(salida, azar() < 0.3 ? 0 : Math.floor(azar() * 4))
    }
    const dentro = s.datos.tramos.filter((t) => t.habitacion === h.numero && t.ocupada_el && !t.liberada_el)
    if (dentro.length > 1 && dentro[0]) {
      const primera = s.datos.reservas.find((x) => x.id === dentro[0]?.reserva_id)
      if (primera) primera.estado = 'finalizada'
      dentro[0].liberada_el = 0.5
      dentro[0].libero_dia = hoy
    }
  })
}
