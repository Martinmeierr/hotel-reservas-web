import { useRef, useState, type FormEvent } from 'react'
import { ErrorApi, esIncierto, mensajeDe } from '../api/cliente.ts'
import { useAlta, useDisponibilidad, useEdicion } from '../api/consultas.ts'
import type { AltaReserva, EdicionReserva, Estacionamiento, Medio, Origen, ReservaDetalle } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoPesos } from '../componentes/CampoPesos.tsx'
import { Campo, Dialogo } from '../componentes/Partes.tsx'
import { diasEntre, fechaUtil, rangoUtil, sumarDias } from '../lib/fechas.ts'
import { leerPesos, miles } from '../lib/plata.ts'
import { plural } from '../lib/texto.ts'
import { ESTACIONAMIENTOS, MEDIOS, ORIGENES, SIN_CARGAR, textoChoque } from '../lib/textos.ts'
import { opcionHabitacion, revisar, type Resultado } from './validarReserva.ts'

interface Props {
  reserva?: ReservaDetalle
  habitacion?: string | undefined
  entrada?: string | undefined
  hoy: string
  alCerrar: () => void
  alGuardar: (r: ReservaDetalle) => void
}

interface Borrador {
  entrada: string
  salida: string
  habitacion: string
  nombre: string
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

/** Una seña vacía vale 0; una que no se entiende, null. */
const importe = (t: string) => (t.trim() === '' ? 0 : leerPesos(t))

function errorServidor(e: unknown, esAlta: boolean): Resultado {
  if (esIncierto(e)) {
    return {
      tono: 'bad', fuerte: 'No sabemos si se guardó.',
      resto: esAlta ? 'La reserva pudo haberse guardado: revisá Reservas antes de repetirla.' : 'Los cambios pudieron haberse guardado. Volver a guardarlos no los duplica.',
    }
  }
  if (e instanceof ErrorApi && e.choque) return { tono: 'bad', fuerte: 'No se guardó.', resto: textoChoque(e.choque) }
  return { tono: 'bad', fuerte: 'No se guardó.', resto: mensajeDe(e) }
}

export function FormReserva({ reserva: r, habitacion: habInicial = '', entrada: entradaInicial, hoy, alCerrar, alGuardar }: Props) {
  const [d, setD] = useState<Borrador>(() => ({
    entrada: r?.entrada ?? entradaInicial ?? hoy,
    salida: r?.salida ?? sumarDias(entradaInicial ?? hoy, 1),
    habitacion: r?.habitacion ?? habInicial,
    nombre: r?.nombre ?? '',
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
  /** null mientras nadie lo tocó: ahí manda la tarifa sugerida. */
  const [monto, setMonto] = useState<string | null>(r ? miles(r.monto) : null)
  const [error, setError] = useState<Resultado | null>(null)
  const enviando = useRef(false)
  const nombre = useRef<HTMLInputElement>(null)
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
  const noches = rangoUtil(d.entrada, d.salida) ? diasEntre(d.entrada, d.salida) : 0
  const sugerido = elegida?.tarifa_base != null && noches > 0 ? elegida.tarifa_base * noches : null
  const montoTexto = monto ?? (sugerido === null ? '' : miles(sugerido))

  const revision: Resultado = disponibilidad.isError && controla && !habitaciones
    ? { tono: 'bad', fuerte: 'No se pudo controlar la disponibilidad.', resto: mensajeDe(disponibilidad.error) }
    : revisar({
        entrada: d.entrada, salida: d.salida, habitacion: d.habitacion, monto: montoTexto.trim() === '' ? undefined : leerPesos(montoTexto), sena: importe(d.sena), pagado: r?.pagado ?? 0,
        habitaciones: controla ? habitaciones : null,
      })
  const mensaje = error ?? revision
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

  /** Sin cargar no viaja: para la API, ausente es «no cambia». */
  const servicios = { ...(d.desayuno && { desayuno: d.desayuno === 'si' }), ...(d.estacionamiento && { estacionamiento: d.estacionamiento }) }

  function cambios(): EdicionReserva {
    if (!r) return {}
    const nuevo = {
      nombre: d.nombre.trim(), telefono: d.telefono.trim(), documento: d.documento.trim(), codigo_externo: d.codigo_externo.trim(), notas: d.notas.trim(),
      entrada: d.entrada, salida: d.salida, habitacion: d.habitacion, monto: leerPesos(montoTexto) ?? r.monto, ...(d.origen && { origen: d.origen }), ...servicios,
    }
    return Object.fromEntries(Object.entries(nuevo).filter(([k, v]) => v !== r[k as keyof ReservaDetalle]))
  }

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (enviando.current || revision.tono !== 'ok') return
    if (!d.nombre.trim()) {
      setError({ tono: 'bad', fuerte: 'Falta el nombre y apellido.', resto: '' })
      nombre.current?.focus()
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
          habitacion: d.habitacion, nombre: d.nombre.trim(), entrada: d.entrada, salida: d.salida, monto: leerPesos(montoTexto) ?? 0,
          ...(d.telefono.trim() && { telefono: d.telefono.trim() }),
          ...(d.documento.trim() && { documento: d.documento.trim() }),
          ...(sena > 0 && { sena, medio_sena: d.medio }),
          ...(d.origen && { origen: d.origen }),
          ...(d.codigo_externo.trim() && { codigo_externo: d.codigo_externo.trim() }),
          ...(d.notas.trim() && { notas: d.notas.trim() }),
          ...servicios,
        }
        guardada = await alta.mutateAsync(cuerpo)
      }
      avisar(`Reserva guardada: habitación ${guardada.habitacion}, ${plural(guardada.noches, 'noche')}`)
      alGuardar(guardada)
    } catch (err) {
      setError(errorServidor(err, !r))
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
              {(id) => <input id={id} type="date" required disabled={cerrada} min={alojado ? hoy : undefined} value={d.salida} onChange={(e) => poner({ salida: e.target.value })} />}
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
                  {opciones.map((h) => <option key={h.numero} value={h.numero} disabled={!h.libre}>{opcionHabitacion(h)}</option>)}
                </select>
              )}
            </Campo>
            <Campo ancho etiqueta="Nombre y apellido">
              {(id) => <input ref={nombre} id={id} autoComplete="off" required maxLength={200} value={d.nombre} onChange={(e) => poner({ nombre: e.target.value })} />}
            </Campo>
            <Campo etiqueta="Teléfono">
              {(id) => <input id={id} type="tel" autoComplete="off" maxLength={60} value={d.telefono} onChange={(e) => poner({ telefono: e.target.value })} />}
            </Campo>
            <Campo etiqueta="Documento">
              {(id) => <input id={id} autoComplete="off" maxLength={60} value={d.documento} onChange={(e) => poner({ documento: e.target.value })} />}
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
            <Campo etiqueta="Desayuno">
              {(id) => (
                <select id={id} value={d.desayuno} onChange={(e) => poner({ desayuno: e.target.value as Borrador['desayuno'] })}>
                  {r?.desayuno == null && <option value="">{SIN_CARGAR}</option>}
                  <option value="si">Sí</option>
                  <option value="no">No</option>
                </select>
              )}
            </Campo>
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
