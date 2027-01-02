/** «Horarios de la reserva»: las dos horas y, si se cobra, el importe aparte. Sin abrir el formulario entero. */
import { useId, useRef, useState, type FormEvent } from 'react'
import { ErrorApi, esIncierto, mensajeDe } from '../api/cliente.ts'
import { useHorarios, useReserva } from '../api/consultas.ts'
import type { ChoqueHorario, EdicionHorarios, ReservaDetalle } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoPesos } from '../componentes/CampoPesos.tsx'
import { PieChoque, SE_PISA } from '../componentes/ChoqueHorario.tsx'
import { BotonCancelar, Dialogo } from '../componentes/Dialogo.tsx'
import { EntradaHora } from '../componentes/EntradaHora.tsx'
import { Campo, Datos } from '../componentes/Partes.tsx'
import { useOcupado, useSinGuardar, ventanas } from '../componentes/ventana.ts'
import { conSemana, diaMes } from '../lib/fechas.ts'
import { adicionalDe, HABITUAL, horaCorta, horarioDe, las } from '../lib/horarios.ts'
import { leerImporte, miles, pesos } from '../lib/plata.ts'
import { enumerar } from '../lib/texto.ts'
import { nombreCompleto } from '../lib/textos.ts'

const ATAJOS = { entrada: [HABITUAL.entrada, '09:00', '11:00', '12:00'], salida: [HABITUAL.salida, '12:00', '15:00', '18:00'] }

function CampoHora({ cual, valor, disabled, alCambiar }: { cual: 'entrada' | 'salida'; valor: string; disabled: boolean; alCambiar: (v: string) => void }) {
  return (
    <Campo etiqueta={`Hora de ${cual}`}>
      {(id) => (
        <>
          <EntradaHora id={id} name={`hora_${cual}`} required disabled={disabled} valor={valor} alCambiar={alCambiar} />
          <div className="atajos" role="group" aria-label={`Horas de ${cual} más usadas`}>
            {ATAJOS[cual].map((h) => <button key={h} type="button" className="btn sm" aria-pressed={valor === h} disabled={disabled} onClick={() => alCambiar(h)}>{horaCorta(h)}{h === HABITUAL[cual] && ' habitual'}</button>)}
          </div>
        </>
      )}
    </Campo>
  )
}

function Formulario({ r, alGuardar, alVer }: { r: ReservaDetalle; alGuardar: () => void; alVer: (id: number) => void }) {
  /** Como estaba al abrir: un refresco no pisa lo escrito, y sólo viaja lo que se cambió. */
  const [base] = useState(() => ({ ...horarioDe(r), adicional: adicionalDe(r) }))
  const [entrada, setEntrada] = useState<string>(base.entrada)
  const [salida, setSalida] = useState<string>(base.salida)
  const [seCobra, setSeCobra] = useState(base.adicional > 0)
  const [importe, setImporte] = useState(base.adicional ? miles(base.adicional) : '')
  const [error, setError] = useState<{ fuerte: string; resto: string; choques?: ChoqueHorario[] } | null>(null)
  /** Un envío quedó sin respuesta: lo guardado puede no ser `base`, así que viaja todo. */
  const [dudoso, setDudoso] = useState(false)
  const guardar = useHorarios(r.id)
  const enviando = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const id = useId()
  const ocupado = guardar.isPending

  const h = horarioDe({ hora_entrada: entrada, hora_salida: salida })
  const especial = h.temprana || h.tardia
  /** Con las horas habituales no hay nada que cobrar: se apaga solo, y vuelve si la hora vuelve a ser especial. */
  const cobra = seCobra && especial
  const leido = leerImporte(importe)
  const adicional = cobra ? leido : 0
  const saca = base.adicional > 0 && adicional === 0
  const problema = !entrada ? 'Poné la hora de entrada, de 00:00 a 23:59.'
    : !salida ? 'Poné la hora de salida, de 00:00 a 23:59.'
    : cobra && !importe.trim() ? 'Poné el importe adicional, o apagá «Se cobra».'
    : cobra && !leido ? 'Revisá el importe: va en pesos enteros y tiene que ser mayor que 0.'
    : ''
  useOcupado(ocupado)
  useSinGuardar(
    entrada !== base.entrada || salida !== base.salida || seCobra !== base.adicional > 0 || (seCobra && importe !== (base.adicional ? miles(base.adicional) : '')) || dudoso,
    dudoso ? 'mirá los horarios en la reserva' : undefined,
  )

  const cambiar = <V,>(poner: (v: V) => void) => (v: V) => {
    setError(null)
    poner(v)
  }

  async function enviar(avisarChoque: boolean) {
    if (enviando.current || problema || adicional === null) return
    const cambios: EdicionHorarios = {
      ...((dudoso || entrada !== base.entrada) && { hora_entrada: entrada }),
      ...((dudoso || salida !== base.salida) && { hora_salida: salida }),
      ...((dudoso || adicional !== base.adicional) && { adicional }),
    }
    if (!Object.keys(cambios).length) return alGuardar()
    enviando.current = true
    if (avisarChoque) setError(null)
    try {
      const quedo = await guardar.mutateAsync({ ...cambios, ...(avisarChoque && { avisar_choque: true }) })
      // Con lo que quedó guardado: otra persona pudo cambiar lo que acá no se tocó.
      const [guardado, cobrado] = [horarioDe(quedo), adicionalDe(quedo)]
      avisar(`Horarios guardados: entra ${horaCorta(guardado.entrada)}, sale ${horaCorta(guardado.salida)}${cobrado ? `, con ${pesos(cobrado)} de adicional` : ''}`)
      alGuardar()
    } catch (e) {
      const choques = e instanceof ErrorApi && e.codigo === 'horario_pisado' ? e.horarios : undefined
      const falla = choques ? { fuerte: SE_PISA, resto: '', choques }
        : esIncierto(e) ? { fuerte: 'No sabemos si se guardó.', resto: 'Volver a guardar no lo duplica.' }
        : { fuerte: 'No se guardó.', resto: mensajeDe(e) }
      setError(falla)
      if (esIncierto(e)) setDudoso(true)
      // Minimizada, el pie no se ve.
      if (ventanas.actual?.minimizada()) avisar(`${falla.fuerte} ${falla.resto}`.trim())
    } finally {
      enviando.current = false
    }
  }
  function alEnviar(e: FormEvent) {
    e.preventDefault()
    // Con la pregunta a la vista, Enter no la contesta.
    if (!error?.choques?.length) void enviar(true)
  }
  function cambiarHora(cual: string) {
    const campo = form.current?.elements.namedItem(cual)
    setError(null)
    if (campo instanceof HTMLElement) campo.focus()
  }

  const [primero, ultimo] = [r.tramos[0]?.habitacion ?? r.habitacion, r.tramos.at(-1)?.habitacion ?? r.habitacion]
  const habitaciones = [...new Set(r.tramos.length ? r.tramos.map((t) => t.habitacion) : [r.habitacion])]
  const frases = [
    salida && h.tardia && `La habitación ${ultimo} se libera el ${conSemana(r.salida)} a partir de ${las(salida)}.`,
    // Con el huésped adentro ya no hay nada que preparar.
    entrada && h.temprana && r.estado === 'reservada' && `${primero === ultimo ? 'Tiene' : `La habitación ${primero} tiene`} que estar lista el ${conSemana(r.entrada)} antes de ${las(entrada)}.`,
  ].filter((t): t is string => Boolean(t))

  return (
    <form ref={form} className="mdl-form" onSubmit={alEnviar} noValidate>
      <div className="mdl-b">
        <p className="hint">{nombreCompleto(r)} · {habitaciones.length > 1 ? 'habitaciones' : 'habitación'} {enumerar(habitaciones)} · del {diaMes(r.entrada)} al {diaMes(r.salida)}</p>
        {r.grupo_reservas.length > 1 && <p className="hint">Cambia sólo {habitaciones.length > 1 ? 'esta reserva' : `la habitación ${r.habitacion}`}: las que se reservaron junto con ella siguen con su horario.</p>}
        <div className="mdl-g">
          <CampoHora cual="entrada" valor={entrada} disabled={ocupado} alCambiar={cambiar(setEntrada)} />
          <CampoHora cual="salida" valor={salida} disabled={ocupado} alCambiar={cambiar(setSalida)} />
        </div>
        <div>
          <label className="pan-pedir"><input type="checkbox" role="switch" checked={cobra} disabled={ocupado || !especial} aria-describedby={`${id}-cobra`} onChange={(e) => cambiar(setSeCobra)(e.target.checked)} /> Se cobra</label>
          <div id={`${id}-cobra`} role="status">
            {saca
              ? <p className="msg bad"><b>Se saca el adicional de {pesos(base.adicional)}</b> que tenía la reserva.</p>
              : !especial && <p className="hint">Con las horas habituales no hay adicional.</p>}
          </div>
        </div>
        {cobra && <div className="mdl-g"><CampoPesos etiqueta="Importe adicional ($)" disabled={ocupado} valor={importe} alCambiar={cambiar(setImporte)} /></div>}
        <div role="status">{frases.length > 0 && <div className="msg horario">{frases.map((f) => <b key={f}>{f}</b>)}</div>}</div>
      </div>
      {error?.choques?.length
        ? <PieChoque choques={error.choques} propia={r.id} ocupado={ocupado} cambiarHora={cambiarHora} ver={alVer} guardarIgual={() => void enviar(false)} />
        : (
          <div className="mdl-f">
            <div className={`mdl-sum ${error ? 'bad' : 'info'}`} role="status">{error ? <><b>{error.fuerte}</b> {error.resto}</> : problema && <b>{problema}</b>}</div>
            <BotonCancelar disabled={ocupado} />
            <button className="cta" disabled={ocupado || problema !== ''}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
          </div>
        )}
    </form>
  )
}

export function Horarios({ id, alCerrar, alGuardar, alVer }: { id: number; alCerrar: () => void; alGuardar: () => void; alVer: (id: number) => void }) {
  const consulta = useReserva(id)
  const r = consulta.data
  return (
    <Dialogo tipo="horarios" titulo="Horarios de la reserva" alCerrar={alCerrar} resumen={r ? `Hab. ${r.habitacion} · ${nombreCompleto(r)}` : ''}>
      {r ? <Formulario r={r} alGuardar={alGuardar} alVer={alVer} /> : <div className="mdl-b"><Datos de={consulta}>{() => null}</Datos></div>}
    </Dialogo>
  )
}
