import type { Reclamo, ResumenMedialunas } from './tiposOperacion.ts'

export type Estado = 'reservada' | 'alojado' | 'finalizada' | 'cancelada' | 'no_show'
export type Medio = 'efectivo' | 'transferencia' | 'tarjeta' | 'mercado_pago' | 'otro'
export type Origen = 'telefono' | 'whatsapp' | 'mostrador' | 'booking' | 'plataforma' | 'otro'

/** `si`: pidió lugar, sin aclarar para qué vehículo. */
export type Estacionamiento = 'no' | 'si' | 'auto' | 'moto' | 'camioneta'

export interface Tramo { id: number; habitacion: string; entrada: string; salida: string; ocupada: boolean; liberada: boolean }

export interface Reserva {
  id: number
  habitacion: string
  nombre: string
  telefono: string
  documento: string
  entrada: string
  salida: string
  noches: number
  monto: number
  sena: number
  pagado: number
  saldo: number
  estado: Estado
  origen: Origen | null
  codigo_externo: string
  notas: string
  /** null, o ausente si la API es anterior: sin cargar. */
  desayuno?: boolean | null
  estacionamiento?: Estacionamiento | null
  /** Las que se hicieron juntas, una por habitación. null: una sola. */
  grupo: number | null
  /** Correlativo, uno por reserva o por grupo; no cambia nunca. */
  comprobante: number
  apellido: string
  fecha_nacimiento: string | null
  patente: string
  pax: number | null
  /** Como qué tipo se toma la habitación. null: como lo que es. Ausente si la API es anterior. */
  designacion?: string | null
  /** El Pax lo puso la designación, y nadie lo corrigió. */
  pax_calculado?: boolean
  /** HH:MM */
  hora_entrada: string | null
  hora_salida: string | null
  /** Lo que se cobra por el horario especial, aparte de `monto`. Ya está en `saldo`. Ausente si la API es anterior. */
  adicional?: number
  desayuno_personas: number | null
  atrasada: boolean
  /** Suma del recargo de los pagos vigentes. No entra en `pagado` ni en `saldo`. */
  recargos: number
}

export interface Pago { id: number; importe: number; fecha: string; medio: Medio; es_sena: boolean; anulado: boolean; recargo_pct: number; recargo: number }

/** La seña que tiene que quedar. `anterior`: la que veía quien la corrige. Con `importe` 0 no van `medio` ni `fecha`. */
export interface AltaSena { importe: number; medio?: Medio; fecha?: string; anterior: number }
/** `recargo_pct` es sólo el que se propone al cobrar: la API no lo aplica sola. */
export interface Ajustes { recargo_pct: number }

export type DeGrupo = Pick<Reserva, 'id' | 'habitacion' | 'entrada' | 'salida' | 'estado' | 'designacion' | 'monto' | 'adicional' | 'sena' | 'pagado' | 'saldo'>

export interface ReservaDetalle extends Reserva {
  tramos: Tramo[]
  pagos: Pago[]
  puede_checkin: boolean
  motivo_no_checkin: string | null
  mudanza_pendiente: { habitacion: string; desde: string } | null
  /** Todo el grupo, ésta incluida, en el orden elegido. Vacío si no hay. */
  grupo_reservas: DeGrupo[]
  /** Los pendientes de su habitación, si está reservada o alojada. Ausente si la API es anterior. */
  reclamos?: Reclamo[]
  /** Con quién se pisan sus horarios. Ausente si la API es anterior. */
  choques_horario?: ChoqueHorario[]
}

/** Dos reservas en la misma habitación, el mismo día: una sale después de la hora a la que entra la otra. */
export interface ChoqueHorario { habitacion: string; fecha: string; sale: ParteChoque; entra: ParteChoque }
/** `reserva_id` null: la que se está dando de alta. */
export interface ParteChoque { reserva_id: number | null; nombre: string; hora: string }
/** Lo que no va, no cambia. `avisar_choque`: si el cambio produce un choque, no guarda y contesta 409 `horario_pisado`. */
export interface EdicionHorarios { hora_entrada?: string; hora_salida?: string; adicional?: number; avisar_choque?: boolean }
/** En un choque, `reserva_id`, `nombre` y `hora` son de quien sale, y `otra` es quien entra. */
export interface HorarioEspecial {
  tipo: 'salida_tardia' | 'entrada_temprana' | 'choque'
  habitacion: string
  fecha: string
  reserva_id: number
  nombre: string
  hora: string
  otra: { reserva_id: number; nombre: string; hora: string } | null
}

export type EstadoHab = 'fuera_de_servicio' | 'bloqueada' | 'sale_hoy' | 'recambio' | 'para_limpiar' | 'entra_hoy' | 'ocupada' | 'libre'

/** `fijo`: «Sin definir», que no se edita ni se borra. `personas` falta si la API es anterior a las designaciones. */
export interface TipoHabitacion { id: number; nombre: string; habitaciones: string[]; fijo: boolean; personas?: number | null }

export interface Habitacion {
  numero: string
  tipo: string
  capacidad: number | null
  tarifa_base: number | null
  activa: boolean
  estado: EstadoHab
  detalle: string | null
  /** Sólo si sale hoy, tarde, y todavía no se fue. */
  hora_salida?: string | null
}

export interface Choque { habitacion: string; nombre: string; entrada: string; salida: string; reserva_id: number | null }

export interface HabDisponible {
  numero: string
  tipo: string
  capacidad: number | null
  tarifa_base: number | null
  libre: boolean
  motivo: null | 'ocupada' | 'bloqueada' | 'fuera_de_servicio'
  choque: Choque | null
}
export interface Disponibilidad { noches: number; habitaciones: HabDisponible[] }

export interface Barra {
  tramo_id: number
  reserva_id: number | null
  habitacion: string
  entrada: string
  salida: string
  nombre: string
  estado: Estado | 'bloqueo'
  /** La hora, sólo si es especial y en el primer tramo de la reserva (`entra`) o en el último (`sale`). */
  entra?: string | null
  sale?: string | null
}
/**
 * `hoy` es el día del hotel, que cambia a las 10:00; `fecha`, la del calendario, que cambia a medianoche.
 * Con `fecha` van la plata, la salida, la fecha de nacimiento y desde cuándo se puede entrar; todo lo demás, con `hoy`.
 */
export interface Sesion { ok: true; hoy: string; fecha: string }

/** `hasta` es el último día que se ve. */
export interface Planilla { hoy: string; desde: string; hasta: string; habitaciones: { numero: string; tipo: string; activa: boolean }[]; barras: Barra[] }

export interface Tablero {
  fecha: string
  hoy: string
  llegadas: Reserva[]
  /** De medianoche a las 10, las que entran en la fecha que empieza: ya se les puede hacer el check-in. Una API anterior no lo manda. */
  proximas?: Reserva[]
  /** Lo mismo con las que se van esa mañana. */
  proximas_salidas?: Reserva[]
  salidas: Reserva[]
  avance: {
    ocupadas: number
    llegadas_hechas: number
    llegadas: number
    salidas_hechas: number
    salidas: number
    limpieza_hecha: number
    limpieza: number
    libres_esta_noche: number
    habitaciones: number
  }
  recambios: { habitacion: string; sale: string; entra: string; salio: boolean }[]
  sin_sena: Reserva[]
  mudanzas: { reserva_id: number; nombre: string; desde_habitacion: string; a_habitacion: string }[]
  ocupacion: { fecha: string; ocupadas: number; disponibles: number }[]
  /** null si no es el de hoy. Estos dos faltan si la API es anterior. */
  medialunas?: ResumenMedialunas | null
  reclamos?: Reclamo[]
  /** Salidas tardías, entradas tempranas y choques, ya en orden. */
  horarios?: HorarioEspecial[]
}

export interface Tarea {
  habitacion: string
  tipo_habitacion: string
  tipo: 'a_fondo' | 'repaso'
  estado: 'limpiar' | 'espera' | 'lista'
  urgente: boolean
  sale: string | null
  entra: string | null
  sigue: string | null
  /** Quién la dejó lista y cuándo (ISO). Ausentes si la API es anterior. */
  quien?: string | null
  hecha_el?: string | null
  /** Desde qué hora se puede limpiar: quien sale hoy lo hace tarde y todavía no se fue. */
  desde?: string | null
  /** La entrada temprana que la espera. */
  antes_de?: { fecha: string; hora: string; nombre: string } | null
}

export interface Cobros { cobrado_mes: number; recargos_mes: number; saldo_total: number; con_saldo: number; sin_sena: number; reservas: Reserva[] }
export interface Bloqueo { id: number; habitacion: string; desde: string; hasta: string; motivo: string }
export interface Cambio { fecha: string; entidad: string; accion: string; antes: Record<string, unknown> | null; despues: Record<string, unknown> | null }

/** Va `habitacion`, o `habitaciones` si son dos o más. */
export interface AltaReserva {
  habitacion?: string
  habitaciones?: string[]
  nombre: string
  telefono?: string
  documento?: string
  entrada: string
  salida: string
  monto: number
  sena?: number
  medio_sena?: Medio
  origen?: Origen
  codigo_externo?: string
  notas?: string
  desayuno?: boolean
  estacionamiento?: Estacionamiento
  apellido?: string
  fecha_nacimiento?: string
  patente?: string
  /** null: vacío a propósito, aunque haya designación. */
  pax?: number | null
  designacion?: string | null
  /** Una por cada una de `habitaciones`, en el mismo orden. */
  designaciones?: (string | null)[]
  hora_entrada?: string
  hora_salida?: string
  desayuno_personas?: number
  avisar_choque?: boolean
}
export type EdicionReserva = Partial<Omit<AltaReserva, 'habitaciones' | 'designaciones' | 'sena' | 'medio_sena'>>

export interface FilaImportar {
  fila: number
  habitacion: string
  nombre: string
  telefono?: string
  entrada: string
  salida: string
  monto?: number
  sena?: number
  origen?: Origen
  notas?: string
  desayuno?: boolean
  estacionamiento?: Estacionamiento
  apellido?: string
  desayuno_personas?: number
}
export interface Rechazo { fila: number; motivo: string }
export interface ResultadoImportar { importadas: number; rechazadas: Rechazo[] }
