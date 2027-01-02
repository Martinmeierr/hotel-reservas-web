import { useEffect, useId, useRef, useState, type FormEvent, type Ref } from 'react'
import { ErrorApi, mensajeDe } from '../api/cliente.ts'
import { useAccion, useAnularPago, useHistorial, usePago, useReserva, type Accion } from '../api/consultas.ts'
import { olvidarCobro, useCobroPendiente, type Cobro } from '../api/cobrosPendientes.ts'
import type { Medio, Pago, ReservaDetalle } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoPesos } from '../componentes/CampoPesos.tsx'
import { Dialogo } from '../componentes/Dialogo.tsx'
import { Recargo, useRecargo } from '../componentes/Recargo.tsx'
import { useOcupado, useSinGuardar, useVentana, ventanas } from '../componentes/ventana.ts'
import { ChoquesDetalle } from '../componentes/ChoqueHorario.tsx'
import { AvisoDetalle } from '../componentes/Reclamos.tsx'
import { aLaVista, BotonConfirmar, Campo, Datos, Pastilla, PastillaEstado } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { numeroComprobante, sumar, vigentes } from '../lib/comprobante.ts'
import { corta, mayuscula, momento, numerica } from '../lib/fechas.ts'
import { legible } from '../lib/historial.ts'
import { adicionalDe, horarioDe } from '../lib/horarios.ts'
import { leerImporte, miles, pesos, recargoDe } from '../lib/plata.ts'
import { plural } from '../lib/texto.ts'
import { MEDIOS, nombreCompleto, nombreDesayuno, nombreEstacionamiento, nombreMedio, nombreOrigen, SIN_CARGAR, textoChoque } from '../lib/textos.ts'
import { CambioHabitacion } from './CambioHabitacion.tsx'
import { comoSeSeno, EditarSena } from './EditarSena.tsx'

const textoError = (e: unknown) => (e instanceof ErrorApi && e.choque ? textoChoque(e.choque) : mensajeDe(e))
/** Minimizada, el error del pie no se ve: se avisa además abajo. */
const avisarSiNoSeVe = (e: unknown) => { if (ventanas.actual?.minimizada()) avisar(textoError(e)) }

/** Las otras habitaciones que se reservaron con ésta. Cada una se maneja por separado; el total es el de las que siguen en pie. */
function Grupo({ r, ver }: { r: ReservaDetalle; ver: (id: number) => void }) {
  const titulo = useId()
  const cuentan = vigentes(r.grupo_reservas)
  const especial = cuentan.reduce((s, g) => s + adicionalDe(g), 0)
  return (
    <section className="grupo" aria-labelledby={titulo}>
      <h3 id={titulo}>Reservadas juntas</h3>
      <ul>
        {r.grupo_reservas.filter((g) => g.id !== r.id).map((g) => (
          <li key={g.id}>
            <span>Habitación {g.habitacion} <PastillaEstado estado={g.estado} /></span>{' '}
            {g.estado !== 'cancelada' && g.estado !== 'no_show' && <small className={g.saldo > 0 ? 'saldo' : undefined}>Saldo {pesos(g.saldo)}</small>}
            <button type="button" className="btn sm" onClick={() => ver(g.id)}>Ver la {g.habitacion}</button>
          </li>
        ))}
      </ul>
      <p className="hint">Total del grupo: {pesos(sumar(cuentan, 'monto') + especial)}{especial > 0 && ` (con ${pesos(especial)} de horario especial)`} · seña {pesos(sumar(cuentan, 'sena'))} · saldo {pesos(sumar(cuentan, 'saldo'))}</p>
    </section>
  )
}

function Ficha({ r, editandoSena, editarSena, boton, cambiarHorarios }: { r: ReservaDetalle; editandoSena: boolean; editarSena: () => void; boton: Ref<HTMLButtonElement>; cambiarHorarios: () => void }) {
  const sena = comoSeSeno(r)
  const { entrada, salida } = horarioDe(r)
  // Una API anterior no cambia los horarios sueltos: se ve lo cargado, como siempre.
  const conHorarios = r.adicional !== undefined
  const horarios = conHorarios ? `entra ${entrada} · sale ${salida}` : [r.hora_entrada && `entra ${r.hora_entrada}`, r.hora_salida && `sale ${r.hora_salida}`].filter(Boolean).join(' · ')
  return (
    <dl className="dl">
      <dt>Huésped</dt><dd>{nombreCompleto(r)}</dd>
      <dt>Teléfono</dt><dd>{r.telefono || SIN_CARGAR}</dd>
      {r.documento && <><dt>Documento</dt><dd>{r.documento}</dd></>}
      {r.fecha_nacimiento && <><dt>Fecha de nacimiento</dt><dd>{numerica(r.fecha_nacimiento)}</dd></>}
      {r.designacion && <><dt>Designada como</dt><dd>{r.designacion}</dd></>}
      <dt>Pax</dt><dd>{r.pax ?? SIN_CARGAR}</dd>
      <dt>Estadía</dt><dd>{corta(r.entrada)} a {corta(r.salida)} · {plural(r.noches, 'noche')}</dd>
      {r.tramos.length > 1 && (
        <><dt>Habitaciones</dt><dd>{r.tramos.map((t) => <div key={t.id}>{t.habitacion}: {corta(t.entrada)} a {corta(t.salida)}{t.liberada ? ' (ya la dejó)' : ''}</div>)}</dd></>
      )}
      {horarios && <><dt>Horarios</dt><dd className="dl-sena">{mayuscula(horarios)}{conHorarios && (r.estado === 'reservada' || r.estado === 'alojado') && <button type="button" className="enlace" onClick={cambiarHorarios}>Cambiar horarios</button>}</dd></>}
      <dt>Desayuno</dt><dd>{nombreDesayuno(r.desayuno, r.desayuno_personas) || SIN_CARGAR}</dd>
      <dt>Estacionamiento</dt><dd>{nombreEstacionamiento(r.estacionamiento) || SIN_CARGAR}</dd>
      {r.patente && <><dt>Patente</dt><dd>{r.patente}</dd></>}
      <dt>Monto</dt><dd>{pesos(r.monto)}</dd>
      {adicionalDe(r) > 0 && <><dt>Horario especial</dt><dd>{pesos(adicionalDe(r))}</dd></>}
      <dt>Seña</dt>
      <dd className="dl-sena">
        {pesos(r.sena)}
        {sena && <small>{sena}</small>}
        {!editandoSena && <button ref={boton} type="button" className="enlace" onClick={editarSena}>{r.sena ? 'Editar seña' : 'Cargar seña'}</button>}
      </dd>
      <dt>Pagado</dt><dd>{pesos(r.pagado)}</dd>
      <dt>Saldo</dt><dd className={r.saldo > 0 ? 'saldo' : ''}>{pesos(r.saldo)}</dd>
      <dt>Comprobante</dt><dd>N° {numeroComprobante(r.comprobante)}</dd>
      {r.origen && <><dt>Llegó por</dt><dd>{nombreOrigen(r.origen)}</dd></>}
      {r.codigo_externo && <><dt>Código externo</dt><dd>{r.codigo_externo}</dd></>}
      {r.notas && <><dt>Notas</dt><dd>{r.notas}</dd></>}
    </dl>
  )
}

function FilaPago({ p }: { p: Pago }) {
  const anular = useAnularPago()
  useOcupado(anular.isPending)
  return (
    <tr className={p.anulado ? 'anulado' : undefined}>
      <td>{numerica(p.fecha.slice(0, 10))}</td>
      <td>{nombreMedio(p.medio)} {p.es_sena && <Pastilla tono="muted">Seña</Pastilla>}</td>
      <td className="n imp">{pesos(p.importe)}{p.recargo > 0 && <small className="recargo-de">+ {pesos(p.recargo)} de recargo ({p.recargo_pct} %)</small>}</td>
      <td className="n">
        {/* La seña se quita con «Editar seña» en 0: anularla desde acá borraría lo que otra persona acaba de corregir. */}
        {p.anulado ? 'Anulado' : !p.es_sena && (
          <BotonConfirmar
            className="btn sm warn" confirmar="¿Anular? Tocá de nuevo" disabled={anular.isPending}
            alConfirmar={() => anular.mutate(p.id, { onSuccess: () => avisar(`Pago anulado: ${pesos(p.importe)}`), onError: (e) => avisar(mensajeDe(e)) })}
          >
            Anular
          </BotonConfirmar>
        )}
      </td>
    </tr>
  )
}

function NuevoPago({ r, registrar, ocupado, alCambiar }: { r: ReservaDetalle; registrar: (importe: number, medio: Medio, pct: number | undefined) => void; ocupado: boolean; alCambiar: () => void }) {
  /** null mientras nadie lo tocó: ahí sigue al saldo. */
  const [escrito, setTexto] = useState<string | null>(null)
  const texto = escrito ?? miles(r.saldo)
  const [medio, setMedio] = useState<Medio>('efectivo')
  const importe = leerImporte(texto)
  const problema = importe === null || importe <= 0 ? 'Ingresá un importe en pesos enteros.' : importe > r.saldo ? `El pago no puede superar el saldo (${pesos(r.saldo)}).` : ''

  const conRecargo = medio !== 'efectivo'
  const recargo = useRecargo(conRecargo)
  const frenado = problema !== '' || ocupado || (conRecargo && (recargo.pct === null || recargo.esperando))

  useSinGuardar(texto !== miles(r.saldo) || medio !== 'efectivo')

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (frenado || importe === null) return
    registrar(importe, medio, conRecargo ? (recargo.pct ?? undefined) : undefined)
  }
  const boton = <button className="btn" disabled={frenado}>Registrar pago</button>
  return (
    <form onSubmit={enviar} noValidate aria-label="Registrar pago">
      <div className="pay">
        <CampoPesos etiqueta="Registrar pago ($)" valor={texto} alCambiar={(v) => { setTexto(v); alCambiar() }} />
        <Campo etiqueta="Medio">
          {(id) => <Selector id={id} valor={medio} alCambiar={(v) => setMedio(v as Medio)} opciones={MEDIOS.map(([valor, texto]) => ({ valor, texto }))} />}
        </Campo>
        {!conRecargo && boton}
      </div>
      <div role="status">{problema && texto !== '' && <p className="hint saldo">{problema}</p>}</div>
      {/* Con recargo, el botón va debajo de la cuenta: primero se lee cuánto hay que cobrar. */}
      {conRecargo && (
        <>
          <Recargo recargo={recargo} importe={problema ? null : importe} medio={medio} alEscribir={alCambiar} />
          <div className="botones fin">{boton}</div>
        </>
      )}
    </form>
  )
}

/** Mientras haya un cobro en duda no se puede cargar otro: primero hay que saber qué pasó con ése. */
function Cobrar({ r }: { r: ReservaDetalle }) {
  const pago = usePago(r.id)
  const pendiente = useCobroPendiente(r.id)
  /** Cambia con cada pago que entra, y rearma el formulario. */
  const [vuelta, setVuelta] = useState(0)
  useOcupado(pago.isPending)
  const enviar = (c: Cobro) =>
    void pago.mutateAsync(c).then((guardada) => {
      setVuelta((v) => v + 1)
      // Una API anterior al recargo lo ignora: no se dice que se cobró lo que no quedó registrado.
      const extra = (guardada as Partial<ReservaDetalle>).recargos === undefined ? 0 : recargoDe(c.importe, c.recargo_pct ?? 0)
      avisar(`Pago registrado: ${pesos(c.importe)}${extra ? ` (con el recargo, ${pesos(c.importe + extra)})` : ''}`)
    }, avisarSiNoSeVe)

  if (pendiente && pendiente.estado !== 'nuevo') {
    const { cobro, estado } = pendiente
    const que = `${pesos(cobro.importe)} por ${nombreMedio(cobro.medio)}`
    if (estado === 'verificando') return <div className="msg info" role="status"><b>Registrando el pago de {que}…</b></div>
    return (
      <div ref={aLaVista} className="msg bad" role="alert">
        <b>No sabemos si el pago de {que} se registró.</b>
        {!!cobro.recargo_pct && <div>A cobrar: {pesos(cobro.importe + recargoDe(cobro.importe, cobro.recargo_pct))}, con {cobro.recargo_pct} % de recargo.</div>}
        <div>«Verificar y registrar» es seguro: si ya había entrado, no lo cobra de nuevo. Antes de descartarlo, mirá la lista de pagos: si ya figura, está cobrado.</div>
        <div className="botones">
          <button type="button" className="btn sm" onClick={() => enviar(cobro)}>Verificar y registrar</button>
          <BotonConfirmar className="btn sm warn" confirmar="¿Miraste la lista? Tocá de nuevo" alConfirmar={() => { pago.reset(); olvidarCobro(r.id) }}>Descartar</BotonConfirmar>
        </div>
      </div>
    )
  }
  return (
    <>
      {cobrable(r) && <NuevoPago key={vuelta} r={r} ocupado={pago.isPending || pendiente !== undefined} alCambiar={pago.reset} registrar={(importe, medio, pct) => enviar({ importe, medio, operacion: crypto.randomUUID(), ...(pct !== undefined && { recargo_pct: pct }) })} />}
      {pago.isError && <p ref={aLaVista} className="hint saldo" role="alert">{mensajeDe(pago.error)}</p>}
    </>
  )
}
const cobrable = (r: ReservaDetalle) => r.saldo > 0 && r.estado !== 'cancelada' && r.estado !== 'no_show'

function Historial({ id }: { id: number }) {
  const [abierto, setAbierto] = useState(false)
  const consulta = useHistorial(id, abierto)
  return (
    <>
      <button type="button" className="enlace" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{abierto ? 'Ocultar historial' : 'Ver historial de cambios'}</button>
      {abierto && (
        <Datos de={consulta}>
          {({ cambios }) => (
            <ul className="hist">
              {cambios.map((c, i) => {
                const l = legible(c)
                return <li key={i}><time dateTime={l.fecha}>{momento(l.fecha)}</time><div><b>{l.titulo}</b>{l.detalles.length > 0 && <span>{l.detalles.join(' · ')}</span>}</div></li>
              })}
              {!cambios.length && <li className="hint">Sin cambios registrados.</li>}
            </ul>
          )}
        </Datos>
      )}
    </>
  )
}

const HECHO: Record<Accion, (r: ReservaDetalle, antes: ReservaDetalle) => string> = {
  checkin: (r) => `Check-in hecho: ${nombreCompleto(r)}, habitación ${r.habitacion}`,
  'deshacer-checkin': (r) => `Check-in deshecho: ${nombreCompleto(r)} volvió a quedar como reservada`,
  checkout: (_, antes) => `Check-out hecho. La ${antes.habitacion} pasó a limpieza`,
  cancelar: () => 'Listo, la habitación quedó libre en esas fechas',
  noshow: () => 'Quedó marcada como que no se presentó',
  mudar: (r) => `Mudanza hecha: ahora está en la ${r.habitacion}`,
}

function Contenido({ r, hoy, fecha, editar, cambiar, ver, verComprobante, cambiarHorarios }: {
  r: ReservaDetalle
  hoy: string
  fecha: string
  editar: () => void
  cambiar: () => void
  ver: (id: number) => void
  verComprobante: () => void
  cambiarHorarios: () => void
}) {
  const accion = useAccion(r.id)
  useOcupado(accion.isPending)
  const { antesDe } = useVentana()
  const [editandoSena, setEditandoSena] = useState(false)
  const botonSena = useRef<HTMLButtonElement>(null)
  /** Al cerrar el editor, el foco vuelve al botón que lo abrió. */
  const editaba = useRef(false)
  useEffect(() => {
    if (editaba.current && !editandoSena) botonSena.current?.focus()
    editaba.current = editandoSena
  }, [editandoSena])
  const hacer = (a: Accion) => accion.mutate(a, { onSuccess: (n) => avisar(HECHO[a](n, r)), onError: avisarSiNoSeVe })
  const ocupado = accion.isPending
  const reservada = r.estado === 'reservada'
  const alojado = r.estado === 'alojado'
  const mudanza = r.mudanza_pendiente
  const pagos = r.pagos
  const reclamos = r.reclamos ?? []

  const dudas = [r.saldo > 0 && `quedan ${pesos(r.saldo)} sin cobrar`, r.salida > fecha && 'se libera antes de la fecha'].filter(Boolean)
  return (
    <>
      <div className="mdl-b">
        <Ficha r={r} editandoSena={editandoSena} editarSena={() => setEditandoSena(true)} boton={botonSena} cambiarHorarios={() => antesDe(cambiarHorarios)} />
        <ChoquesDetalle r={r} ver={ver} />
        {editandoSena && <EditarSena r={r} fecha={fecha} alTerminar={() => setEditandoSena(false)} />}
        {r.grupo_reservas.length > 1 && <Grupo r={r} ver={(id) => antesDe(() => ver(id))} />}
        {reservada && !r.puede_checkin && r.motivo_no_checkin && (
          <div className={r.entrada > fecha ? 'msg info' : 'msg bad'}><b>Todavía no se puede hacer el check-in.</b> {r.motivo_no_checkin}</div>
        )}
        <AvisoDetalle de={reclamos} />
        {mudanza && (
          <div className="msg info">
            <b>Cambio de habitación {mudanza.desde <= hoy ? 'para hoy' : 'previsto'}.</b> Pasa a la {mudanza.habitacion} el {corta(mudanza.desde)}.
            {alojado && mudanza.desde <= hoy && <div><button type="button" className="btn sm" disabled={ocupado} onClick={() => hacer('mudar')}>Hacer la mudanza</button></div>}
          </div>
        )}
        {(pagos.length > 0 || r.saldo > 0) && <h3>Pagos</h3>}
        {pagos.length > 0 && <div className="tw pagos"><table aria-label="Pagos"><tbody>{pagos.map((p) => <FilaPago key={p.id} p={p} />)}</tbody></table></div>}
        <Cobrar r={r} />
        {alojado && r.saldo > 0 && <div className="msg info"><b>Tiene saldo pendiente.</b> Conviene cobrarlo antes del check-out.</div>}
        <Historial id={r.id} />
      </div>
      <div className="mdl-f">
        {accion.isError && <div className="mdl-sum bad" role="alert"><b>No se pudo hacer.</b> {textoError(accion.error)}</div>}
        {reservada && <BotonConfirmar disabled={ocupado} alConfirmar={() => hacer('cancelar')}>Cancelar reserva</BotonConfirmar>}
        {reservada && r.entrada <= hoy && <BotonConfirmar disabled={ocupado} alConfirmar={() => hacer('noshow')}>No se presentó</BotonConfirmar>}
        {/* Para un ingreso registrado por error. Si el huésped ya cambió de habitación, la API lo rechaza y dice por qué. */}
        {alojado && <BotonConfirmar confirmar="¿Deshacer? Tocá de nuevo" disabled={ocupado} alConfirmar={() => hacer('deshacer-checkin')}>Deshacer check-in</BotonConfirmar>}
        {(reservada || (alojado && r.salida > hoy)) && <button type="button" className="btn" onClick={() => antesDe(cambiar)}>Cambiar de habitación</button>}
        <button type="button" className="btn" onClick={() => antesDe(verComprobante)}>Ver comprobante</button>
        {(reservada || alojado || r.estado === 'finalizada') && <button type="button" className="btn" onClick={() => antesDe(editar)}>Editar</button>}
        {/* Con reclamos pendientes pide un segundo toque, pero no lo impide. */}
        {reservada && (reclamos.length
          ? <BotonConfirmar className="btn pri" confirmar="¿Ingresar igual? Tocá de nuevo" disabled={ocupado || !r.puede_checkin} alConfirmar={() => hacer('checkin')}>Hacer check-in</BotonConfirmar>
          : <button type="button" className="btn pri" disabled={ocupado || !r.puede_checkin} onClick={() => hacer('checkin')}>Hacer check-in</button>)}
        {alojado && (dudas.length
          ? <BotonConfirmar className="btn pri" confirmar={`Confirmar: ${dudas.join(' y ')}`} disabled={ocupado} alConfirmar={() => hacer('checkout')}>Hacer check-out</BotonConfirmar>
          : <button type="button" className="btn pri" disabled={ocupado} onClick={() => hacer('checkout')}>Hacer check-out</button>)}
      </div>
    </>
  )
}

export function DetalleReserva({ id, hoy, fecha, alCerrar, alEditar, alVer, alVerComprobante, alCambiarHorarios }: {
  id: number
  hoy: string
  fecha: string
  alCerrar: () => void
  alEditar: (r: ReservaDetalle) => void
  alVer: (id: number) => void
  alVerComprobante: () => void
  alCambiarHorarios: () => void
}) {
  const consulta = useReserva(id)
  const [cambiando, setCambiando] = useState(false)
  const r = consulta.data
  return (
    <Dialogo
      tipo="detalle" titulo={r ? `Habitación ${r.habitacion}` : 'Reserva'} extra={r && <PastillaEstado estado={r.estado} />} alCerrar={alCerrar}
      resumen={r ? `Hab. ${r.habitacion} · ${corta(r.entrada)} al ${corta(r.salida)} · ${nombreCompleto(r)}` : ''}
    >
      {r === undefined
        ? <div className="mdl-b"><Datos de={consulta}>{() => null}</Datos></div>
        : cambiando
          ? <CambioHabitacion r={r} hoy={hoy} alTerminar={() => setCambiando(false)} />
          : <Contenido r={r} hoy={hoy} fecha={fecha} editar={() => alEditar(r)} cambiar={() => setCambiando(true)} ver={alVer} verComprobante={alVerComprobante} cambiarHorarios={alCambiarHorarios} />}
    </Dialogo>
  )
}
