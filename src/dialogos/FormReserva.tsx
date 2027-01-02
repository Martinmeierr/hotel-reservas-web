import { Fragment, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react'
import { ErrorApi, esIncierto, mensajeDe } from '../api/cliente.ts'
import { admiteDesignar, useAlta, useDisponibilidad, useEdicion, useHabitaciones, useTipos } from '../api/consultas.ts'
import type { AltaReserva, ChoqueHorario, EdicionReserva, Estacionamiento, Medio, Origen, ReservaDetalle } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoPesos } from '../componentes/CampoPesos.tsx'
import { CampoTexto } from '../componentes/CampoTexto.tsx'
import { PieChoque, SE_PISA } from '../componentes/ChoqueHorario.tsx'
import { BotonCancelar, Dialogo } from '../componentes/Dialogo.tsx'
import { EntradaHora } from '../componentes/EntradaHora.tsx'
import { EntradaFecha } from '../componentes/EntradaFecha.tsx'
import { aLaVista, Campo } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { vigentes } from '../lib/comprobante.ts'
import { corta, diasEntre, esFecha, fechaUtil, rangoUtil, sumarDias } from '../lib/fechas.ts'
import { adicionalDe, HABITUAL, horarioDe } from '../lib/horarios.ts'
import { ayudaPax, completarPax, EJEMPLO_PAX, contar, escribirPax, paxGuardado, type Linea, type Pax } from '../lib/pax.ts'
import { leerImporte, miles, pesos } from '../lib/plata.ts'
import { enumerar, plural } from '../lib/texto.ts'
import { ESTACIONAMIENTOS, MEDIOS, ORIGENES, SIN_CARGAR, textoChoque } from '../lib/textos.ts'
import { opcionHabitacion, revisar, type Resultado } from './validarReserva.ts'

interface Props {
  reserva?: ReservaDetalle
  habitacion?: string | undefined
  entrada?: string | undefined
  hoy: string
  /** De 00:00 a 6:00 se propone la noche que está terminando: la del que llega de madrugada. */
  madrugada?: boolean
  /** La del calendario, para la salida y la fecha de nacimiento. */
  fecha: string
  alCerrar: () => void
  alGuardar: (r: ReservaDetalle) => void
  /** La otra reserva de un choque de horarios. */
  alVer: (id: number) => void
}

interface Borrador {
  entrada: string
  salida: string
  habitacion: string
  /** Sólo en el alta: las que se reservan junto con `habitacion`. */
  otras: string[]
  /** Una por habitación, en el orden de `habitacion` y `otras`. Vacía: se toma como lo que es. */
  designaciones: string[]
  nombre: string
  apellido: string
  fecha_nacimiento: string
  patente: string
  pax: Pax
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
const FIJOS = ['fecha_nacimiento', 'hora_entrada', 'hora_salida', 'desayuno_personas'] as const
const persona = (t: string) => (/^\d{1,2}$/.test(t.trim()) ? Number(t) : 0)

/** Qué corregir en los datos opcionales, y en qué campo. */
function revisarOpcionales(d: Borrador, r: ReservaDetalle | undefined, fecha: string, paxFijo: boolean, form: HTMLFormElement): { campo: string; que: string } | null {
  for (const [campo, que] of [['fecha_nacimiento', 'la fecha de nacimiento: va día/mes/año'], ['hora_entrada', 'la hora de entrada: va de 00:00 a 23:59'], ['hora_salida', 'la hora de salida: va de 00:00 a 23:59']] as const) {
    // A medio escribir, el campo lo entrega vacío: sin esto se perdería callado.
    const e = form.elements.namedItem(campo)
    if (e instanceof HTMLInputElement && e.validity.customError) return { campo, que: `Revisá ${que}.` }
  }
  if (d.fecha_nacimiento && (!esFecha(d.fecha_nacimiento) || d.fecha_nacimiento < '1900-01-01' || d.fecha_nacimiento > fecha)) return { campo: 'fecha_nacimiento', que: 'Revisá la fecha de nacimiento.' }
  for (const [campo, que, texto] of [['pax', 'Pax', d.pax.texto], ['desayuno_personas', 'Desayuno para cuántos', d.desayuno === 'si' ? d.desayuno_personas : '']] as const) {
    const n = persona(texto)
    if (texto.trim() && (n < 1 || n > 50)) return { campo, que: `${que}: va un número de 1 a 50.` }
  }
  const vaciado = r && (paxFijo && r.pax !== null && !d.pax.texto.trim() ? 'pax' : FIJOS.find((c) => r[c] !== null && !d[c].trim() && !(c === 'desayuno_personas' && d.desayuno !== 'si')))
  return vaciado ? { campo: vaciado, que: 'Una vez cargado no se puede dejar vacío: corregilo o dejá el que estaba.' } : null
}

/** Una seña vacía vale 0; una que no se entiende, null. */
const importe = (t: string) => (t.trim() === '' ? 0 : leerImporte(t))

const PUEDE_SER_ESA = 'Puede ser la reserva que acabás de cargar: revisá Reservas antes de elegir otra habitación.'

/** Un grupo del formulario. `nota` acompaña al título; con poco ancho, baja debajo de sus campos. */
function GrupoCampos({ titulo, nota, grilla, children }: { titulo: string; nota?: ReactNode; grilla?: Ref<HTMLDivElement>; children: ReactNode }) {
  const id = useId()
  return (
    <section className="mdl-grp" aria-labelledby={id}>
      <h3 id={id}>{titulo}</h3>
      <div ref={grilla} className="mdl-g">{children}</div>
      <div className="mdl-nota">{nota}</div>
    </section>
  )
}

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

export function FormReserva({ reserva: r, habitacion: habInicial = '', entrada: entradaInicial, hoy, madrugada = false, fecha, alCerrar, alGuardar, alVer }: Props) {
  const propuesta = madrugada ? sumarDias(hoy, -1) : hoy
  const [d, setD] = useState<Borrador>(() => ({
    entrada: r?.entrada ?? entradaInicial ?? propuesta,
    salida: r?.salida ?? sumarDias(entradaInicial ?? propuesta, 1),
    habitacion: r?.habitacion ?? habInicial,
    otras: [],
    designaciones: [r?.designacion ?? ''],
    nombre: r?.nombre ?? '',
    apellido: r?.apellido ?? '',
    fecha_nacimiento: r?.fecha_nacimiento ?? '',
    patente: r?.patente ?? '',
    pax: r ? paxGuardado(r) : { texto: '', modo: 'solo' },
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
  /** Las fechas las eligió alguien, escribiéndolas o desde la planilla: no se corren solas. */
  const [fechada, setFechada] = useState(false)
  /** Como estaba antes de que nadie tocara nada: lo que propone el sistema no cuenta como cargado. */
  const [inicial, setInicial] = useState(d)
  /** `choques`: no se guardó porque el horario se pisa, y hay que decidir. */
  const [error, setError] = useState<(Resultado & { choques?: ChoqueHorario[] }) | null>(null)
  /** El precio total de la estadía: se escribe a mano y nunca se calcula. */
  const [monto, setMonto] = useState(r ? miles(r.monto) : '')
  /** Para cuántas noches se escribió o se confirmó ese total; 0, todavía ninguna. */
  const [nochesDelTotal, setNochesDelTotal] = useState(r ? diasEntre(r.entrada, r.salida) : 0)
  /** Un guardado sin respuesta: el aviso queda hasta que otro la tenga, cambie lo que cambie el formulario. */
  const [duda, setDuda] = useState<Resultado | null>(null)
  /** Las habitaciones de un alta que quedó sin respuesta: pudo haberse guardado. */
  const [dudosas, setDudosas] = useState<string[]>([])
  const enviando = useRef(false)
  const idPax = useId()
  const nombre = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const comprobante = useRef<HTMLDetailsElement>(null)
  const estadia = useRef<HTMLDivElement>(null)
  /** La línea que se completó desde la planilla y hay que mostrar. */
  const [mostrar, setMostrar] = useState<{ linea: number } | null>(null)
  useEffect(() => {
    if (!mostrar) return
    const campos = estadia.current?.querySelectorAll('.is-otra')
    aLaVista((mostrar.linea ? campos?.[mostrar.linea - 1] : estadia.current) ?? null)
  }, [mostrar])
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
  const todas = [d.habitacion, ...d.otras]
  /** La elegida que no vino en la consulta se sigue viendo como elegida. */
  const suelta = (n: string) => (n && !opciones.some((h) => h.numero === n) ? [{ valor: n, texto: n }] : [])
  const noLibre = (n: string) => controla && habitaciones?.some((h) => h.numero === n && !h.libre)
  const noches = rangoUtil(d.entrada, d.salida) ? diasEntre(d.entrada, d.salida) : 0
  const total = leerImporte(monto)
  const otrasNoches = noches > 0 && nochesDelTotal > 0 && noches !== nochesDelTotal && total !== null
  const cambioDeNoches = otrasNoches ? `Cambiaron las noches: de ${nochesDelTotal} a ${noches}.` : ''
  // Al editar, con el total sin tocar, hay que confirmarlo antes de guardar. En el alta alcanza con avisar.
  const faltaConfirmar = Boolean(r) && otrasNoches && monto === miles(r?.monto ?? 0)

  const revision: Resultado = disponibilidad.isError && controla && !habitaciones
    ? { tono: 'bad', fuerte: 'No se pudo controlar la disponibilidad.', resto: mensajeDe(disponibilidad.error) }
    : revisar({
        entrada: d.entrada, salida: d.salida, salidaMinima: alojado && d.salida !== r.salida ? fecha : undefined, habitacion: d.habitacion, otras: d.otras, monto: monto.trim() === '' ? undefined : total, sena: importe(d.sena), pagado: r?.pagado ?? 0, adicional: r ? adicionalDe(r) : 0,
        habitaciones: controla ? habitaciones : null,
      })
  const ocupadaPorEsa = opciones.some((h) => !h.libre && h.choque && h.choque.reserva_id !== null && todas.includes(h.numero) && dudosas.includes(h.numero))
  const mensaje = (revision.tono === 'bad' && error?.choques ? null : error) ?? (ocupadaPorEsa && revision.tono === 'bad' ? { ...revision, resto: `${revision.resto} ${PUEDE_SER_ESA}` } : revision)
  const guardando = alta.isPending || edicion.isPending
  // A las 6 el alta que nadie fechó pasa a la noche que viene: si no, guardaría una que ya terminó.
  // Con un guardado en curso o en duda se queda quieta: repetirlo con otras noches cargaría una segunda reserva.
  const [dia, setDia] = useState(propuesta)
  if (dia !== propuesta && !guardando && !duda) {
    setDia(propuesta)
    if (!r && !entradaInicial && !fechada && d.entrada === dia && d.salida === sumarDias(dia, 1)) {
      setError(null)
      setD({ ...d, entrada: propuesta, salida: sumarDias(propuesta, 1) })
      setInicial({ ...inicial, entrada: propuesta, salida: sumarDias(propuesta, 1) })
    }
  }
  const horas = horarioDe(d)
  const sobraAdicional = r && adicionalDe(r) > 0 && !horas.temprana && !horas.tardia

  const [tipos, lasHabitaciones] = [useTipos(), useHabitaciones()]
  // El Pax es el de todo el grupo: hay que saber cómo están designadas las otras.
  const hermanas = vigentes(r?.grupo_reservas ?? []).filter((x) => x.id !== r?.id).map((x): Linea => ({ habitacion: x.habitacion, designacion: x.designacion ?? '' }))
  const designable = tipos.isPending || admiteDesignar(tipos.data?.tipos)
  const preparando = tipos.isPending || lasHabitaciones.isPending
  const cuentaDe = (b: Borrador) =>
    contar(
      [...[b.habitacion, ...b.otras].map((habitacion, i) => ({ habitacion, designacion: b.designaciones[i] ?? '' })), ...hermanas],
      tipos.data?.tipos ?? [], lasHabitaciones.data?.habitaciones ?? [],
    )
  const cuenta = cuentaDe(d)
  const sobrePax = preparando ? undefined : ayudaPax(d.pax, cuenta)
  /** Cambia habitaciones o designaciones, y con ellas el Pax si corresponde. */
  function ponerHabitaciones(cambio: Partial<Pick<Borrador, 'habitacion' | 'otras' | 'designaciones' | 'entrada' | 'salida'>>, designo = false) {
    const despues = cuentaDe({ ...d, ...cambio })
    poner({ ...cambio, pax: completarPax(d.pax, cuenta, despues, designo) })
  }
  /** Un casillero vacío de la planilla, con esta alta abierta: la completa en lugar de abrir otra. */
  function completar(habitacion: string, entrada: string) {
    if (enviando.current) return avisar('Esperá a que termine de guardar.')
    let linea = 0
    if (!d.otras.length) {
      // Se corren las fechas y se conservan las noches.
      ponerHabitaciones({ habitacion, entrada, salida: sumarDias(entrada, Math.max(1, noches)) })
    } else {
      if (todas.includes(habitacion)) return avisar(`La ${habitacion} ya está en esta reserva.`)
      linea = todas.indexOf('')
      if (linea < 0) return avisar('Ya están elegidas todas las habitaciones: cambiala desde el formulario.')
      // Las fechas son de todo el grupo: no se tocan.
      ponerHabitaciones(linea ? { otras: d.otras.map((x, j) => (j === linea - 1 ? habitacion : x)) } : { habitacion })
    }
    setMostrar({ linea })
    avisar(d.otras.length ? `Habitación ${habitacion} agregada. Las fechas no cambiaron.` : `Habitación ${habitacion}, entrada ${corta(entrada)}`)
  }

  const comparable = (b: Borrador) => JSON.stringify({ ...b, pax: b.pax.texto })
  const sinGuardar = duda !== null || comparable(d) !== comparable(inicial) || monto !== (r ? miles(r.monto) : '')
  const resumen = [duda?.fuerte ?? error?.fuerte, todas.some(Boolean) && `Hab. ${todas.filter(Boolean).join(', ')}`, esFecha(d.entrada) && esFecha(d.salida) && `${corta(d.entrada)} al ${corta(d.salida)}`, [d.nombre, d.apellido].join(' ').trim()].filter(Boolean).join(' · ')

  const designar = (i: number) => {
    const [n = '', valor = ''] = [todas[i], d.designaciones[i]]
    const tipo = lasHabitaciones.data?.habitaciones.find((h) => h.numero === n)?.tipo ?? opciones.find((h) => h.numero === n)?.tipo
    const otros = tipos.data?.tipos.filter((t) => !t.fijo && (t.nombre !== tipo || t.nombre === valor)) ?? []
    if (!designable || (!preparando && !otros.length && !valor)) return null
    return (
      <Campo clase="is-2" etiqueta={i ? `Designar la habitación ${i + 1} como` : 'Designar como'}>
        {(id) => (
          <Selector
            id={id} disabled={!n || preparando} valor={valor}
            alCambiar={(v) => ponerHabitaciones({ designaciones: d.designaciones.map((x, j) => (j === i ? v : x)) }, v !== '')}
            opciones={[
              { valor: '', texto: `Lo que es${tipo ? ` (${tipo})` : ''}` },
              ...(valor && !otros.some((t) => t.nombre === valor) ? [{ valor, texto: valor }] : []),
              ...otros.map((t) => ({ valor: t.nombre, texto: `${t.nombre} · ${t.personas ? `${t.personas} pers.` : 'sin personas cargadas'}` })),
            ]}
          />
        )}
      </Campo>
    )
  }

  function poner(cambio: Partial<Borrador>) {
    setError(null)
    if (cambio.entrada !== undefined || cambio.salida !== undefined) setFechada(true)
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
    ...(d.hora_entrada && { hora_entrada: d.hora_entrada }),
    ...(d.hora_salida && { hora_salida: d.hora_salida }),
  }

  const pax = d.pax.texto.trim() ? persona(d.pax.texto) : null

  function cambios(): EdicionReserva {
    if (!r) return {}
    const designacion = d.designaciones[0] || null
    const redesignada = designacion !== (r.designacion ?? null)
    const laCuenta = d.pax.modo === 'solo' && (r.pax_calculado || r.pax === null || (designacion !== null && cuenta.total !== null))
    const nuevo = {
      nombre: d.nombre.trim(), apellido: d.apellido.trim(), patente: d.patente.trim().toUpperCase(), telefono: d.telefono.trim(), documento: d.documento.trim(), codigo_externo: d.codigo_externo.trim(), notas: d.notas.trim(),
      entrada: d.entrada, salida: d.salida, habitacion: d.habitacion, monto: total ?? r.monto, ...(d.origen && { origen: d.origen }), ...opcionales,
    }
    return {
      ...Object.fromEntries(Object.entries(nuevo).filter(([k, v]) => v !== r[k as keyof ReservaDetalle])),
      // Al designar, el escrito va siempre, aunque sea el que ya estaba: si no, la API lo pisa con la cuenta. El de la cuenta no va:
      // lo calcula ella, que sabe cómo están las otras del grupo aunque hayan cambiado desde que se abrió esto.
      ...((redesignada ? !laCuenta : pax !== r.pax) && { pax }),
      ...(redesignada && { designacion }),
    }
  }

  /** `avisarChoque`: si el horario se pisa con otra reserva, no guarda y pregunta. */
  async function guardar(formulario: HTMLFormElement, avisarChoque = true) {
    if (enviando.current || revision.tono !== 'ok' || faltaConfirmar) return
    if (!d.nombre.trim()) {
      setError({ tono: 'bad', fuerte: 'Falta el nombre.', resto: '' })
      nombre.current?.focus()
      return
    }
    const falta = revisarOpcionales(d, r, fecha, !admiteDesignar(tipos.data?.tipos), formulario)
    if (falta) {
      setError({ tono: 'bad', fuerte: 'No se puede guardar.', resto: falta.que })
      const campo = formulario.elements.namedItem(falta.campo)
      if (comprobante.current?.contains(campo as Node)) comprobante.current.open = true
      if (campo instanceof HTMLElement) campo.focus()
      return
    }
    enviando.current = true
    // La pregunta sigue a la vista hasta saber cómo terminó.
    if (avisarChoque) setError(null)
    const aviso = avisarChoque ? { avisar_choque: true } : {}
    try {
      let guardada: ReservaDetalle
      if (r) {
        const c = cambios()
        if (!Object.keys(c).length) {
          alGuardar(r)
          return
        }
        guardada = await edicion.mutateAsync({ ...c, ...aviso })
      } else {
        const sena = importe(d.sena) ?? 0
        const cuerpo: AltaReserva = {
          ...(d.otras.length ? { habitaciones: todas } : { habitacion: d.habitacion }), nombre: d.nombre.trim(), entrada: d.entrada, salida: d.salida, monto: total ?? 0,
          ...(d.apellido.trim() && { apellido: d.apellido.trim() }),
          ...(d.patente.trim() && { patente: d.patente.trim() }),
          ...(d.telefono.trim() && { telefono: d.telefono.trim() }),
          ...(d.documento.trim() && { documento: d.documento.trim() }),
          ...(sena > 0 && { sena, medio_sena: d.medio }),
          ...(d.origen && { origen: d.origen }),
          ...(d.codigo_externo.trim() && { codigo_externo: d.codigo_externo.trim() }),
          ...(d.notas.trim() && { notas: d.notas.trim() }),
          ...opcionales,
          ...(d.designaciones.some(Boolean)
            ? { pax, ...(d.otras.length ? { designaciones: d.designaciones.map((x) => x || null) } : { designacion: d.designaciones[0] ?? null }) }
            : pax !== null && { pax }),
          ...aviso,
        }
        guardada = await alta.mutateAsync(cuerpo)
      }
      setDuda(null)
      avisar(`Reserva guardada: ${d.otras.length ? `habitaciones ${enumerar(todas)}` : `habitación ${guardada.habitacion}`}, ${plural(guardada.noches, 'noche')}`)
      alGuardar(guardada)
    } catch (err) {
      if (err instanceof ErrorApi && err.codigo === 'horario_pisado' && err.horarios.length) {
        setDuda(null)
        setError({ tono: 'bad', fuerte: SE_PISA, resto: '', choques: err.horarios })
        return
      }
      if (!r && esIncierto(err)) setDudosas((l) => [...l, ...todas])
      const respuesta = errorServidor(err, !r, todas.some((h) => dudosas.includes(h)))
      setDuda(esIncierto(err) ? respuesta : null)
      setError(esIncierto(err) ? null : respuesta)
    } finally {
      enviando.current = false
    }
  }

  // Si mientras tanto apareció otro problema, eso va primero.
  const choques = revision.tono === 'ok' && !faltaConfirmar ? error?.choques : undefined
  function cambiarHora(cual: string) {
    const campo = form.current?.elements.namedItem(cual)
    setError(null)
    if (campo instanceof HTMLElement) campo.focus()
  }

  // Sirve para el que llega ahora y se va a la mañana, no para el que se queda la noche que viene.
  const deMadrugada = !r && madrugada && d.entrada === propuesta && d.salida === hoy && (
    <div className="msg info mdl-aviso">
      <b>Es la noche que está terminando.</b> Si llega ahora y se queda la noche que viene, la entrada es el {corta(fecha)}.{' '}
      <button type="button" className="btn sm" onClick={() => poner({ entrada: fecha, salida: sumarDias(fecha, 1) })}>Poner entrada el {corta(fecha)}</button>
    </div>
  )

  return (
    <Dialogo
      tipo={r ? 'edicion' : 'alta'} titulo={r ? 'Editar reserva' : 'Nueva reserva'} tamano="l" extra={deMadrugada}
      alCerrar={alCerrar} ocupado={guardando} sinGuardar={sinGuardar} incierto={duda ? 'revisá Reservas' : undefined} resumen={resumen} {...(!r && { alCompletar: completar })}
    >
      <form
        ref={form} className="mdl-form" noValidate
        onSubmit={(e) => {
          e.preventDefault()
          // Con la pregunta a la vista, Enter no la contesta.
          if (!choques) void guardar(e.currentTarget)
        }}
      >
        <div className="mdl-b">
          <GrupoCampos
            titulo="Estadía y servicios"
            grilla={estadia}
            nota={
              <>
                {!r && d.habitacion && !todas.includes('') && todas.length < MAX_HABITACIONES && (
                  <button type="button" className="enlace" onClick={() => ponerHabitaciones({ otras: [...d.otras, ''], designaciones: [...d.designaciones, ''] })}>Agregar otra habitación</button>
                )}
                {(alojado || (variosTramos && !cerrada)) && <p className="hint">Para pasarlo a otra, usá «Cambiar de habitación» en la reserva.</p>}
                {r && !cerrada && (!r.hora_entrada || !r.hora_salida) && r.adicional !== undefined && <p className="hint">Sin hora cargada vale la habitual: entra {HABITUAL.entrada}, sale {HABITUAL.salida}.</p>}
                {sobraAdicional && <p className="msg info" role="status"><b>Sigue el adicional de {pesos(adicionalDe(r))}.</b> Con las horas habituales quizás ya no va: se saca desde «Cambiar horarios».</p>}
              </>
            }
          >
            <Campo etiqueta="Entrada">
              {(id) => <EntradaFecha id={id} required disabled={alojado || cerrada} valor={d.entrada} alCambiar={(v) => poner({ entrada: v })} />}
            </Campo>
            <Campo etiqueta="Hora de entrada">
              {(id) => <EntradaHora id={id} name="hora_entrada" valor={d.hora_entrada} alCambiar={(v) => poner({ hora_entrada: v })} />}
            </Campo>
            <Campo etiqueta="Salida">
              {(id) => <EntradaFecha id={id} required disabled={cerrada} min={alojado ? fecha : undefined} valor={d.salida} alCambiar={(v) => poner({ salida: v })} />}
            </Campo>
            <Campo etiqueta="Hora de salida">
              {(id) => <EntradaHora id={id} name="hora_salida" valor={d.hora_salida} alCambiar={(v) => poner({ hora_salida: v })} />}
            </Campo>
            <Campo clase="is-2" etiqueta="Habitación">
              {(id) => (
                <Selector
                  id={id} disabled={alojado || cerrada || variosTramos} valor={d.habitacion} vacio="Elegir habitación…" invalido={noLibre(d.habitacion)}
                  alCambiar={(habitacion) => ponerHabitaciones({ habitacion })}
                  opciones={[...suelta(d.habitacion), ...opciones.map((h) => opcionHabitacion(h, d.otras.includes(h.numero)))]}
                />
              )}
            </Campo>
            {designar(0)}
            {d.otras.map((n, i) => (
              <Fragment key={i}>
                <Campo clase="is-2 is-otra" etiqueta={`Habitación ${i + 2}`}>
                  {(id) => (
                    <div className="con-boton">
                      <Selector
                        id={id} valor={n} vacio="Elegir habitación…" invalido={noLibre(n)}
                        alCambiar={(v) => ponerHabitaciones({ otras: d.otras.map((x, j) => (j === i ? v : x)) })}
                        opciones={[...suelta(n), ...opciones.map((h) => opcionHabitacion(h, h.numero !== n && todas.includes(h.numero)))]}
                      />
                      <button type="button" className="btn" aria-label={`Quitar la habitación ${i + 2}`} onClick={() => ponerHabitaciones({ otras: d.otras.filter((_, j) => j !== i), designaciones: d.designaciones.filter((_, j) => j !== i + 1) })}>Quitar</button>
                    </div>
                  )}
                </Campo>
                {designar(i + 1)}
              </Fragment>
            ))}
            <Campo etiqueta="Desayuno">
              {(id) => (
                <Selector
                  id={id} valor={d.desayuno} alCambiar={(v) => poner({ desayuno: v as Borrador['desayuno'] })}
                  opciones={[...(r?.desayuno == null ? [{ valor: '', texto: SIN_CARGAR }] : []), { valor: 'si', texto: 'Sí' }, { valor: 'no', texto: 'No' }]}
                />
              )}
            </Campo>
            {d.desayuno === 'si' && (
              <Campo etiqueta={d.otras.length > 0 ? 'Desayunos por hab.' : 'Desayuno para cuántos'}>
                {(id) => <input id={id} name="desayuno_personas" inputMode="numeric" autoComplete="off" maxLength={2} value={d.desayuno_personas} onChange={(e) => poner({ desayuno_personas: e.target.value })} />}
              </Campo>
            )}
            <Campo etiqueta="Estacionamiento">
              {(id) => (
                <Selector
                  id={id} valor={d.estacionamiento} alCambiar={(v) => poner({ estacionamiento: v as Borrador['estacionamiento'] })}
                  opciones={[...(r?.estacionamiento == null ? [{ valor: '', texto: SIN_CARGAR }] : []), ...ESTACIONAMIENTOS.map(([valor, texto]) => ({ valor, texto }))]}
                />
              )}
            </Campo>
          </GrupoCampos>
          <GrupoCampos titulo="Huésped" nota={<p id={idPax} className="hint" aria-live="polite">{sobrePax}</p>}>
            <Campo etiqueta="Nombre">
              {(id) => <CampoTexto ref={nombre} id={id} required maxLength={200} value={d.nombre} alCambiar={(nombre) => poner({ nombre })} />}
            </Campo>
            <Campo etiqueta="Apellido">
              {(id) => <CampoTexto id={id} maxLength={200} value={d.apellido} alCambiar={(apellido) => poner({ apellido })} />}
            </Campo>
            <Campo etiqueta="Teléfono">
              {(id) => <input id={id} type="tel" autoComplete="off" maxLength={60} value={d.telefono} onChange={(e) => poner({ telefono: e.target.value })} />}
            </Campo>
            <Campo etiqueta="Pax">
              {(id) => <input id={id} name="pax" inputMode="numeric" autoComplete="off" maxLength={2} placeholder={EJEMPLO_PAX} aria-describedby={sobrePax ? idPax : undefined} value={d.pax.texto} onChange={(e) => poner({ pax: escribirPax(e.target.value) })} />}
            </Campo>
            <Campo etiqueta="Por dónde llegó">
              {(id) => (
                <Selector
                  id={id} disabled={alojado || cerrada} valor={d.origen} alCambiar={(v) => poner({ origen: v as Origen })}
                  opciones={[...(r?.origen ? [] : [{ valor: '', texto: 'Sin indicar' }]), ...ORIGENES.map(([valor, texto]) => ({ valor, texto }))]}
                />
              )}
            </Campo>
            <Campo etiqueta="Código externo">
              {(id) => <input id={id} disabled={alojado || cerrada} autoComplete="off" maxLength={60} placeholder="Opcional" value={d.codigo_externo} onChange={(e) => poner({ codigo_externo: e.target.value })} />}
            </Campo>
          </GrupoCampos>
          <GrupoCampos titulo="Pago" nota={d.otras.length > 0 && <p className="hint">El precio y la seña son el total de las {todas.length} habitaciones.{d.desayuno === 'si' && ' Los desayunos, los de cada una.'}</p>}>
            <CampoPesos clase="is-2" etiqueta="Precio total de la estadía ($)" disabled={cerrada} valor={monto} alCambiar={(v) => { setError(null); setMonto(v); if (noches > 0) setNochesDelTotal(noches) }} />
            {!r && <CampoPesos etiqueta="Seña recibida ($)" valor={d.sena} alCambiar={(v) => poner({ sena: v })} />}
            {!r && (
              <Campo etiqueta="Medio de la seña">
                {(id) => (
                  <Selector id={id} disabled={!importe(d.sena)} valor={d.medio} alCambiar={(v) => poner({ medio: v as Medio })} opciones={MEDIOS.map(([valor, texto]) => ({ valor, texto }))} />
                )}
              </Campo>
            )}
            <Campo etiqueta="Notas" clase={r ? 'is-resto' : 'is-2'}>
              {(id) => <CampoTexto id={id} maxLength={1000} placeholder="Opcional" value={d.notas} alCambiar={(notas) => poner({ notas })} />}
            </Campo>
          </GrupoCampos>
          <details ref={comprobante} className="opcional">
            <summary><b>Datos para el comprobante</b> <small>Opcionales, se pueden completar después</small></summary>
            <div className="mdl-g">
              <Campo etiqueta="Documento">
                {(id) => <input id={id} name="documento" autoComplete="off" maxLength={60} value={d.documento} onChange={(e) => poner({ documento: e.target.value })} />}
              </Campo>
              <Campo etiqueta="Fecha de nacimiento">
                {(id) => <EntradaFecha id={id} name="fecha_nacimiento" nacimiento min="1900-01-01" max={fecha} valor={d.fecha_nacimiento} alCambiar={(v) => poner({ fecha_nacimiento: v })} />}
              </Campo>
              <Campo etiqueta="Patente">
                {(id) => <input id={id} name="patente" autoComplete="off" maxLength={20} value={d.patente} onChange={(e) => poner({ patente: e.target.value })} />}
              </Campo>
            </div>
          </details>
        </div>
        {choques ? (
          <PieChoque choques={choques} propia={r?.id ?? null} ocupado={guardando} cambiarHora={cambiarHora} ver={alVer} guardarIgual={() => form.current && void guardar(form.current, false)} />
        ) : <div className="mdl-f">
          <div className={`mdl-sum ${mensaje.tono}`} role="status">
            {duda && <div className="bad duda"><b>{duda.fuerte}</b> {duda.resto}</div>}
            <b>{mensaje.fuerte}</b> {mensaje.resto}
            {cambioDeNoches && total !== null && (
              <div className="info">
                <b>{cambioDeNoches}</b> El total sigue en {pesos(total)}.{' '}
                {faltaConfirmar && <button type="button" className="btn sm" onClick={() => setNochesDelTotal(noches)}>Confirmar ese total</button>}
              </div>
            )}
          </div>
          <BotonCancelar disabled={guardando} />
          <button className="cta" disabled={guardando || revision.tono !== 'ok' || faltaConfirmar}>{guardando ? 'Guardando…' : 'Guardar reserva'}</button>
        </div>}
      </form>
    </Dialogo>
  )
}
