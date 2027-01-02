/** La ventana del pedido a la panadería: docenas, pan y el segundo toque. */
import { useId, useState, type ReactNode } from 'react'
import { esIncierto, mensajeDe } from '../api/cliente.ts'
import { useEnviarPedido, useMedialunas } from '../api/operacion.ts'
import type { Medialunas, Panaderia } from '../api/tiposOperacion.ts'
import { avisar } from '../componentes/avisos.ts'
import { BotonCancelar, Dialogo } from '../componentes/Dialogo.tsx'
import { elegirTodo } from '../componentes/elegirTodo.ts'
import { BotonConfirmar, Datos } from '../componentes/Partes.tsx'
import { HistorialPedidos, PedidosDelDia } from '../componentes/PedidosPanaderia.tsx'
import { useOcupado, useSinGuardar } from '../componentes/ventana.ts'
import { diaDesayuno } from '../lib/medialunas.ts'
import { hora } from '../lib/momentos.ts'
import { cerrada, kilos, leerDocenas, leerKilos, MAX_DOCENAS, MAX_KILOS, oferta, panaderiaDe, sinResolver, type Oferta } from '../lib/panaderia.ts'
import { plural } from '../lib/texto.ts'

function Cantidad({ etiqueta, unidad, valor, numero, paso, max, ayuda, error, alCambiar }: {
  etiqueta: string
  /** Lo que se suma o se resta, para quien no ve los signos. */
  unidad: string
  valor: string
  numero: number | null
  paso: number
  max: number
  ayuda?: string | undefined
  error: string
  alCambiar: (v: string) => void
}) {
  const id = useId()
  const n = numero ?? 0
  const mover = (d: number) => alCambiar(kilos(Math.min(max, Math.max(0, n + d))))
  return (
    <div className="f">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="pan-cantidad">
        <button type="button" className="btn" aria-label={`Restar ${unidad}`} aria-disabled={n <= 0 || undefined} onClick={() => n > 0 && mover(-paso)}>−</button>
        <input id={id} inputMode={paso < 1 ? 'decimal' : 'numeric'} autoComplete="off" maxLength={6} value={valor} aria-invalid={numero === null} aria-describedby={`${id}-ayuda`} onChange={(e) => alCambiar(e.target.value)} {...elegirTodo} />
        <button type="button" className="btn" aria-label={`Sumar ${unidad}`} aria-disabled={n >= max || undefined} onClick={() => n < max && mover(paso)}>+</button>
      </div>
      <p id={`${id}-ayuda`} className={numero === null ? 'hint saldo' : 'hint'} aria-live="polite">{numero === null ? error : ayuda}</p>
    </div>
  )
}

/** Un pedido más, sin que falte nada: arranca en 0. */
const OTRO: Oferta = { sugerido: 0, diferencia: false }

function Formulario({ m, p, fecha, inicial, children, alCerrar }: { m: Medialunas; p: Panaderia; fecha: string; inicial: Oferta; children: ReactNode; alCerrar: () => void }) {
  const envio = useEnviarPedido()
  /** Repetir un envío dudoso no puede duplicarlo. Cambia sólo con «Ya lo vi»: ahí va otro `ultimo`, y el anterior, si sigue viajando, se rechaza. */
  const [operacion, setOperacion] = useState(() => crypto.randomUUID())
  /** Lo que había a la vista al empezar, o lo último que se dijo haber visto. */
  const [visto, setVisto] = useState({ fecha: m.fecha, ultimo: p.ultimo, marcado: m.pedido_el })
  const [docenas, setDocenas] = useState(String(inicial.sugerido))
  const [conPan, setConPan] = useState(false)
  const [pan, setPan] = useState('0')
  /** Hubo un envío sin respuesta. Cambiar las cantidades no lo aclara. */
  const [dudoso, setDudoso] = useState(false)
  const id = useId()
  useOcupado(envio.isPending)
  useSinGuardar(docenas !== String(inicial.sugerido) || conPan || dudoso, dudoso ? 'revisá el pedido en el Tablero' : undefined)

  const n = leerDocenas(docenas)
  const k = conPan ? leerKilos(pan) : 0
  const sugerido = oferta(m)?.sugerido ?? 0
  const cambio = m.fecha !== visto.fecha
    ? `Cambió el día: ahora el pedido es para el desayuno del ${diaDesayuno(m.fecha)}.`
    : p.ultimo !== visto.ultimo ? 'Recién se hizo otro pedido para esta entrega. Miralo antes de enviar.'
    : m.pedido_el && m.pedido_el !== visto.marcado ? 'Recién se marcó que las medialunas ya están pedidas. Fijate si hace falta pedir más.' : ''
  const impide = !p.abierta ? cerrada(p, fecha)
    : p.pedidos.some(sinResolver) ? 'Hay un pedido sin resolver: primero hay que saber si llegó.'
    : cambio ? 'Confirmá que viste el aviso.'
    : n === null || k === null ? 'Revisá las cantidades.'
    : conPan && k === 0 ? 'Poné cuántos kilos, o apagá «Pedir pan».'
    : !n && !k ? 'Poné docenas o pan para enviar.'
    : ''
  const diferencia = n === null ? 0 : n - sugerido
  const ayuda = inicial === OTRO ? 'Se suma a lo que ya esté pedido.' : `Sugerido: ${plural(sugerido, 'docena')}. ${diferencia ? `Vas a pedir ${Math.abs(diferencia)} ${diferencia < 0 ? 'menos' : 'más'}.` : 'Se puede cambiar.'}`
  const cambiar = <T,>(poner: (v: T) => void) => (v: T) => {
    envio.reset()
    poner(v)
  }
  function enviar() {
    if (impide || envio.isPending || n === null || k === null) return
    envio.mutate({ fecha: visto.fecha, docenas: n, pan_kg: k, ultimo: visto.ultimo, operacion }, {
      onSuccess: (r) => {
        // Era la repetición de uno que ya se había anotado y no salió: no se mandó nada nuevo.
        if (r.panaderia?.pedidos[0]?.estado === 'rechazado') return avisar('Ese pedido no se guardó en la panadería. Miralo y envialo de nuevo.')
        avisar('Pedido en camino a la panadería')
        alCerrar()
      },
      onError: (e) => { if (esIncierto(e)) setDudoso(true) },
    })
  }
  function yaLoVi() {
    envio.reset()
    setVisto({ fecha: m.fecha, ultimo: p.ultimo, marcado: m.pedido_el })
    setOperacion(crypto.randomUUID())
    setDudoso(false)
  }

  return (
    <>
      <div className="mdl-b">
        {children}
        {cambio && (
          <div className="msg info" role="alert">
            <p><b>Ojo.</b> {cambio}</p>
            <button type="button" className="btn sm" onClick={yaLoVi}>Ya lo vi</button>
          </div>
        )}
        <Cantidad etiqueta="Medialunas de manteca (docenas)" unidad="una docena" valor={docenas} numero={n} paso={1} max={MAX_DOCENAS} ayuda={ayuda} error={`Un número entero, de 0 a ${MAX_DOCENAS}.`} alCambiar={cambiar(setDocenas)} />
        <label className="pan-pedir"><input type="checkbox" role="switch" checked={conPan} onChange={(e) => cambiar(setConPan)(e.target.checked)} /> Pedir pan</label>
        {conPan && <Cantidad etiqueta="Pan sin marcar (kg)" unidad="un cuarto kilo" valor={pan} numero={k} paso={0.25} max={MAX_KILOS} ayuda="De a un cuarto: 0,25 · 0,5 · 0,75." error={`De a 0,25, hasta ${kilos(MAX_KILOS)}.`} alCambiar={cambiar(setPan)} />}
        <HistorialPedidos />
      </div>
      <div className="mdl-f">
        <div className={envio.isError || (dudoso && !impide) ? 'mdl-sum bad' : 'mdl-sum info'} id={id} role="status">
          {envio.isError && !esIncierto(envio.error) ? <><b>No se envió.</b> {mensajeDe(envio.error)}</>
            : impide && !envio.isError ? <b>{impide}</b>
            : dudoso && <><b>No sabemos si salió.</b> Mirá el pedido antes de repetirlo.</>}
        </div>
        <BotonCancelar disabled={envio.isPending} />
        <BotonConfirmar className="cta" confirmar="¿Enviar? Tocá de nuevo" descripcion={id} disabled={Boolean(impide) || envio.isPending} reinicio={[docenas, conPan, pan, sugerido, p.ultimo, m.fecha, m.pedido_el].join()} alConfirmar={enviar}>
          {envio.isPending ? 'Enviando…' : 'Enviar pedido'}
        </BotonConfirmar>
      </div>
    </>
  )
}

function Contenido({ m, fecha, otro, alCerrar }: { m: Medialunas; fecha: string; otro: boolean; alCerrar: () => void }) {
  const p = panaderiaDe(m)
  const o = oferta(m)
  // Una vez abierto el formulario no se va, aunque otro haga un pedido: lo escrito no se pierde.
  const [inicial, setInicial] = useState(otro ? OTRO : o)
  if (!inicial && o) setInicial(o)
  if (!p) return <div className="mdl-b"><p className="empty">El pedido desde el sistema no está configurado.</p></div>
  const antes = (
    <>
      <p className="pan-entrega">{m.fecha > fecha ? `Entrega mañana, ${diaDesayuno(m.fecha)} · turno mañana` : `Desayuno de hoy, ${diaDesayuno(m.fecha)}`}</p>
      <PedidosDelDia pedidos={p.pedidos} />
      {m.pedido_el && <p className="ml-pedido">Ya pedido, a las {hora(m.pedido_el)}</p>}
    </>
  )
  if (inicial) return <Formulario m={m} p={p} fecha={fecha} inicial={inicial} alCerrar={alCerrar}>{antes}</Formulario>
  return (
    <div className="mdl-b">
      {antes}
      {!p.pedidos.some(sinResolver) && (
        <div className="botones">
          <p className="hint">No hace falta pedir nada más.</p>
          <button type="button" className="btn" onClick={() => setInicial(OTRO)}>Hacer otro pedido</button>
        </div>
      )}
      <HistorialPedidos />
    </div>
  )
}

export function PedidoPanaderia({ fecha, otro = false, alCerrar }: { fecha: string; otro?: boolean; alCerrar: () => void }) {
  const consulta = useMedialunas()
  return (
    <Dialogo tipo="pedido" titulo="Pedido a la panadería" alCerrar={alCerrar} resumen={consulta.data ? diaDesayuno(consulta.data.fecha) : ''}>
      {consulta.data
        ? <Contenido m={consulta.data} otro={otro} fecha={fecha} alCerrar={alCerrar} />
        : <div className="mdl-b"><Datos de={consulta}>{() => null}</Datos></div>}
    </Dialogo>
  )
}
