/** Medialunas, mucamas y reclamos de la API simulada. El resto está en simulado.ts. */
import type { Estado, Tarea } from '../../src/api/tipos.ts'
import type { Limpiada, Medialunas, Mucama, Reclamo } from '../../src/api/tiposOperacion.ts'
import { diasEntre, esFecha, sumarDias } from '../../src/lib/fechas.ts'
import { crearPanaderia } from './panaderia.ts'

interface Noche { reserva_id: number; habitacion: string; entra_hoy: boolean; salida: string; estado: Estado }
interface Reservado {
  nombre: string
  grupo: number | null
  desayuno: boolean | null
  pax: number | null
  desayuno_personas: number | null
  /** Las personas del tipo designado o la capacidad de la habitación. */
  capacidad: number | null
}

export interface Dependencias {
  hoy: () => string
  /** La fecha de calendario de un instante. */
  dia: (momento: Date) => string
  momento: () => Date
  /** Los tramos activos con reserva que cubren esta noche, o que siguen adentro, en el orden de las habitaciones. */
  noches: () => Noche[]
  reserva: (id: number, habitacion: string) => Reservado
  habitacion: (numero: string) => string
  /** La reserva de quien está adentro. */
  ocupante: (habitacion: string) => { id: number; nombre: string } | null
  no: (estado: number, codigo: string, mensaje: string) => never
}

export function crearOperacion(d: Dependencias) {
  const mucamas: Mucama[] = []
  const reclamos: Reclamo[] = []
  let limpiezas: (Limpiada & { mucama_id: number | null })[] = []
  /** Por día de desayuno. */
  const pedidos = new Map<string, string>()
  let serie = 1
  const clave = (s: string) => s.normalize('NFD').replace(/[\p{M}\s]/gu, '').toLowerCase()

  const panaderia = crearPanaderia({
    momento: d.momento, no: d.no,
    cuenta: () => {
      const { fecha, docenas, pedido_el } = contar()
      return { fecha, docenas, pedido_el }
    },
  })
  function medialunas(): Medialunas {
    panaderia.trabajar()
    return { ...contar(), panaderia: panaderia.estado() }
  }

  function contar(): Medialunas {
    const hoy = d.hoy()
    const filas = d.noches().map((n) => ({ ...n, ...d.reserva(n.reserva_id, n.habitacion) }))
    const faltan: Medialunas['faltan'] = []
    const cuentan: Medialunas['cuentan'] = []
    const noCuentan: Medialunas['no_cuentan'] = []
    const grupos = new Set<string>()
    for (const f of filas) {
      const base = { reserva_id: f.reserva_id, habitaciones: [f.habitacion], nombre: f.nombre }
      if (f.estado === 'alojado' && f.salida <= hoy) noCuentan.push({ ...base, motivo: 'se_va_hoy' })
      else if (f.desayuno !== true) noCuentan.push({ ...base, motivo: f.desayuno === false ? 'sin_desayuno' : 'desayuno_sin_cargar' })
      else {
        // Sin número ni pax, esa habitación falta aunque las otras del grupo lo tengan.
        const sinDato = (x: typeof f) => x.desayuno_personas === null && x.pax === null
        const clave_ = `${f.grupo === null ? `r${f.reserva_id}` : `g${f.grupo}`} ${sinDato(f)}`
        if (grupos.has(clave_)) continue
        grupos.add(clave_)
        const juntas = filas.filter((x) => x.desayuno === true && sinDato(x) === sinDato(f) && !(x.estado === 'alojado' && x.salida <= hoy) && (f.grupo === null ? x.reserva_id === f.reserva_id : x.grupo === f.grupo))
        // Cada habitación suma las suyas; a las que no tienen número las cubre el pax, que es de todo el grupo.
        const suma = juntas.reduce((s, x) => s + (x.desayuno_personas ?? 0), 0)
        const personas = juntas.every((x) => x.desayuno_personas !== null) ? suma : Math.max(suma, ...juntas.map((x) => x.pax ?? 0))
        const fila = { ...base, habitaciones: juntas.map((x) => x.habitacion), estado: f.estado, entra_hoy: f.entra_hoy }
        if (personas) cuentan.push({ ...fila, personas, medialunas: personas * 2 })
        else faltan.push({ ...fila, capacidad: juntas.some((x) => x.capacidad === null) ? null : juntas.reduce((s, x) => s + (x.capacidad ?? 0), 0) })
      }
    }
    const personas = cuentan.reduce((s, c) => s + c.personas, 0)
    const total = personas * 2
    const docenas = Math.ceil(total / 12)
    const conocidas = personas + faltan.reduce((s, f) => s + (f.capacidad ?? 0), 0)
    return {
      fecha: sumarDias(hoy, 1), personas, medialunas: total, docenas, sobran: docenas * 12 - total,
      pedido_el: pedidos.get(sumarDias(hoy, 1)) ?? null,
      habitaciones_sin_personas: faltan.reduce((s, f) => s + f.habitaciones.length, 0),
      estimado: faltan.length ? { personas: conocidas, docenas: Math.ceil((conocidas * 2) / 12), sin_capacidad: faltan.filter((f) => f.capacidad === null).reduce((s, f) => s + f.habitaciones.length, 0) } : null,
      faltan, cuentan, no_cuentan: noCuentan,
    }
  }

  const porNombre = () => [...mucamas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  function nombreMucama(v: unknown, propia?: number): string {
    const n = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
    if (!n || n.length > 60) d.no(400, 'dato_invalido', 'El nombre tiene que tener entre 1 y 60 caracteres.')
    const otra = mucamas.find((m) => m.id !== propia && clave(m.nombre) === clave(n))
    if (otra) d.no(409, 'mucama_repetida', otra.activa ? `Ya está cargada ${otra.nombre}.` : `${otra.nombre} ya está cargada y dada de baja: volvé a darla de alta.`)
    return n
  }

  /** Los pendientes: urgentes antes, y después el más viejo. */
  const pendientes = () => reclamos.filter((r) => !r.resuelto_el).sort((a, b) => Number(b.urgente) - Number(a.urgente) || a.creado_el.localeCompare(b.creado_el) || a.id - b.id)
  function listar(q: URLSearchParams) {
    const estado = q.get('estado') || 'pendientes'
    const [habitacion, desde, hasta] = [q.get('habitacion'), q.get('desde'), q.get('hasta')]
    const resueltos = reclamos.filter((r) => r.resuelto_el).sort((a, b) => (b.resuelto_el ?? '').localeCompare(a.resuelto_el ?? '') || b.id - a.id)
    const lista = [...(estado === 'resueltos' ? [] : pendientes()), ...(estado === 'pendientes' ? [] : resueltos)].filter((r) => {
      const dia = d.dia(new Date(r.resuelto_el ?? r.creado_el))
      return (!habitacion || r.habitacion === habitacion) && (!desde || dia >= desde) && (!hasta || dia <= hasta)
    })
    return { pendientes: pendientes().length, reclamos: lista.slice(0, 500) }
  }

  function historial(q: URLSearchParams) {
    let [desde, hasta] = [q.get('desde') || null, q.get('hasta') || null]
    if (!desde && !hasta) [desde, hasta] = [sumarDias(d.hoy(), -6), d.hoy()]
    if (!desde || !hasta || !esFecha(desde) || !esFecha(hasta) || hasta < desde || diasEntre(desde, hasta) > 365) return d.no(400, 'dato_invalido', 'Revisá las fechas.')
    const [habitacion, mucama] = [q.get('habitacion'), q.get('mucama')]
    return {
      desde, hasta,
      limpiezas: limpiezas
        .filter((l) => l.fecha >= desde && l.fecha <= hasta && (!habitacion || l.habitacion === habitacion) && (!mucama || (mucama === 'sin' ? l.mucama_id === null : l.mucama_id === Number(mucama))))
        .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hecha_el ?? '').localeCompare(b.hecha_el ?? '') || a.id - b.id)
        .map(({ mucama_id, ...l }) => ({ ...l, quien: mucamas.find((m) => m.id === mucama_id)?.nombre ?? null })),
    }
  }

  return {
    panaderia,
    medialunas,
    /** Lo que va en el Tablero, sin las listas. */
    resumenMedialunas() {
      const { faltan: _f, cuentan: _c, no_cuentan: _n, ...resumen } = medialunas()
      return resumen
    },
    pendientes,
    deHabitacion: (h: string) => pendientes().filter((r) => r.habitacion === h),
    /** Comprueba la mucama antes de marcar. null: sin registrar. */
    mucama(v: unknown): number | null {
      if (v === null || v === undefined) return null
      const m = mucamas.find((x) => x.id === v && x.activa) ?? d.no(409, 'mucama_no_disponible', 'Esa mucama no está disponible.')
      return m.id
    },
    /** Devuelve el identificador con el que se la puede deshacer. */
    anotarLimpieza(habitacion: string, tipo: Tarea['tipo'], mucama_id: number | null): number {
      const id = serie++
      limpiezas.push({ id, fecha: d.hoy(), habitacion, tipo, mucama_id, quien: null, hecha_el: d.momento().toISOString() })
      return id
    },
    deshacerLimpieza(id: number) {
      limpiezas = limpiezas.filter((l) => l.id !== id)
    },
    quienLimpio(id: number): Pick<Tarea, 'quien' | 'hecha_el'> {
      const l = limpiezas.find((x) => x.id === id)
      return { quien: mucamas.find((m) => m.id === l?.mucama_id)?.nombre ?? null, hecha_el: l?.hecha_el ?? null }
    },
    /** undefined: la ruta no es de acá. */
    atender(metodo: string, p: string[], q: URLSearchParams, c: Record<string, unknown>): { estado: number; cuerpo?: unknown } | undefined {
      const ok = (cuerpo: unknown, estado = 200) => ({ estado, cuerpo })
      const ruta = `${metodo} ${p[0]}${p.length > 1 ? '/x' : ''}${p[2] ? `/${p[2]}` : ''}`
      const id = Number(p[1])
      // La respuesta de un cambio no adelanta al trabajador: recién enviado, el pedido vuelve en cola.
      const deLaPanaderia = panaderia.atender(metodo, p, c, () => ({ ...contar(), panaderia: panaderia.estado() }))
      if (deLaPanaderia) return deLaPanaderia
      if (ruta === 'GET medialunas') return ok(medialunas())
      if (ruta === 'PUT medialunas/x' && p[1] === 'pedido') {
        const { fecha, pedido } = c
        if (typeof fecha !== 'string' || !esFecha(fecha) || typeof pedido !== 'boolean') return d.no(422, 'cuerpo_invalido', 'Revisá los datos.')
        if (fecha !== medialunas().fecha) return d.no(409, 'pedido_de_otro_dia', 'El día cambió: revisá el pedido y marcalo de nuevo.')
        if (!pedido) pedidos.delete(fecha)
        else if (!pedidos.has(fecha)) pedidos.set(fecha, d.momento().toISOString())
        return ok(medialunas())
      }
      if (ruta === 'GET mucamas') return ok({ mucamas: porNombre() })
      if (ruta === 'POST mucamas') {
        const m = { id: serie++, nombre: nombreMucama(c.nombre), activa: true }
        mucamas.push(m)
        return ok(m, 201)
      }
      if (ruta === 'PATCH mucamas/x') {
        const m = mucamas.find((x) => x.id === id) ?? d.no(404, 'no_existe', 'Esa mucama no existe.')
        if (c.nombre === undefined && c.activa === undefined) d.no(400, 'dato_invalido', 'No hay nada para cambiar.')
        if (c.nombre !== undefined) m.nombre = nombreMucama(c.nombre, m.id)
        if (typeof c.activa === 'boolean') m.activa = c.activa
        return ok(m)
      }
      if (metodo === 'GET' && p[0] === 'limpieza' && p[1] === 'historial') return ok(historial(q))
      if (ruta === 'GET reclamos') return ok(listar(q))
      if (ruta === 'POST reclamos') {
        const habitacion = d.habitacion(typeof c.habitacion === 'string' ? c.habitacion : '')
        const texto = typeof c.texto === 'string' ? c.texto.trim() : ''
        if (!texto || texto.length > 500) d.no(400, 'dato_invalido', 'El texto tiene que tener entre 1 y 500 caracteres.')
        const o = d.ocupante(habitacion)
        const r: Reclamo = { id: serie++, habitacion, texto, urgente: c.urgente === true, reserva_id: o?.id ?? null, huesped: o?.nombre ?? null, creado_el: d.momento().toISOString(), resuelto_el: null }
        reclamos.push(r)
        return ok(r, 201)
      }
      if (ruta === 'POST reclamos/x/resolver' || ruta === 'POST reclamos/x/reabrir') {
        const r = reclamos.find((x) => x.id === id) ?? d.no(404, 'no_existe', 'Ese reclamo no existe.')
        r.resuelto_el = p[2] === 'reabrir' ? null : r.resuelto_el ?? d.momento().toISOString()
        return ok(r)
      }
      return undefined
    },
  }
}
