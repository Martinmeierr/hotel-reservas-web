import { useEffect, useState } from 'react'
import { mensajeDe, noSePudo } from '../api/cliente.ts'
import { useMedialunas, usePedidoMedialunas } from '../api/operacion.ts'
import { useDialogos } from '../dialogos/contexto.ts'
import { cuenta, faltantes, paraCuando, titular } from '../lib/medialunas.ts'
import { botonDe, cerrada, faltanDocenas, oferta, panaderiaDe } from '../lib/panaderia.ts'
import { cerrado, cerrar, turnoDe, type Turno } from '../lib/recordatorio.ts'
import { avisar } from './avisos.ts'
import { Icono } from './Iconos.tsx'

const CADA = 20_000
const pendiente = () => {
  // Es una alarma, no una fecha: ningún dato depende de esto, y la hora se lleva a la del hotel.
  // eslint-disable-next-line no-restricted-syntax
  const t = turnoDe(new Date())
  return t && !cerrado(t) ? t : null
}

/** El cartel de las 18, las 19 y las 20. Queda hasta que alguien lo cierre o llegue el siguiente, y no interrumpe lo que se esté cargando. */
export function RecordatorioMedialunas({ fecha }: { fecha: string }) {
  const [turno, setTurno] = useState(pendiente)
  useEffect(() => {
    const mirar = () => setTurno((a) => {
      const t = pendiente()
      return a?.clave === t?.clave ? a : t
    })
    const reloj = setInterval(mirar, CADA)
    // Con la pestaña atrás o la computadora dormida el reloj se atrasa: al volver se mira en el momento.
    document.addEventListener('visibilitychange', mirar)
    return () => {
      clearInterval(reloj)
      document.removeEventListener('visibilitychange', mirar)
    }
  }, [])
  if (!turno) return null
  return <Cartel key={turno.clave} turno={turno} fecha={fecha} alCerrar={() => { cerrar(turno); setTurno(null) }} />
}

function Cartel({ turno, fecha, alCerrar }: { turno: Turno; fecha: string; alCerrar: () => void }) {
  const { abrir } = useDialogos()
  const consulta = useMedialunas()
  const pedido = usePedidoMedialunas()
  const m = consulta.data
  // Hasta saber si ya se pidió (acá o en otro dispositivo) no se muestra: recordarlo de más haría pedir dos veces.
  // Si falló el primer intento, se recuerda igual.
  // Lo de ayer, en una computadora que recién despierta, no dice nada del pedido de hoy.
  const p = m ? panaderiaDe(m) : null
  const yaEsta = m && (m.pedido_el || (p && p.docenas_pedidas > 0 && p.faltan === 0))
  if (m ? yaEsta && m.fecha > turno.clave.slice(0, 10) : !noSePudo(consulta)) return null
  const o = m ? oferta(m) : null
  return (
    <section className="cartel no-imprimir" role="alert" aria-label="Recordatorio de medialunas">
      <Icono de="medialuna" />
      <div>
        <small>Recordatorio de las {turno.hora}</small>
        {/* Sin la cuenta (no hay conexión) el recordatorio vale igual. */}
        <b>{!m ? 'Hacer el pedido de medialunas' : o?.diferencia ? `${faltanDocenas(o.sugerido)} de medialunas para ${paraCuando(m.fecha, fecha)}` : titular(m, fecha)}</b>
        {m && <p>{[cuenta(m), faltantes(m)].filter(Boolean).join(' ')}</p>}
        {p && !p.abierta && <p><strong>{cerrada(p, fecha)}</strong></p>}
        {pedido.isError && <p className="cartel-error"><b>No se guardó.</b> {mensajeDe(pedido.error)}</p>}
        <div className="botones">
          {o && <button type="button" className="cta" onClick={() => abrir({ tipo: 'pedido' })}>{botonDe(o)}</button>}
          {m && (
            <button type="button" className={p ? 'btn' : 'cta'} disabled={pedido.isPending} onClick={() => pedido.mutate({ fecha: m.fecha, pedido: true }, { onSuccess: () => avisar('Anotado: las medialunas ya están pedidas') })}>Ya pedido</button>
          )}
          {/* Mirarlo no es pedirlo: el cartel sigue ahí al cerrar el detalle. */}
          {!o && <button type="button" className="btn" onClick={() => abrir({ tipo: 'medialunas' })}>Ver el pedido</button>}
          <button type="button" className="btn" onClick={alCerrar}>Entendido</button>
        </div>
      </div>
    </section>
  )
}
