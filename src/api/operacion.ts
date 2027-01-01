/** Consultas y cambios de medialunas, mucamas y reclamos. */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { consulta, pedir } from './cliente.ts'
import { cadaCuanto } from '../lib/panaderia.ts'
import { useCambio } from './consultas.ts'
import type { EstadoReclamos, HistorialLimpieza, ListaReclamos, Medialunas, Mucama, PedidoPanaderia, Reclamo } from './tiposOperacion.ts'

const MEDIO_MINUTO = 30_000

export const useMedialunas = () =>
  useQuery({ queryKey: ['medialunas'], queryFn: ({ signal }) => pedir<Medialunas>('GET', '/api/medialunas', { signal }), refetchInterval: (q) => cadaCuanto(q.state.data?.panaderia?.pedidos, MEDIO_MINUTO),
    // No se guarda: al volver de completar una reserva, la lista anterior no tiene que asomar.
    gcTime: 0 })
/** `fecha`: la del pedido que se está viendo. Si ya es otro día, la API lo rechaza. */
export const usePedidoMedialunas = () =>
  useCambio((d: { fecha: string; pedido: boolean }) => pedir<Medialunas>('PUT', '/api/medialunas/pedido', { cuerpo: d }), (c, r) => c.setQueryData(['medialunas'], r))

export interface EnvioPanaderia { fecha: string; docenas: number; pan_kg: number; ultimo: number; operacion: string }
const anotarMedialunas = (c: ReturnType<typeof useQueryClient>, r: Medialunas) => c.setQueryData(['medialunas'], r)
export const useEnviarPedido = () =>
  useCambio((d: EnvioPanaderia) => pedir<Medialunas>('POST', '/api/panaderia/pedidos', { cuerpo: d }), anotarMedialunas)
/** La API sólo pide la lectura: se vuelve a mirar un par de veces para no esperar al próximo refresco. */
export function useComprobarPedido() {
  const cliente = useQueryClient()
  return useCambio((id: number) => pedir<Medialunas>('POST', `/api/panaderia/pedidos/${id}/comprobar`), (c, r) => {
    anotarMedialunas(c, r)
    for (const ms of [3_000, 12_000]) setTimeout(() => void cliente.invalidateQueries({ predicate: (q) => ['tablero', 'medialunas', 'pedidosPanaderia'].includes(String(q.queryKey[0])) }), ms)
  })
}
export const useResolverPedido = () =>
  useCambio(({ id, llego }: { id: number; llego: boolean }) => pedir<Medialunas>('POST', `/api/panaderia/pedidos/${id}/resolver`, { cuerpo: { llego } }), anotarMedialunas)
export const useHistorialPedidos = () =>
  useQuery({
    queryKey: ['pedidosPanaderia'],
    queryFn: ({ signal }) => pedir<{ pedidos: PedidoPanaderia[] }>('GET', '/api/panaderia/pedidos', { signal }),
    refetchInterval: (q) => cadaCuanto(q.state.data?.pedidos, MEDIO_MINUTO),
  })

export const useMucamas = () =>
  useQuery({ queryKey: ['mucamas'], queryFn: ({ signal }) => pedir<{ mucamas: Mucama[] }>('GET', '/api/mucamas', { signal }), refetchInterval: MEDIO_MINUTO })
export const useNuevaMucama = () => useCambio((nombre: string) => pedir<Mucama>('POST', '/api/mucamas', { cuerpo: { nombre } }))
export const useEdicionMucama = () =>
  useCambio(({ id, ...d }: { id: number; nombre?: string; activa?: boolean }) => pedir<Mucama>('PATCH', `/api/mucamas/${id}`, { cuerpo: d }))

export interface FiltroLimpiezas { desde: string; hasta: string; habitacion: string; mucama: string }
export const useHistorialLimpieza = (f: FiltroLimpiezas, valido: boolean) =>
  useQuery({
    queryKey: ['limpiezas', f],
    queryFn: ({ signal }) => pedir<HistorialLimpieza>('GET', `/api/limpieza/historial${consulta({ ...f })}`, { signal }),
    enabled: valido,
    placeholderData: keepPreviousData,
  })

export interface FiltroReclamos { estado: EstadoReclamos; habitacion: string; desde: string; hasta: string }
export const useReclamos = (f: FiltroReclamos) =>
  useQuery({
    queryKey: ['reclamos', f],
    queryFn: ({ signal }) => pedir<ListaReclamos>('GET', `/api/reclamos${consulta({ ...f })}`, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: MEDIO_MINUTO,
  })
export const useNuevoReclamo = () => useCambio((d: { habitacion: string; texto: string; urgente: boolean }) => pedir<Reclamo>('POST', '/api/reclamos', { cuerpo: d }))
export const useEstadoReclamo = () => useCambio((d: { id: number; accion: 'resolver' | 'reabrir' }) => pedir<Reclamo>('POST', `/api/reclamos/${d.id}/${d.accion}`))
