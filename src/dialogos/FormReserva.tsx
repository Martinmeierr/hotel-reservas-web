import { useRef, useState, type FormEvent } from 'react'
import { ErrorApi, esIncierto, mensajeDe } from '../api/cliente.ts'
import { useAlta, useDisponibilidad, useEdicion } from '../api/consultas.ts'
import type { AltaReserva, EdicionReserva, Estacionamiento, Medio, Origen, ReservaDetalle } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoPesos } from '../componentes/CampoPesos.tsx'
import { Campo, Dialogo } from '../componentes/Partes.tsx'
import { corta, diasEntre, esFecha, fechaUtil, rangoUtil, sumarDias } from '../lib/fechas.ts'
import { leerPesos, miles } from '../lib/plata.ts'
import { enumerar, plural } from '../lib/texto.ts'
import { ESTACIONAMIENTOS, MEDIOS, ORIGENES, SIN_CARGAR, textoChoque } from '../lib/textos.ts'
import { opcionHabitacion, revisar, type Resultado } from './validarReserva.ts'

interface Props {
  reserva?: ReservaDetalle
  habitacion?: string | undefined
  entrada?: string | undefined
  hoy: string
  /** La del calendario, para la salida y la fecha de nacimiento. */
  fecha: string
  alCerrar: () => void
  alGuardar: (r: ReservaDetalle) => void
}

interface Borrador {
  entrada: string
  salida: string
  habitacion: string
  /** Sólo en el alta: las que se reservan junto con `habitacion`. */
  otras: string[]
  nombre: string
  apellido: string
  fecha_nacimiento: string
  patente: string
  pax: string
  hora_entrada: string
  hora_salida: string
  desayuno_personas: string
  telefono: string
  documento: string
  sena: string
  medio: Medio
  origen: Origen | ''
  codigo_externo: string
  notas: string
  desayuno: 'si' | 'no' | ''
  estacionamiento: Estacionamiento | ''
}

const MAX_HABITACIONES = 10
/** Los que la API no deja volver a vaciar una vez cargados. */
const FIJOS = ['fecha_nacimiento', 'pax', 'hora_entrada', 'hora_salida', 'desayuno_personas'] as const
const persona = (t: string) => (/^\d{1,2}$/.test(t.trim()) ? Number(t) : 0)

/** Qué corregir en los datos opcionales, y en qué campo. */
function revisarOpcionales(d: Borrador, r: ReservaDetalle | undefined, fecha: string, form: HTMLFormElement): { campo: string; que: string } | null {
  for (const [campo, que] of [['fecha_nacimiento', 'la fecha de nacimiento'], ['hora_entrada', 'la hora de entrada'], ['hora_salida', 'la hora de salida']] as const) {
    // A medio escribir, el navegador lo entrega vacío: sin esto se perdería callado.
    const e = form.elements.namedItem(campo)
    if (e instanceof HTMLInputElement && e.validity.badInput) return { campo, que: `Terminá de escribir ${que}, o borrala.` }
  }
  if (d.fecha_nacimiento && (!esFecha(d.fecha_nacimiento) || d.fecha_nacimiento < '1900-01-01' || d.fecha_nacimiento > fecha)) return { campo: 'fecha_nacimiento', que: 'Revisá la fecha de nacimiento.' }
  for (const [campo, que] of [['pax', 'Pax'], ['desayuno_personas', 'Desayuno para cuántos']] as const) {
    if (campo === 'desayuno_personas' && d.desayuno !== 'si') continue
    const n = persona(d[campo])
    if (d[campo].trim() && (n < 1 || n > 50)) return { campo, que: `${que}: va un número de 1 a 50.` }
  }
  const vaciado = r && FIJOS.find((c) => r[c] !== null && !d[c].trim() && !(c === 'desayuno_personas' && d.desayuno !== 'si'))
  return vaciado ? { campo: vaciado, que: 'Una vez cargado no se puede dejar vacío: corregilo o dejá el que estaba.' } : null
}

/** Una seña vacía vale 0; una que no se entiende, null. */
const importe = (t: string) => (t.trim() === '' ? 0 : leerPesos(t))

const PUEDE_SER_ESA = 'Puede ser la reserva que acabás de cargar: revisá Reservas antes de elegir otra habitación.'

/** `repetida`: el intento anterior quedó sin respuesta y era por estas mismas habitaciones. */
function errorServidor(e: unknown, esAlta: boolean, repetida: boolean): Resultado {
  if (esIncierto(e)) {
    return {
      tono: 'bad', fuerte: 'No sabemos si se guardó.',
      resto: esAlta ? 'La reserva pudo haberse guardado: revisá Reservas antes de repetirla.' : 'Los cambios pudieron haberse guardado. Volver a guardarlos no los duplica.',
    }
  }
  if (repetida && e instanceof ErrorApi && e.estado === 409 && e.codigo !== 'fuera_de_servicio' && e.choque?.reserva_id !== null) {
    return { tono: 'bad', fuerte: 'Este intento no se guardó.', resto: `${e.choque ? textoChoque(e.choque) : mensajeDe(e)} ${PUEDE_SER_ESA}` }
  }
  if (e instanceof ErrorApi && e.choque) return { tono: 'bad', fuerte: 'No se guardó.', resto: textoChoque(e.choque) }
  return { tono: 'bad', fuerte: 'No se guardó.', resto: mensajeDe(e) }
}

export function FormReserva({ reserva: r, habitacion: habInicial = '', entrada: entradaInicial, hoy, fecha, alCerrar, alGuardar }: Props) {
  const [d, setD] = useState<Borrador>(() => ({
    entrada: r?.entrada ?? entradaInicial ?? hoy,
    salida: r?.salida ?? sumarDias(entradaInicial ?? hoy, 1),
    habitacion: r?.habitacion ?? habInicial,
    otras: [],
    nombre: r?.nombre ?? '',
    apellido: r?.apellido ?? '',
    fecha_nacimiento: r?.fecha_nacimiento ?? '',
    patente: r?.patente ?? '',
    pax: String(r?.pax ?? ''),
    hora_entrada: r ? (r.hora_entrada ?? '') : '14:00',
    hora_salida: r ? (r.hora_salida ?? '') : '10:00',
    desayuno_personas: String(r?.desayuno_personas ?? ''),
    telefono: r?.telefono ?? '',
    documento: r?.documento ?? '',
    sena: '',
    medio: 'efectivo',
    origen: r?.origen ?? '',
    codigo_externo: r?.codigo_externo ?? '',
    notas: r?.notas ?? '',
    desayuno: r?.desayuno == null ? '' : r.desayuno ? 'si' : 'no',
    estacionamiento: r?.estacionamiento ?? '',
  }))
  // A las 10 el alta que nadie fechó pasa al día nuevo: si no, guardaría una noche que ya terminó.
  const [dia, setDia] = useState(hoy)
  if (dia !== hoy) {
    setDia(hoy)
    if (!r && !entradaInicial && d.entrada === dia && d.salida === sumarDias(dia, 1)) setD({ ...d, entrada: hoy, salida: sumarDias(hoy, 1) })
  }
  /** null mientras nadie lo tocó: ahí manda la tarifa sugerida. */
  const [monto, setMonto] = useState<string | null>(r ? miles(r.monto) : null)
  const [error, setError] = useState<Resultado | null>(null)
  /** Las habitaciones de un alta que quedó sin respuesta: pudo haberse guardado. */
  const [dudosas, setDudosas] = useState<string[]>([])
  const enviando = useRef(false)
  const nombre = useRef<HTMLInputElement>(null)
  const comprobante = useRef<HTMLDetailsElement>(null)
  const alta = useAlta()
  const edicion = useEdicion(r?.id ?? 0)

  const alojado = r?.estado === 'alojado'
  const cerrada = r?.estado === 'finalizada'
  const variosTramos = (r?.tramos.length ?? 1) > 1
  const movida = !r || d.entrada !== r.entrada || d.salida !== r.salida || d.habitacion !== r.habitacion
  // Con varias habitaciones cada tramo se controla por separado, y eso lo hace la base.
  const controla = movida && !variosTramos

  const disponibilidad = useDisponibilidad(controla ? d.entrada : '', d.salida, r?.id ?? null)
  const habitaciones = !disponibilidad.isPlaceholderData ? disponibilidad.data?.habitaciones : undefined
  const opciones = disponibilidad.data?.habitaciones ?? []
  const elegida = opciones.find((h) => h.numero === d.habitacion)
  const todas = [d.habitacion, ...d.otras]
  const tarifas = todas.map((n) => opciones.find((h) => h.numero === n)?.tarifa_base ?? null)
  const noches = rangoUtil(d.entrada, d.salida) ? diasEntre(d.entrada, d.salida) : 0
  const sugerido = noches > 0 && tarifas.every((t) => t !== null) ? tarifas.reduce((s, t) => s + t, 0) * noches : null
  const montoTexto = monto ?? (sugerido === null ? '' : miles(sugerido))

  const revision: Resultado = disponibilidad.isError && controla && !habitaciones
    ? { tono: 'bad', fuerte: 'No se pudo controlar la disponibilidad.', resto: mensajeDe(disponibilidad.error) }
    : revisar({
        entrada: d.entrada, salida: d.salida, salidaMinima: alojado && d.salida !== r.salida ? fecha : undefined, habitacion: d.habitacion, otras: d.otras, monto: montoTexto.trim() === '' ? undefined : leerPesos(montoTexto), sena: importe(d.sena), pagado: r?.pagado ?? 0,
        habitaciones: controla ? habitaciones : null,
      })
  const ocupadaPorEsa = opciones.some((h) => !h.libre && h.choque && h.choque.reserva_id !== null && todas.includes(h.numero) && dudosas.includes(h.numero))
  const mensaje = error ?? (ocupadaPorEsa && revision.tono === 'bad' ? { ...revision, resto: `${revision.resto} ${PUEDE_SER_ESA}` } : revision)
  const guardando = alta.isPending || edicion.isPending

  function poner(cambio: Partial<Borrador>) {
    setError(null)
    setD((antes) => {
      const n = { ...antes, ...cambio }
      // Correr la entrada más allá de la salida deja una noche en vez de un error.
      if (cambio.entrada && fechaUtil(n.entrada) && n.salida <= n.entrada) n.salida = sumarDias(n.entrada, 1)
      return n
    })
  }

  /** Lo vacío no viaja: para la API, ausente es «no cambia». */
  const opcionales = {
    ...(d.desayuno && { desayuno: d.desayuno === 'si' }),
    ...(d.desayuno === 'si' && d.desayuno_personas.trim() && { desayuno_personas: persona(d.desayuno_personas) }),
    ...(d.estacionamiento && { estacionamiento: d.estacionamiento }),
    ...(d.fecha_nacimiento && { fecha_nacimiento: d.fecha_nacimiento }),
    ...(d.pax.trim() && { pax: persona(d.pax) }),
    ...(d.hora_entrada && { hora_entrada: d.hora_entrada }),
    ...(d.hora_salida && { hora_salida: d.hora_salida }),
  }

  function cambios(): EdicionReserva {
    if (!r) return {}
    const nuevo = {
      nombre: d.nombre.trim(), apellido: d.apellido.trim(), patente: d.patente.trim().toUpperCase(), telefono: d.telefono.trim(), documento: d.documento.trim(), codigo_externo: d.codigo_externo.trim(), notas: d.notas.trim(),
      entrada: d.entrada, salida: d.salida, habitacion: d.habitacion, monto: leerPesos(montoTexto) ?? r.monto, ...(d.origen && { origen: d.origen }), ...opcionales,
    }
    return Object.fromEntries(Object.entries(nuevo).filter(([k, v]) => v !== r[k as keyof ReservaDetalle]))
  }

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enviando.current || revision.tono !== 'ok') return
    if (!d.nombre.trim()) {
      setError({ tono: 'bad', fuerte: 'Falta el nombre.', resto: '' })
      nombre.current?.focus()
      return
    }
    const falta = revisarOpcionales(d, r, fecha, e.currentTarget)
    if (falta) {
      setError({ tono: 'bad', fuerte: 'No se puede guardar.', resto: falta.que })
      const campo = e.currentTarget.elements.namedItem(falta.campo)
      if (comprobante.current?.contains(campo as Node)) comprobante.current.open = true
      if (campo instanceof HTMLElement) campo.focus()
      return
    }
    enviando.current = true
    setError(null)
    try {
      let guardada: ReservaDetalle
      if (r) {
        const c = cambios()
        if (!Object.keys(c).length) {
          alGuardar(r)
          return
        }
        guardada = await edicion.mutateAsync(c)
      } else {
        const sena = importe(d.sena) ?? 0
        const cuerpo: AltaReserva = {
          ...(d.otras.length ? { habitaciones: todas } : { habitacion: d.habitacion }), nombre: d.nombre.trim(), entrada: d.entrada, salida: d.salida, monto: leerPesos(montoTexto) ?? 0,
          ...(d.apellido.trim() && { apellido: d.apellido.trim() }),
          ...(d.patente.trim() && { patente: d.patente.trim() }),
          ...(d.telefono.trim() && { telefono: d.telefono.trim() }),
          ...(d.documento.trim() && { documento: d.documento.trim() }),
          ...(sena > 0 && { sena, medio_sena: d.medio }),
          ...(d.origen && { origen: d.origen }),
          ...(d.codigo_externo.trim() && { codigo_externo: d.codigo_externo.trim() }),
          ...(d.notas.trim() && { notas: d.notas.trim() }),
          ...opcionales,
        }
        guardada = await alta.mutateAsync(cuerpo)
      }
      avisar(`Reserva guardada: ${d.otras.length ? `habitaciones ${enumerar(todas)}` : `habitación ${guardada.habitacion}`}, ${plural(guardada.noches, 'noche')}`)
      alGuardar(guardada)
    } catch (err) {
      if (!r && esIncierto(err)) setDudosas((l) => [...l, ...todas])
      setError(errorServidor(err, !r, todas.some((h) => dudosas.includes(h))))
    } finally {
      enviando.current = false
    }
  }

  return (
    <Dialogo titulo={r ? 'Editar reserva' : 'Nueva reserva'} alCerrar={alCerrar} ocupado={guardando}>
      <form onSubmit={(e) => void guardar(e)} noValidate>
        <div className="db">
          <div className="fg">
            <Campo etiqueta="Entrada">
              {(id) => <input id={id} type="date" required disabled={alojado || cerrada} value={d.entrada} onChange={(e) => poner({ entrada: e.target.value })} />}
            </Campo>
            <Campo etiqueta="Salida">
              {(id) => <input id={id} type="date" required disabled={cerrada} min={alojado ? fecha : undefined} value={d.salida} onChange={(e) => poner({ salida: e.target.value })} />}
            </Campo>
            <Campo
              ancho
              etiqueta="Habitación (solo se pueden elegir las libres en esas fechas)"
              ayuda={alojado || (variosTramos && !cerrada) ? 'Para pasarlo a otra, usá «Cambiar de habitación» en la reserva.' : undefined}
            >
              {(id) => (
                <select id={id} disabled={alojado || cerrada || variosTramos} value={d.habitacion} onChange={(e) => poner({ habitacion: e.target.value })}>
                  <option value="">Elegir habitación…</option>
                  {d.habitacion && !elegida && <option value={d.habitacion}>{d.habitacion}</option>}
                  {opciones.map((h) => <option key={h.numero} value={h.numero} disabled={!h.libre || d.otras.includes(h.numero)}>{opcionHabitacion(h)}</option>)}
                </select>
              )}
            </Campo>
            {d.otras.map((n, i) => {
              const cambiar = (l: string[]) => poner({ otras: [...d.otras.slice(0, i), ...l, ...d.otras.slice(i + 1)] })
              return (
                <Campo key={i} ancho etiqueta={`Habitación ${i + 2}`}>
                  {(id) => (
                    <div className="con-boton">
                      <select id={id} value={n} onChange={(e) => cambiar([e.target.value])}>
                        <option value="">Elegir habitación…</option>
                        {n && !opciones.some((h) => h.numero === n) && <option value={n}>{n}</option>}
                        {opciones.map((h) => <option key={h.numero} value={h.numero} disabled={!h.libre || (h.numero !== n && todas.includes(h.numero))}>{opcionHabitacion(h)}</option>)}
                      </select>
                      <button type="button" className="btn" aria-label={`Quitar la habitación ${i + 2}`} onClick={() => cambiar([])}>Quitar</button>
                    </div>
                  )}
                </Campo>
              )
            })}
            {!r && d.habitacion && !todas.includes('') && todas.length < MAX_HABITACIONES && (
              <div className="w"><button type="button" className="enlace" onClick={() => poner({ otras: [...d.otras, ''] })}>Agregar otra habitación</button></div>
            )}
            <Campo etiqueta="Nombre">
              {(id) => <input ref={nombre} id={id} autoComplete="off" required maxLength={200} value={d.nombre} onChange={(e) => poner({ nombre: e.target.value })} />}
            </Campo>
            <Campo etiqueta="Apellido">
              {(id) => <input id={id} autoComplete="off" maxLength={200} value={d.apellido} onChange={(e) => poner({ apellido: e.target.value })} />}
            </Campo>
            <Campo etiqueta="Teléfono">
              {(id) => <input id={id} type="tel" autoComplete="off" maxLength={60} value={d.telefono} onChange={(e) => poner({ telefono: e.target.value })} />}
            </Campo>
            <Campo etiqueta="Pax" ayuda="Cuántas personas se alojan. Sale en el comprobante.">
              {(id) => <input id={id} name="pax" inputMode="numeric" autoComplete="off" maxLength={2} value={d.pax} onChange={(e) => poner({ pax: e.target.value })} />}
            </Campo>
            <CampoPesos etiqueta="Monto total ($)" disabled={cerrada} valor={montoTexto} alCambiar={(v) => { setError(null); setMonto(v) }} />
            {!r && <CampoPesos etiqueta="Seña recibida ($)" valor={d.sena} alCambiar={(v) => poner({ sena: v })} />}
            {!r && (
              <Campo etiqueta="Medio de la seña">
                {(id) => (
                  <select id={id} disabled={!importe(d.sena)} value={d.medio} onChange={(e) => poner({ medio: e.target.value as Medio })}>
                    {MEDIOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                )}
              </Campo>
            )}
            {d.otras.length > 0 && <p className="hint w">El monto y la seña son el total de las {todas.length} habitaciones.</p>}
            <Campo etiqueta="Desayuno">
              {(id) => (
                <select id={id} value={d.desayuno} onChange={(e) => poner({ desayuno: e.target.value as Borrador['desayuno'] })}>
                  {r?.desayuno == null && <option value="">{SIN_CARGAR}</option>}
                  <option value="si">Sí</option>
                  <option value="no">No</option>
                </select>
              )}
            </Campo>
            {d.desayuno === 'si' && (
              <Campo etiqueta="Desayuno para cuántos">
                {(id) => <input id={id} name="desayuno_personas" inputMode="numeric" autoComplete="off" maxLength={2} value={d.desayuno_personas} onChange={(e) => poner({ desayuno_personas: e.target.value })} />}
              </Campo>
            )}
            <Campo etiqueta="Estacionamiento">
              {(id) => (
                <select id={id} value={d.estacionamiento} onChange={(e) => poner({ estacionamiento: e.target.value as Borrador['estacionamiento'] })}>
                  {r?.estacionamiento == null && <option value="">{SIN_CARGAR}</option>}
                  {ESTACIONAMIENTOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              )}
            </Campo>
            <Campo etiqueta="Por dónde llegó">
              {(id) => (
                <select id={id} disabled={alojado || cerrada} value={d.origen} onChange={(e) => poner({ origen: e.target.value as Origen })}>
                  {!r?.origen && <option value="">Sin indicar</option>}
                  {ORIGENES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              )}
            </Campo>
            <Campo etiqueta="Código externo">
              {(id) => <input id={id} disabled={alojado || cerrada} autoComplete="off" maxLength={60} value={d.codigo_externo} onChange={(e) => poner({ codigo_externo: e.target.value })} />}
            </Campo>
            <Campo etiqueta="Notas" ancho={Boolean(r)}>
              {(id) => <input id={id} autoComplete="off" maxLength={1000} value={d.notas} onChange={(e) => poner({ notas: e.target.value })} />}
            </Campo>
          </div>
          <details ref={comprobante} className="opcional" open={r !== undefined}>
            <summary><b>Datos para el comprobante</b> <small>Opcionales, se pueden completar después</small></summary>
            <div className="fg">
              <Campo etiqueta="Documento">
                {(id) => <input id={id} name="documento" autoComplete="off" maxLength={60} value={d.documento} onChange={(e) => poner({ documento: e.target.value })} />}
              </Campo>
              <Campo etiqueta="Fecha de nacimiento">
                {(id) => <input id={id} name="fecha_nacimiento" type="date" autoComplete="off" min="1900-01-01" max={fecha} value={d.fecha_nacimiento} onChange={(e) => poner({ fecha_nacimiento: e.target.value })} />}
              </Campo>
              <Campo etiqueta="Patente">
                {(id) => <input id={id} name="patente" autoComplete="off" maxLength={20} value={d.patente} onChange={(e) => poner({ patente: e.target.value })} />}
              </Campo>
              <Campo etiqueta="Hora de entrada">
                {(id) => <input id={id} name="hora_entrada" type="time" autoComplete="off" value={d.hora_entrada} onChange={(e) => poner({ hora_entrada: e.target.value })} />}
              </Campo>
              <Campo etiqueta="Hora de salida">
                {(id) => <input id={id} name="hora_salida" type="time" autoComplete="off" value={d.hora_salida} onChange={(e) => poner({ hora_salida: e.target.value })} />}
              </Campo>
            </div>
          </details>
          {/* De 00:00 a 10:00 se propone la noche que está terminando: sirve para el que llega de madrugada, no para el de la mañana. */}
          {!r && hoy < fecha && d.entrada === hoy && d.salida === fecha && (
            <div className="msg info">
              <b>Esta noche termina hoy a las 10.</b> Si llega ahora y se queda la noche que viene, la entrada es el {corta(fecha)}.
              <div><button type="button" className="btn sm" onClick={() => poner({ entrada: fecha, salida: sumarDias(fecha, 1) })}>Poner entrada el {corta(fecha)}</button></div>
            </div>
          )}
          <div className={`msg ${mensaje.tono}`} role="status"><b>{mensaje.fuerte}</b> {mensaje.resto}</div>
        </div>
        <div className="df">
          <button type="button" className="btn" disabled={guardando} onClick={alCerrar}>Cancelar</button>
          <button className="cta" disabled={guardando || revision.tono !== 'ok'}>{guardando ? 'Guardando…' : 'Guardar reserva'}</button>
        </div>
      </form>
    </Dialogo>
  )
}
