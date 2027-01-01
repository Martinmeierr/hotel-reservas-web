/** La panadería de mentira y las rutas de pedidos de la API simulada. Nada sale a la red. */
import type { MotivoPedido, Panaderia, PedidoPanaderia } from '../../src/api/tiposOperacion.ts'
import { sumarDias } from '../../src/lib/fechas.ts'
import { enElHotel } from '../../src/lib/momentos.ts'

/**
 * Qué hace la panadería con el próximo envío. `ok`: guarda y figura en los movimientos. `sin_movimientos`: dice OK
 * pero todavía no figura. `demora`: queda en cola. `enviando`: queda a medio enviar.
 */
export type RespuestaPanaderia = 'ok' | 'sin_movimientos' | 'demora' | 'enviando' | 'sin_respuesta' | 'horario' | 'usuario' | 'falla_panaderia' | 'sin_conexion'

export interface Cuenta { fecha: string; docenas: number; pedido_el: string | null }
interface Dependencias {
  momento: () => Date
  cuenta: () => Cuenta
  no: (estado: number, codigo: string, mensaje: string) => never
}

const HORARIO = { desde: '09:00', hasta: '19:45' }

export function crearPanaderia(d: Dependencias) {
  const pedidos: PedidoPanaderia[] = []
  const operaciones = new Map<string, string>()
  const control = {
    /** Para todas las sesiones. */
    configurada: false,
    /** Sólo para estas: así una prueba de punta a punta no les cambia la pantalla a las demás. */
    sesiones: new Set<string>(),
    respuesta: 'ok' as RespuestaPanaderia,
    /** Si al comprobar aparece en los movimientos. Si no, queda como estaba: lo resuelve una persona. */
    figura: true,
    /** Deja la panadería sin ningún pedido. */
    olvidar() {
      pedidos.length = 0
      operaciones.clear()
    },
  }
  let sesion = ''
  const configurada = () => control.configurada || control.sesiones.has(sesion)
  const ahora = () => d.momento().toISOString()
  const calendario = () => enElHotel(ahora())!
  const resolver = (p: PedidoPanaderia, llego: boolean, motivo: MotivoPedido | null, aMano = false) => {
    Object.assign(p, llego ? { estado: 'confirmado', motivo: null, confirmado_el: ahora() } : { estado: 'rechazado', motivo, confirmado_el: null }, { a_mano: aMano })
  }

  /** El trabajador que envía, que en la API real va aparte: acá corre en la lectura siguiente. */
  function trabajar() {
    const r = control.respuesta
    for (const p of pedidos.filter((x) => x.estado === 'en_cola' || x.estado === 'enviando')) {
      if (p.estado === 'en_cola' && d.momento().getTime() - Date.parse(p.creado_el) > 120_000) resolver(p, false, 'vencido')
      else if (r === 'demora') continue
      else if (r === 'enviando') p.estado = 'enviando'
      else if (r === 'ok') resolver(p, true, null)
      else if (r === 'sin_movimientos') p.estado = 'enviado'
      else if (r === 'sin_respuesta') p.estado = 'sin_respuesta'
      else resolver(p, false, r)
    }
  }

  function estado(): Panaderia {
    const { fecha, docenas } = d.cuenta()
    const { dia, hora } = calendario()
    const reloj = hora.padStart(5, '0')
    const abierta = configurada() && fecha === sumarDias(dia, 1) && reloj >= HORARIO.desde && reloj < HORARIO.hasta
    const suyos = configurada() ? pedidos.filter((p) => p.fecha === fecha).reverse() : []
    const hechos = suyos.filter((p) => p.estado !== 'rechazado')
    const pedidas = hechos.reduce((s, p) => s + p.docenas, 0)
    const conDocenas = hechos.find((p) => p.docenas > 0)
    return {
      configurada: configurada(), horario: HORARIO, abierta,
      // Antes de las 10 la cuenta todavía es la de hoy: recién a esa hora es para mañana.
      abre_el: abierta || !configurada() ? null : new Date(`${fecha === dia ? dia : sumarDias(dia, 1)}T10:00:00-03:00`).toISOString(),
      docenas_pedidas: pedidas, pan_pedido_kg: hechos.reduce((s, p) => s + p.pan_kg, 0),
      faltan: conDocenas && docenas > conDocenas.hacian_falta ? Math.max(0, docenas - pedidas) : 0,
      ultimo: Math.max(0, ...suyos.map((p) => p.id)),
      pedidos: suyos.map((p) => ({ ...p })),
    }
  }

  function pedir(c: Record<string, unknown>) {
    if (!configurada()) d.no(409, 'panaderia_sin_configurar', 'La panadería no está configurada.')
    const { fecha, docenas, pan_kg: pan, ultimo, operacion } = c
    if (typeof fecha !== 'string' || typeof operacion !== 'string' || typeof docenas !== 'number' || typeof pan !== 'number' || typeof ultimo !== 'number') d.no(422, 'cuerpo_invalido', 'Revisá los datos.')
    const firma = JSON.stringify([fecha, docenas, pan])
    const previa = operaciones.get(operacion)
    if (previa !== undefined) {
      if (previa !== firma) d.no(409, 'operacion_repetida', 'Ese pedido ya se envió con otras cantidades.')
      return
    }
    const [doc, kg] = [docenas, pan]
    if (!Number.isInteger(doc) || doc < 0 || doc > 125 || !Number.isInteger(kg * 4) || kg < 0 || kg > 125.75 || (!doc && !kg)) d.no(400, 'dato_invalido', 'Revisá las cantidades.')
    const cuenta = d.cuenta()
    const p = estado()
    if (fecha !== cuenta.fecha) d.no(409, 'pedido_de_otro_dia', 'El día cambió: revisá el pedido antes de enviarlo.')
    if (!p.abierta) d.no(409, 'panaderia_cerrada', 'La panadería está cerrada: abre a las 9:00.')
    if (ultimo !== p.ultimo) d.no(409, 'pedido_cambio', 'Recién se hizo otro pedido. Revisalo antes de enviar.')
    if (p.pedidos.some((x) => ['en_cola', 'enviando', 'sin_respuesta'].includes(x.estado))) d.no(409, 'pedido_sin_resolver', 'Hay un pedido sin resolver.')
    operaciones.set(operacion, firma)
    pedidos.push({
      id: pedidos.length + 1, fecha: cuenta.fecha, creado_el: ahora(), docenas: doc, pan_kg: kg,
      sugerido: p.faltan || cuenta.docenas, diferencia: p.faltan > 0, hacian_falta: cuenta.docenas,
      estado: 'en_cola', motivo: null, confirmado_el: null, a_mano: false,
    })
  }

  return {
    control,
    /** De quién es el pedido que se está atendiendo. */
    usar(token: string | null) {
      sesion = token ?? ''
    },
    trabajar,
    estado,
    /** undefined: la ruta no es de acá. `responder`: el cuerpo de Medialunas. */
    atender(metodo: string, p: string[], c: Record<string, unknown>, responder: () => unknown): { estado: number; cuerpo: unknown } | undefined {
      if (p[0] !== 'panaderia' || p[1] !== 'pedidos') return undefined
      if (metodo === 'GET' && p.length === 2) {
        trabajar()
        return { estado: 200, cuerpo: { pedidos: pedidos.slice(-100).reverse().map((x) => ({ ...x })) } }
      }
      if (metodo === 'POST' && p.length === 2) {
        pedir(c)
        return { estado: 201, cuerpo: responder() }
      }
      const uno = pedidos.find((x) => x.id === Number(p[2])) ?? d.no(404, 'no_existe', 'Ese pedido no existe.')
      if (metodo === 'POST' && p[3] === 'comprobar') {
        const dudoso = uno.estado === 'sin_respuesta' || uno.estado === 'enviado'
        if (dudoso && control.figura) resolver(uno, true, null)
        return { estado: 200, cuerpo: responder() }
      }
      if (metodo === 'POST' && p[3] === 'resolver') {
        if (typeof c.llego !== 'boolean') d.no(422, 'cuerpo_invalido', 'Revisá los datos.')
        if (uno.estado !== 'sin_respuesta' && uno.estado !== 'enviado') d.no(409, 'pedido_resuelto', 'Ese pedido ya está resuelto.')
        resolver(uno, c.llego, 'descartado', true)
        return { estado: 200, cuerpo: responder() }
      }
      return undefined
    },
  }
}
