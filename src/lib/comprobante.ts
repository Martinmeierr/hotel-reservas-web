import type { ReservaDetalle, Tramo } from '../api/tipos.ts'
import { diasEntre, numerica } from './fechas.ts'
import { miles, pesos } from './plata.ts'
import { enumerar, plural } from './texto.ts'

export const HOTEL = {
  nombre: 'Hotel La Argentina',
  localidad: 'San Clemente del Tuyú',
  pie: 'Av. San Martín 270, San Clemente del Tuyú · 11 6364 1038',
}

export interface Renglon { texto: string; importe: string }
/** Todo ya escrito como se imprime. Vacío: sale la raya, para completar a mano. */
export interface Comprobante {
  numero: string
  habitacion: string
  pax: string
  nombre: string
  apellido: string
  nacimiento: string
  documento: string
  telefono: string
  patente: string
  entrada: string
  horaEntrada: string
  salida: string
  horaSalida: string
  desayuno: Renglon
  estacionamiento: Renglon
  precio: Renglon
  sena: string
  saldo: string
  total: string
  pagado: boolean
  cancelada: boolean
  aclaracion: string
  /** La seña de las canceladas del grupo, que no está en los importes. */
  sinContar: string
}

export const numeroComprobante = (n: number): string => String(n).padStart(6, '0')

/** Un DNI escrito de corrido se lee mejor con puntos; un pasaporte, o lo ya puntuado, va como se cargó. */
const conPuntos = (d: string): string => (/^\d{7,8}$/.test(d) ? miles(Number(d)) : d)

const servicio = (si: boolean, detalle = ''): Renglon => (si ? { texto: `Sí${detalle}`, importe: 'incluido' } : { texto: 'No', importe: '' })

/** A, B … Z, AA, AB … */
const letra = (i: number): string => (i < 26 ? '' : letra(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26))

/** Los tramos seguidos en la misma habitación son, para el huésped, uno solo. */
function juntar(tramos: Tramo[]) {
  const l: Pick<Tramo, 'habitacion' | 'entrada' | 'salida'>[] = []
  for (const { habitacion, entrada, salida } of tramos) {
    const u = l.at(-1)
    if (u?.habitacion === habitacion && u.salida === entrada) u.salida = salida
    else l.push({ habitacion, entrada, salida })
  }
  return l
}

/** Las que cuentan para lo que se cobra: una cancelada o que no se presentó, no. Si no queda ninguna, van todas. */
export function vigentes<R extends Pick<ReservaDetalle, 'estado'>>(grupo: R[]): R[] {
  const l = grupo.filter((r) => r.estado !== 'cancelada' && r.estado !== 'no_show')
  return l.length ? l : grupo
}

export const sumar = <K extends string>(l: Record<K, number>[], campo: K): number => l.reduce((s, r) => s + r[campo], 0)

/** Textos que se pueden vaciar: vacío no siempre quiere decir «sin cargar». Los demás datos, una vez cargados, siempre tienen algo. */
export const VACIABLES = ['apellido', 'documento', 'telefono', 'patente'] as const

/** Lo que ya se cobró por habitaciones que no entran en los importes. Corto: tiene un solo renglón. */
function senasSinContar(fuera: ReservaDetalle[]): string {
  const l = fuera.filter((r) => r.sena > 0)
  const [una] = l
  if (!una) return ''
  const total = pesos(sumar(l, 'sena'))
  if (l.length === 1) return `La ${una.habitacion} ${una.estado === 'cancelada' ? 'se canceló' : 'no se presentó'}: su seña de ${total} no está incluida`
  const cuales = l.length > 3 ? `${l.length} habitaciones` : enumerar(l.map((r) => r.habitacion))
  return `${l.every((r) => r.estado === 'cancelada') ? 'Canceladas' : 'No cuentan'} ${cuales}: señas por ${total} no incluidas`
}

/**
 * Recibe todas las reservas hechas juntas, en su orden, o la única. Sale uno solo si comparten las fechas y nadie cambia de habitación;
 * si no, uno por habitación y tramo. Abierta desde una cancelada cuando otras siguen en pie, es sólo el de ésa. Los importes son siempre los de todo, y cuando hay más de un papel lo aclara.
 */
export function comprobantes(grupo: ReservaDetalle[], abierta: number, vaciados: Record<number, string[]> = {}): Comprobante[] {
  const enPie = vigentes(grupo)
  const ella = grupo.find((x) => x.id === abierta) ?? enPie[0]
  if (!ella) return []
  const rs = enPie.includes(ella) ? enPie : [ella]
  const r = rs[0] ?? ella
  const estadias = rs.map((x) => ({ x, partes: juntar(x.tramos) }))
  const mismasFechas = rs.every((x) => x.entrada === r.entrada && x.salida === r.salida)
  const unidas = mismasFechas && estadias.every((e) => e.partes.length === 1)
  const papeles = unidas
    ? [{ habitacion: estadias.map((e) => e.partes[0]?.habitacion).join(' · '), entrada: r.entrada, salida: r.salida, horaEntrada: ella.hora_entrada, horaSalida: ella.hora_salida, x: ella }]
    : estadias.flatMap(({ x, partes }) =>
        // La hora de entrada es la de la primera habitación, y la de salida, la de la última: la del cambio no se carga.
        partes.map((t, i) => ({ ...t, x, horaEntrada: i === 0 ? x.hora_entrada : null, horaSalida: i === partes.length - 1 ? x.hora_salida : null })))

  const varios = papeles.length > 1
  const letras = papeles.map((_, i) => letra(i))
  const cuales = letras.length > 3 ? `${letras[0]} a ${letras.at(-1)}` : enumerar(letras)
  const [monto, saldo] = [sumar(rs, 'monto'), sumar(rs, 'saldo')]
  const noches = diasEntre(r.entrada, r.salida)
  const porNoche = `${plural(noches, 'noche')} × ${pesos(monto / noches)}`
  // Un precio cortado con puntos suspensivos se lee mal: si no entra con margen, tampoco va.
  // El mismo texto ocupa más en Windows y Linux que en una Mac.
  const entra = porNoche.length + Math.max(0, pesos(monto).length - 11) <= 20
  // Si salió antes, las noches son menos que las que se cobraron: dividir daría un precio que no fue.
  const terminada = rs.some((x) => x.estado === 'finalizada')
  const detalle = !mismasFechas ? plural(rs.length, 'habitación', 'habitaciones') : monto % noches === 0 && entra && !terminada ? porNoche : plural(noches, 'noche')
  const sinContar = rs === enPie ? senasSinContar(grupo.filter((x) => !rs.includes(x))) : ''

  return papeles.map((t, i) => {
    /** Primero lo de su reserva y lo de la que se abrió. Los datos se copian en todas al cargarlas, pero después se pueden completar en una sola. */
    const dato = <K extends keyof ReservaDetalle>(k: K): ReservaDetalle[K] => {
      for (const x of [t.x, ella, ...rs, ...grupo]) {
        if (k === 'apellido' && x.nombre !== t.x.nombre) continue
        if ((x[k] !== null && x[k] !== '') || vaciados[x.id]?.includes(k)) return x[k]
      }
      return t.x[k]
    }
    const [nacimiento, pax, personas, estacionamiento] = [dato('fecha_nacimiento'), dato('pax'), dato('desayuno_personas'), dato('estacionamiento')]
    return {
      numero: numeroComprobante(r.comprobante) + (varios ? `-${letras[i]}` : ''),
      habitacion: t.habitacion,
      pax: pax === null ? '' : String(pax),
      nombre: t.x.nombre,
      apellido: dato('apellido'),
      nacimiento: nacimiento ? numerica(nacimiento) : '',
      documento: conPuntos(dato('documento')),
      telefono: dato('telefono'),
      patente: dato('patente').toUpperCase(),
      entrada: numerica(t.entrada),
      horaEntrada: t.horaEntrada ?? '',
      salida: numerica(t.salida),
      horaSalida: t.horaSalida ?? '',
      desayuno: servicio(dato('desayuno') === true, personas ? ` (${personas})` : ''),
      estacionamiento: servicio(estacionamiento != null && estacionamiento !== 'no'),
      precio: { texto: detalle, importe: pesos(monto) },
      sena: pesos(sumar(rs, 'sena')),
      saldo: pesos(saldo),
      total: pesos(monto),
      pagado: saldo === 0 && monto > 0,
      cancelada: rs.some((x) => x.estado === 'cancelada'),
      aclaracion: varios ? `Importes ${rs.length > 1 ? 'del grupo completo' : 'de toda la estadía'} (${cuales}): se cobran una sola vez` : '',
      sinContar,
    }
  })
}

/** El número va a 24 px; con muchas habitaciones se achica y, si hace falta, pasa a dos renglones, para no empujar el encabezado. */
export function letraHabitacion(texto: string): { tamano: number; renglones: string[] } {
  const partes = texto.split(' · ')
  const emes = partes.join('').length * 0.68 + (partes.length - 1) * 0.8
  const tamano = Math.min(24, Math.floor(215 / emes))
  if (tamano >= 15) return { tamano, renglones: [texto] }
  const mitad = Math.ceil(partes.length / 2)
  return { tamano: 13, renglones: [partes.slice(0, mitad).join(' · '), partes.slice(mitad).join(' · ')] }
}
