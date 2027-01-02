import { useEffect, useId, useRef, useState } from 'react'
import { mensajeDe, noSePudo } from '../api/cliente.ts'
import { useLimpieza, useMarcarLimpieza, useTablero } from '../api/consultas.ts'
import { useMucamas } from '../api/operacion.ts'
import type { Tarea } from '../api/tipos.ts'
import type { Mucama, Reclamo } from '../api/tiposOperacion.ts'
import { avisar } from '../componentes/avisos.ts'
import { Circulo, Datos, Grupo, Pastilla, Titulo } from '../componentes/Partes.tsx'
import { MarcaReclamos } from '../componentes/Reclamos.tsx'
import { useDialogos } from '../dialogos/contexto.ts'
import { hora } from '../lib/momentos.ts'
import { plazoLimpieza } from '../lib/horarios.ts'
import type { Tono } from '../lib/textos.ts'
import { recordarMucama, ultimaMucama } from '../lib/ultimaMucama.ts'

function porQue(t: Tarea): string {
  if (t.estado !== 'lista' && (t.desde || t.antes_de)) {
    const [sale, hoyEntra] = [t.desde && `${t.sale ?? 'El huésped'} sale tarde`, t.entra && t.entra !== t.antes_de?.nombre && `hoy entra ${t.entra}`]
    if (sale && !t.antes_de) return `${sale} · ${hoyEntra || 'no entra nadie hoy'}`
    return [sale || quienEstuvo(t), hoyEntra, `entra ${t.antes_de?.nombre}, entrada temprana`].filter(Boolean).join(' · ')
  }
  const base = quienEstuvo(t)
  return t.entra ? `${base}. Hoy entra ${t.entra}` : base
}
function quienEstuvo(t: Tarea): string {
  return t.tipo === 'repaso' ? (t.sigue ? `Sigue ${t.sigue}` : 'Sigue ocupada')
    : t.estado === 'espera' ? `Sale hoy ${t.sale ?? 'el huésped'}, todavía en la habitación`
    : t.sale ? `Salió ${t.sale}` : 'Quedó sin limpiar'
}

/** «¿Quién la limpió?»: un toque marca. La última elegida queda resaltada y con el foco. */
function Quien({ id, mucamas, ocupado, marcar, cerrar }: { id: string; mucamas: Mucama[]; ocupado: boolean; marcar: (mucama?: number) => void; cerrar: () => void }) {
  const [ultima] = useState(ultimaMucama)
  const foco = mucamas.find((m) => m.id === ultima) ?? mucamas[0]
  const boton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    boton.current?.focus()
  }, [])
  return (
    <div className="quien" id={id} role="group" aria-label="¿Quién la limpió?" onKeyDown={(e) => { if (e.key === 'Escape') cerrar() }}>
      <span aria-hidden="true">¿Quién la limpió?</span>
      <div>
        {mucamas.map((m) => (
          <button key={m.id} ref={m === foco ? boton : undefined} type="button" className={m.id === ultima ? 'btn ultima' : 'btn'} disabled={ocupado} onClick={() => marcar(m.id)}>
            {m.nombre}{m.id === ultima && <span className="sr"> (la última elegida)</span>}
          </button>
        ))}
        <button type="button" className="btn" disabled={ocupado} onClick={() => marcar()}>Sin registrar</button>
      </div>
      <button type="button" className="enlace" onClick={cerrar}>Cancelar</button>
    </div>
  )
}

interface Extra {
  /** La del calendario. */
  fecha: string
  /** Las activas. Vacío: se marca con un toque, sin preguntar. */
  mucamas: Mucama[]
  /** Todavía no se sabe si hay mucamas cargadas. */
  esperando: boolean
  /** No se pudo saber: se marca igual, y el aviso lo dice. */
  sinLista: boolean
  reclamos: Reclamo[] | undefined
}

function Tarjeta({ t, fecha, mucamas, esperando, sinLista, reclamos }: { t: Tarea } & Extra) {
  const marcar = useMarcarLimpieza()
  const [eligiendo, setEligiendo] = useState(false)
  const panel = useId()
  const abre = useRef<HTMLButtonElement>(null)
  /** Dos toques seguidos llegan antes de que el botón se deshabilite. */
  const enviando = useRef(false)
  const pendiente = t.estado !== 'lista'
  const plazo = pendiente ? plazoLimpieza(t, fecha) : ''
  const tono: Tono = t.estado === 'lista' ? 'ok' : t.urgente ? 'dirty' : t.tipo === 'a_fondo' ? 'dep' : 'muted'
  const cambiar = (lista: boolean, mucama_id?: number) => {
    if (enviando.current) return
    enviando.current = true
    if (mucama_id) recordarMucama(mucama_id)
    marcar.mutate({ habitacion: t.habitacion, lista, mucama_id }, {
      onSuccess: () => avisar(lista ? `La ${t.habitacion} quedó lista${sinLista ? ', sin registrar quién la limpió' : ''}` : `La ${t.habitacion} volvió a la lista`),
      onError: (e) => avisar(mensajeDe(e)),
      onSettled: () => { enviando.current = false },
    })
  }
  const pregunta = mucamas.length > 0
  const quienYCuando = [t.quien, hora(t.hecha_el)].filter(Boolean).join(', ')
  return (
    <article className="lc" aria-label={`Habitación ${t.habitacion}`}>
      <div className="r1">
        <Circulo habitacion={t.habitacion} tono={tono} />
        <Pastilla tono={t.tipo === 'a_fondo' ? 'dep' : 'block'}>{t.tipo === 'a_fondo' ? 'A fondo' : 'Repaso'}{plazo && ` · ${plazo}`}</Pastilla>
        {t.urgente && pendiente && t.antes_de?.nombre !== (t.entra ?? undefined) && <Pastilla tono="dirty">Entra hoy</Pastilla>}
        {plazo && (t.antes_de ? <Pastilla tono="acc">Primero</Pastilla> : <Pastilla tono="dep">Más tarde</Pastilla>)}
      </div>
      <p>{t.tipo_habitacion} · {porQue(t)}</p>
      <MarcaReclamos habitacion={t.habitacion} de={reclamos} />
      {t.estado === 'lista' && quienYCuando && <span className="pill t-ok hecha">Lista · {quienYCuando}</span>}
      {t.estado === 'lista' && <button type="button" className="btn sm" disabled={marcar.isPending} onClick={() => cambiar(false)}>Deshacer</button>}
      {t.estado === 'espera' && <button type="button" className="btn sm" disabled>Esperando salida</button>}
      {t.estado === 'limpiar' && (
        <button
          ref={abre} type="button" className="btn sm pri" disabled={marcar.isPending || esperando}
          aria-expanded={pregunta ? eligiendo : undefined} aria-controls={pregunta && eligiendo ? panel : undefined}
          // El segundo clic de un doble toque no cierra lo que abrió el primero.
          onClick={(e) => {
            if (!pregunta) cambiar(true)
            else if (e.detail < 2) setEligiendo(!eligiendo)
          }}
        >
          Marcar lista
        </button>
      )}
      {t.estado === 'limpiar' && pregunta && eligiendo && (
        <Quien id={panel} mucamas={mucamas} ocupado={marcar.isPending} marcar={(m) => cambiar(true, m)} cerrar={() => { setEligiendo(false); abre.current?.focus() }} />
      )}
    </article>
  )
}

function Seccion({ titulo, tareas, vacio, extra }: { titulo: string; tareas: Tarea[]; vacio: string; extra: Extra }) {
  return (
    <Grupo titulo={titulo} nota={tareas.length}>
      {tareas.length ? <div className="lgrid">{tareas.map((t) => <Tarjeta key={`${t.habitacion}-${t.tipo}`} t={t} {...extra} />)}</div> : <div className="empty">{vacio}</div>}
    </Grupo>
  )
}

export function Limpieza({ fecha }: { fecha: string }) {
  const consulta = useLimpieza()
  const { abrir } = useDialogos()
  const mucamas = useMucamas()
  const reclamos = useTablero().data?.reclamos
  const extra: Extra = { fecha, mucamas: mucamas.data?.mucamas.filter((m) => m.activa) ?? [], esperando: mucamas.data === undefined && !noSePudo(mucamas), sinLista: noSePudo(mucamas), reclamos }
  return (
    <>
      <Titulo titulo="Limpieza" botones={<><button type="button" className="btn" onClick={() => abrir({ tipo: 'mucamas' })}>Mucamas</button><button type="button" className="btn" onClick={() => abrir({ tipo: 'historialLimpieza' })}>Historial</button></>}>
        La lista del día para mucamas, ordenada por urgencia. Se arma sola con las salidas y las entradas.
      </Titulo>
      <Datos de={consulta}>
        {({ tareas }) => (
          <>
            <Seccion extra={extra} titulo="Para limpiar ahora" vacio="No hay habitaciones liberadas sin limpiar." tareas={tareas.filter((t) => t.tipo === 'a_fondo' && t.estado === 'limpiar')} />
            <Seccion extra={extra} titulo="Esperando que salga el huésped" vacio="Ya salieron todos los que se iban hoy." tareas={tareas.filter((t) => t.estado === 'espera')} />
            <Seccion extra={extra} titulo="Repaso de habitaciones ocupadas" vacio="Todos los repasos hechos." tareas={tareas.filter((t) => t.tipo === 'repaso' && t.estado === 'limpiar')} />
            <Seccion extra={extra} titulo="Listas" vacio="Todavía no se marcó ninguna." tareas={tareas.filter((t) => t.estado === 'lista')} />
          </>
        )}
      </Datos>
    </>
  )
}
