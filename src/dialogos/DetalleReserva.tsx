import { useState, type FormEvent } from 'react'
import { ErrorApi, mensajeDe } from '../api/cliente.ts'
import { useAccion, useAnularPago, useHistorial, usePago, useReserva, type Accion } from '../api/consultas.ts'
import type { Medio, Pago, ReservaDetalle } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoPesos } from '../componentes/CampoPesos.tsx'
import { BotonConfirmar, Campo, Datos, Dialogo, Pastilla, PastillaEstado } from '../componentes/Partes.tsx'
import { corta, momento, numerica } from '../lib/fechas.ts'
import { legible } from '../lib/historial.ts'
import { leerPesos, miles, pesos } from '../lib/plata.ts'
import { plural } from '../lib/texto.ts'
import { MEDIOS, nombreMedio, nombreOrigen, textoChoque } from '../lib/textos.ts'
import { CambioHabitacion } from './CambioHabitacion.tsx'

const textoError = (e: unknown) => (e instanceof ErrorApi && e.choque ? textoChoque(e.choque) : mensajeDe(e))

function Ficha({ r }: { r: ReservaDetalle }) {
  return (
    <dl className="dl">
      <dt>Huésped</dt><dd>{r.nombre}</dd>
      <dt>Teléfono</dt><dd>{r.telefono || 'Sin cargar'}</dd>
      {r.documento && <><dt>Documento</dt><dd>{r.documento}</dd></>}
      <dt>Estadía</dt><dd>{corta(r.entrada)} a {corta(r.salida)} · {plural(r.noches, 'noche')}</dd>
      {r.tramos.length > 1 && (
        <><dt>Habitaciones</dt><dd>{r.tramos.map((t) => <div key={t.id}>{t.habitacion}: {corta(t.entrada)} a {corta(t.salida)}{t.liberada ? ' (ya la dejó)' : ''}</div>)}</dd></>
      )}
      <dt>Monto</dt><dd>{pesos(r.monto)}</dd>
      <dt>Seña</dt><dd>{pesos(r.sena)}</dd>
      <dt>Pagado</dt><dd>{pesos(r.pagado)}</dd>
      <dt>Saldo</dt><dd className={r.saldo > 0 ? 'saldo' : ''}>{pesos(r.saldo)}</dd>
      {r.origen && <><dt>Llegó por</dt><dd>{nombreOrigen(r.origen)}</dd></>}
      {r.codigo_externo && <><dt>Código externo</dt><dd>{r.codigo_externo}</dd></>}
      {r.notas && <><dt>Notas</dt><dd>{r.notas}</dd></>}
    </dl>
  )
}

function FilaPago({ p }: { p: Pago }) {
  const anular = useAnularPago()
  return (
    <tr className={p.anulado ? 'anulado' : undefined}>
      <td>{numerica(p.fecha.slice(0, 10))}</td>
      <td>{nombreMedio(p.medio)} {p.es_sena && <Pastilla tono="muted">Seña</Pastilla>}</td>
      <td className="n imp">{pesos(p.importe)}</td>
      <td className="n">
        {p.anulado ? 'Anulado' : (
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

function NuevoPago({ r }: { r: ReservaDetalle }) {
  const [texto, setTexto] = useState(miles(r.saldo))
  const [medio, setMedio] = useState<Medio>('efectivo')
  const pago = usePago(r.id)
  const importe = leerPesos(texto)
  const problema = importe === null || importe <= 0 ? 'Ingresá un importe en pesos enteros.' : importe > r.saldo ? `El pago no puede superar el saldo (${pesos(r.saldo)}).` : ''

  function registrar(e: FormEvent) {
    e.preventDefault()
    if (problema || importe === null || pago.isPending) return
    pago.mutate({ importe, medio }, { onSuccess: () => avisar(`Pago registrado: ${pesos(importe)}`) })
  }
  return (
    <form onSubmit={registrar} noValidate aria-label="Registrar pago">
      <div className="pay">
        <CampoPesos etiqueta="Registrar pago ($)" valor={texto} alCambiar={(v) => { setTexto(v); pago.reset() }} />
        <Campo etiqueta="Medio">
          {(id) => <select id={id} value={medio} onChange={(e) => setMedio(e.target.value as Medio)}>{MEDIOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>}
        </Campo>
        <button className="btn" disabled={problema !== '' || pago.isPending}>{pago.isPending ? 'Registrando…' : 'Registrar pago'}</button>
      </div>
      <div role="status">{(pago.isError || (problema && texto !== '')) && <p className="hint saldo">{pago.isError ? mensajeDe(pago.error) : problema}</p>}</div>
    </form>
  )
}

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
  checkin: (r) => `Check-in hecho: ${r.nombre}, habitación ${r.habitacion}`,
  checkout: (_, antes) => `Check-out hecho. La ${antes.habitacion} pasó a limpieza`,
  cancelar: () => 'Listo, la habitación quedó libre en esas fechas',
  noshow: () => 'Quedó marcada como que no se presentó',
  mudar: (r) => `Mudanza hecha: ahora está en la ${r.habitacion}`,
}

function Contenido({ r, hoy, editar, cambiar }: { r: ReservaDetalle; hoy: string; editar: () => void; cambiar: () => void }) {
  const accion = useAccion(r.id)
  const hacer = (a: Accion) => accion.mutate(a, { onSuccess: (n) => avisar(HECHO[a](n, r)) })
  const ocupado = accion.isPending
  const reservada = r.estado === 'reservada'
  const alojado = r.estado === 'alojado'
  const mudanza = r.mudanza_pendiente
  const pagos = r.pagos

  const dudas = [r.saldo > 0 && `quedan ${pesos(r.saldo)} sin cobrar`, r.salida > hoy && 'se libera antes de la fecha'].filter(Boolean)
  return (
    <>
      <div className="db">
        <Ficha r={r} />
        {reservada && !r.puede_checkin && r.motivo_no_checkin && (
          <div className={r.entrada > hoy ? 'msg info' : 'msg bad'}><b>Todavía no se puede hacer el check-in.</b> {r.motivo_no_checkin}</div>
        )}
        {mudanza && (
          <div className="msg info">
            <b>Cambio de habitación {mudanza.desde <= hoy ? 'para hoy' : 'previsto'}.</b> Pasa a la {mudanza.habitacion} el {corta(mudanza.desde)}.
            {alojado && mudanza.desde <= hoy && <div><button type="button" className="btn sm" disabled={ocupado} onClick={() => hacer('mudar')}>Hacer la mudanza</button></div>}
          </div>
        )}
        {(pagos.length > 0 || r.saldo > 0) && <h3>Pagos</h3>}
        {pagos.length > 0 && <div className="tw pagos"><table aria-label="Pagos"><tbody>{pagos.map((p) => <FilaPago key={p.id} p={p} />)}</tbody></table></div>}
        {/* La clave rearma el importe sugerido cuando cambia el saldo. */}
        {r.saldo > 0 && (reservada || alojado || r.estado === 'finalizada') && <NuevoPago key={r.saldo} r={r} />}
        {alojado && r.saldo > 0 && <div className="msg info"><b>Tiene saldo pendiente.</b> Conviene cobrarlo antes del check-out.</div>}
        <Historial id={r.id} />
        {accion.isError && <div className="msg bad" role="alert"><b>No se pudo hacer.</b> {textoError(accion.error)}</div>}
      </div>
      {(reservada || alojado || r.estado === 'finalizada') && (
        <div className="df">
          {reservada && <BotonConfirmar disabled={ocupado} alConfirmar={() => hacer('cancelar')}>Cancelar reserva</BotonConfirmar>}
          {reservada && r.entrada <= hoy && <BotonConfirmar disabled={ocupado} alConfirmar={() => hacer('noshow')}>No se presentó</BotonConfirmar>}
          {(reservada || (alojado && r.salida > hoy)) && <button type="button" className="btn" onClick={cambiar}>Cambiar de habitación</button>}
          <button type="button" className="btn" onClick={editar}>Editar</button>
          {reservada && <button type="button" className="btn pri" disabled={ocupado || !r.puede_checkin} onClick={() => hacer('checkin')}>Hacer check-in</button>}
          {alojado && (dudas.length
            ? <BotonConfirmar className="btn pri" confirmar={`Confirmar: ${dudas.join(' y ')}`} disabled={ocupado} alConfirmar={() => hacer('checkout')}>Hacer check-out</BotonConfirmar>
            : <button type="button" className="btn pri" disabled={ocupado} onClick={() => hacer('checkout')}>Hacer check-out</button>)}
        </div>
      )}
    </>
  )
}

export function DetalleReserva({ id, hoy, alCerrar, alEditar }: { id: number; hoy: string; alCerrar: () => void; alEditar: (r: ReservaDetalle) => void }) {
  const consulta = useReserva(id)
  const [cambiando, setCambiando] = useState(false)
  const r = consulta.data
  return (
    <Dialogo titulo={r ? `Habitación ${r.habitacion}` : 'Reserva'} extra={r && <PastillaEstado estado={r.estado} />} alCerrar={alCerrar}>
      {r === undefined
        ? <div className="db"><Datos de={consulta}>{() => null}</Datos></div>
        : cambiando
          ? <CambioHabitacion r={r} hoy={hoy} alTerminar={() => setCambiando(false)} />
          : <Contenido r={r} hoy={hoy} editar={() => alEditar(r)} cambiar={() => setCambiando(true)} />}
    </Dialogo>
  )
}
