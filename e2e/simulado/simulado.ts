/**
 * Versión en memoria de la API, escrita contra docs/CONTRATO.md del repo de la API.
 * Sólo para pruebas y desarrollo sin base: no entra al paquete de producción.
 */
import type {
  Bloqueo, Cambio, Choque, ChoqueHorario, Estacionamiento, Estado, EstadoHab, FilaImportar, Habitacion, HorarioEspecial, Medio, Origen, Pago, Reserva, ReservaDetalle, Tarea, TipoHabitacion,
} from '../../src/api/tipos.ts'
import { diasDelMes, diasEntre, esFecha, esMes, mesDe, sumarDias } from '../../src/lib/fechas.ts'
import { horarioDe } from '../../src/lib/horarios.ts'
import { miles, recargoDe } from '../../src/lib/plata.ts'
import { FIRMA_INVENTADA } from './firma.ts'
import { crearOperacion } from './operacion.ts'
import type { crearPanaderia } from './panaderia.ts'

const NUMEROS = '1 2 3 4 5 6 7 8 10 11 13 15 16 18 19 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 129 130 131 132 133 135 136 137 138 139 140'.split(' ')

interface Hab { numero: string; orden: number; tipo: string; capacidad: number | null; tarifa_base: number | null; activa: boolean }
interface T { id: number; reserva_id: number | null; habitacion: string; entrada: string; salida: string; motivo: string | null; activo: boolean; ocupada_el: number | null; ocupada_dia?: string; liberada_el: number | null; libero_dia: string | null; ingreso?: string; salio?: string }
interface R { id: number; nombre: string; telefono: string; documento: string; monto: number; estado: Estado; origen: Origen | null; codigo_externo: string; notas: string; desayuno: boolean | null; estacionamiento: Estacionamiento | null; grupo: number | null; comprobante: number; apellido: string; fecha_nacimiento: string | null; patente: string; pax: number | null; designacion: string | null; hora_entrada: string | null; hora_salida: string | null; adicional: number; desayuno_personas: number | null }
interface P { id: number; reserva_id: number; importe: number; fecha: string; medio: Medio; es_sena: boolean; anulado_el: string | null; recargo_pct: number; recargo: number }
interface L { habitacion: string; dia: string; fecha: string; tipo: Tarea['tipo']; orden: number; registro: number }
type Cuerpo = Record<string, unknown>

export interface Respuesta { estado: number; cuerpo?: unknown }

class Rechazo extends Error {
  estado: number
  codigo: string
  extra: object
  constructor(estado: number, codigo: string, mensaje: string, extra: object = {}) {
    super(mensaje)
    this.estado = estado
    this.codigo = codigo
    this.extra = extra
  }
}
const no = (estado: number, codigo: string, mensaje: string, extra?: object): never => {
  throw new Rechazo(estado, codigo, mensaje, extra)
}
const completo = (r: { nombre: string; apellido?: string | undefined }) => [r.nombre, r.apellido].filter(Boolean).join(' ')
const sinAcentos = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** La fecha de un instante en hora de Argentina (UTC-3 todo el año), y si todavía es de madrugada: antes de las 6. */
export function fechasDe(momento: Date): { hoy: string; fecha: string; madrugada: boolean } {
  const local = new Date(momento.getTime() - 3 * 3_600_000).toISOString()
  return { hoy: local.slice(0, 10), fecha: local.slice(0, 10), madrugada: local.slice(11, 13) < '06' }
}

export interface Simulado {
  atender: (metodo: string, ruta: string, cuerpo?: unknown, token?: string | null) => Respuesta
  /** La panadería de mentira: si está configurada y qué responde. */
  panaderia: ReturnType<typeof crearPanaderia>['control']
  /** Corre una estadía un día hacia atrás, como si hubiera entrado ayer. */
  retroceder: (id: number) => void
  /** Para armar escenas que la API no deja crear directo. */
  datos: { habitaciones: Hab[]; tramos: T[]; reservas: R[]; pagos: P[] }
}

export function crearSimulado({ momento, clave = '12345', ahora = () => performance.now() }: { momento: () => Date; clave?: string; ahora?: () => number }): Simulado {
  const hoy = () => fechasDe(momento()).hoy
  const calendario = () => fechasDe(momento()).fecha
  const habitaciones: Hab[] = NUMEROS.map((numero, orden) => ({ numero, orden, tipo: 'Sin definir', capacidad: null, tarifa_base: null, activa: true }))
  let tramos: T[] = []
  const reservas: R[] = []
  const pagos: P[] = []
  let limpiezas: L[] = []
  const historial: (Cambio & { reserva_id: number })[] = []
  const sesiones = new Set<string>()
  let claveActual = clave
  const operaciones = new Map<string, { reserva: number; importe: number; pct: number }>()
  let recargoPct = 10
  let fallos = 0
  let tandas = 0
  let bloqueadoHasta = 0
  let serie = 1
  let orden = 1

  const tipos: { id: number; nombre: string; personas: number | null }[] = [{ id: 0, nombre: 'Sin definir', personas: null }]
  const claveTipo = (s: string) => sinAcentos(s).replace(/\s+/g, '')
  const buscarTipo = (n: string) => tipos.find((t) => claveTipo(t.nombre) === claveTipo(n))
  const usan = (nombre: string) => habitaciones.filter((h) => h.tipo === nombre).map((h) => h.numero)
  const aTipo = (t: (typeof tipos)[number]): TipoHabitacion => ({ ...t, habitaciones: usan(t.nombre), fijo: t.id === 0 })
  const tipoEditable = (id: number) => {
    const t = tipos.find((x) => x.id === id) ?? no(404, 'no_existe', 'Ese tipo no existe.')
    if (t.id === 0) no(409, 'tipo_fijo', '«Sin definir» no se edita ni se borra.')
    return t
  }
  const nombreTipo = (c: Cuerpo, propio?: number): string => {
    const n = (texto(c, 'nombre') ?? '').replace(/\s+/g, ' ')
    if (!n || n.length > 60) no(400, 'nombre_invalido', 'El nombre tiene que tener entre 1 y 60 caracteres.')
    const otro = buscarTipo(n)
    if (otro && otro.id !== propio) no(409, 'tipo_repetido', `Ya existe el tipo «${otro.nombre}».`)
    return n
  }
  const personasTipo = (c: Cuerpo): number | null => {
    const n = entero(c, 'personas') ?? null
    return n === null || (n >= 1 && n <= 50) ? n : no(400, 'dato_invalido', 'Las personas van de 1 a 50.')
  }
  /** El nombre del tipo tal como está cargado. Vacío o null: se toma como lo que es. */
  const leerDesignacion = (v: unknown): string | null => {
    if (v === null || v === undefined || v === '') return null
    const t = typeof v === 'string' ? buscarTipo(v) : no(422, 'cuerpo_invalido', 'La designación no es un texto.')
    if (!t) return no(400, 'tipo_desconocido', 'No existe ese tipo de habitación.')
    return t.id === 0 ? no(400, 'dato_invalido', '«Sin definir» no se puede designar.') : t.nombre
  }
  /** La misma cuenta que hace el formulario, para quien no manda el Pax. */
  const paxDe = (l: { habitacion: string; designacion: string | null }[]): number | null => {
    if (!l.some((x) => x.designacion)) return null
    const partes = l.map((x) => (x.designacion ? tipos.find((t) => t.nombre === x.designacion)?.personas : hab(x.habitacion).capacidad) ?? null)
    const total = partes.reduce<number>((s, n) => s + (n ?? 0), 0)
    return partes.includes(null) || total > 50 ? null : total
  }
  const hab = (n: string): Hab => habitaciones.find((h) => h.numero === n) ?? no(404, 'no_existe', `La habitación ${n} no existe.`)
  const res = (id: number): R => reservas.find((r) => r.id === id) ?? no(404, 'no_existe', 'Esa reserva no existe.')
  const deReserva = (id: number) => tramos.filter((t) => t.reserva_id === id && (t.activo || !['alojado', 'reservada', 'finalizada'].includes(res(id).estado))).sort((a, b) => a.entrada.localeCompare(b.entrada))
  const pagado = (id: number) => pagos.filter((p) => p.reserva_id === id && !p.anulado_el).reduce((s, p) => s + p.importe, 0)
  const totalDe = (r: R) => r.monto + r.adicional
  const anotar = (reserva_id: number, entidad: string, antes: object | null, despues: object | null) =>
    historial.push({ reserva_id, fecha: new Date(Date.UTC(2027, 0, 1, 15, 0, historial.length)).toISOString(), entidad, accion: antes ? 'UPDATE' : 'INSERT', antes: antes && { ...antes }, despues: despues && { ...despues } })

  function buscarChoque(h: string, e: string, s: string, excluir?: (t: T) => boolean): Choque | null {
    const t = tramos.find((x) => x.activo && x.habitacion === h && x.entrada < s && e < x.salida && !excluir?.(x))
    return t ? { habitacion: h, nombre: t.motivo ?? completo(res(t.reserva_id ?? 0)), entrada: t.entrada, salida: t.salida, reserva_id: t.reserva_id } : null
  }
  function exigirLibre(h: string, e: string, s: string, excluir?: (t: T) => boolean) {
    if (!hab(h).activa) no(409, 'fuera_de_servicio', `La ${h} está fuera de servicio.`)
    const choque = buscarChoque(h, e, s, excluir)
    if (choque) no(409, 'choque', `La ${h} ya está tomada en esas fechas.`, { choque })
  }
  const ocupante = (h: string) => tramos.find((t) => t.habitacion === h && t.ocupada_el && !t.liberada_el)
  function sucia(h: string): boolean {
    const libero = Math.max(0, ...tramos.filter((t) => t.habitacion === h).map((t) => t.liberada_el ?? 0))
    const limpia = Math.max(0, ...limpiezas.filter((l) => l.habitacion === h && l.tipo === 'a_fondo').map((l) => l.orden))
    return libero > limpia
  }
  const operacion = crearOperacion({
    hoy, momento, no, dia: (m) => fechasDe(m).fecha, habitacion: (n) => hab(n).numero,
    noches: () => habitaciones.flatMap((h) => tramos
      .filter((t) => t.activo && t.reserva_id !== null && t.habitacion === h.numero && (res(t.reserva_id).estado === 'reservada'
        ? t.entrada <= hoy() && hoy() < t.salida
        : res(t.reserva_id).estado === 'alojado' && !!t.ocupada_el && !t.liberada_el))
      .map((t) => ({ reserva_id: t.reserva_id ?? 0, habitacion: h.numero, entra_hoy: t.entrada === hoy(), salida: t.salida, estado: res(t.reserva_id ?? 0).estado }))),
    reserva: (id, numero) => {
      const r = res(id)
      const capacidad = r.designacion ? tipos.find((t) => t.nombre === r.designacion)?.personas : hab(numero).capacidad
      return { ...r, nombre: completo(r), capacidad: capacidad ?? null }
    },
    ocupante: (h) => {
      const id = ocupante(h)?.reserva_id
      return id ? { id, nombre: completo(res(id)) } : null
    },
  })
  const bloqueada = (h: string) => tramos.find((t) => t.activo && t.motivo && t.habitacion === h && t.entrada <= hoy() && hoy() < t.salida)

  function noLista(h: string): string | null {
    const o = ocupante(h)
    if (!hab(h).activa) return `La ${h} está fuera de servicio.`
    if (bloqueada(h)) return `La ${h} está bloqueada.`
    if (o) return `Falta que salga ${completo(res(o.reserva_id ?? 0))}.`
    return sucia(h) ? 'Falta marcarla como limpia en Limpieza.' : null
  }
  function motivoNoCheckin(r: R): string | null {
    const [t] = deReserva(r.id)
    if (r.estado !== 'reservada' || !t) return 'La reserva no está pendiente de ingreso.'
    if (hoy() < t.entrada) return 'Todavía no es la fecha de entrada.'
    return noLista((tramoDeHoy(r.id) ?? t).habitacion)
  }
  /** En el que se entra hoy. Desde el día de salida, sin fecha límite, el último. */
  const tramoDeHoy = (id: number) => deReserva(id).find((t) => t.entrada <= hoy() && hoy() < t.salida) ?? (hoy() < (deReserva(id)[0]?.entrada ?? '') ? deReserva(id)[0] : deReserva(id).at(-1))
  function aReserva(r: R): Reserva {
    const ts = deReserva(r.id)
    const primero = ts[0] ?? no(500, 'interno', 'Reserva sin tramos')
    const ultimo = ts.at(-1) ?? primero
    const actual = ts.find((t) => t.ocupada_el && !t.liberada_el) ?? (r.estado === 'finalizada' && !ts[0]?.ocupada_el ? ts.find((t) => t.ocupada_el) : undefined) ?? (r.estado === 'reservada' ? tramoDeHoy(r.id) : undefined) ?? ts.find((t) => t.entrada <= hoy() && hoy() < t.salida) ?? primero
    const suma = pagado(r.id)
    return {
      ...r, pax_calculado: calculados.has(r.comprobante), habitacion: actual.habitacion, entrada: primero.entrada, salida: ultimo.salida, noches: diasEntre(primero.entrada, ultimo.salida),
      sena: pagos.filter((p) => p.reserva_id === r.id && p.es_sena && !p.anulado_el).reduce((s, p) => s + p.importe, 0), pagado: suma, saldo: totalDe(r) - suma,
      recargos: pagos.filter((p) => p.reserva_id === r.id && !p.anulado_el).reduce((s, p) => s + p.recargo, 0),
      atrasada: (r.estado === 'alojado' && ultimo.salida < hoy()) || (r.estado === 'reservada' && primero.entrada < hoy()),
      ingreso_el: ts.find((t) => t.ingreso)?.ingreso ?? null, salio_el: r.estado === 'finalizada' ? ts.findLast((t) => t.salio)?.salio ?? null : null,
    }
  }
  function detalle(r: R): ReservaDetalle {
    const ts = deReserva(r.id)
    const motivo = motivoNoCheckin(r)
    const adentro = ts.find((t) => t.ocupada_el && !t.liberada_el)
    const futuro = ts.find((t) => !t.ocupada_el && (!adentro || t.entrada >= adentro.salida) && ts.some((x) => x.salida === t.entrada && x.habitacion !== t.habitacion))
    return {
      ...aReserva(r),
      tramos: ts.map((t) => ({ id: t.id, habitacion: t.habitacion, entrada: t.entrada, salida: t.salida, ocupada: t.ocupada_el !== null, liberada: t.liberada_el !== null })),
      pagos: pagos.filter((p) => p.reserva_id === r.id).map(({ anulado_el, reserva_id: _, ...p }): Pago => ({ ...p, anulado: anulado_el !== null })),
      puede_checkin: motivo === null,
      reclamos: r.estado === 'reservada' || r.estado === 'alojado' ? operacion.deHabitacion(aReserva(r).habitacion) : [],
      motivo_no_checkin: r.estado === 'reservada' ? motivo : null,
      grupo_reservas: r.grupo === null ? [] : reservas.filter((x) => x.grupo === r.grupo).map(aReserva).map(({ id, habitacion, entrada, salida, estado, designacion = null, monto, adicional = 0, sena, pagado, saldo }) => ({ id, habitacion, entrada, salida, estado, designacion, monto, adicional, sena, pagado, saldo })),
      choques_horario: choques().filter((c) => c.sale.reserva_id === r.id || c.entra.reserva_id === r.id),
      mudanza_pendiente: futuro && (r.estado === 'alojado' || r.estado === 'reservada') ? { habitacion: futuro.habitacion, desde: futuro.entrada } : null,
    }
  }

  /* ---------- Horarios ---------- */
  /** Los tramos con huésped que siguen en pie, y si son el primero o el último de su reserva. */
  const puntas = () => tramos.filter((t) => t.activo && t.reserva_id !== null).map((t) => {
    const r = res(t.reserva_id ?? 0)
    const suyos = deReserva(r.id)
    return { t, r, h: horarioDe(r), primero: suyos[0] === t, ultimo: suyos.at(-1) === t }
  })
  function choques(): (ChoqueHorario & { sale: { reserva_id: number }; entra: { reserva_id: number } })[] {
    const todas = puntas()
    const salen = todas.filter((x) => x.ultimo && !x.t.liberada_el && (x.r.estado === 'reservada' || x.r.estado === 'alojado'))
    const entran = todas.filter((x) => x.primero && x.r.estado === 'reservada')
    return salen.flatMap((a) => entran
      .filter((b) => b.r !== a.r && b.t.habitacion === a.t.habitacion && b.t.entrada === a.t.salida && a.h.salida > b.h.entrada)
      .map((b) => ({
        habitacion: a.t.habitacion, fecha: a.t.salida,
        sale: { reserva_id: a.r.id, nombre: completo(a.r), hora: a.h.salida }, entra: { reserva_id: b.r.id, nombre: completo(b.r), hora: b.h.entrada },
      })))
  }
  const ordenHab = (h: string) => hab(h).orden
  /** Las que esperan entrar antes de hora: hoy, o mañana bien temprano, que se prepara desde hoy. */
  const tempranas = () => puntas().filter(({ t, r, h, primero }) => primero && r.estado === 'reservada' && h.temprana
    && (t.entrada === hoy() || (t.entrada === sumarDias(hoy(), 1) && h.entrada < '10:00')))
  function horariosEspeciales(): HorarioEspecial[] {
    const pisados = choques().filter((c) => c.fecha >= hoy())
    const enChoque = (id: number, h: string, f: string) => pisados.some((c) => c.habitacion === h && c.fecha === f && (c.sale.reserva_id === id || c.entra.reserva_id === id))
    const salen = puntas().filter(({ t, r, h, ultimo }) => ultimo && r.estado === 'alojado' && !t.liberada_el && h.tardia && t.salida === hoy())
    const ordenar = (l: HorarioEspecial[]) => l.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora) || ordenHab(a.habitacion) - ordenHab(b.habitacion))
    return [
      ...ordenar(pisados.map((c) => ({ tipo: 'choque', habitacion: c.habitacion, fecha: c.fecha, ...c.sale, otra: c.entra }))),
      ...ordenar(tempranas().filter(({ t, r }) => !enChoque(r.id, t.habitacion, t.entrada)).map(({ t, r, h }) => ({ tipo: 'entrada_temprana', habitacion: t.habitacion, fecha: t.entrada, reserva_id: r.id, nombre: completo(r), hora: h.entrada, otra: null }))),
      ...ordenar(salen.filter(({ t, r }) => !enChoque(r.id, t.habitacion, t.salida)).map(({ t, r, h }) => ({ tipo: 'salida_tardia', habitacion: t.habitacion, fecha: t.salida, reserva_id: r.id, nombre: completo(r), hora: h.salida, otra: null }))),
    ]
  }
  /** Con `avisar_choque`, si el cambio produce un choque que no estaba igual, se deshace entero y se contesta cuáles. */
  function conAviso<V>(c: Cuerpo, hacer: () => V): V {
    if (c.avisar_choque !== undefined && c.avisar_choque !== null && typeof c.avisar_choque !== 'boolean') no(422, 'cuerpo_invalido', 'El campo avisar_choque no es sí o no.')
    if (c.avisar_choque !== true) return hacer()
    const firma = (x: ChoqueHorario) => [x.habitacion, x.fecha, x.sale.reserva_id, x.sale.hora, x.entra.reserva_id, x.entra.hora].join()
    const habia = new Set(choques().map(firma))
    const ids = new Set(reservas.map((r) => r.id))
    const foto = structuredClone({ tramos, reservas, pagos, historial, calculados: [...calculados] })
    const v = hacer()
    const nuevos = choques().filter((x) => !habia.has(firma(x)))
    if (!nuevos.length) return v
    const parte = (p: ChoqueHorario['sale']) => ({ ...p, reserva_id: p.reserva_id !== null && ids.has(p.reserva_id) ? p.reserva_id : null })
    tramos = foto.tramos
    for (const [a, b] of [[reservas, foto.reservas], [pagos, foto.pagos], [historial, foto.historial]] as unknown[][][]) a?.splice(0, a.length, ...(b ?? []))
    calculados.clear()
    for (const n of foto.calculados) calculados.add(n)
    return no(409, 'horario_pisado', 'El horario se pisa con otra reserva.', { horarios: nuevos.map((x) => ({ ...x, sale: parte(x.sale), entra: parte(x.entra) })) })
  }
  function cambiarHorarios(r: R, c: Cuerpo) {
    const { hora_entrada, hora_salida } = deComprobante({ hora_entrada: c.hora_entrada, hora_salida: c.hora_salida })
    const adicional = entero(c, 'adicional')
    if (hora_entrada === undefined && hora_salida === undefined && adicional === undefined) no(400, 'dato_invalido', 'No hay nada para cambiar.')
    if (adicional !== undefined && (adicional < 0 || adicional > 1_000_000_000_000)) no(400, 'dato_invalido', 'El importe adicional no es válido.')
    if (r.estado !== 'reservada' && r.estado !== 'alojado') no(409, 'estado_no_permite', 'En este estado no se pueden cambiar los horarios.')
    if (adicional !== undefined && r.monto + adicional < pagado(r.id)) no(409, 'supera_saldo', 'El monto no puede ser menor que lo ya pagado.')
    const antes = { ...r }
    Object.assign(r, { hora_entrada: hora_entrada ?? r.hora_entrada, hora_salida: hora_salida ?? r.hora_salida, adicional: adicional ?? r.adicional })
    if (JSON.stringify(antes) !== JSON.stringify(r)) anotar(r.id, 'reserva', antes, r)
  }

  const texto = (c: Cuerpo, k: string): string | undefined => {
    const v = c[k]
    if (v === undefined || v === null) return undefined
    return typeof v === 'string' ? v.trim() : no(422, 'cuerpo_invalido', `El campo ${k} no es un texto.`)
  }
  const entero = (c: Cuerpo, k: string): number | undefined => {
    const v = c[k]
    if (v === undefined || v === null) return undefined
    return typeof v === 'number' && Number.isInteger(v) ? v : no(422, 'cuerpo_invalido', `El campo ${k} no es un número entero.`)
  }
  const servicios = (c: Cuerpo): { desayuno?: boolean; estacionamiento?: Estacionamiento } => {
    const [d, e] = [c.desayuno ?? undefined, texto(c, 'estacionamiento')]
    if (d !== undefined && typeof d !== 'boolean') no(422, 'cuerpo_invalido', 'El campo desayuno no es sí o no.')
    if (e !== undefined && !['no', 'si', 'auto', 'moto', 'camioneta'].includes(e)) no(422, 'cuerpo_invalido', 'El campo estacionamiento no es válido.')
    return { ...(d !== undefined && { desayuno: d as boolean }), ...(e !== undefined && { estacionamiento: e as Estacionamiento }) }
  }
  /** Los datos del comprobante que hayan venido. */
  const deComprobante = (c: Cuerpo) => {
    const [apellido, patente, nacimiento] = [texto(c, 'apellido'), texto(c, 'patente'), texto(c, 'fecha_nacimiento')]
    if ((apellido?.length ?? 0) > 200 || (patente?.length ?? 0) > 20) no(400, 'dato_invalido', 'El apellido o la patente es demasiado largo.')
    if (nacimiento !== undefined && (!esFecha(nacimiento) || nacimiento < '1900-01-01' || nacimiento > calendario())) no(400, 'dato_invalido', 'La fecha de nacimiento no es válida.')
    const cantidad = (k: string) => {
      const n = entero(c, k)
      return n === undefined || (n >= 1 && n <= 50) ? n : no(400, 'dato_invalido', `El campo ${k} va de 1 a 50.`)
    }
    const hora = (k: string) => {
      const h = texto(c, k)
      return h === undefined || /^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? h : no(400, 'dato_invalido', `El campo ${k} no es una hora.`)
    }
    const d = { apellido, patente: patente?.toUpperCase(), fecha_nacimiento: nacimiento, pax: cantidad('pax'), desayuno_personas: cantidad('desayuno_personas'), hora_entrada: hora('hora_entrada'), hora_salida: hora('hora_salida') }
    return Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) as { [K in keyof typeof d]?: NonNullable<(typeof d)[K]> }
  }
  const fecha = (c: Cuerpo, k: string): string => {
    const v = texto(c, k) ?? ''
    return esFecha(v) ? v : no(400, 'fecha_invalida', `Falta la fecha «${k}» o no es válida.`)
  }
  function rango(e: string, s: string) {
    if (s <= e) no(400, 'fechas_invalidas', 'La salida tiene que ser posterior a la entrada.')
  }

  /** Un porcentaje de recargo: ausente o null, `undefined`. */
  const leerPct = (c: Cuerpo, k: string): number | undefined => {
    const n = entero(c, k)
    return n === undefined || (n >= 0 && n <= 100) ? n : no(400, 'dato_invalido', 'El recargo va de 0 a 100.')
  }
  /** La seña nunca lleva recargo: sólo los pagos pasan `pct`. */
  function agregarPago(r: R, importe: number, medio: Medio, es_sena: boolean, dia = calendario(), pct = 0) {
    if (dia > calendario()) no(400, 'fechas_invalidas', 'La fecha del pago no puede ser futura.')
    if (importe <= 0) no(400, 'importe_invalido', 'El importe tiene que ser mayor que cero.')
    if (pagado(r.id) + importe > totalDe(r)) no(409, 'supera_saldo', es_sena ? 'La seña no puede superar el monto.' : 'El pago no puede superar el saldo.')
    const recargo_pct = medio === 'efectivo' ? 0 : pct
    const p: P = { id: serie++, reserva_id: r.id, importe, fecha: dia, medio, es_sena, anulado_el: null, recargo_pct, recargo: recargoDe(importe, recargo_pct) }
    pagos.push(p)
    anotar(r.id, 'pago', null, p)
  }
  /** La seña es el pago `es_sena` vigente: se corrige en la misma fila, en 0 se anula y sin seña se crea. */
  function editarSena(id: number, c: Cuerpo) {
    const r = reservas.find((x) => x.id === id) ?? no(404, 'no_existe', 'No existe esa reserva')
    const enPesos = (n: number) => `$ ${miles(n)}`
    const entre = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1_000_000_000_000
    if (c.anterior === undefined || c.anterior === null) no(400, 'dato_invalido', 'Falta el dato «anterior»')
    if (!entre(c.anterior)) no(400, 'dato_invalido', 'El dato «anterior» no es un número válido')
    const medio = (c.medio || undefined) as Medio | undefined
    if (medio && !['efectivo', 'transferencia', 'tarjeta', 'mercado_pago', 'otro'].includes(medio)) no(400, 'dato_invalido', 'El dato «medio» no es una opción válida')
    const dia = (c.fecha || undefined) as string | undefined
    if (dia && !esFecha(dia)) no(400, 'dato_invalido', 'La fecha «fecha» no es válida')
    const importe = entre(c.importe) ? c.importe : no(400, 'dato_invalido', 'Ingresá un monto válido')
    if (importe > 0 && !medio) no(400, 'dato_invalido', 'Elegí el medio de pago')
    if (dia && dia > calendario()) no(400, 'fechas_invalidas', 'La fecha del pago no puede ser futura')
    const s = pagos.find((p) => p.reserva_id === id && p.es_sena && !p.anulado_el)
    const actual = s?.importe ?? 0
    // Ya está como se pide: un reintento contesta bien y no duplica.
    if (importe === actual && (importe === 0 || (s?.medio === medio && s?.fecha === (dia ?? s?.fecha)))) return r
    if (c.anterior !== actual) no(409, 'sena_cambiada', `La seña cambió mientras la editabas: ahora es de ${enPesos(actual)}. Revisala y volvé a guardar.`)
    const maximo = totalDe(r) - (pagado(id) - actual)
    if (importe > maximo) no(409, 'supera_saldo', `La seña supera lo que falta pagar. Máximo: ${enPesos(maximo)}`)
    if (!s) agregarPago(r, importe, medio as Medio, true, dia)
    else {
      const antes = { ...s }
      if (importe === 0) s.anulado_el = `${calendario()}T12:00:00Z`
      else Object.assign(s, { importe, medio, fecha: dia ?? s.fecha })
      anotar(id, 'pago', antes, s)
    }
    return r
  }
  /** Una por habitación, todas o ninguna. El total se reparte parejo y lo que sobra, de a un peso, va a las primeras. */
  function altaGrupo(c: Cuerpo): R {
    if (c.habitaciones == null) return alta(c)
    const hs = c.habitaciones as string[]
    if (c.habitacion != null || !Array.isArray(hs) || hs.length < 2 || hs.length > 10 || new Set(hs).size !== hs.length) return no(400, 'dato_invalido', 'Elegí entre 2 y 10 habitaciones distintas.')
    const [monto, sena] = [entero(c, 'monto') ?? 0, entero(c, 'sena') ?? 0]
    if (sena > monto) no(400, 'supera_saldo', 'La seña no puede superar el monto.')
    for (const h of hs) exigirLibre(h, fecha(c, 'entrada'), fecha(c, 'salida'))
    const parte = (total: number, i: number) => Math.floor(total / hs.length) + (i < total % hs.length ? 1 : 0)
    const grupo = serie++
    const numero = proximoComprobante()
    if (c.designacion != null) no(400, 'dato_invalido', 'Con varias habitaciones va `designaciones`.')
    const ds = (c.designaciones ?? hs.map(() => null)) as unknown[]
    if (!Array.isArray(ds) || ds.length !== hs.length) return no(400, 'dato_invalido', 'Va una designación por habitación.')
    const designaciones = ds.map(leerDesignacion)
    const pax = 'pax' in c ? c.pax : paxDe(hs.map((habitacion, i) => ({ habitacion, designacion: designaciones[i] ?? null })))
    if (pax !== null && pax === paxDe(hs.map((habitacion, i) => ({ habitacion, designacion: designaciones[i] ?? null })))) calculados.add(numero)
    const l = hs.map((habitacion, i) => alta({ ...c, pax, designacion: designaciones[i], habitacion, monto: parte(monto, i), sena: parte(sena, i) }, undefined, { grupo, comprobante: numero }))
    return l[0] ?? no(500, 'interno', 'Grupo vacío')
  }
  /** Comprobantes cuyo Pax puso la designación y nadie corrigió. */
  const calculados = new Set<number>()
  const proximoComprobante = () => Math.max(0, ...reservas.map((r) => r.comprobante)) + 1
  function alta(c: Cuerpo, forzarEstado?: Estado, grupo?: Pick<R, 'grupo' | 'comprobante'>): R {
    const habitacion = texto(c, 'habitacion') ?? ''
    const nombre = texto(c, 'nombre') ?? ''
    const entrada = fecha(c, 'entrada')
    const salida = fecha(c, 'salida')
    const monto = entero(c, 'monto') ?? 0
    const sena = entero(c, 'sena') ?? 0
    if (!nombre) no(400, 'falta_nombre', 'Falta el nombre.')
    if (monto < 0) no(400, 'monto_invalido', 'El monto no puede ser negativo.')
    rango(entrada, salida)
    exigirLibre(habitacion, entrada, salida)
    if (sena > monto) no(400, 'supera_saldo', 'La seña no puede superar el monto.')
    const designacion = leerDesignacion(c.designacion)
    const r: R = {
      id: serie++, nombre, telefono: texto(c, 'telefono') ?? '', documento: texto(c, 'documento') ?? '', monto, estado: forzarEstado ?? 'reservada',
      origen: (texto(c, 'origen') as Origen | undefined) ?? null, codigo_externo: texto(c, 'codigo_externo') ?? '', notas: texto(c, 'notas') ?? '',
      desayuno: null, estacionamiento: null, ...servicios(c),
      ...(grupo ?? { grupo: null, comprobante: proximoComprobante() }), apellido: '', fecha_nacimiento: null, patente: '', designacion, pax: 'pax' in c ? null : paxDe([{ habitacion, designacion }]), hora_entrada: '14:00', hora_salida: '10:00', adicional: 0, desayuno_personas: null, ...deComprobante(c),
    }
    if (r.desayuno === false) r.desayuno_personas = null
    if (r.pax !== null && r.pax === paxDe([{ habitacion, designacion }])) calculados.add(r.comprobante)
    reservas.push(r)
    anotar(r.id, 'reserva', null, r)
    const t: T = { id: serie++, reserva_id: r.id, habitacion, entrada, salida, motivo: null, activo: true, ocupada_el: null, liberada_el: null, libero_dia: null }
    tramos.push(t)
    anotar(r.id, 'tramo', null, t)
    if (sena > 0) agregarPago(r, sena, (texto(c, 'medio_sena') as Medio | undefined) ?? 'otro', true)
    return r
  }
  function editar(r: R, c: Cuerpo) {
    if (r.estado === 'cancelada' || r.estado === 'no_show') no(409, 'estado_no_permite', 'Una reserva cancelada no se puede editar.')
    const ts = deReserva(r.id)
    const [primero, ultimo] = [ts[0], ts.at(-1)]
    if (!primero || !ultimo) return
    const e = c.entrada != null ? fecha(c, 'entrada') : primero.entrada
    const s = c.salida != null ? fecha(c, 'salida') : ultimo.salida
    const h = texto(c, 'habitacion') ?? primero.habitacion
    const monto = entero(c, 'monto') ?? r.monto
    if (ts.length > 1 && c.habitacion != null) no(409, 'usa_cambio', 'La estadía tiene varias habitaciones: usá el cambio de habitación.')
    if (r.estado === 'alojado' && (c.entrada != null || c.habitacion != null)) no(409, 'estado_no_permite', 'Con el huésped alojado no se puede cambiar la entrada ni la habitación.')
    const cambiaOrigen = (c.origen != null && c.origen !== r.origen) || (c.codigo_externo != null && c.codigo_externo !== r.codigo_externo)
    if (r.estado !== 'reservada' && cambiaOrigen) no(409, 'estado_no_permite', 'En este estado no se puede cambiar por dónde llegó ni el código externo.')
    if (r.estado === 'alojado' && c.salida != null && s < calendario()) no(409, 'estado_no_permite', 'La salida no puede quedar en el pasado.')
    if (r.estado === 'finalizada' && (c.entrada != null || c.salida != null || c.habitacion != null || c.monto != null)) no(409, 'estado_no_permite', 'La estadía ya terminó.')
    if (monto + r.adicional < pagado(r.id)) no(409, 'supera_saldo', 'El monto no puede ser menor que lo ya pagado.')
    rango(ts.length > 1 ? e : e, s)
    if (e !== primero.entrada || s !== ultimo.salida || h !== primero.habitacion) {
      if (ts.length === 1) exigirLibre(h, e, s, (t) => t.reserva_id === r.id)
      const antes = { ...ultimo }
      primero.entrada = e
      ultimo.salida = s
      primero.habitacion = h
      anotar(r.id, 'tramo', antes, ultimo)
    }
    const antes = { ...r }
    const designacion = 'designacion' in c ? leerDesignacion(c.designacion) : r.designacion
    const redesigna = designacion !== r.designacion
    const grupo = r.grupo === null ? [r] : reservas.filter((x) => x.grupo === r.grupo)
    const cuenta = () => paxDe(grupo.filter((x) => x.estado !== 'cancelada' && x.estado !== 'no_show').map((x) => ({ habitacion: aReserva(x).habitacion, designacion: x.designacion })))
    Object.assign(r, {
      nombre: texto(c, 'nombre') ?? r.nombre, telefono: texto(c, 'telefono') ?? r.telefono, documento: texto(c, 'documento') ?? r.documento, monto,
      origen: texto(c, 'origen') ?? r.origen, codigo_externo: texto(c, 'codigo_externo') ?? r.codigo_externo, notas: texto(c, 'notas') ?? r.notas, ...servicios(c), ...deComprobante(c), designacion,
      ...(c.pax === null && { pax: null }),
    })
    if (redesigna || r.pax !== antes.pax) {
      const nuevo = cuenta()
      if (!('pax' in c) && (calculados.has(r.comprobante) || r.pax === null || (designacion !== null && nuevo !== null))) r.pax = nuevo
      if (r.pax !== null && r.pax === nuevo) calculados.add(r.comprobante)
      else if ('pax' in c || r.pax === null) calculados.delete(r.comprobante)
    }
    // El Pax es uno por comprobante: queda igual en todo el grupo.
    for (const x of redesigna || r.pax !== antes.pax ? grupo : []) {
      if (x === r || x.pax === r.pax) continue
      const previo = { ...x }
      x.pax = r.pax
      anotar(x.id, 'reserva', previo, x)
    }
    if (r.desayuno === false) r.desayuno_personas = null
    if (JSON.stringify(antes) !== JSON.stringify(r)) anotar(r.id, 'reserva', antes, r)
  }
  function pasar(r: R, estado: Estado) {
    const antes = { ...r }
    r.estado = estado
    anotar(r.id, 'reserva', antes, r)
  }
  function ocupar(t: T) {
    t.ocupada_el = orden++
    t.ocupada_dia = hoy()
    t.ingreso = momento().toISOString()
  }
  function liberar(t: T) {
    t.liberada_el = orden++
    t.libero_dia = hoy()
    t.salio = momento().toISOString()
  }
  const ACCIONES: Record<string, (r: R) => void> = {
    checkin(r) {
      const motivo = motivoNoCheckin(r)
      if (motivo) no(409, 'no_checkin', motivo)
      const t = tramoDeHoy(r.id)
      if (t) ocupar(t)
      pasar(r, 'alojado')
    },
    'deshacer-checkin'(r) {
      if (r.estado !== 'alojado') no(409, 'estado_no_permite', 'No se puede deshacer el ingreso: el huésped no está alojado.')
      // La habitación que dejó quedó para limpiar: eso no se desanda.
      if (tramos.some((t) => t.reserva_id === r.id && t.liberada_el)) no(409, 'ya_se_mudo', 'No se puede deshacer el ingreso: el huésped ya cambió de habitación')
      const t = deReserva(r.id).find((x) => x.ocupada_el && !x.liberada_el)
      if (t) {
        const antes = { ...t }
        t.ocupada_el = null
        delete t.ocupada_dia
        delete t.ingreso
        anotar(r.id, 'tramo', antes, t)
      }
      pasar(r, 'reservada')
    },
    checkout(r) {
      if (r.estado !== 'alojado') no(409, 'estado_no_permite', 'El huésped no está alojado.')
      for (const t of deReserva(r.id)) {
        if (t.ocupada_el && !t.liberada_el) {
          const fecha = calendario()
          if (fecha < t.salida) t.salida = fecha > t.entrada ? fecha : sumarDias(t.entrada, 1)
          liberar(t)
        } else if (!t.ocupada_el && t.entrada >= calendario()) t.activo = false
      }
      pasar(r, 'finalizada')
    },
    cancelar(r) {
      if (r.estado !== 'reservada') no(409, 'estado_no_permite', 'Sólo se puede cancelar una reserva que todavía no ingresó.')
      deReserva(r.id).forEach((t) => (t.activo = false))
      pasar(r, 'cancelada')
    },
    noshow(r) {
      if (r.estado !== 'reservada' || (deReserva(r.id)[0]?.entrada ?? '9') > hoy()) no(409, 'estado_no_permite', 'Todavía no se puede marcar que no se presentó.')
      deReserva(r.id).forEach((t) => (t.activo = false))
      pasar(r, 'no_show')
    },
    mudar(r) {
      const ts = deReserva(r.id)
      const actual = ts.find((t) => t.ocupada_el && !t.liberada_el)
      const nuevo = ts.find((t) => !t.ocupada_el && t.entrada <= hoy() && actual && t.entrada >= actual.salida)
      if (r.estado !== 'alojado' || !actual || !nuevo) return no(409, 'estado_no_permite', 'No hay ninguna mudanza para hoy.')
      const motivo = noLista(nuevo.habitacion)
      if (motivo) no(409, 'no_lista', motivo)
      liberar(actual)
      ocupar(nuevo)
      anotar(r.id, 'tramo', { ...nuevo, ocupada_el: null }, nuevo)
    },
  }
  function cambiarHabitacion(r: R, c: Cuerpo) {
    const nueva = texto(c, 'habitacion') ?? ''
    const desde = fecha(c, 'desde')
    if (r.estado !== 'reservada' && r.estado !== 'alojado') no(409, 'estado_no_permite', 'La reserva no permite cambiar de habitación.')
    if (r.estado === 'alojado' && desde < hoy()) no(409, 'estado_no_permite', 'El cambio no puede ser en el pasado.')
    const t = deReserva(r.id).find((x) => x.entrada <= desde && desde < x.salida)
    if (!t) return no(400, 'fecha_invalida', 'Ese día no está dentro de la estadía.')
    if (t.habitacion === nueva) no(409, 'misma_habitacion', 'Ya está en esa habitación.')
    exigirLibre(nueva, desde, t.salida, (x) => x.reserva_id === r.id)
    const ahora_ = r.estado === 'alojado' && !!t.ocupada_el && desde === hoy()
    if (ahora_) {
      const motivo = noLista(nueva)
      if (motivo) no(409, 'no_lista', motivo)
    }
    const antes = { ...t }
    if (desde === t.entrada) {
      if (ahora_) tramos.push({ ...t, id: serie++, activo: false, liberada_el: orden++, libero_dia: hoy(), salio: momento().toISOString() })
      t.habitacion = nueva
      anotar(r.id, 'tramo', antes, t)
      return
    }
    const n: T = { ...t, id: serie++, habitacion: nueva, entrada: desde, ocupada_el: null }
    if (ahora_) ocupar(n)
    t.salida = desde
    if (ahora_) liberar(t)
    tramos.push(n)
    anotar(r.id, 'tramo', antes, t)
    anotar(r.id, 'tramo', null, n)
  }

  const limpiezaDeHoy = (h: string) => limpiezas.filter((l) => l.habitacion === h && l.dia === hoy()).at(-1)
  /** La hora a la que sale quien se va hoy, si es tarde y sigue adentro. */
  function tarde(o: T | undefined): string | null {
    if (!o || o.salida !== hoy() || o.reserva_id === null || deReserva(o.reserva_id).at(-1) !== o) return null
    const { salida, tardia } = horarioDe(res(o.reserva_id))
    return tardia ? salida : null
  }
  function tareas(): Tarea[] {
    const lista: (Tarea & { orden: number })[] = []
    const apuradas = tempranas().sort((a, b) => a.t.entrada.localeCompare(b.t.entrada))
    for (const h of habitaciones) {
      const o = ocupante(h.numero)
      const libero = tramos.filter((t) => t.habitacion === h.numero && t.libero_dia === hoy()).at(-1)
      const nombre = (t: T | undefined) => (t?.reserva_id ? completo(res(t.reserva_id)) : null)
      const entra = tramos.find((t) => t.activo && t.reserva_id && t.habitacion === h.numero && t.entrada <= hoy() && hoy() < t.salida && res(t.reserva_id).estado === 'reservada')
      const hecha = limpiezaDeHoy(h.numero)
      const antes = apuradas.find((x) => x.t.habitacion === h.numero)
      const base = { habitacion: h.numero, tipo_habitacion: h.tipo, entra: nombre(entra), urgente: !!entra, orden: h.orden, sigue: null, desde: tarde(o), antes_de: antes ? { fecha: antes.t.entrada, hora: antes.h.entrada, nombre: completo(antes.r) } : null }
      if (o && o.salida <= hoy()) lista.push({ ...base, tipo: 'a_fondo', estado: 'espera', sale: nombre(o) })
      else if (sucia(h.numero)) lista.push({ ...base, tipo: 'a_fondo', estado: 'limpiar', sale: nombre(libero) })
      else if (hecha?.tipo === 'a_fondo') lista.push({ ...base, tipo: 'a_fondo', estado: 'lista', sale: nombre(libero), entra: base.entra ?? nombre(o) })
      // El que entró hoy encontró la habitación lista: el repaso es desde el día siguiente.
      else if (o && (o.ocupada_dia ?? o.entrada) < hoy()) lista.push({ ...base, tipo: 'repaso', estado: hecha ? 'lista' : 'limpiar', urgente: false, sale: null, sigue: nombre(o), entra: null })
    }
    /** Las listas van como siempre: el apuro es de lo que falta. */
    const apuro = (t: Tarea) => (t.estado !== 'lista' && t.antes_de ? `0${t.antes_de.fecha}${t.antes_de.hora}` : t.urgente ? '1' : t.estado !== 'lista' && t.desde ? '3' : '2')
    return lista.sort((a, b) => apuro(a).localeCompare(apuro(b)) || a.orden - b.orden).map(({ orden: _, ...t }) => ({
      ...t, ...(t.estado === 'lista' ? operacion.quienLimpio(limpiezaDeHoy(t.habitacion)?.registro ?? 0) : { quien: null, hecha_el: null }),
    }))
  }
  function estadoHab(h: Hab): Habitacion {
    const o = ocupante(h.numero)
    const b = bloqueada(h.numero)
    const t = tareas().find((x) => x.habitacion === h.numero)
    const entra = tramos.some((x) => x.activo && x.reserva_id && x.habitacion === h.numero && x.entrada === hoy() && res(x.reserva_id).estado === 'reservada')
    const estado: EstadoHab = !h.activa ? 'fuera_de_servicio' : b ? 'bloqueada' : o && o.salida <= hoy() ? (t?.entra ? 'recambio' : 'sale_hoy') : sucia(h.numero) ? 'para_limpiar' : o ? 'ocupada' : entra ? 'entra_hoy' : 'libre'
    return { numero: h.numero, tipo: h.tipo, capacidad: h.capacidad, tarifa_base: h.tarifa_base, activa: h.activa, estado, detalle: b?.motivo ?? null, hora_salida: estado === 'sale_hoy' || estado === 'recambio' ? tarde(o) : null }
  }
  function tablero() {
    const activas = reservas.filter((r) => r.estado !== 'cancelada' && r.estado !== 'no_show').map(aReserva)
    const h = hoy()
    const dia = (iso: string | null | undefined, si: string) => (iso ? fechasDe(new Date(iso)).hoy : si)
    const llegadas = activas.filter((r) => (r.estado === 'reservada' ? r.entrada <= h : dia(r.ingreso_el, r.entrada) === h))
    const salidas = activas.filter((r) => (r.estado === 'alojado' && r.salida <= h) || (r.estado === 'finalizada' && dia(r.salio_el, r.salida) === h))
    const T = tareas()
    const noche = (d: string) => new Set(tramos.filter((t) => t.activo && t.reserva_id && t.entrada <= d && d < t.salida).map((t) => t.habitacion)).size
    const disponibles = habitaciones.filter((x) => x.activa).length
    return {
      medialunas: operacion.resumenMedialunas(), reclamos: operacion.pendientes(), horarios: horariosEspeciales(),
      fecha: h, hoy: h, llegadas, salidas,
      alojados: habitaciones.flatMap((x) => activas.filter((r) => r.id === ocupante(x.numero)?.reserva_id)),
      avance: {
        ocupadas: habitaciones.filter((x) => ocupante(x.numero)).length, llegadas_hechas: llegadas.filter((r) => r.estado !== 'reservada').length, llegadas: llegadas.length,
        salidas_hechas: salidas.filter((r) => r.estado === 'finalizada').length, salidas: salidas.length, limpieza_hecha: T.filter((t) => t.estado === 'lista').length, limpieza: T.length,
        libres_esta_noche: habitaciones.filter((x) => x.activa && !buscarChoque(x.numero, h, sumarDias(h, 1))).length, habitaciones: habitaciones.length,
      },
      recambios: T.filter((t) => t.urgente && t.estado !== 'lista').map((t) => ({ habitacion: t.habitacion, sale: t.sale ?? '', entra: t.entra ?? '', salio: t.estado !== 'espera' })),
      sin_sena: activas.filter((r) => r.estado === 'reservada' && r.saldo + r.pagado > 0 && r.pagado === 0 && r.entrada >= h && diasEntre(h, r.entrada) <= 4),
      mudanzas: reservas.filter((r) => r.estado === 'alojado').map(detalle).filter((r) => r.mudanza_pendiente && r.mudanza_pendiente.desde <= h)
        .map((r) => ({ reserva_id: r.id, nombre: completo(r), desde_habitacion: r.habitacion, a_habitacion: r.mudanza_pendiente?.habitacion ?? '' })),
      ocupacion: Array.from({ length: 24 }, (_, i) => ({ fecha: sumarDias(h, i - 7), ocupadas: noche(sumarDias(h, i - 7)), disponibles })),
    }
  }

  function comprobarClave(c: string, estado = 401, mensaje = 'Contraseña incorrecta') {
    const espera = Math.ceil((bloqueadoHasta - ahora()) / 1000)
    if (espera > 0) no(429, 'en_espera', 'Demasiados intentos. Esperá un momento.', { espera_segundos: espera })
    if (c === claveActual) {
      fallos = tandas = 0
      return
    }
    if (++fallos >= 5) {
      fallos = 0
      const s = Math.min(3600, 60 * 2 ** tandas++)
      bloqueadoHasta = ahora() + s * 1000
      no(estado, 'clave_incorrecta', mensaje, { espera_segundos: s })
    }
    no(estado, 'clave_incorrecta', mensaje)
  }

  function importar(c: Cuerpo) {
    const filas = Array.isArray(c.filas) ? (c.filas as FilaImportar[]) : no(422, 'cuerpo_invalido', 'Faltan las filas.')
    if (filas.length > 2000) no(400, 'demasiadas_filas', 'El máximo es 2000 filas.')
    const foto = structuredClone({ tramos, reservas, pagos, historial })
    let importadas = 0
    const rechazadas: { fila: number; motivo: string }[] = []
    for (const f of filas) {
      try {
        const ya = tramos.some((t) => t.activo && t.habitacion === f.habitacion && t.entrada === f.entrada && t.salida === f.salida && t.reserva_id && sinAcentos(completo(res(t.reserva_id))) === sinAcentos(completo(f)))
        if (ya) no(409, 'ya_cargada', 'Ya cargada')
        alta({ ...f }, f.salida < hoy() ? 'finalizada' : undefined)
        importadas++
      } catch (e) {
        if (!(e instanceof Rechazo)) throw e
        const choque = (e.extra as { choque?: Choque }).choque
        rechazadas.push({ fila: f.fila, motivo: choque ? `Choca con ${choque.nombre} (${choque.entrada} a ${choque.salida})` : e.message })
      }
    }
    if (c.simular) {
      tramos = foto.tramos
      for (const [a, b] of [[reservas, foto.reservas], [pagos, foto.pagos], [historial, foto.historial]] as unknown[][][]) a?.splice(0, a.length, ...(b ?? []))
    }
    return { importadas, rechazadas }
  }

  function rutear(metodo: string, camino: string, q: URLSearchParams, c: Cuerpo, token: string | null): Respuesta {
    const ok = (cuerpo: unknown, estado = 200): Respuesta => ({ estado, cuerpo })
    const nada: Respuesta = { estado: 204 }
    if (camino === '/salud') return ok({ ok: true })
    if (metodo === 'POST' && camino === '/api/sesion') {
      comprobarClave(typeof c.clave === 'string' ? c.clave : no(422, 'cuerpo_invalido', 'Falta la contraseña.'))
      const t = `prueba-${crypto.randomUUID()}`
      sesiones.add(t)
      return ok({ token: t, vence_el: `${sumarDias(calendario(), 30)}T12:00:00Z` })
    }
    if (!token || !sesiones.has(token)) no(401, 'sin_sesion', 'Hay que ingresar de nuevo.')
    const p = camino.split('/').slice(2).map(decodeURIComponent)
    const id = Number(p[1])
    const propia = operacion.atender(metodo, p, q, c)
    if (propia) return propia
    switch (`${metodo} ${p[0]}${p.length > 1 ? '/x' : ''}${p[2] ? `/${p[2]}` : ''}`) {
      case 'GET sesion': return ok({ ok: true, ...fechasDe(momento()) })
      case 'DELETE sesion': sesiones.delete(token ?? ''); return nada
      case 'PUT acceso/x': {
        const nueva = String(c.nueva)
        comprobarClave(String(c.actual), 400, 'La contraseña actual no es correcta')
        if (nueva.length < 12) no(400, 'clave_corta', 'La contraseña nueva tiene que tener al menos 12 caracteres.')
        claveActual = nueva
        sesiones.clear()
        sesiones.add(token ?? '')
        return nada
      }
      case 'GET tablero': return ok(tablero())
      case 'GET planilla': {
        const [mes, d, h] = ['mes', 'desde', 'hasta'].map((k) => q.get(k) || null) as [string | null, string | null, string | null]
        const mal = (m: string) => no(400, 'dato_invalido', m)
        if (mes !== null && (d !== null || h !== null)) mal('Pedí la planilla por mes o por desde y hasta, no las dos cosas.')
        if (mes !== null && !esMes(mes)) mal('El mes tiene que ser AAAA-MM.')
        if ((d === null) !== (h === null)) mal('Faltan las dos fechas: desde y hasta.')
        const [a, b] = mes !== null ? [`${mes}-01`, `${mes}-${diasDelMes(mes)}`] : [d ?? sumarDias(hoy(), -3), h ?? sumarDias(hoy(), 38)]
        if (![a, b].every((x) => esFecha(x) && x >= '2000-01-01' && x <= '2100-01-01')) mal('Revisá las fechas.')
        if (b < a) mal('Hasta no puede ser anterior a desde.')
        if (diasEntre(a, b) >= 120) mal('La planilla muestra hasta 120 días.')
        const horasDe = new Map(puntas().map((x) => [x.t.id, { entra: x.primero && x.h.temprana ? x.h.entrada : null, sale: x.ultimo && x.h.tardia ? x.h.salida : null }]))
        return ok({
          hoy: hoy(), desde: a, hasta: b, ...(mes !== null && { mes }), habitaciones: habitaciones.map(({ numero, tipo, activa }) => ({ numero, tipo, activa })),
          barras: tramos.filter((t) => t.activo && t.entrada <= b && t.salida >= a).map((t) => ({
            ...horasDe.get(t.id),
            tramo_id: t.id, reserva_id: t.reserva_id, habitacion: t.habitacion, entrada: t.entrada, salida: t.salida,
            nombre: t.motivo ?? completo(res(t.reserva_id ?? 0)), estado: t.reserva_id ? res(t.reserva_id).estado : 'bloqueo',
          })),
        })
      }
      case 'GET disponibilidad': {
        const e = q.get('entrada') ?? ''
        const s = q.get('salida') ?? ''
        if (!esFecha(e) || !esFecha(s)) no(400, 'fecha_invalida', 'Revisá las fechas.')
        rango(e, s)
        const x = Number(q.get('excluir')) || -1
        return ok({
          noches: diasEntre(e, s),
          habitaciones: habitaciones.map((h) => {
            const choque = h.activa ? buscarChoque(h.numero, e, s, (t) => t.reserva_id === x) : null
            return { numero: h.numero, tipo: h.tipo, capacidad: h.capacidad, tarifa_base: h.tarifa_base, libre: h.activa && !choque, motivo: !h.activa ? 'fuera_de_servicio' : choque ? (choque.reserva_id === null ? 'bloqueada' : 'ocupada') : null, choque }
          }),
        })
      }
      case 'GET reservas': {
        const est = q.get('estado') ?? 'activas'
        const b = sinAcentos(q.get('q') ?? '').trim()
        const origen = q.get('origen') || null
        if (origen !== null && !['telefono', 'whatsapp', 'mostrador', 'booking', 'plataforma', 'otro'].includes(origen)) no(400, 'dato_invalido', 'El dato «origen» no es una opción válida')
        // Nombre y apellido, juntos y en cualquier orden.
        const cumple = (r: Reserva) => [`${r.nombre} ${r.apellido}`, `${r.apellido} ${r.nombre}`, r.telefono, r.habitacion, r.codigo_externo].some((x) => sinAcentos(x).includes(b))
        return ok({
          reservas: reservas.filter((r) => est === 'todas' || (est === 'activas' ? r.estado === 'reservada' || r.estado === 'alojado' : r.estado === est)).filter((r) => origen === null || r.origen === origen).map(aReserva)
            .filter((r) => !b || cumple(r)).sort((x, y) => x.entrada.localeCompare(y.entrada) || x.id - y.id),
        })
      }
      case 'POST reservas': return ok(detalle(conAviso(c, () => altaGrupo(c))), 201)
      case 'GET reservas/x': return ok(detalle(res(id)))
      case 'PATCH reservas/x': conAviso(c, () => editar(res(id), c)); return ok(detalle(res(id)))
      case 'GET reservas/x/historial': res(id); return ok({ cambios: historial.filter((h) => h.reserva_id === id).map(({ reserva_id: _, ...h }) => h).reverse() })
      case 'POST reservas/x/cambio': cambiarHabitacion(res(id), c); return ok(detalle(res(id)))
      case 'POST reservas/x/pagos': {
        const r = res(id)
        const operacion = texto(c, 'operacion')
        const previo = operacion === undefined ? undefined : operaciones.get(operacion)
        const pedido = leerPct(c, 'recargo_pct')
        const pct = c.medio === 'efectivo' ? 0 : (pedido ?? 0)
        if (previo) {
          if (previo.reserva !== r.id || previo.importe !== entero(c, 'importe') || (pedido !== undefined && pct !== previo.pct)) no(409, 'operacion_repetida', 'Ese cobro ya se registró con otros datos.')
          return ok(detalle(r), 201)
        }
        if (r.estado === 'cancelada' || r.estado === 'no_show') no(409, 'estado_no_permite', 'La reserva está cancelada.')
        agregarPago(r, entero(c, 'importe') ?? 0, c.medio as Medio, false, texto(c, 'fecha'), pct)
        if (operacion !== undefined) operaciones.set(operacion, { reserva: r.id, importe: entero(c, 'importe') ?? 0, pct })
        return ok(detalle(r), 201)
      }
      case 'PUT reservas/x/horarios': conAviso(c, () => cambiarHorarios(res(id), c)); return ok(detalle(res(id)))
      case 'PUT reservas/x/sena': return ok(detalle(editarSena(id, c)))
      case 'GET ajustes': return ok({ recargo_pct: recargoPct })
      case 'PUT ajustes': {
        recargoPct = leerPct(c, 'recargo_pct') ?? no(400, 'dato_invalido', 'Falta el recargo.')
        return ok({ recargo_pct: recargoPct })
      }
      case 'GET firma': return ok({ imagen: FIRMA_INVENTADA })
      case 'POST pagos/x/anular': {
        const pago = pagos.find((x) => x.id === id) ?? no(404, 'no_existe', 'Ese pago no existe.')
        if (pago.anulado_el) no(409, 'ya_anulado', 'Ese pago ya estaba anulado.')
        const antes = { ...pago }
        pago.anulado_el = `${calendario()}T12:00:00Z`
        anotar(pago.reserva_id, 'pago', antes, pago)
        return ok(detalle(res(pago.reserva_id)))
      }
      case 'GET cobros': {
        const L = reservas.filter((r) => r.estado !== 'cancelada' && r.estado !== 'no_show').map(aReserva)
        const con = L.filter((r) => r.saldo > 0).sort((a, b) => a.entrada.localeCompare(b.entrada))
        const delMes = pagos.filter((x) => !x.anulado_el && mesDe(x.fecha) === mesDe(calendario()))
        return ok({
          cobrado_mes: delMes.reduce((s, x) => s + x.importe, 0), recargos_mes: delMes.reduce((s, x) => s + x.recargo, 0),
          saldo_total: con.reduce((s, r) => s + r.saldo, 0), con_saldo: con.length, sin_sena: L.filter((r) => r.estado === 'reservada' && r.sena === 0).length, reservas: con,
        })
      }
      case 'GET limpieza': return ok({ hoy: hoy(), tareas: tareas() })
      case 'POST limpieza/x/lista': {
        const h = hab(p[1] ?? '').numero
        const t = tareas().find((x) => x.habitacion === h)
        if (t?.estado === 'espera') no(409, 'huesped_adentro', 'El huésped todavía no salió.')
        const mucama = operacion.mucama(c.mucama_id)
        // Ya estaba lista: no cambia nada, tampoco quién.
        if (t?.estado === 'lista') return nada
        const tipo = t?.tipo ?? (ocupante(h) ? 'repaso' : 'a_fondo')
        limpiezas.push({ habitacion: h, dia: hoy(), fecha: calendario(), tipo, orden: orden++, registro: operacion.anotarLimpieza(h, tipo, mucama) })
        return nada
      }
      case 'DELETE limpieza/x/lista': {
        const u = limpiezaDeHoy(p[1] ?? '')
        if (!u) no(404, 'no_existe', 'Hoy no se marcó ninguna limpieza.')
        if (u?.tipo === 'a_fondo' && ocupante(u.habitacion)) no(409, 'ya_ocupada', 'La habitación ya tiene un huésped adentro.')
        limpiezas = limpiezas.filter((l) => l !== u)
        if (u) operacion.deshacerLimpieza(u.registro)
        return nada
      }
      case 'GET habitaciones': return ok({ habitaciones: habitaciones.map(estadoHab) })
      case 'PATCH habitaciones/x': {
        const h = hab(p[1] ?? '')
        const pedido = texto(c, 'tipo')
        const tipo = pedido === undefined ? h.tipo : (buscarTipo(pedido) ?? no(400, 'tipo_no_existe', `El tipo «${pedido}» no existe.`)).nombre
        if (c.activa === false && (ocupante(h.numero) || tramos.some((t) => t.activo && t.reserva_id && t.habitacion === h.numero && t.salida > hoy() && res(t.reserva_id).estado === 'reservada'))) no(409, 'con_reservas', `La ${h.numero} tiene reservas o un huésped: no se puede sacar de servicio.`)
        Object.assign(h, { tipo, capacidad: entero(c, 'capacidad') ?? h.capacidad, tarifa_base: entero(c, 'tarifa_base') ?? h.tarifa_base, activa: typeof c.activa === 'boolean' ? c.activa : h.activa })
        return ok(estadoHab(h))
      }
      case 'GET tipos': return ok({ tipos: [...tipos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map(aTipo) })
      case 'POST tipos': {
        const t = { id: serie++, nombre: nombreTipo(c), personas: personasTipo(c) }
        tipos.push(t)
        return ok(aTipo(t), 201)
      }
      case 'PATCH tipos/x': {
        const t = tipoEditable(id)
        if (!('nombre' in c) && !('personas' in c)) no(400, 'dato_invalido', 'No hay nada para cambiar.')
        const nombre = 'nombre' in c ? nombreTipo(c, t.id) : t.nombre
        if ('personas' in c) t.personas = personasTipo(c)
        for (const h of habitaciones) if (h.tipo === t.nombre) h.tipo = nombre
        for (const r of reservas) if (r.designacion === t.nombre) r.designacion = nombre
        t.nombre = nombre
        return ok(aTipo(t))
      }
      case 'DELETE tipos/x': {
        const t = tipoEditable(id)
        if (usan(t.nombre).length) no(409, 'tipo_en_uso', `Lo usan estas habitaciones: ${usan(t.nombre).join(', ')}.`)
        const designadas = reservas.filter((r) => r.designacion === t.nombre).length
        if (designadas) no(409, 'tipo_en_uso', `Está designado en ${designadas} ${designadas === 1 ? 'reserva' : 'reservas'}.`)
        tipos.splice(tipos.indexOf(t), 1)
        return nada
      }
      case 'GET bloqueos': return ok({ bloqueos: tramos.filter((t) => t.activo && t.motivo && t.salida > hoy()).map(aBloqueo) })
      case 'POST bloqueos': {
        const [d, h, n] = [fecha(c, 'desde'), fecha(c, 'hasta'), texto(c, 'habitacion') ?? '']
        const motivo = texto(c, 'motivo') || no(400, 'falta_motivo', 'Falta el motivo.')
        rango(d, h)
        exigirLibre(n, d, h)
        const t: T = { id: serie++, reserva_id: null, habitacion: n, entrada: d, salida: h, motivo, activo: true, ocupada_el: null, liberada_el: null, libero_dia: null }
        tramos.push(t)
        return ok(aBloqueo(t), 201)
      }
      case 'DELETE bloqueos/x': {
        if (!tramos.some((t) => t.id === id && t.motivo)) no(404, 'no_existe', 'Ese bloqueo no existe.')
        tramos = tramos.filter((t) => t.id !== id)
        return nada
      }
      case 'POST importar': return ok(importar(c))
      case 'GET exportar': return ok({ reservas: reservas.map(aReserva) })
    }
    const accion = metodo === 'POST' && p[0] === 'reservas' ? ACCIONES[p[2] ?? ''] : undefined
    if (!accion) return no(404, 'no_existe', 'Esa ruta no existe.')
    accion(res(id))
    return ok(detalle(res(id)))
  }
  const aBloqueo = (t: T): Bloqueo => ({ id: t.id, habitacion: t.habitacion, desde: t.entrada, hasta: t.salida, motivo: t.motivo ?? '' })

  return {
    get datos() {
      return { habitaciones, tramos, reservas, pagos }
    },
    panaderia: operacion.panaderia.control,
    retroceder(id) {
      for (const t of tramos.filter((x) => x.reserva_id === id)) Object.assign(t, { entrada: sumarDias(t.entrada, -1), salida: sumarDias(t.salida, -1), ...(t.ocupada_dia && { ocupada_dia: sumarDias(t.ocupada_dia, -1) }), ...(t.ingreso && { ingreso: new Date(Date.parse(t.ingreso) - 86_400_000).toISOString() }) })
    },
    atender(metodo, ruta, cuerpo, token = null) {
      const u = new URL(ruta, 'http://simulado')
      operacion.panaderia.usar(token)
      try {
        return structuredClone(rutear(metodo, u.pathname, u.searchParams, (cuerpo ?? {}) as Cuerpo, token))
      } catch (e) {
        if (!(e instanceof Rechazo)) throw e
        return { estado: e.estado, cuerpo: { error: e.codigo, mensaje: e.message, ...e.extra } }
      }
    },
  }
}
