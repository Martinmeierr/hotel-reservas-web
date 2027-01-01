import { useEffect, useState } from 'react'
import { mensajeDe } from '../api/cliente.ts'
import { useMedialunas, usePedidoMedialunas } from '../api/operacion.ts'
import { useDialogos } from '../dialogos/contexto.ts'
import { cuenta, faltantes, titular } from '../lib/medialunas.ts'
import { cerrado, cerrar, turnoDe, type Turno } from '../lib/recordatorio.ts'
import { avisar } from './avisos.ts'
import { Icono } from './Iconos.tsx'
import { ventanas } from './ventana.ts'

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
  if ((consulta.isPending && !consulta.failureCount) || m?.pedido_el) return null
  function ver() {
    // Si hay algo a medio cargar, el pedido no se abre: el cartel tiene que quedar.
    const ocupada = ventanas.actual?.retiene()
    abrir({ tipo: 'medialunas' })
    if (!ocupada) alCerrar()
  }
  return (
    <section className="cartel no-imprimir" role="alert" aria-label="Recordatorio de medialunas">
      <Icono de="medialuna" />
      <div>
        <small>Recordatorio de las {turno.hora}</small>
        {/* Sin la cuenta (no hay conexión) el recordatorio vale igual. */}
        <b>{m ? titular(m, fecha) : 'Hacer el pedido de medialunas'}</b>
        {m && <p>{[cuenta(m), faltantes(m)].filter(Boolean).join(' ')}</p>}
        {pedido.isError && <p className="cartel-error"><b>No se guardó.</b> {mensajeDe(pedido.error)}</p>}
        <div className="botones">
          {m && (
            <button type="button" className="cta" disabled={pedido.isPending} onClick={() => pedido.mutate({ fecha: m.fecha, pedido: true }, { onSuccess: () => avisar('Anotado: las medialunas ya están pedidas') })}>Ya pedido</button>
          )}
          <button type="button" className="btn" onClick={ver}>Ver el pedido</button>
          <button type="button" className="btn" onClick={alCerrar}>Entendido</button>
        </div>
      </div>
    </section>
  )
}
