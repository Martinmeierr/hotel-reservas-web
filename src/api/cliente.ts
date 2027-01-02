import type { Choque, ChoqueHorario } from './tipos.ts'

const BASE = import.meta.env.VITE_API_URL.replace(/\/+$/, '')
const CLAVE_TOKEN = 'hotel-token'
const ESPERA_MAX = 20_000

export class ErrorApi extends Error {
  readonly estado: number
  readonly codigo: string
  readonly choque: Choque | undefined
  readonly espera: number | undefined
  /** Los de un 409 `horario_pisado`. */
  readonly horarios: ChoqueHorario[]
  constructor(estado: number, codigo: string, mensaje: string, extra: { choque?: Choque | undefined; espera?: number | undefined; horarios?: ChoqueHorario[] } = {}) {
    super(mensaje)
    this.name = 'ErrorApi'
    this.estado = estado
    this.codigo = codigo
    this.choque = extra.choque
    this.espera = extra.espera
    this.horarios = extra.horarios ?? []
  }
}

export const mensajeDe = (e: unknown): string => (e instanceof Error ? e.message : 'Algo salió mal. Probá de nuevo.')

/** No llegó una respuesta clara: el cambio pudo haberse guardado igual. */
export const esIncierto = (e: unknown): boolean => !(e instanceof ErrorApi) || e.estado === 0 || e.estado === 408 || e.estado >= 500

/**
 * Una consulta que nunca trajo nada y ya falló alguna vez. `isError` no alcanza: dura lo que tardan los reintentos en
 * terminar, y cada refresco la devuelve a «cargando».
 */
export const noSePudo = (q: { data: unknown; failureCount: number; errorUpdateCount: number }): boolean => q.data === undefined && (q.failureCount > 0 || q.errorUpdateCount > 0)

/* ---------- Token ---------- */
const oyentes = new Set<() => void>()
const avisar = () => oyentes.forEach((f) => f())

function leerGuardado(): string | null {
  try {
    return localStorage.getItem(CLAVE_TOKEN)
  } catch {
    return null
  }
}
let token = leerGuardado()
let vencida = false

export const sesion = {
  token: () => token,
  /** La última sesión no se cerró desde acá: la rechazó el servidor. */
  vencida: () => vencida,
  poner: (t: string | null, rechazada = false) => {
    if (t === token) return
    vencida = rechazada
    token = t
    try {
      if (t) localStorage.setItem(CLAVE_TOKEN, t)
      else localStorage.removeItem(CLAVE_TOKEN)
    } catch {
      // Sin almacenamiento la sesión dura lo que dure la pestaña.
    }
    avisar()
  },
  suscribir: (f: () => void) => {
    oyentes.add(f)
    return () => void oyentes.delete(f)
  },
}
// Salir en una pestaña saca a todas.
addEventListener('storage', (e) => {
  if (e.key === CLAVE_TOKEN || e.key === null) {
    token = leerGuardado()
    vencida = false
    avisar()
  }
})

/* ---------- Pedidos ---------- */
interface Opciones {
  cuerpo?: unknown
  signal?: AbortSignal | undefined
  /** Un 401 acá puede ser «contraseña incorrecta»: no cierra la sesión. */
  sinCerrar?: boolean
  limite?: number
}
type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null

async function leerError(r: Response): Promise<ErrorApi> {
  const d: unknown = await r.json().catch(() => null)
  const o = esObjeto(d) ? d : {}
  return new ErrorApi(
    r.status,
    typeof o.error === 'string' ? o.error : 'desconocido',
    typeof o.mensaje === 'string' ? o.mensaje : `El servidor respondió con un error (${r.status}). Probá de nuevo.`,
    {
      choque: esObjeto(o.choque) ? (o.choque as unknown as Choque) : undefined,
      horarios: Array.isArray(o.horarios) ? (o.horarios as ChoqueHorario[]) : [],
      espera: typeof o.espera_segundos === 'number' ? Math.max(1, Math.ceil(o.espera_segundos)) : undefined,
    },
  )
}

export async function pedir<T>(metodo: Metodo, ruta: string, { cuerpo, signal, sinCerrar, limite: tope = ESPERA_MAX }: Opciones = {}): Promise<T> {
  const usado = token
  // A mano y no con AbortSignal.any, que falta en Safari anterior a 17.4.
  const corte = new AbortController()
  const cortar = () => corte.abort()
  const reloj = setTimeout(cortar, tope)
  signal?.addEventListener('abort', cortar)
  if (signal?.aborted) cortar()
  try {
    return await enviar<T>(metodo, ruta, { cuerpo, signal, sinCerrar, corte: corte.signal, usado })
  } finally {
    clearTimeout(reloj)
    signal?.removeEventListener('abort', cortar)
  }
}

async function enviar<T>(metodo: Metodo, ruta: string, { cuerpo, signal, sinCerrar, corte, usado }: { [K in keyof Opciones]: Opciones[K] | undefined } & { corte: AbortSignal; usado: string | null }): Promise<T> {
  let r: Response
  try {
    r = await fetch(BASE + ruta, {
      method: metodo,
      headers: {
        ...(usado && { Authorization: `Bearer ${usado}` }),
        ...(cuerpo !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
      signal: corte,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new ErrorApi(0, 'sin_conexion', 'No hay conexión con el servidor. Revisá internet y probá de nuevo.')
  }
  if (!r.ok) {
    const error = await leerError(r)
    // Si mientras tanto se volvió a ingresar, este 401 es del token viejo.
    if (r.status === 401 && !sinCerrar && usado === token) sesion.poner(null, true)
    throw error
  }
  if (r.status === 204) return undefined as T
  try {
    return (await r.json()) as T
  } catch (e) {
    if (signal?.aborted) throw e
    throw new ErrorApi(0, 'respuesta_invalida', 'La respuesta del servidor llegó incompleta. Probá de nuevo.')
  }
}

/** Si la API contesta algo. Sirve para distinguir «sin internet» de otras fallas. */
export async function hayServidor(): Promise<boolean> {
  const corte = new AbortController()
  const reloj = setTimeout(() => corte.abort(), 5000)
  try {
    await fetch(`${BASE}/salud`, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: corte.signal })
    return true
  } catch {
    return false
  } finally {
    clearTimeout(reloj)
  }
}

export function consulta(params: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') q.set(k, String(v))
  const s = q.toString()
  return s && `?${s}`
}
