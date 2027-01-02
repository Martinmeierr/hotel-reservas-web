import type { Estacionamiento, FilaImportar, Origen, Rechazo, Reserva } from '../api/tipos.ts'
import { diasEntre, esFecha } from './fechas.ts'
import { leerPesos, TOPE } from './plata.ts'
import { normalizar } from './texto.ts'
import { ESTADOS, nombreDesayuno, nombreEstacionamiento, nombreOrigen, ORIGENES } from './textos.ts'

/** Lectura y armado de planillas, sin depender de ninguna librería: trabaja con celdas ya leídas. */
export type Celda = string | number | boolean | Date | null
export type Hoja = Celda[][]

export const CAMPOS = {
  habitacion: 'Habitación',
  nombre: 'Nombre y apellido',
  apellido: 'Apellido (si está aparte)',
  telefono: 'Teléfono',
  entrada: 'Entrada',
  salida: 'Salida',
  monto: 'Monto',
  sena: 'Seña',
  desayuno: 'Desayuno',
  estacionamiento: 'Estacionamiento',
  origen: 'Origen',
  notas: 'Notas',
  estado: 'Estado (canceladas y no-show no entran)',
} as const
export type Campo = keyof typeof CAMPOS
export const OBLIGATORIOS: Campo[] = ['habitacion', 'nombre', 'entrada', 'salida']
const CON_ERROR: Campo[] = ['habitacion', 'nombre', 'apellido', 'entrada', 'salida', 'monto', 'sena', 'estado', 'desayuno', 'estacionamiento', 'origen']
/** Columna de cada campo, contada desde 0. */
export type Mapeo = Partial<Record<Campo, number>>

export const MAX_FILAS = 2000

/* El orden importa: «Monto seña» es una seña, «Número de habitación» no es un teléfono. */
const SINONIMOS: [Campo, string[]][] = [
  ['habitacion', ['habitacion', 'hab', 'fila', 'cuarto', 'pieza', 'n hab', 'nro hab']],
  ['sena', ['sena', 'senia', 'adelanto', 'anticipo']],
  ['monto', ['monto', 'importe', 'total', 'precio']],
  ['telefono', ['telefono', 'tel', 'celular', 'cel', 'whatsapp', 'contacto']],
  ['entrada', ['entrada', 'ingreso', 'check in', 'checkin', 'llegada', 'desde', 'entra']],
  ['salida', ['salida', 'egreso', 'check out', 'checkout', 'hasta', 'sale']],
  ['nombre', ['nombre', 'nombre y apellido', 'apellido y nombre', 'huesped', 'pasajero', 'cliente', 'nombres']],
  ['apellido', ['apellido', 'apellidos']],
  ['estado', ['estado', 'situacion', 'status']],
  ['desayuno', ['desayuno', 'desayunos']],
  ['estacionamiento', ['estacionamiento', 'parking', 'cochera', 'estac', 'garage', 'garaje']],
  ['origen', ['origen', 'origen de la reserva', 'por donde llego', 'llego por']],
  ['notas', ['notas', 'nota', 'observaciones', 'observacion', 'comentarios', 'obs']],
]

/** Cuando están las dos, «Habitación» suele ser el tipo («DOBLE») y el número va aparte. */
const NUMERO_HAB = /^(n|nro|num|numero) (de )?hab(itacion)?$/

const titulo = (c: Celda) => (typeof c === 'string' ? normalizar(c) : '')
/** «Precio por noche», «tarifa» o «total noches» no son lo que se cobra por la estadía. */
const noEsTotal = (t: string) => /\b(noches?|tarifas?|diari[ao]|(por|x) dia)\b/.test(t)

const SERVICIO = /\b(desayunos?|parking|cocheras?|estac|estacionamientos?|garage|garaje)\b/
/** «Precio cochera» o «N° de cochera» no dicen si la pidió. */
const NO_ES_SERVICIO = /\b(precio|total|monto|importe|valor|costo|tarifa|sena|n|nro|num|numero|patente|hora|horario)\b/

/** Si un título que contiene un sinónimo, sin ser igual, puede ser ese campo. */
function admite(campo: Campo, t: string): boolean {
  // «Rango de fechas (desde / hasta)» junta las dos: no sirve ni de entrada ni de salida.
  if (t.startsWith('rango')) return false
  // «Ciudad de origen» no es por dónde llegó la reserva.
  if (campo === 'origen') return false
  // «Hora de entrada» no es la fecha.
  if ((campo === 'entrada' || campo === 'salida') && /\b(hora|horario)\b/.test(t)) return false
  if (campo === 'desayuno' || campo === 'estacionamiento') return !NO_ES_SERVICIO.test(t)
  return !(campo === 'monto' && noEsTotal(t)) && (campo === 'notas' || !SERVICIO.test(t))
}

/** Columna con el precio de cada noche, o -1. */
export const columnaPorNoche = (encabezado: Celda[]): number =>
  encabezado.map(titulo).findIndex((t) => noEsTotal(t) && !SERVICIO.test(t) && /\b(tarifas?|precio|monto|importe|valor|costo)\b/.test(t))

export function mapearColumnas(encabezado: Celda[]): Mapeo {
  const titulos = encabezado.map(titulo)
  const mapeo: Mapeo = {}
  const usadas = new Set<number>()
  const tomar = (campo: Campo, prueba: (t: string) => boolean) => {
    if (mapeo[campo] !== undefined) return
    const i = titulos.findIndex((t, n) => t !== '' && !usadas.has(n) && prueba(t))
    if (i >= 0) {
      mapeo[campo] = i
      usadas.add(i)
    }
  }
  tomar('habitacion', (t) => NUMERO_HAB.test(t))
  for (const [campo, s] of SINONIMOS) tomar(campo, (t) => s.includes(t))
  for (const [campo, s] of SINONIMOS) {
    tomar(campo, (t) => admite(campo, t) && s.some((x) => ` ${t} `.includes(` ${x} `)))
  }
  return mapeo
}

/** Busca el encabezado en las primeras filas: suele haber un título arriba. -1 si no lo encuentra. */
export function buscarEncabezado(hoja: Hoja): number {
  let mejor = -1
  let puntaje = 2
  hoja.slice(0, 20).forEach((fila, i) => {
    const n = Object.keys(mapearColumnas(fila)).length
    if (n > puntaje) {
      mejor = i
      puntaje = n
    }
  })
  return mejor
}

const DIA = 86_400_000
const iso = (a: number, m: number, d: number) => `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const razonable = (s: string) => (esFecha(s) && s >= '2000-01-01' && s < '2100-01-01' ? s : null)

/** Una fecha de Excel no tiene huso: llega como medianoche UTC y se lee en UTC. */
export function leerFecha(c: Celda): string | null {
  if (c instanceof Date) {
    if (Number.isNaN(c.getTime())) return null
    // Medio segundo de margen: los decimales de Excel a veces dan 23:59:59,999 del día anterior.
    const d = new Date(c.getTime() + 500)
    return razonable(iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()))
  }
  if (typeof c === 'number') {
    // Número de serie sin formato de fecha: días desde el 30/12/1899.
    if (!Number.isFinite(c) || c < 36526 || c >= 73051) return null
    return leerFecha(new Date((Math.floor(c) - 25569) * DIA))
  }
  if (typeof c !== 'string') return null
  const t = c.trim()
  let m = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})(?:\s.*)?$/.exec(t)
  if (m) {
    const anio = Number(m[3])
    return razonable(iso(anio < 100 ? 2000 + anio : anio, Number(m[2]), Number(m[1])))
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(t)
  return m ? razonable(iso(Number(m[1]), Number(m[2]), Number(m[3]))) : null
}

export function leerTexto(c: Celda): string {
  if (c === null || typeof c === 'boolean') return ''
  if (c instanceof Date) return leerFecha(c) ?? ''
  if (typeof c === 'number') return Number.isInteger(c) ? BigInt(c).toString() : String(c)
  // El apóstrofo que agrega la exportación contra fórmulas.
  return c.replace(/^'(?=[=+\-@])/, '').replace(/\s+/g, ' ').trim()
}

export function leerHabitacion(c: Celda): string {
  const t = leerTexto(c).replace(/^(?:habitaci[oó]n|hab\.?|n[°º.]?)\s*/i, '')
  return /^\d+$/.test(t) ? String(Number(t)) : t
}

/** undefined: vacío. null: hay algo pero no es un importe. */
export function leerImporte(c: Celda): number | null | undefined {
  if (c === null) return undefined
  if (typeof c === 'number') return Number.isFinite(c) && c >= 0 && Math.abs(c - Math.round(c)) < 1e-6 && c <= TOPE ? Math.round(c) : null
  if (typeof c !== 'string') return null
  const t = c.trim()
  return t === '' || t === '-' ? undefined : leerPesos(t)
}

/** undefined: vacío. null: hay algo y no se entiende. Lo mismo en las tres que siguen. */
function leerOpcion<V>(c: Celda, entender: (t: string) => V | undefined): V | null | undefined {
  if (c === null) return undefined
  const crudo = typeof c === 'boolean' ? (c ? 'si' : 'no') : leerTexto(c)
  return crudo === '' || crudo === '-' ? undefined : entender(normalizar(crudo)) ?? null
}
/** Tope de la API. */
const MAX_PERSONAS = 50
/** «SI X 2»: el hotel anota también para cuántos. */
const SI = /^si( x [1-9]\d*)?$/

const leerDesayuno = (c: Celda) =>
  leerOpcion(c, (t) => {
    /** 0: no dice para cuántos. */
    const personas = Number(/\d+$/.exec(t)?.[0] ?? 0)
    return SI.test(t) && personas <= MAX_PERSONAS ? { desayuno: true, personas } : t === 'no' ? { desayuno: false, personas: 0 } : undefined
  })

const VEHICULOS: [Estacionamiento, RegExp][] = [
  ['auto', /^(autos?|si( x [1-9]\d*)? ?(a|autos?))$/],
  ['moto', /^(motos?|si( x [1-9]\d*)? ?(m|motos?))$/],
  ['camioneta', /^(camionetas?|si( x [1-9]\d*)? ?(c|camionetas?))$/],
]
export const leerEstacionamiento = (c: Celda) =>
  leerOpcion<Estacionamiento>(c, (t) => (SI.test(t) ? 'si' : t === 'no' ? 'no' : VEHICULOS.find(([, r]) => r.test(t))?.[0]))

export const leerOrigen = (c: Celda) =>
  leerOpcion<Origen>(c, (t) => (/^booking( com)?$/.test(t) ? 'booking' : ORIGENES.find(([, nombre]) => normalizar(nombre) === t)?.[0]))

const vacia = (c: Celda) => c === null || (typeof c === 'string' && c.trim() === '')

const ERROR_EXCEL = /^#(NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|SPILL!|CALC!|GETTING_DATA)$/
const esError = (c: Celda) => typeof c === 'string' && ERROR_EXCEL.test(c)

function motivoEstado(c: Celda): string | null {
  const t = normalizar(leerTexto(c))
  if (/^(cancel|anulad)/.test(t)) return 'Está cancelada: no se importa'
  return /^(no (se )?(present|vino)|no ?show)/.test(t) ? 'No se presentó: no se importa' : null
}

export interface Lectura { filas: FilaImportar[]; rechazadas: Rechazo[] }

/**
 * `fila` es el número que muestra Excel al costado, para encontrarla rápido.
 * `porNoche` es la columna con el precio de una noche: si no hay monto, se multiplica por las noches.
 */
export function leerFilas(hoja: Hoja, encabezado: number, mapeo: Mapeo, porNoche?: number): Lectura {
  const multiplica = mapeo.monto === undefined && porNoche !== undefined
  const usadas = new Set([...Object.values(mapeo), ...(multiplica ? [porNoche] : [])])
  const filas: FilaImportar[] = []
  const rechazadas: Rechazo[] = []
  hoja.forEach((celdas, i) => {
    if (i <= encabezado) return
    const de = (campo: Campo): Celda => {
      const n = campo === 'monto' && multiplica ? porNoche : mapeo[campo]
      return n === undefined ? null : (celdas[n] ?? null)
    }
    // Una fórmula arrastrada («Resta») deja ceros hasta el fondo de la hoja: no son datos.
    if (celdas.every((c, n) => vacia(c) || (c === 0 && !usadas.has(n)))) return
    const fila = i + 1
    const descarte = motivoEstado(de('estado'))
    if (descarte) return void rechazadas.push({ fila, motivo: descarte })
    // En teléfono y notas un error de fórmula no cambia nada: van vacíos.
    const rotas = CON_ERROR.filter((c) => esError(de(c)))
    if (rotas.length) return void rechazadas.push({ fila, motivo: rotas.map((c) => `${CAMPOS[c]}: la celda tiene un error de Excel (${leerTexto(de(c))})`).join('; ') })
    const habitacion = leerHabitacion(de('habitacion'))
    const [nombre = '', apellido] = [leerTexto(de('nombre')), leerTexto(de('apellido'))].filter(Boolean)
    const entrada = leerFecha(de('entrada'))
    const salida = leerFecha(de('salida'))
    const precio = leerImporte(de('monto'))
    const total = multiplica && typeof precio === 'number' && entrada && salida ? precio * diasEntre(entrada, salida) : precio
    const monto = typeof total === 'number' && total > TOPE ? null : total
    const sena = leerImporte(de('sena'))
    const desayuno = leerDesayuno(de('desayuno'))
    const estacionamiento = leerEstacionamiento(de('estacionamiento'))
    const origen = leerOrigen(de('origen'))

    const faltas: string[] = []
    if (!habitacion) faltas.push('falta la habitación')
    if (!nombre) faltas.push('falta el nombre')
    if (!entrada) faltas.push(leerTexto(de('entrada')) ? `no se entiende la entrada «${leerTexto(de('entrada'))}»` : 'falta la entrada')
    if (!salida) faltas.push(leerTexto(de('salida')) ? `no se entiende la salida «${leerTexto(de('salida'))}»` : 'falta la salida')
    if (entrada && salida && salida <= entrada) faltas.push('la salida tiene que ser posterior a la entrada')
    if (monto === null) faltas.push(`no se entiende el monto «${leerTexto(de('monto'))}»`)
    if (sena === null) faltas.push(`no se entiende la seña «${leerTexto(de('sena'))}»`)
    if (desayuno === null) faltas.push(`no se entiende el desayuno «${leerTexto(de('desayuno'))}»`)
    if (estacionamiento === null) faltas.push(`no se entiende el estacionamiento «${leerTexto(de('estacionamiento'))}»`)
    if (origen === null) faltas.push(`no se entiende el origen «${leerTexto(de('origen'))}»`)
    if (faltas.length || !entrada || !salida) {
      const t = faltas.join('; ')
      rechazadas.push({ fila, motivo: t.charAt(0).toUpperCase() + t.slice(1) })
      return
    }
    const [telefono, notas] = [de('telefono'), de('notas')].map((c) => (esError(c) ? '' : leerTexto(c)))
    filas.push({
      fila, habitacion, nombre, entrada, salida,
      ...(apellido && { apellido }),
      ...(telefono && { telefono }),
      ...(typeof monto === 'number' && { monto }),
      ...(typeof sena === 'number' && { sena }),
      ...(desayuno && { desayuno: desayuno.desayuno }),
      ...(desayuno?.personas && { desayuno_personas: desayuno.personas }),
      ...(estacionamiento && { estacionamiento }),
      ...(origen && { origen }),
      ...(notas && { notas }),
    })
  })
  return { filas, rechazadas }
}

/**
 * Un texto que empieza con = + - @ puede ejecutarse como fórmula si el archivo se
 * vuelve a guardar como CSV. Se le antepone un apóstrofo. Los teléfonos «+54 11…» quedan igual.
 */
export function textoSeguro(s: string): string {
  // eslint-disable-next-line no-control-regex
  const limpio = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
  if (/^\+[\d\s()-]+$/.test(limpio)) return limpio
  return /^[\s]*[=+\-@]/.test(limpio) || /^[\t\r\n]/.test(limpio) ? `'${limpio}` : limpio
}

export type TipoColumna = 'texto' | 'numero' | 'fecha'
export interface Columna { titulo: string; ancho: number; tipo: TipoColumna; valor: (r: Reserva) => string | number | null }

export const COLUMNAS: Columna[] = [
  { titulo: 'Habitación', ancho: 11, tipo: 'texto', valor: (r) => r.habitacion },
  { titulo: 'Nombre', ancho: 24, tipo: 'texto', valor: (r) => r.nombre },
  { titulo: 'Apellido', ancho: 20, tipo: 'texto', valor: (r) => r.apellido },
  { titulo: 'Teléfono', ancho: 18, tipo: 'texto', valor: (r) => r.telefono },
  { titulo: 'Documento', ancho: 14, tipo: 'texto', valor: (r) => r.documento },
  { titulo: 'Entrada', ancho: 12, tipo: 'fecha', valor: (r) => r.entrada },
  { titulo: 'Salida', ancho: 12, tipo: 'fecha', valor: (r) => r.salida },
  { titulo: 'Noches', ancho: 8, tipo: 'numero', valor: (r) => r.noches },
  { titulo: 'Monto', ancho: 13, tipo: 'numero', valor: (r) => r.monto },
  { titulo: 'Horario especial', ancho: 17, tipo: 'numero', valor: (r) => r.adicional ?? null },
  { titulo: 'Seña', ancho: 13, tipo: 'numero', valor: (r) => r.sena },
  { titulo: 'Pagado', ancho: 13, tipo: 'numero', valor: (r) => r.pagado },
  { titulo: 'Saldo', ancho: 13, tipo: 'numero', valor: (r) => r.saldo },
  { titulo: 'Estado', ancho: 15, tipo: 'texto', valor: (r) => ESTADOS[r.estado][0] },
  { titulo: 'Origen', ancho: 12, tipo: 'texto', valor: (r) => (r.origen ? nombreOrigen(r.origen) : '') },
  { titulo: 'Código externo', ancho: 16, tipo: 'texto', valor: (r) => r.codigo_externo },
  { titulo: 'Desayuno', ancho: 11, tipo: 'texto', valor: (r) => (r.desayuno && r.desayuno_personas ? `Sí x ${r.desayuno_personas}` : nombreDesayuno(r.desayuno)) },
  { titulo: 'Estacionamiento', ancho: 17, tipo: 'texto', valor: (r) => nombreEstacionamiento(r.estacionamiento) },
  { titulo: 'Pax', ancho: 7, tipo: 'numero', valor: (r) => r.pax },
  { titulo: 'Designación', ancho: 22, tipo: 'texto', valor: (r) => r.designacion ?? '' },
  { titulo: 'Hora de entrada', ancho: 15, tipo: 'texto', valor: (r) => r.hora_entrada },
  { titulo: 'Hora de salida', ancho: 14, tipo: 'texto', valor: (r) => r.hora_salida },
  { titulo: 'Fecha de nacimiento', ancho: 19, tipo: 'fecha', valor: (r) => r.fecha_nacimiento },
  { titulo: 'Patente', ancho: 12, tipo: 'texto', valor: (r) => r.patente },
  { titulo: 'Comprobante', ancho: 13, tipo: 'numero', valor: (r) => r.comprobante },
  { titulo: 'Notas', ancho: 40, tipo: 'texto', valor: (r) => r.notas },
]
