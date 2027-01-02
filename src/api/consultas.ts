import { keepPreviousData, QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { rangoUtil } from '../lib/fechas.ts'
import { cadaCuanto } from '../lib/panaderia.ts'
import { consulta, ErrorApi, esIncierto, pedir } from './cliente.ts'
import { anotarCobro, cobroPendiente, olvidarCobro, type Cobro } from './cobrosPendientes.ts'
import type {
  Ajustes, AltaReserva, AltaSena, Bloqueo, Cambio, Cobros, Disponibilidad, EdicionHorarios, EdicionReserva, FilaImportar, Habitacion, Planilla, Reserva, ReservaDetalle,
  ResultadoImportar, Sesion, Tablero, Tarea, TipoHabitacion,
} from './tipos.ts'
import { VACIABLES } from '../lib/comprobante.ts'

const MEDIO_MINUTO = 30_000
/** Importar 2000 filas o exportar todo puede tardar. */
const LARGO = 120_000

export function crearCliente(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5_000,
        // Un «no» del servidor no cambia por insistir; una red caída, sí.
        retry: (n, e) => n < 2 && (!(e instanceof ErrorApi) || e.estado === 0 || e.estado >= 500),
        // La red del navegador a veces miente: que el error lo diga el pedido.
        networkMode: 'always',
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  })
}

/* ---------- Lecturas ---------- */
export const useSesion = () =>
  useQuery({
    queryKey: ['sesion'],
    queryFn: async ({ signal }): Promise<Sesion> => {
      const s = await pedir<Omit<Sesion, 'fecha'> & Partial<Sesion>>('GET', '/api/sesion', { signal })
      // Una API anterior al día hotelero manda sólo `hoy`.
      return { ...s, fecha: s.fecha ?? s.hoy }
    },
    refetchInterval: 60_000,
  })

/** Cuando cambia el día, lo que está en pantalla se pide de nuevo en el momento. Los formularios abiertos no se tocan. */
export function useCambioDeDia(s: Sesion | undefined) {
  const cliente = useQueryClient()
  const dia = s && `${s.hoy}/${s.fecha}`
  const anterior = useRef(dia)
  useEffect(() => {
    if (dia === undefined || anterior.current === dia) return
    const habia = anterior.current !== undefined
    anterior.current = dia
    // Se corta lo que está en camino, igual que en useCambio: traería el día anterior.
    const filtro = { predicate: (q: { queryKey: readonly unknown[] }) => q.queryKey[0] !== 'sesion' }
    if (habia) void cliente.cancelQueries(filtro).then(() => cliente.invalidateQueries(filtro))
  }, [cliente, dia])
}

export const useTablero = () =>
  useQuery({ queryKey: ['tablero'], queryFn: ({ signal }) => pedir<Tablero>('GET', '/api/tablero', { signal }), refetchInterval: (q) => cadaCuanto(q.state.data?.medialunas?.panaderia?.pedidos, MEDIO_MINUTO) })

export const useLimpieza = () =>
  useQuery({ queryKey: ['limpieza'], queryFn: ({ signal }) => pedir<{ hoy: string; tareas: Tarea[] }>('GET', '/api/limpieza', { signal }), refetchInterval: MEDIO_MINUTO })

export const usePlanilla = (desde: string, hasta: string) =>
  useQuery({
    queryKey: ['planilla', desde, hasta],
    // Una API anterior al rango no dice qué días manda.
    queryFn: async ({ signal }): Promise<Planilla> => ({ desde, hasta, ...await pedir<Omit<Planilla, 'desde' | 'hasta'>>('GET', `/api/planilla${consulta({ desde, hasta })}`, { signal }) }),
    placeholderData: keepPreviousData,
  })

export const useReservas = (q: string, estado: string, origen = '') =>
  useQuery({
    queryKey: ['reservas', q, estado, origen],
    queryFn: ({ signal }) => pedir<{ reservas: Reserva[] }>('GET', `/api/reservas${consulta({ q, estado, origen })}`, { signal }),
    placeholderData: keepPreviousData,
  })

export const useReserva = (id: number) =>
  useQuery({ queryKey: ['reserva', id], queryFn: ({ signal }) => pedir<ReservaDetalle>('GET', `/api/reservas/${id}`, { signal }) })

/** La reserva y las que se hicieron con ella, en su orden. Se pide de nuevo cada vez que se abre: lo que se imprime tiene que estar al día. */
export const useComprobante = (id: number) =>
  useQuery({
    queryKey: ['comprobante', id],
    queryFn: async ({ signal }) => {
      const una = await pedir<ReservaDetalle>('GET', `/api/reservas/${id}`, { signal })
      if (!una.grupo_reservas.length) return { grupo: [una], vaciados: {} }
      const grupo = await Promise.all(una.grupo_reservas.map((g) => (g.id === id ? Promise.resolve(una) : pedir<ReservaDetalle>('GET', `/api/reservas/${g.id}`, { signal }))))
      // Vacío en una y cargado en otra: el historial dice si se borró a propósito o si nunca se cargó.
      const dudosas = grupo.filter((r) => VACIABLES.some((k) => !r[k] && grupo.some((x) => x[k])))
      const vaciados = await Promise.all(dudosas.map(async (r) => {
        const { cambios } = await pedir<{ cambios: Cambio[] }>('GET', `/api/reservas/${r.id}/historial`, { signal })
        return [r.id, VACIABLES.filter((k) => !r[k] && cambios.some((c) => c.entidad === 'reserva' && c.antes?.[k] && c.despues?.[k] === ''))] as const
      }))
      return { grupo, vaciados: Object.fromEntries(vaciados) }
    },
    staleTime: 0,
  })

/**
 * La firma impresa del hotel, que no viaja con la web: la da la API con sesión. Se pide una vez por sesión, y se
 * entrega recién cuando la imagen abre.
 */
export const useFirma = () =>
  useQuery({
    queryKey: ['firma'],
    queryFn: async ({ signal }) => {
      const { imagen } = await pedir<{ imagen: string }>('GET', '/api/firma', { signal })
      if (!imagen?.startsWith('data:image/png;base64,')) throw new Error('La firma llegó mal.')
      const i = new Image()
      i.src = imagen
      await i.decode?.()
      return imagen
    },
    staleTime: 'static',
    gcTime: Infinity,
    retry: false,
  })

export const useHistorial = (id: number, abierto: boolean) =>
  useQuery({ queryKey: ['historial', id], queryFn: ({ signal }) => pedir<{ cambios: Cambio[] }>('GET', `/api/reservas/${id}/historial`, { signal }), enabled: abierto })

export const useDisponibilidad = (entrada: string, salida: string, excluir: number | null) =>
  useQuery({
    queryKey: ['disponibilidad', entrada, salida, excluir],
    queryFn: ({ signal }) => pedir<Disponibilidad>('GET', `/api/disponibilidad${consulta({ entrada, salida, excluir })}`, { signal }),
    enabled: rangoUtil(entrada, salida),
    staleTime: 0,
    placeholderData: keepPreviousData,
  })

export const useCobros = () => useQuery({ queryKey: ['cobros'], queryFn: ({ signal }) => pedir<Cobros>('GET', '/api/cobros', { signal }) })
export const useHabitaciones = () =>
  useQuery({ queryKey: ['habitaciones'], queryFn: ({ signal }) => pedir<{ habitaciones: Habitacion[] }>('GET', '/api/habitaciones', { signal }) })
export const useTipos = () => useQuery({ queryKey: ['tipos'], queryFn: ({ signal }) => pedir<{ tipos: TipoHabitacion[] }>('GET', '/api/tipos', { signal }) })
/** Una API anterior no manda las personas de cada tipo, y tampoco acepta designaciones. */
export const admiteDesignar = (tipos: TipoHabitacion[] | undefined): boolean => !!tipos?.some((t) => t.personas !== undefined)
export const useBloqueos = () => useQuery({ queryKey: ['bloqueos'], queryFn: ({ signal }) => pedir<{ bloqueos: Bloqueo[] }>('GET', '/api/bloqueos', { signal }) })

export const useAjustes = () => useQuery({ queryKey: ['ajustes'], queryFn: ({ signal }) => pedir<Ajustes>('GET', '/api/ajustes', { signal }), refetchInterval: MEDIO_MINUTO })

export const exportar = () => pedir<{ reservas: Reserva[] }>('GET', '/api/exportar', { limite: LARGO })

/* ---------- Cambios ---------- */
/** Cualquier cambio puede mover tablero, planilla, limpieza y cobros a la vez: se refresca todo. */
export function useCambio<V, R>(hacer: (v: V) => Promise<R>, anotar?: (cliente: QueryClient, r: R, v: V) => void) {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: hacer,
    onSuccess: (r, v) => {
      anotar?.(cliente, r, v)
      if (typeof r === 'object' && r !== null && 'tramos' in r && 'id' in r) cliente.setQueryData(['reserva', r.id], r)
    },
    // También si falló: un 409 quiere decir que lo que se veía estaba viejo.
    // Primero se corta lo que está en camino: una consulta que todavía no trajo nada no se vuelve
    // a pedir al invalidarla, y su respuesta, anterior al cambio, lo taparía.
    onSettled: () => {
      // La firma no cambia con nada: cortarla la dejaría sin traer.
      void cliente.cancelQueries({ predicate: (q) => q.queryKey[0] !== 'firma' }).then(() => cliente.invalidateQueries())
    },
  })
}

export const useAlta = () => useCambio((d: AltaReserva) => pedir<ReservaDetalle>('POST', '/api/reservas', { cuerpo: d }))
export const useEdicion = (id: number) => useCambio((d: EdicionReserva) => pedir<ReservaDetalle>('PATCH', `/api/reservas/${id}`, { cuerpo: d }))
export type Accion = 'checkin' | 'deshacer-checkin' | 'checkout' | 'cancelar' | 'noshow' | 'mudar'
export const useAccion = (id: number) => useCambio((a: Accion) => pedir<ReservaDetalle>('POST', `/api/reservas/${id}/${a}`))
export const useCambioHabitacion = (id: number) =>
  useCambio((d: { habitacion: string; desde: string }) => pedir<ReservaDetalle>('POST', `/api/reservas/${id}/cambio`, { cuerpo: d }))

/** Manda un cobro nuevo o repite, con la misma `operacion`, uno que quedó en duda: así la API no cobra dos veces. */
async function cobrar(id: number, cobro: Cobro): Promise<ReservaDetalle> {
  const repetido = cobroPendiente(id)?.cobro.operacion === cobro.operacion
  anotarCobro(id, cobro, repetido ? 'verificando' : 'nuevo')
  try {
    const r = await pedir<ReservaDetalle>('POST', `/api/reservas/${id}/pagos`, { cuerpo: cobro })
    olvidarCobro(id)
    return r
  } catch (e) {
    // Al repetir, un 401 o un 429 no dicen nada del primer intento.
    const enDuda = esIncierto(e) || (repetido && e instanceof ErrorApi && (e.estado === 401 || e.estado === 429))
    if (enDuda) anotarCobro(id, cobro, 'duda')
    else olvidarCobro(id)
    throw e
  }
}
export const usePago = (id: number) => useCambio((cobro: Cobro) => cobrar(id, cobro))
export const useSena = (id: number) => useCambio((d: AltaSena) => pedir<ReservaDetalle>('PUT', `/api/reservas/${id}/sena`, { cuerpo: d }))
export const useHorarios = (id: number) => useCambio((d: EdicionHorarios) => pedir<ReservaDetalle>('PUT', `/api/reservas/${id}/horarios`, { cuerpo: d }))
export const useGuardarAjustes = () => useCambio((d: Ajustes) => pedir<Ajustes>('PUT', '/api/ajustes', { cuerpo: d }), (c, r) => c.setQueryData(['ajustes'], r))
/** Lo que hay guardado ahora, pedido aparte de las consultas: el refresco de un cambio no lo corta. */
export function useTraerReserva(id: number) {
  const cliente = useQueryClient()
  return async () => {
    const r = await pedir<ReservaDetalle>('GET', `/api/reservas/${id}`)
    cliente.setQueryData(['reserva', id], r)
    return r
  }
}
export const useAnularPago = () => useCambio((id: number) => pedir<ReservaDetalle>('POST', `/api/pagos/${id}/anular`))
export const useMarcarLimpieza = () =>
  // Sin mucama va sin cuerpo, como siempre.
  useCambio((d: { habitacion: string; lista: boolean; mucama_id?: number | undefined }) =>
    pedir<void>(d.lista ? 'POST' : 'DELETE', `/api/limpieza/${encodeURIComponent(d.habitacion)}/lista`, d.mucama_id ? { cuerpo: { mucama_id: d.mucama_id } } : {}))
export type EdicionHabitacion = { tipo?: string; capacidad?: number; tarifa_base?: number; activa?: boolean }
export const useEdicionHabitacion = () =>
  useCambio(({ numero, ...d }: EdicionHabitacion & { numero: string }) => pedir<Habitacion>('PATCH', `/api/habitaciones/${encodeURIComponent(numero)}`, { cuerpo: d }))

/** La lista se corrige en el acto: si no, hasta que llega el refresco se ve el nombre anterior. */
const enTipos = (cliente: QueryClient, cambiar: (t: TipoHabitacion[]) => TipoHabitacion[]) =>
  cliente.setQueryData<{ tipos: TipoHabitacion[] }>(['tipos'], (d) => d && { tipos: cambiar(d.tipos) })
export interface DatosTipo { nombre: string; personas?: number | null }
export const useNuevoTipo = () =>
  useCambio((d: DatosTipo) => pedir<TipoHabitacion>('POST', '/api/tipos', { cuerpo: d }), (c, t) => enTipos(c, (l) => [...l.filter((x) => x.id !== t.id), t]))
export const useEdicionTipo = () =>
  useCambio(
    ({ id, ...d }: Partial<DatosTipo> & { id: number }) => pedir<TipoHabitacion>('PATCH', `/api/tipos/${id}`, { cuerpo: d }),
    (c, t) => enTipos(c, (l) => l.map((x) => (x.id === t.id ? t : x))),
  )
export const useBorrarTipo = () => useCambio((id: number) => pedir<void>('DELETE', `/api/tipos/${id}`), (c, _, id) => enTipos(c, (l) => l.filter((x) => x.id !== id)))

export const useNuevoBloqueo = () => useCambio((d: Omit<Bloqueo, 'id'>) => pedir<Bloqueo>('POST', '/api/bloqueos', { cuerpo: d }))
export const useQuitarBloqueo = () => useCambio((id: number) => pedir<void>('DELETE', `/api/bloqueos/${id}`))

export const simularImportacion = (filas: FilaImportar[]) => pedir<ResultadoImportar>('POST', '/api/importar', { cuerpo: { filas, simular: true }, limite: LARGO })
export const useImportar = () => useCambio((filas: FilaImportar[]) => pedir<ResultadoImportar>('POST', '/api/importar', { cuerpo: { filas, simular: false }, limite: LARGO }))

export const ingresar = (clave: string) =>
  pedir<{ token: string; vence_el: string }>('POST', '/api/sesion', { cuerpo: { clave, dispositivo: navigator.userAgent.slice(0, 200) }, sinCerrar: true })
export const salir = () => pedir<void>('DELETE', '/api/sesion', { sinCerrar: true })
export const cambiarClave = (d: { actual: string; nueva: string }) => pedir<void>('PUT', '/api/acceso/clave', { cuerpo: d, sinCerrar: true })
