import { mensajeDe } from '../api/cliente.ts'
import { useLimpieza, useMarcarLimpieza } from '../api/consultas.ts'
import type { Tarea } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { Circulo, Datos, Grupo, Pastilla, Titulo } from '../componentes/Partes.tsx'
import type { Tono } from '../lib/textos.ts'

function porQue(t: Tarea): string {
  const base =
    t.tipo === 'repaso' ? (t.sigue ? `Sigue ${t.sigue}` : 'Sigue ocupada')
    : t.estado === 'espera' ? `Sale hoy ${t.sale ?? 'el huésped'}, todavía en la habitación`
    : t.sale ? `Salió ${t.sale}` : 'Quedó sin limpiar'
  return t.entra ? `${base}. Hoy entra ${t.entra}` : base
}

function Tarjeta({ t }: { t: Tarea }) {
  const marcar = useMarcarLimpieza()
  const tono: Tono = t.estado === 'lista' ? 'ok' : t.urgente ? 'dirty' : t.tipo === 'a_fondo' ? 'dep' : 'muted'
  const cambiar = (lista: boolean) =>
    marcar.mutate({ habitacion: t.habitacion, lista }, {
      onSuccess: () => avisar(lista ? `La ${t.habitacion} quedó lista` : `La ${t.habitacion} volvió a la lista`),
      onError: (e) => avisar(mensajeDe(e)),
    })
  return (
    <article className="lc" aria-label={`Habitación ${t.habitacion}`}>
      <div className="r1">
        <Circulo habitacion={t.habitacion} tono={tono} />
        <Pastilla tono={t.tipo === 'a_fondo' ? 'dep' : 'block'}>{t.tipo === 'a_fondo' ? 'A fondo' : 'Repaso'}</Pastilla>
        {t.urgente && t.estado !== 'lista' && <Pastilla tono="dirty">Entra hoy</Pastilla>}
      </div>
      <p>{t.tipo_habitacion} · {porQue(t)}</p>
      {t.estado === 'lista' && <button type="button" className="btn sm" disabled={marcar.isPending} onClick={() => cambiar(false)}>Deshacer</button>}
      {t.estado === 'espera' && <button type="button" className="btn sm" disabled>Esperando salida</button>}
      {t.estado === 'limpiar' && <button type="button" className="btn sm pri" disabled={marcar.isPending} onClick={() => cambiar(true)}>Marcar lista</button>}
    </article>
  )
}

function Seccion({ titulo, tareas, vacio }: { titulo: string; tareas: Tarea[]; vacio: string }) {
  return (
    <Grupo titulo={titulo} nota={tareas.length}>
      {tareas.length ? <div className="lgrid">{tareas.map((t) => <Tarjeta key={`${t.habitacion}-${t.tipo}`} t={t} />)}</div> : <div className="empty">{vacio}</div>}
    </Grupo>
  )
}

export function Limpieza() {
  const consulta = useLimpieza()
  return (
    <>
      <Titulo titulo="Limpieza">La lista del día para mucamas, ordenada por urgencia. Se arma sola con las salidas y las llegadas.</Titulo>
      <Datos de={consulta}>
        {({ tareas }) => (
          <>
            <Seccion titulo="Para limpiar ahora" vacio="No hay habitaciones liberadas sin limpiar." tareas={tareas.filter((t) => t.tipo === 'a_fondo' && t.estado === 'limpiar')} />
            <Seccion titulo="Esperando que salga el huésped" vacio="Ya salieron todos los que se iban hoy." tareas={tareas.filter((t) => t.estado === 'espera')} />
            <Seccion titulo="Repaso de habitaciones ocupadas" vacio="Todos los repasos hechos." tareas={tareas.filter((t) => t.tipo === 'repaso' && t.estado === 'limpiar')} />
            <Seccion titulo="Listas" vacio="Todavía no se marcó ninguna." tareas={tareas.filter((t) => t.estado === 'lista')} />
          </>
        )}
      </Datos>
    </>
  )
}
