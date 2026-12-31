import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { mensajeDe } from '../api/cliente.ts'
import { useComprobante, useFirma } from '../api/consultas.ts'
import { ANCHO, HojaComprobante } from '../componentes/HojaComprobante.tsx'
import { Dialogo } from '../componentes/Dialogo.tsx'
import { useVentana } from '../componentes/ventana.ts'
import { Campo, Datos, variables } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { cargar } from '../lib/cargar.ts'
import { comprobantes, type Comprobante } from '../lib/comprobante.ts'
import { descargar } from '../lib/descargar.ts'
import { avisoImpresion, elegirPapel, usePapel, type Papel } from '../lib/preferencias.ts'

const PAPELES: [Papel, string][] = [['cortado', 'Ya cortado, 210 × 99 mm'], ['a4', 'Hoja A4 (sale arriba, para cortar)']]
const LETRAS = ['700 21px "Libre Baskerville"', '400 12px "Source Sans 3"', '600 13px "Source Sans 3"', '700 12px "Source Sans 3"']

/** Sin esto sale con la letra de reemplazo, sin logo o sin firma. Si no llegan, a los pocos segundos se sigue igual. */
async function prepararHojas(raiz: HTMLElement) {
  if (!('fonts' in document)) return
  const texto = raiz.textContent
  const todo = Promise.all([
    ...LETRAS.map((l) => document.fonts.load(l, texto)),
    document.fonts.ready,
    ...[...document.querySelectorAll<HTMLImageElement>('.cmp img')].map((i) => i.decode()),
  ])
  await Promise.race([todo.catch(() => undefined), new Promise((r) => setTimeout(r, 5000))])
}

/** Mientras se preparaba, los datos pudieron volver a pedirse, o fallar. */
function exigirVigente() {
  if (!document.querySelector('.cmp-print')) throw new Error('Los datos se están actualizando. Probá de nuevo en un momento.')
}

/** Tamaño real, o reducido para que entre. */
function useEscala(ref: RefObject<HTMLElement | null>): number {
  const [escala, setEscala] = useState(1)
  useLayoutEffect(() => {
    const e = ref.current
    if (!e || typeof ResizeObserver === 'undefined') return
    const medir = () => {
      if (e.clientWidth > 0) setEscala(Math.min(1, e.clientWidth / ANCHO))
    }
    const o = new ResizeObserver(medir)
    o.observe(e)
    medir()
    return () => o.disconnect()
  }, [ref])
  return escala
}

/**
 * `vigente`: recién traído. Con datos viejos se mira, pero no se imprime: tampoco con Ctrl+P.
 * `pedido`: se tocó «Imprimir» o «Descargar». Con la ventana corrida o minimizada se está usando otra cosa, y lo que se
 * imprima desde ahí (la planilla) no es el comprobante.
 */
function Vista({ hojas, firma, vigente, pedido, papel, raiz }: { hojas: Comprobante[]; firma: string | undefined; vigente: boolean; pedido: boolean; papel: Papel; raiz: RefObject<HTMLDivElement | null> }) {
  const escala = useEscala(raiz)
  const { centrada } = useVentana()
  return (
    <>
      <div ref={raiz} className="cmp-vista" style={variables({ '--e': escala })}>
        {hojas.map((c) => <div key={`${c.entrada} ${c.salida}`} className="cmp-marco"><HojaComprobante c={c} firma={firma} /></div>)}
      </div>
      {/* Lo que sale por la impresora: aparte y suelto en el documento, para no arrastrar el diálogo ni la escala. */}
      {vigente && (centrada || pedido) && createPortal(<div className={papel === 'a4' ? 'cmp-print a4' : 'cmp-print'} aria-hidden="true">{hojas.map((c) => <HojaComprobante key={`${c.entrada} ${c.salida}`} c={c} firma={firma} />)}</div>, document.body)}
    </>
  )
}

/**
 * Mientras se imprime el comprobante la página lleva su nombre: «Guardar como PDF» lo propone para el archivo.
 * Se devuelve al terminar, se haya impreso o cancelado. También vale para Ctrl+P.
 */
function useTituloAlImprimir(titulo: string, alTerminar: () => void) {
  const anterior = useRef<{ antes: string; puesto: string } | null>(null)
  const volver = useCallback(() => {
    // Si mientras tanto se cambió de pantalla, el título ya es el de ésa.
    if (anterior.current && document.title === anterior.current.puesto) document.title = anterior.current.antes
    anterior.current = null
  }, [])
  const poner = useCallback(() => {
    if (anterior.current !== null || !titulo || !document.querySelector('.cmp-print')) return
    anterior.current = { antes: document.title, puesto: titulo }
    document.title = titulo
  }, [titulo])
  useEffect(() => {
    // No todos los navegadores frenan en `window.print`: se espera a que avisen que terminó.
    const listo = () => {
      volver()
      alTerminar()
    }
    window.addEventListener('beforeprint', poner)
    window.addEventListener('afterprint', listo)
    return () => {
      window.removeEventListener('beforeprint', poner)
      window.removeEventListener('afterprint', listo)
    }
  }, [poner, volver, alTerminar])
  useEffect(() => volver, [volver])
  return { poner, volver }
}

export function VerComprobante({ id, fecha, alCerrar }: { id: number; fecha: string; alCerrar: () => void }) {
  const consulta = useComprobante(id)
  const firma = useFirma()
  const hojasDe = (d: NonNullable<typeof consulta.data>) => comprobantes(d.grupo, id, fecha, d.vaciados)
  const hojas = consulta.data ? hojasDe(consulta.data) : []
  const titulo = hojas[0]?.titulo ?? ''
  const vigente = consulta.isSuccess && consulta.fetchStatus === 'idle'
  const papel = usePapel()
  const raiz = useRef<HTMLDivElement>(null)
  const [avisando, setAvisando] = useState(false)
  const [ocupado, setOcupado] = useState<'imprimir' | 'pdf' | null>(null)
  const [error, setError] = useState('')
  const [pedido, setPedido] = useState(false)
  const terminoDeImprimir = useCallback(() => setPedido(false), [])
  const nombrar = useTituloAlImprimir(titulo, terminoDeImprimir)
  // Hasta que la firma llega, o falla, no hay hoja que imprimir: saldría sin ella.
  const completa = vigente && !firma.isPending
  const listo = completa && ocupado === null

  /** `tarea` devuelve true si dejó una impresión en marcha: ahí la hoja se queda hasta que termine. */
  async function hacer(que: 'imprimir' | 'pdf', tarea: (hojas: HTMLElement) => Promise<boolean> | boolean) {
    if (!raiz.current) return
    // La hoja tiene que estar en el documento antes de seguir.
    flushSync(() => setPedido(true))
    setOcupado(que)
    setError('')
    let imprimiendo = false
    try {
      await prepararHojas(raiz.current)
      if (raiz.current) exigirVigente()
      // Si se cerró mientras tanto, ya no hay nada que imprimir.
      if (raiz.current) imprimiendo = await tarea(raiz.current)
    } catch (e) {
      setError(mensajeDe(e))
    } finally {
      if (!imprimiendo) setPedido(false)
      setOcupado(null)
    }
  }
  function imprimir() {
    if (!avisando && !avisoImpresion.visto()) return setAvisando(true)
    avisoImpresion.anotar()
    setAvisando(false)
    void hacer('imprimir', () => {
      nombrar.poner()
      try {
        window.print()
      } catch (e) {
        nombrar.volver()
        throw e
      }
      return true
    })
  }
  const bajar = () => hacer('pdf', async (raizHojas) => {
    const { armarPdf } = await cargar(() => import('../lib/comprobantePdf.ts'))
    exigirVigente()
    descargar(await armarPdf([...raizHojas.querySelectorAll<HTMLElement>('.cmp')], titulo), `${titulo}.pdf`)
    return false
  })

  return (
    <Dialogo tipo="comprobante" titulo={titulo || 'Comprobante'} tamano="l" alCerrar={alCerrar} resumen={hojas[0] ? `${hojas[0].entrada} al ${hojas[0].salida}` : ''}>
      {/* Sin nada que enfocar adentro, para desplazarlo con el teclado tiene que poder enfocarse él. */}
      <div className="mdl-b" tabIndex={0} role="group" aria-label="Vista previa">
        {firma.isError && !firma.data && (
          <div className="msg bad falla" role="alert">
            <p><b>No se pudo traer la firma del hotel.</b> Si imprimís ahora, sale la línea en blanco para firmar a mano.</p>
            <button type="button" className="btn sm" onClick={() => void firma.refetch()}>Reintentar</button>
          </div>
        )}
        <Datos de={consulta}>{(d) => <Vista hojas={hojasDe(d)} firma={firma.data} vigente={completa} pedido={pedido} papel={papel} raiz={raiz} />}</Datos>
      </div>
      <div className="mdl-f cmp-acciones">
        <div className="mdl-sum info">
          {avisando && (
            <div role="status">
              <b>Antes de imprimir:</b> en la ventana que se abre, destildá «Encabezados y pies de página» (en «Más opciones»). Si no, el navegador agrega la fecha y la dirección de la página. Este aviso no se vuelve a mostrar.
            </div>
          )}
          {vigente && firma.isPending && <div role="status">Trayendo la firma del hotel…</div>}
          {error && <div className="bad" role="alert"><b>No se pudo.</b> {error}</div>}
        </div>
        <Campo etiqueta="Papel">
          {(campo) => <Selector id={campo} valor={papel} alCambiar={(v) => elegirPapel(v as Papel)} opciones={PAPELES.map(([valor, texto]) => ({ valor, texto }))} />}
        </Campo>
        <button type="button" className="btn" disabled={!listo} onClick={() => void bajar()}>{ocupado === 'pdf' ? 'Armando el PDF…' : 'Descargar PDF'}</button>
        <button type="button" className="btn pri" disabled={!listo} onClick={imprimir}>{avisando ? 'Entendido, imprimir' : 'Imprimir'}</button>
      </div>
    </Dialogo>
  )
}
