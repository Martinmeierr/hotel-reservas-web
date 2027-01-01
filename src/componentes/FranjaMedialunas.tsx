import type { ResumenMedialunas } from '../api/tiposOperacion.ts'
import { useDialogos } from '../dialogos/contexto.ts'
import { cuenta, estimacion, faltantes, titular } from '../lib/medialunas.ts'
import { hora } from '../lib/momentos.ts'
import { Icono } from './Iconos.tsx'

/** `m` falta con una API anterior o con lo que haya en caché, y es null si no es el día de hoy. */
export function FranjaMedialunas({ m, fecha }: { m: ResumenMedialunas | null | undefined; fecha: string }) {
  const { abrir } = useDialogos()
  if (!m || (!m.personas && !m.habitaciones_sin_personas)) return null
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
