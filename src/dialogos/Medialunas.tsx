import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, type ReactNode } from 'react'
import { mensajeDe } from '../api/cliente.ts'
import { useMedialunas, usePedidoMedialunas } from '../api/operacion.ts'
import type { Medialunas as Datos_ } from '../api/tiposOperacion.ts'
import { Dialogo } from '../componentes/Dialogo.tsx'
import { Circulo, Datos, Pastilla } from '../componentes/Partes.tsx'
import { HistorialPedidos, PedidosDelDia } from '../componentes/PedidosPanaderia.tsx'
import { diaDesayuno, enDocenas, estimacion, faltantes, paraCuando, titular } from '../lib/medialunas.ts'
import { hora } from '../lib/momentos.ts'
import { botonDe, oferta, panaderiaDe, sinResolver, vivos } from '../lib/panaderia.ts'
import { enumerar, plural } from '../lib/texto.ts'
import { useDialogos } from './contexto.ts'

const MOTIVOS: Record<Datos_['no_cuentan'][number]['motivo'], string> = {
  sin_desayuno: 'Sin desayuno incluido',
  desayuno_sin_cargar: 'No dice si tiene desayuno',
  se_va_hoy: 'Se va hoy',
}
const deGrupo = (h: string[]) => (h.length > 1 ? `Habitaciones ${enumerar(h)}` : '')

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h3 id={id}>{titulo}</h3>
      {children}
    </section>
  )
}

function Contenido({ m }: { m: Datos_ }) {
  const { abrir } = useDialogos()
  const p = panaderiaDe(m)
  return (
    <>
      {p && <PedidosDelDia pedidos={p.pedidos} />}
      {m.faltan.length > 0 && (
        <Seccion titulo="Falta cargar la cantidad de personas">
          <ul className="ml-lista">
            {m.faltan.map((f) => (
              <li key={f.reserva_id} className="row">
                <Circulo habitacion={f.habitaciones[0] ?? ''} tono={f.estado === 'reservada' ? 'entra' : 'aloj'} />
                <span className="g">
                  <b>{f.nombre}</b>
                  <small>{[deGrupo(f.habitaciones), f.estado === 'alojado' ? 'Alojado' : f.entra_hoy ? 'Reservada · entra hoy' : 'Reservada'].filter(Boolean).join(' · ')}</small>
                </span>
                <button type="button" className="btn sm" onClick={() => abrir({ tipo: 'detalle', id: f.reserva_id }, { tipo: 'medialunas' })} aria-label={`Abrir la reserva de ${f.nombre}`}>Abrir</button>
              </li>
            ))}
          </ul>
        </Seccion>
      )}
      <Seccion titulo={m.faltan.length ? 'Lo contado hasta ahora' : 'La cuenta'}>
        {m.cuentan.length ? (
          <div className="tw">
            <table aria-label="La cuenta">
              <thead><tr><th>Hab.</th><th>Huésped</th><th className="n">Personas</th><th className="n">Medialunas</th></tr></thead>
              <tbody>
                {m.cuentan.map((c) => (
                  <tr key={c.reserva_id}>
                    <td className="ml-hab">{c.habitaciones.join(', ')}</td>
                    <td className="ml-nombre">{c.nombre} {c.estado === 'reservada' && <Pastilla tono="dep">Todavía no entró</Pastilla>}</td>
                    <td className="n">{c.personas}</td>
                    <td className="n">{c.medialunas}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row" colSpan={2}>Total</th><td className="n">{m.personas}</td><td className="n">{m.medialunas}</td></tr></tfoot>
            </table>
          </div>
        ) : <p className="empty">Todavía no se puede contar a nadie.</p>}
      </Seccion>
      {m.no_cuentan.length > 0 && (
        <Seccion titulo="No cuentan">
          <ul className="ml-lista">
            {m.no_cuentan.map((n) => (
              <li key={`${n.reserva_id}-${n.motivo}`} className="row">
                <Circulo habitacion={n.habitaciones[0] ?? ''} tono="muted" />
                <span className="g"><b>{n.nombre}</b><small>{[deGrupo(n.habitaciones), MOTIVOS[n.motivo]].filter(Boolean).join(' · ')}</small></span>
              </li>
            ))}
          </ul>
        </Seccion>
      )}
      {p && <HistorialPedidos />}
    </>
  )
}

/** El total va en el pie: se ve siempre, por larga que sea la lista. */
function Total({ m, fecha }: { m: Datos_; fecha: string }) {
  const falta = faltantes(m)
  if (!m.personas || falta) {
    return (
      <div className={falta ? 'ml-total incompleto' : 'ml-total'}>
        <b>{!m.personas ? titular(m, fecha) : `Comprar al menos ${plural(m.docenas, 'docena')}`}</b>
        {falta && <p><strong>{falta}</strong> {m.personas > 0 && `Lo contado ${Math.floor(m.medialunas / 12) === 1 ? 'es' : 'son'} ${enDocenas(m.medialunas) || `${m.medialunas} medialunas`}. `}{estimacion(m)}</p>}
      </div>
    )
  }
  const son = enDocenas(m.medialunas) || `${m.medialunas} medialunas`
  return (
    <div className="ml-total">
      <b>Comprar {plural(m.docenas, 'docena')}</b>
      <p>{m.sobran ? `${son}. Comprando ${m.docenas} ${m.sobran === 1 ? 'sobra' : 'sobran'} ${m.sobran}.` : `${son} justas.`}</p>
    </div>
  )
}

function Pedido({ m }: { m: Datos_ }) {
  const { abrir } = useDialogos()
  const pedido = usePedidoMedialunas()
  const p = panaderiaDe(m)
  const o = oferta(m)
  const marcar = (si: boolean) => pedido.mutate({ fecha: m.fecha, pedido: si })
  return (
    <div className="ml-marca">
      {pedido.isError && <p className="mdl-sum bad" role="alert"><b>No se guardó.</b> {mensajeDe(pedido.error)}</p>}
      <div role="status">{m.pedido_el && <b className="ml-pedido">Ya pedido, a las {hora(m.pedido_el)}</b>}</div>
      {m.pedido_el
        ? <button type="button" className="btn" disabled={pedido.isPending} onClick={() => marcar(false)}>Deshacer</button>
        // Con la panadería, lo principal es pedir desde acá; «Ya pedido» queda para lo pedido por afuera.
        : (!p || o || !vivos(p).length) && <button type="button" className={p ? 'btn' : 'cta'} disabled={pedido.isPending} onClick={() => marcar(true)}>Ya pedido</button>}
      {p && !o && !p.pedidos.some(sinResolver) && (
        <button type="button" className="btn" onClick={() => abrir({ tipo: 'pedido', otro: true }, { tipo: 'medialunas' })}>Hacer otro pedido</button>
      )}
      {p && (o || p.pedidos.length > 0) && (
        <button type="button" className={o ? 'cta' : 'btn'} onClick={() => abrir({ tipo: 'pedido' }, { tipo: 'medialunas' })}>{o ? botonDe(o) : 'Ver pedido'}</button>
      )}
    </div>
  )
}

export function Medialunas({ fecha, alCerrar }: { fecha: string; alCerrar: () => void }) {
  const consulta = useMedialunas()
  const cliente = useQueryClient()
  // La franja de atrás tiene que decir el mismo número.
  useEffect(() => {
    void cliente.invalidateQueries({ queryKey: ['tablero'] })
  }, [cliente])
  const m = consulta.data
  const titulo = m ? `Medialunas para ${paraCuando(m.fecha, fecha)}, ${diaDesayuno(m.fecha)}` : 'Medialunas'
  return (
    <Dialogo tipo="medialunas" titulo={titulo} alCerrar={alCerrar} resumen={m ? titular(m, fecha) : ''}>
      <div className="mdl-b"><Datos de={consulta}>{(d) => <Contenido m={d} />}</Datos></div>
      {m && <div className="mdl-f"><Total m={m} fecha={fecha} /><Pedido m={m} /></div>}
    </Dialogo>
  )
}
