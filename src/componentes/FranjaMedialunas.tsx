import { useEffect, useRef, type ReactNode } from 'react'
import type { Panaderia, PedidoPanaderia, ResumenMedialunas } from '../api/tiposOperacion.ts'
import { useDialogos } from '../dialogos/contexto.ts'
import { cuenta, estimacion, faltantes, titular } from '../lib/medialunas.ts'
import { hora } from '../lib/momentos.ts'
import { aLas, botonDe, detallePedido, enCamino, faltanDocenas, motivoDe, oferta, panaderiaDe, vivos } from '../lib/panaderia.ts'
import { Icono } from './Iconos.tsx'
import { AccionesPedido } from './PedidosPanaderia.tsx'

/** `m` falta con una API anterior o con lo que haya en caché, y es null si no es el día de hoy. */
export function FranjaMedialunas({ m, fecha }: { m: ResumenMedialunas | null | undefined; fecha: string }) {
  const { abrir } = useDialogos()
  if (!m) return null
  const p = panaderiaDe(m)
  // Aunque no haya desayunos, se puede querer pedir algo.
  if (p) return <FranjaPedido m={m} p={p} fecha={fecha} />
  if (!m.personas && !m.habitaciones_sin_personas) return null
  const falta = faltantes(m)
  return (
    <section className={falta ? 'franja incompleta' : 'franja'} aria-label="Medialunas">
      <Icono de="medialuna" />
      <div>
        <b>{titular(m, fecha)}</b>
        {m.pedido_el && <p className="ml-pedido">Ya pedido, a las {hora(m.pedido_el)}</p>}
        {m.personas > 0 && <p>{cuenta(m)}</p>}
        {falta && <p><strong>{falta}</strong> {estimacion(m)}</p>}
      </div>
      <button type="button" className="cta" onClick={() => abrir({ tipo: 'medialunas' })}>Ver detalle</button>
    </section>
  )
}

const CONFIRMADO = 'Confirmado en los movimientos de la panadería.'
function comoEsta(pedidos: PedidoPanaderia[]): string {
  if (pedidos.some((x) => x.estado !== 'confirmado')) return 'Falta verlo en los movimientos de la panadería.'
  return pedidos.some((x) => x.a_mano) ? 'Marcado a mano como recibido.' : CONFIRMADO
}

/** Con la panadería configurada, la franja cuenta en qué está el pedido. */
function FranjaPedido({ m, p, fecha }: { m: ResumenMedialunas; p: Panaderia; fecha: string }) {
  const { abrir } = useDialogos()
  const seccion = useRef<HTMLElement>(null)
  const conFoco = useRef(false)
  // Los botones cambian con el estado del pedido: si el que tenía el foco se fue, queda en la franja.
  useEffect(() => {
    if (conFoco.current && document.activeElement === document.body) seccion.current?.focus({ preventScroll: true })
  })

  const falta = faltantes(m)
  const o = oferta(m)
  const viajando = p.pedidos.find(enCamino)
  const dudoso = p.pedidos.find((x) => x.estado === 'sin_respuesta')
  const hechos = vivos(p)
  const ultimo = hechos[0]
  const rechazado = p.pedidos[0]?.estado === 'rechazado' ? p.pedidos[0] : undefined
  const total = detallePedido(p.docenas_pedidas, p.pan_pedido_kg) + (hechos.length > 1 ? ` (en ${hechos.length} pedidos)` : '')

  const ver = (texto: string) => <button type="button" className={o || texto === 'Ver pedido' ? 'btn' : 'cta'} onClick={() => abrir({ tipo: texto === 'Ver pedido' ? 'pedido' : 'medialunas' })}>{texto}</button>
  const armar = o && <button type="button" className="cta" onClick={() => abrir({ tipo: 'pedido' })}>{botonDe(o)}</button>
  const otro = !o && <button type="button" className="btn" onClick={() => abrir({ tipo: 'pedido', otro: true })}>Hacer otro pedido</button>
  const noSalio = rechazado && <p>{ultimo && <strong>El último pedido no se guardó. </strong>}{motivoDe(rechazado.motivo)}</p>

  let tono = ''
  let titulo: string = titular(m, fecha)
  let cuerpo: ReactNode
  let botones: ReactNode = <>{otro}{ver('Ver detalle')}{armar}</>

  if (viajando) {
    titulo = viajando.estado === 'en_cola' ? 'Pedido en cola para enviar' : 'Enviando el pedido a la panadería…'
    cuerpo = <p>{detallePedido(viajando.docenas, viajando.pan_kg)}. No hace falta hacer nada.</p>
    botones = ver('Ver pedido')
  } else if (dudoso) {
    tono = 'alerta'
    titulo = 'No sabemos si el pedido llegó'
    cuerpo = (
      <>
        <p>{detallePedido(dudoso.docenas, dudoso.pan_kg)}, {aLas(dudoso.creado_el, fecha)}.</p>
        <p><strong>No lo vuelvas a pedir sin mirar:</strong> podrían llegar dos. Comprobá o llamá a la panadería.</p>
      </>
    )
    botones = <><AccionesPedido key={dudoso.id} p={dudoso} />{ver('Ver pedido')}</>
  } else if (ultimo && p.faltan > 0) {
    titulo = faltanDocenas(p.faltan)
    cuerpo = <><p>Después del pedido subió la cuenta.{!m.pedido_el && ` Pedido: ${p.docenas_pedidas} · Hacen falta: ${m.docenas}.`}</p>{noSalio}</>
    botones = <>{ver('Ver pedido')}{armar}</>
  } else if (ultimo && !o) {
    tono = 'hecha'
    titulo = `Pedido enviado ${aLas(ultimo.creado_el, fecha)}`
    cuerpo = <><p>{total} · {comoEsta(hechos)}</p>{m.pedido_el && <p>Además está marcado «Ya pedido», a las {hora(m.pedido_el)}.</p>}{noSalio}</>
    botones = <>{otro}{ver('Ver pedido')}</>
  } else {
    if (rechazado) {
      tono = 'alerta'
      titulo = 'El pedido no se guardó'
    }
    cuerpo = (
      <>
        {noSalio}
        {rechazado && <p>{titular(m, fecha)}.</p>}
        {ultimo && <p>Ya pedido: {total}.</p>}
        {m.pedido_el && <p className="ml-pedido">Ya pedido, a las {hora(m.pedido_el)}</p>}
        {m.personas > 0 && <p>{cuenta(m)}</p>}
      </>
    )
  }

  return (
    <section
      ref={seccion} tabIndex={-1} className={['franja', tono, falta && 'incompleta'].filter(Boolean).join(' ')} aria-label="Medialunas"
      onFocus={() => { conFoco.current = true }}
      onBlur={(e) => { if (e.relatedTarget) conFoco.current = e.currentTarget.contains(e.relatedTarget) }}
    >
      <Icono de="medialuna" />
      <div role="status">
        <b>{titulo}</b>
        {cuerpo}
        {falta && <p><strong>{falta}</strong> {estimacion(m)}</p>}
      </div>
      <div className="botones">{botones}</div>
    </section>
  )
}
