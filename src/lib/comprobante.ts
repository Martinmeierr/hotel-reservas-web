import type { ReservaDetalle } from '../api/tipos.ts'
import { diasEntre, numerica } from './fechas.ts'
import { adicionalDe } from './horarios.ts'
import { miles, pesos } from './plata.ts'
import { plural } from './texto.ts'

export const HOTEL = {
  nombre: 'Hotel La Argentina',
  localidad: 'San Clemente del Tuyú',
  pie: 'Av. San Martín 270, San Clemente del Tuyú · 11 6364 1038',
}

export interface Renglon { texto: string; importe: string }
/**
 * Todo ya escrito como se imprime. Vacío: sale la raya, para completar a mano.
 * El número de comprobante, el de habitación y el pax no van en el papel, así que acá no existen.
 */
export interface Comprobante {
  /** Nombre del archivo (sin «.pdf») y título de la página: uno solo para todas las hojas. */
  titulo: string
  nombre: string
  apellido: string
  documento: string
  telefono: string
  entrada: string
  horaEntrada: string
  salida: string
  horaSalida: string
  desayuno: Renglon
  estacionamiento: Renglon
  precio: Renglon
  /** El horario especial que se cobra; vacío si no hay, y ahí no sale el renglón. */
  especial: string
  sena: string
  saldo: string
  total: string
  pagado: boolean
  cancelada: boolean
  aclaracion: string
  /** La seña de las canceladas del grupo, que no está en los importes. */
  sinContar: string
  emitido: string
}

export const numeroComprobante = (n: number): string => String(n).padStart(6, '0')

/** Lo que entra con margen en un nombre de archivo de cualquier sistema (255 bytes), con el prefijo y la fecha. */
const MAX_BYTES = 180

/** «Comprobante - Martin Meier - 26-12-2026», sin lo que no puede ir en un nombre de archivo. */
export function tituloComprobante(nombre: string, apellido: string, entrada: string): string {
  const limpio = `${nombre} ${apellido}`
    .normalize('NFC')
    .replace(/[\\/:*?"<>|]|[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
  const codificador = new TextEncoder()
  let quien = ''
  let bytes = 0
  // Letra por letra: cortar por posición podría partir un carácter en dos.
  for (const c of limpio) {
    bytes += codificador.encode(c).length
    if (bytes > MAX_BYTES) break
    quien += c
  }
  quien = quien.replace(/^[ .]+|[ .]+$/g, '')
  return ['Comprobante', quien, numerica(entrada).replaceAll('/', '-')].filter(Boolean).join(' - ')
}

/** Un DNI escrito de corrido se lee mejor con puntos; un pasaporte, o lo ya puntuado, va como se cargó. */
const conPuntos = (d: string): string => (/^\d{7,8}$/.test(d) ? miles(Number(d)) : d)

const servicio = (si: boolean): Renglon => (si ? { texto: 'Sí', importe: 'incluido' } : { texto: 'No', importe: '' })

/** Las que cuentan para lo que se cobra: una cancelada o que no se presentó, no. Si no queda ninguna, van todas. */
export function vigentes<R extends Pick<ReservaDetalle, 'estado'>>(grupo: R[]): R[] {
  const l = grupo.filter((r) => r.estado !== 'cancelada' && r.estado !== 'no_show')
  return l.length ? l : grupo
}

export const sumar = <K extends string>(l: Record<K, number>[], campo: K): number => l.reduce((s, r) => s + r[campo], 0)

/** Textos que se pueden vaciar: vacío no siempre quiere decir «sin cargar». Los demás datos, una vez cargados, siempre tienen algo. */
export const VACIABLES = ['apellido', 'documento', 'telefono'] as const

/** Lo que ya se cobró por habitaciones que no entran en los importes. Corto: tiene un solo renglón. Sin números de habitación. */
function senasSinContar(fuera: ReservaDetalle[]): string {
  const l = fuera.filter((r) => r.sena > 0)
  const [una] = l
  if (!una) return ''
  const total = pesos(sumar(l, 'sena'))
  if (l.length === 1) return `${una.estado === 'cancelada' ? 'Cancelada' : 'No se presentó'} una habitación: seña de ${total} no incluida`
  return `${l.every((r) => r.estado === 'cancelada') ? 'Canceladas' : 'No cuentan'} ${l.length} habitaciones: señas por ${total} no incluidas`
}

/**
 * Recibe todas las reservas hechas juntas, en su orden, o la única. Sale una hoja por cada par de fechas distinto: una sola
 * si comparten las fechas, también si alguien cambia de habitación. Abierta desde una cancelada cuando otras siguen en pie,
 * es sólo la de ésa. Los importes son siempre los de todo, y cuando hay más de una hoja lo aclara.
 */
export function comprobantes(grupo: ReservaDetalle[], abierta: number, emitido: string, vaciados: Record<number, string[]> = {}): Comprobante[] {
  const enPie = vigentes(grupo)
  const ella = grupo.find((x) => x.id === abierta) ?? enPie[0]
  if (!ella) return []
  const rs = enPie.includes(ella) ? enPie : [ella]
  const fechas = (x: ReservaDetalle) => `${x.entrada}/${x.salida}`
  // De cada par de fechas, los datos son los de la que se abrió; si no está ahí, los de la primera.
  const hojas = [...new Set(rs.map(fechas))].map((f) => (fechas(ella) === f ? ella : rs.find((x) => fechas(x) === f) ?? ella))
  const [monto, saldo] = [sumar(rs, 'monto'), sumar(rs, 'saldo')]
  const especial = rs.reduce((s, r) => s + adicionalDe(r), 0)
  const total = monto + especial
  const sinContar = rs === enPie ? senasSinContar(grupo.filter((x) => !rs.includes(x))) : ''

  /** Primero lo de su reserva y lo de la que se abrió. Los datos se copian en todas al cargarlas, pero después se pueden completar en una sola. */
  const dato = <K extends keyof ReservaDetalle>(suya: ReservaDetalle, k: K): ReservaDetalle[K] => {
    for (const x of [suya, ella, ...rs, ...grupo]) {
      if (k === 'apellido' && x.nombre !== suya.nombre) continue
      if ((x[k] !== null && x[k] !== '') || vaciados[x.id]?.includes(k)) return x[k]
    }
    return suya[k]
  }
  const titulo = tituloComprobante(ella.nombre, dato(ella, 'apellido'), ella.entrada)

  return hojas.map((x) => {
    const estacionamiento = dato(x, 'estacionamiento')
    // Si el horario especial se cobró por otra habitación de las mismas fechas, las horas son las de ésa: explican el cargo.
    const horas = adicionalDe(x) ? x : rs.find((y) => fechas(y) === fechas(x) && adicionalDe(y) > 0) ?? x
    return {
      titulo,
      nombre: x.nombre,
      apellido: dato(x, 'apellido'),
      documento: conPuntos(dato(x, 'documento')),
      telefono: dato(x, 'telefono'),
      entrada: numerica(x.entrada),
      horaEntrada: horas.hora_entrada ?? '',
      salida: numerica(x.salida),
      horaSalida: horas.hora_salida ?? '',
      desayuno: servicio(dato(x, 'desayuno') === true),
      estacionamiento: servicio(estacionamiento != null && estacionamiento !== 'no'),
      precio: { texto: plural(diasEntre(x.entrada, x.salida), 'noche'), importe: pesos(monto) },
      especial: especial > 0 ? pesos(especial) : '',
      sena: pesos(sumar(rs, 'sena')),
      saldo: pesos(saldo),
      total: pesos(total),
      pagado: saldo === 0 && total > 0,
      cancelada: rs.some((y) => y.estado === 'cancelada'),
      aclaracion: hojas.length > 1 ? 'Importes del grupo completo: se cobran una sola vez' : '',
      sinContar,
      emitido: numerica(emitido),
    }
  })
}
