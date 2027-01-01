import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useMedialunas } from '../api/operacion.ts'
import { useDialogos } from '../dialogos/contexto.ts'
import { cuenta, faltantes, titular } from '../lib/medialunas.ts'
import { cerrado, cerrar, turnoDe, type Turno } from '../lib/recordatorio.ts'
import { Icono } from './Iconos.tsx'
import { ventanas } from './ventana.ts'

const CADA = 20_000
const pendiente = () => {
  // Es una alarma, no una fecha: ningún dato depende de esto, y la hora se lleva a la del hotel.
  // eslint-disable-next-line no-restricted-syntax
  const t = turnoDe(new Date())
  return t && !cerrado(t) ? t : null
}

/** El cartel de las 13, las 16 y las 18. Queda hasta que alguien lo cierre o llegue el siguiente. */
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

/** Un toque o una tecla que venían de antes no lo cierran: recién vale pasado este rato. */
const PAUSA = 600

/** Tapa toda la pantalla, también un formulario abierto, que queda abajo como estaba. */
function Cartel({ turno, fecha, alCerrar }: { turno: Turno; fecha: string; alCerrar: () => void }) {
  const { abrir } = useDialogos()
  const { data: m } = useMedialunas()
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  /** Con algo a medio cargar no se puede abrir otra ventana: se dice que sigue ahí, y al cerrar se vuelve a eso. */
  const [cargando] = useState(() => ventanas.actual?.retiene() ?? false)
  const [listo, setListo] = useState(false)
  useLayoutEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    // El foco va al cartel y no a un botón: la barra espaciadora de quien estaba escribiendo lo cerraría.
    d?.focus()
    // Al cerrarlo así, el navegador devuelve el foco a donde estaba.
    return () => d?.close()
  }, [])
  useEffect(() => {
    const reloj = setTimeout(() => setListo(true), PAUSA)
    return () => clearTimeout(reloj)
  }, [])
  return (
    <dialog
      ref={ref} tabIndex={-1} className="cartel no-imprimir" aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        if (listo) alCerrar()
      }}
      onClose={(e) => {
        // Chrome puede cerrarlo sin pasar por «cancel» al repetir Escape.
        if (e.currentTarget.isConnected && !e.currentTarget.open) alCerrar()
      }}
    >
      <div>
        <Icono de="medialuna" />
        <p className="cartel-hora">Recordatorio de las {turno.hora}</p>
        {/* Sin la cuenta (todavía no llegó, o no hay conexión) el recordatorio vale igual. */}
        <h2 id={id}>{m ? titular(m, fecha) : 'Hacer el pedido de medialunas'}</h2>
        {m && <p>{[cuenta(m), faltantes(m)].filter(Boolean).join(' ')}</p>}
        {cargando && <p>Lo que estabas cargando sigue abierto, como lo dejaste.</p>}
        <div className="botones">
          {!cargando && (
            <button type="button" className="cta" aria-disabled={!listo} onClick={() => {
              if (!listo) return
              alCerrar()
              abrir({ tipo: 'medialunas' })
            }}>Ver el pedido</button>
          )}
          <button type="button" className="btn" aria-disabled={!listo} onClick={() => listo && alCerrar()}>Entendido</button>
        </div>
      </div>
    </dialog>
  )
}
