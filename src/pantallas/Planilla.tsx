import { useEffect, useRef } from 'react'
import { usePlanilla } from '../api/consultas.ts'
import type { Barra, Planilla as DatosPlanilla } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { Datos, Titulo, variables } from '../componentes/Partes.tsx'
import { useDialogos } from '../dialogos/contexto.ts'
import { diaSemana, diasDelMes, esMes, letraDia, mesDe, nombreMes, sumarDias, sumarMeses } from '../lib/fechas.ts'
import { columnaDe, posicionBarra } from '../lib/planilla.ts'
import { irA } from '../lib/rutas.ts'
import { tituloBarra } from '../lib/textos.ts'

const ANCHO_DIA = 34

function BarraEstadia({ b, mes }: { b: Barra; mes: string }) {
  const { abrir } = useDialogos()
  const p = posicionBarra(mes, b.entrada, b.salida)
  if (!p) return null
  const id = b.reserva_id
  return (
    <button
      type="button"
      className={`bar e-${b.estado}${p.cortaAntes ? ' cl' : ''}${p.cortaDespues ? ' cr' : ''}`}
      style={variables({ '--a': p.izquierda, '--n': p.ancho })}
      title={tituloBarra(b)}
      aria-label={tituloBarra(b)}
      onClick={() => abrir(id === null ? { tipo: 'verBloqueo', barra: b } : { tipo: 'detalle', id })}
    >
      {b.nombre}
    </button>
  )
}

function Grilla({ p, viejo }: { p: DatosPlanilla; viejo: boolean }) {
  const { abrir } = useDialogos()
  const marco = useRef<HTMLDivElement>(null)
  const { mes, hoy } = p
  const dias = Array.from({ length: diasDelMes(mes) }, (_, i) => sumarDias(`${mes}-01`, i))
  const columnaHoy = mesDe(hoy) === mes ? Number(hoy.slice(8)) - 1 : -1

  // Al abrir un mes, deja hoy a la vista con un par de días antes.
  useEffect(() => {
    if (marco.current) marco.current.scrollLeft = Math.max(0, (columnaHoy - 2) * ANCHO_DIA)
  }, [mes, columnaHoy])

  return (
    <div className={viejo ? 'pl-wrap viejo' : 'pl-wrap'} ref={marco} tabIndex={0} role="region" aria-label={`Planilla de ${nombreMes(mes)}`}>
      <div className="pl" style={variables({ '--dias': dias.length })}>
        <div className="pl-head">
          <div className="pl-lab">Hab.</div>
          {dias.map((d, i) => <div key={d} className={i === columnaHoy ? 'c hoy' : 'c'}>{i + 1}<small>{letraDia(d)}</small></div>)}
        </div>
        <div className="pl-cols" aria-hidden="true">
          {dias.map((d, i) => {
            const finde = diaSemana(d) % 6 === 0
            return (i === columnaHoy || finde) && <i key={d} className={i === columnaHoy ? 'hoy' : 'we'} style={variables({ '--i': i })} />
          })}
        </div>
        {p.habitaciones.map((h) => (
          <div key={h.numero} className={h.activa ? 'pl-row' : 'pl-row fuera'} data-habitacion={h.numero}>
            <div className="pl-lab" title={h.activa ? h.tipo : `${h.tipo}, fuera de servicio`}>{h.numero}</div>
            {/* Atajo con el mouse: con teclado se llega por «Nueva reserva». */}
            <div
              className="pl-track"
              onClick={(e) => {
                if (e.target !== e.currentTarget) return
                if (!h.activa) {
                  avisar(`La ${h.numero} está fuera de servicio`)
                  return
                }
                const x = e.clientX - e.currentTarget.getBoundingClientRect().left
                abrir({ tipo: 'alta', habitacion: h.numero, entrada: sumarDias(`${mes}-01`, columnaDe(x, ANCHO_DIA, mes)) })
              }}
            >
              {p.barras.filter((b) => b.habitacion === h.numero).map((b) => <BarraEstadia key={b.tramo_id} b={b} mes={mes} />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function Planilla({ params, hoy }: { params: URLSearchParams; hoy: string }) {
  const pedido = params.get('mes') ?? ''
  const mes = esMes(pedido) && pedido >= '2000-01' && pedido < '2100-01' ? pedido : mesDe(hoy)
  const consulta = usePlanilla(mes)
  const ir = (m: string) => irA(`planilla?mes=${m}`)
  return (
    <div className="hoja">
      <Titulo titulo="Planilla" botones={<button type="button" className="btn" onClick={() => window.print()}>Imprimir el mes</button>}>
        La misma grilla del papel: una fila por habitación, una columna por día. Cada barra va del mediodía de entrada al mediodía de salida, por eso un recambio en el día se ve como dos barras que se tocan.
      </Titulo>
      <div className="pl-bar">
        <button type="button" className="btn sm no-imprimir" aria-label="Mes anterior" onClick={() => ir(sumarMeses(mes, -1))}>‹ Anterior</button>
        <h2 aria-live="polite">{nombreMes(mes)}</h2>
        <button type="button" className="btn sm no-imprimir" aria-label="Mes siguiente" onClick={() => ir(sumarMeses(mes, 1))}>Siguiente ›</button>
        <button type="button" className="btn sm no-imprimir" onClick={() => ir(mesDe(hoy))}>Hoy</button>
        <div className="legend">
          {(['Reservada', 'Alojado', 'Finalizada', 'Bloqueo'] as const).map((t) => <span key={t}><i className={`l-${t.toLowerCase()}`} />{t}</span>)}
        </div>
      </div>
      <Datos de={consulta}>{(p) => <Grilla p={p} viejo={consulta.isPlaceholderData} />}</Datos>
      <p className="hint no-imprimir">Tocá un casillero vacío para cargar una reserva en esa habitación y ese día. Tocá una barra para ver la reserva.</p>
    </div>
  )
}
