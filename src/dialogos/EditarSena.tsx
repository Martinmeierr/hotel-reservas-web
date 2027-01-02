import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ErrorApi, esIncierto, mensajeDe } from '../api/cliente.ts'
import { useSena, useTraerReserva } from '../api/consultas.ts'
import type { AltaSena, Estado, Medio, ReservaDetalle } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoPesos } from '../componentes/CampoPesos.tsx'
import { EntradaFecha } from '../componentes/EntradaFecha.tsx'
import { aLaVista, BotonConfirmar, Campo } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { useOcupado, useSinGuardar, ventanas } from '../componentes/ventana.ts'
import { fechaUtil, numerica } from '../lib/fechas.ts'
import { adicionalDe } from '../lib/horarios.ts'
import { leerImporte, miles, pesos } from '../lib/plata.ts'
import { MEDIOS, nombreMedio } from '../lib/textos.ts'

/** La seña es el pago `es_sena` sin anular: hay a lo sumo uno. */
export const senaDe = (r: ReservaDetalle) => r.pagos.find((p) => p.es_sena && !p.anulado)
/** «Efectivo · 26/12/2026» */
export const comoSeSeno = (r: ReservaDetalle): string => {
  const p = senaDe(r)
  return p ? `${nombreMedio(p.medio)} · ${numerica(p.fecha.slice(0, 10))}` : ''
}

/** En éstas la estadía ya no está en marcha: corregir la plata pide confirmación. */
const CERRADAS: Partial<Record<Estado, string>> = { finalizada: 'está finalizada', cancelada: 'está cancelada', no_show: 'figura como que no se presentó' }

/** Si lo guardado ya es lo que se pidió. */
function quedo(r: ReservaDetalle, d: AltaSena): boolean {
  const p = senaDe(r)
  return r.sena === d.importe && (d.importe === 0 || (p?.medio === d.medio && (!d.fecha || p?.fecha.slice(0, 10) === d.fecha)))
}

export function EditarSena({ r, fecha: calendario, alTerminar }: { r: ReservaDetalle; fecha: string; alTerminar: () => void }) {
  const valores = (de: ReservaDetalle): { monto: string; medio: Medio | ''; fecha: string; sena: number } => {
    const p = senaDe(de)
    return { monto: de.sena ? miles(de.sena) : '', medio: p?.medio ?? '', fecha: p?.fecha.slice(0, 10) ?? calendario, sena: de.sena }
  }
  /** Como estaba al empezar: un refresco posterior no pisa lo escrito. */
  const [base, setBase] = useState(() => valores(r))
  /** La seña que la persona tiene vista. Cambia sólo cuando se le muestra otra. */
  const [anterior, setAnterior] = useState(base.sena)
  const [monto, setMonto] = useState(base.monto)
  const [medio, setMedio] = useState<Medio | ''>(base.medio)
  const [dia, setDia] = useState(base.fecha)
  const [aviso, setAviso] = useState<{ fuerte: string; texto: string } | null>(null)
  /** Un guardado que hay que comprobar antes de dejar repetirlo. `rechazo`: lo que contestó la API; sin eso, no contestó. */
  const [porVer, setPorVer] = useState<{ pedido: AltaSena; rechazo: string | null } | null>(null)
  const [viendo, setViendo] = useState(false)
  const guardar = useSena(r.id)
  const traer = useTraerReserva(r.id)
  const form = useRef<HTMLFormElement>(null)
  const titulo = useId()
  const ocupado = guardar.isPending || viendo
  const incierto = porVer !== null && porVer.rechazo === null

  useSinGuardar(monto !== base.monto || medio !== base.medio || dia !== base.fecha || incierto, incierto ? 'mirá la seña en la reserva' : undefined)
  useOcupado(ocupado)
  useEffect(() => {
    form.current?.querySelector('input')?.focus()
    aLaVista(form.current)
  }, [])

  const importe = leerImporte(monto)
  const otros = r.pagado - r.sena
  const maximo = r.monto + adicionalDe(r) - otros
  const problema =
    importe === null ? 'Ingresá un monto válido'
    : importe > maximo ? `La seña supera lo que falta pagar. Máximo: ${pesos(maximo)}`
    : importe === 0 ? ''
    : !medio ? 'Elegí el medio de pago'
    : dia && !fechaUtil(dia) ? 'Revisá la fecha.'
    : dia > calendario ? 'La fecha del pago no puede ser futura'
    : ''
  const quita = importe === 0 && anterior > 0
  const cerrada = CERRADAS[r.estado]
  const pregunta = quita || cerrada ? `${cerrada ? `La reserva ${cerrada}. ` : ''}${quita ? '¿Quitar la seña?' : '¿Guardar igual?'} Tocá de nuevo` : ''
  const frenado = problema !== '' || ocupado || porVer !== null

  function terminar(d: AltaSena) {
    avisar(d.importe ? `Seña guardada: ${pesos(d.importe)}` : 'La reserva quedó sin seña')
    alTerminar()
  }

  /** Trae la reserva: si ya quedó como se pidió, listo; si no, muestra cómo está y decide la persona. Nunca reintenta. */
  async function comprobar(pedido: AltaSena, rechazo: string | null) {
    setPorVer({ pedido, rechazo })
    setViendo(true)
    try {
      const n = await traer()
      if (quedo(n, pedido)) return terminar(pedido)
      setAnterior(n.sena)
      // Lo que la persona no tocó pasa a lo nuevo: si no, al volver a guardar desharía sin querer lo que cambió otro.
      const nueva = valores(n)
      if (monto === base.monto) setMonto(nueva.monto)
      if (medio === base.medio) setMedio(nueva.medio)
      if (dia === base.fecha) setDia(nueva.fecha)
      setBase(nueva)
      setPorVer(null)
      const ahora = n.sena ? `La seña ahora es de ${pesos(n.sena)} (${comoSeSeno(n)}).` : 'La reserva ahora no tiene seña.'
      setAviso(rechazo === null
        ? { fuerte: 'No quedó como la pediste.', texto: `${ahora} Revisala y, si corresponde, volvé a guardar.` }
        : { fuerte: 'No se guardó.', texto: rechazo })
    } catch {
      // Sigue sin saberse: queda el botón para volver a mirar.
    } finally {
      setViendo(false)
    }
  }

  async function enviar() {
    if (frenado || importe === null) return
    // A medio escribir, el campo entrega la fecha vacía: sin esto se guardaría la que tenía, callado.
    if (importe > 0 && form.current?.querySelector<HTMLInputElement>('.entrada-fecha input')?.validity.customError) {
      return setAviso({ fuerte: 'No se guardó.', texto: 'Terminá de escribir la fecha, o borrala.' })
    }
    const pedido: AltaSena = { importe, anterior, ...(importe > 0 && medio && { medio, ...(dia && { fecha: dia }) }) }
    setAviso(null)
    try {
      await guardar.mutateAsync(pedido)
      terminar(pedido)
    } catch (e) {
      const cambiada = e instanceof ErrorApi && e.codigo === 'sena_cambiada'
      // Minimizada, el aviso de adentro no se ve.
      if (ventanas.actual?.minimizada()) avisar(esIncierto(e) ? 'No sabemos si la seña se guardó.' : mensajeDe(e))
      if (cambiada || esIncierto(e)) await comprobar(pedido, cambiada ? mensajeDe(e) : null)
      else setAviso({ fuerte: 'No se guardó.', texto: mensajeDe(e) })
    }
  }

  function alEnviar(e: FormEvent) {
    e.preventDefault()
    // Con Enter no se saltea la confirmación.
    if (!pregunta) void enviar()
  }
  const escribir = <V,>(poner: (v: V) => void) => (v: V) => {
    poner(v)
    setAviso(null)
  }

  return (
    <form ref={form} className="sena" onSubmit={alEnviar} noValidate aria-labelledby={titulo}>
      <h3 id={titulo}>{base.sena ? 'Editar seña' : 'Cargar seña'}</h3>
      {r.grupo_reservas.length > 1 && <p className="hint">Es la seña de la habitación {r.habitacion} solamente: en las reservas de varias habitaciones cada una tiene su parte.</p>}
      <div className="pay">
        <CampoPesos etiqueta="Monto de la seña ($)" disabled={ocupado} valor={monto} alCambiar={escribir(setMonto)} />
        <Campo etiqueta="Medio de la seña">
          {(id) => (
            <Selector id={id} disabled={ocupado} valor={medio} vacio="Elegir medio…" alCambiar={escribir((v: string) => setMedio(v as Medio))} opciones={MEDIOS.map(([valor, texto]) => ({ valor, texto }))} />
          )}
        </Campo>
        <Campo etiqueta="Fecha de la seña">
          {(id) => <EntradaFecha id={id} max={calendario} disabled={ocupado} valor={dia} alCambiar={(v) => escribir(setDia)(v)} />}
        </Campo>
      </div>
      <div role="status">
        {!problema && importe !== null && <p className="hint">Saldo nuevo: <b>{pesos(maximo - importe)}</b></p>}
        {problema && monto.trim() !== '' && <p className="hint saldo">{problema}</p>}
      </div>
      {aviso && <div ref={aLaVista} className="msg bad" role="alert"><b>{aviso.fuerte}</b> {aviso.texto}</div>}
      {porVer && (
        <div ref={aLaVista} className="msg bad" role="alert">
          <b>{incierto ? 'No sabemos si se guardó.' : porVer.rechazo}</b> {viendo ? 'Comprobando cómo quedó…' : 'No se pudo comprobar cómo quedó.'}
          {!viendo && <div><button type="button" className="btn sm" onClick={() => void comprobar(porVer.pedido, porVer.rechazo)}>Comprobar cómo quedó</button></div>}
        </div>
      )}
      <div className="botones">
        <button type="button" className="btn" disabled={ocupado} onClick={alTerminar}>Cancelar</button>
        {pregunta
          // Si cambia lo que se pregunta, se vuelve a preguntar desde cero.
          ? <BotonConfirmar key={pregunta} className="btn pri" confirmar={pregunta} disabled={frenado} alConfirmar={() => void enviar()}>Guardar seña</BotonConfirmar>
          : <button className="btn pri" disabled={frenado}>{guardar.isPending ? 'Guardando…' : 'Guardar seña'}</button>}
      </div>
    </form>
  )
}
