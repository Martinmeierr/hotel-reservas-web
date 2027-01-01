/** Los pedidos a la panadería ya hechos: su estado, cómo resolver los dudosos y el historial. */
import { useId, useState } from 'react'
import { mensajeDe } from '../api/cliente.ts'
import { useComprobarPedido, useHistorialPedidos, useResolverPedido } from '../api/operacion.ts'
import type { PedidoPanaderia } from '../api/tiposOperacion.ts'
import { corta } from '../lib/fechas.ts'
import { enElHotel } from '../lib/momentos.ts'
import { detallePedido, ESTADOS_PEDIDO, kilos, motivoDe } from '../lib/panaderia.ts'
import { plural } from '../lib/texto.ts'
import { avisar } from './avisos.ts'
import { BotonConfirmar, Datos, Pastilla } from './Partes.tsx'

const PastillaPedido = ({ p }: { p: PedidoPanaderia }) => <Pastilla tono={ESTADOS_PEDIDO[p.estado][1]}>{ESTADOS_PEDIDO[p.estado][0]}</Pastilla>

/** «Comprobar» y las dos salidas a mano, para un pedido que no está confirmado. */
export function AccionesPedido({ p, alResolver }: { p: PedidoPanaderia; alResolver?: () => void }) {
  const comprobar = useComprobarPedido()
  const resolver = useResolverPedido()
  const ocupado = comprobar.isPending || resolver.isPending
  const error = resolver.error ?? comprobar.error
  const marcar = (llego: boolean) => {
    comprobar.reset()
    resolver.mutate({ id: p.id, llego }, {
      onSuccess: () => {
        avisar(llego ? 'Anotado: el pedido llegó' : 'Anotado: el pedido no llegó')
        alResolver?.()
      },
    })
  }
  return (
    <>
      {error && <p className="pan-error" role="alert"><b>No se pudo.</b> {mensajeDe(error)}</p>}
      <button
        type="button" className="btn" disabled={ocupado}
        onClick={() => {
          resolver.reset()
          comprobar.mutate(p.id, { onSuccess: () => avisar('Mirando los movimientos de la panadería…') })
        }}
      >Comprobar</button>
      <BotonConfirmar className="btn" confirmar="¿Llegó? Tocá de nuevo" disabled={ocupado} alConfirmar={() => marcar(true)}>Sí llegó</BotonConfirmar>
      <BotonConfirmar className="btn warn" confirmar="¿No llegó? Tocá de nuevo" disabled={ocupado} alConfirmar={() => marcar(false)}>No llegó</BotonConfirmar>
    </>
  )
}

/** Los de esta entrega. */
export function PedidosDelDia({ pedidos }: { pedidos: PedidoPanaderia[] }) {
  const id = useId()
  if (!pedidos.length) return null
  return (
    <section className="pan-dia" aria-labelledby={id} tabIndex={-1}>
      <h3 id={id}>Pedidos para esta entrega</h3>
      <ul>
        {pedidos.map((p) => (
          <li key={p.id}>
            <div className="pan-linea">
              <span><b>{enElHotel(p.creado_el)?.hora}</b> · {detallePedido(p.docenas, p.pan_kg)}</span>
              <PastillaPedido p={p} />
            </div>
            {p.motivo && <p className="hint">{motivoDe(p.motivo)}</p>}
            {p.estado === 'sin_respuesta' && <p className="hint"><strong>No lo vuelvas a pedir sin mirar.</strong> Comprobá o llamá a la panadería.</p>}
            {p.estado === 'enviado' && <p className="hint">La panadería dijo que sí; falta verlo en sus movimientos.</p>}
            {p.a_mano && p.estado === 'confirmado' && <p className="hint">Marcado a mano.</p>}
            {/* Al resolverlo se van los botones: el foco queda en la lista. */}
            {(p.estado === 'sin_respuesta' || p.estado === 'enviado') && (
              <div className="botones"><AccionesPedido p={p} alResolver={() => document.getElementById(id)?.parentElement?.focus()} /></div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Tabla() {
  const consulta = useHistorialPedidos()
  return (
    <Datos de={consulta}>
      {({ pedidos }) => (pedidos.length ? (
        // Los roles van escritos: en el celular cada fila se ve como una tarjeta y el navegador dejaría de leerla como tabla.
        <div className="tw">
          <table className="pan-tabla" role="table" aria-label="Historial de pedidos">
            <thead role="rowgroup"><tr role="row">{['Día', 'Hora', 'Sugerido', 'Medialunas', 'Pan', 'Estado'].map((t) => <th key={t} role="columnheader">{t}</th>)}</tr></thead>
            <tbody role="rowgroup">
              {pedidos.map((p) => {
                const cuando = enElHotel(p.creado_el)
                return (
                  <tr key={p.id} role="row">
                    <td role="cell" data-t="Día">{cuando && corta(cuando.dia)}</td>
                    <td role="cell" data-t="Hora">{cuando?.hora}</td>
                    <td role="cell" data-t="Sugerido">{p.diferencia ? `${p.sugerido === 1 ? 'Falta' : 'Faltan'} ${p.sugerido}` : plural(p.sugerido, 'docena')}</td>
                    <td role="cell" data-t="Medialunas">{plural(p.docenas, 'docena')}</td>
                    <td role="cell" data-t="Pan">{p.pan_kg ? `${kilos(p.pan_kg)} kg` : 'Sin pan'}</td>
                    <td role="cell" data-t="Estado"><PastillaPedido p={p} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="empty">Todavía no se hizo ningún pedido desde el sistema.</p>)}
    </Datos>
  )
}

export function HistorialPedidos() {
  const [abierto, setAbierto] = useState(false)
  return (
    <div className="pan-historial">
      <button type="button" className="btn sm" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>Historial de pedidos</button>
      {abierto && <Tabla />}
    </div>
  )
}
