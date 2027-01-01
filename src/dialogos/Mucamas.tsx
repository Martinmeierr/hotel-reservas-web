import { useEffect, useRef, useState, type FormEvent } from 'react'
import { esIncierto, mensajeDe } from '../api/cliente.ts'
import { useEdicionMucama, useMucamas, useNuevaMucama } from '../api/operacion.ts'
import type { Mucama } from '../api/tiposOperacion.ts'
import { avisar } from '../componentes/avisos.ts'
import { Dialogo } from '../componentes/Dialogo.tsx'
import { aLaVista, BotonConfirmar, Campo, Datos, Pastilla } from '../componentes/Partes.tsx'
import { useSinGuardar } from '../componentes/ventana.ts'

const MAX = 60
const limpio = (s: string) => s.replace(/\s+/g, ' ').trim()
const explicar = (e: unknown) => (esIncierto(e) ? 'No sabemos si se guardó. Fijate en la lista antes de repetirlo.' : mensajeDe(e))

function Fila({ m, ocupado, fallo, cambiar }: {
  m: Mucama
  ocupado: boolean
  fallo: string | undefined
  cambiar: (cambios: { nombre?: string; activa?: boolean }) => Promise<boolean>
}) {
  const [texto, setTexto] = useState<string | null>(null)
  const campo = useRef<HTMLInputElement>(null)
  const editando = texto !== null
  useSinGuardar(texto !== null && texto !== m.nombre)
  useEffect(() => {
    if (!editando) return
    campo.current?.focus()
    campo.current?.select()
  }, [editando])

  async function guardar(e: FormEvent) {
    e.preventDefault()
    const nombre = limpio(texto ?? '')
    if (ocupado || !nombre) return
    if (nombre === m.nombre || await cambiar({ nombre })) setTexto(null)
  }
  return (
    <li aria-label={m.nombre}>
      {editando
        ? (
          <form className="pay" onSubmit={(e) => void guardar(e)} noValidate>
            <Campo etiqueta={`Nombre nuevo de ${m.nombre}`}>
              {(id) => <input ref={campo} id={id} maxLength={MAX} autoComplete="off" readOnly={ocupado} value={texto} onChange={(e) => setTexto(e.target.value)} />}
            </Campo>
            <button className="btn sm" disabled={ocupado || !limpio(texto)}>Guardar</button>
            <button type="button" className="btn sm" disabled={ocupado} onClick={() => setTexto(null)}>Cancelar</button>
          </form>
        )
        : (
          <div className="fila-tipo">
            <div><b>{m.nombre}</b>{!m.activa && <Pastilla tono="muted">De baja</Pastilla>}</div>
            <div className="botones">
              <button type="button" className="btn sm" disabled={ocupado} onClick={() => setTexto(m.nombre)}>Cambiar nombre<span className="sr"> de {m.nombre}</span></button>
              {m.activa
                ? <BotonConfirmar key="baja" className="btn sm warn" disabled={ocupado} alConfirmar={() => void cambiar({ activa: false })}>Dar de baja<span className="sr"> a {m.nombre}</span></BotonConfirmar>
                : <button key="alta" type="button" className="btn sm" disabled={ocupado} onClick={() => void cambiar({ activa: true })}>Dar de alta<span className="sr"> a {m.nombre}</span></button>}
            </div>
          </div>
        )}
      {fallo && <p ref={aLaVista} className="hint saldo" role="alert">{fallo}</p>}
    </li>
  )
}

export function Mucamas({ alCerrar }: { alCerrar: () => void }) {
  const consulta = useMucamas()
  const nueva = useNuevaMucama()
  const editar = useEdicionMucama()
  const [nombre, setNombre] = useState('')
  const [fallo, setFallo] = useState<{ id: number; texto: string } | null>(null)
  /** De a un cambio por vez, aunque se insista. */
  const enviando = useRef(false)
  const campo = useRef<HTMLInputElement>(null)
  const ocupado = nueva.isPending || editar.isPending

  /** `id` 0: el alta. */
  async function hacer(id: number, accion: () => Promise<Mucama>, dicho: (m: Mucama) => string): Promise<boolean> {
    if (enviando.current) return false
    enviando.current = true
    setFallo(null)
    try {
      avisar(dicho(await accion()))
      return true
    } catch (e) {
      setFallo({ id, texto: explicar(e) })
      return false
    } finally {
      enviando.current = false
    }
  }
  async function agregar(e: FormEvent) {
    e.preventDefault()
    campo.current?.focus()
    const n = limpio(nombre)
    if (!n) return setFallo({ id: 0, texto: 'Escribí un nombre.' })
    if (await hacer(0, () => nueva.mutateAsync(n), (m) => `Se agregó a ${m.nombre}`)) setNombre('')
  }
  return (
    <Dialogo tipo="mucamas" titulo="Mucamas" alCerrar={alCerrar} ocupado={ocupado} sinGuardar={limpio(nombre) !== ''}>
      <div className="mdl-fijo">
        <form className="pay" onSubmit={(e) => void agregar(e)} noValidate>
          <Campo etiqueta="Mucama nueva">
            {(id) => <input ref={campo} id={id} maxLength={MAX} autoComplete="off" readOnly={nueva.isPending} value={nombre} onChange={(e) => { setFallo(null); setNombre(e.target.value) }} />}
          </Campo>
          <button className="btn" disabled={ocupado}>Agregar</button>
        </form>
        {fallo?.id === 0 && <p ref={aLaVista} className="hint saldo" role="alert">{fallo.texto}</p>}
      </div>
      <div className="mdl-b">
        <Datos de={consulta}>
          {({ mucamas }) => (mucamas.length
            ? (
              <ul className="tipos mucamas" aria-label="Mucamas cargadas">
                {mucamas.map((m) => (
                  <Fila
                    key={m.id} m={m} ocupado={ocupado} fallo={fallo?.id === m.id ? fallo.texto : undefined}
                    cambiar={(c) => hacer(m.id, () => editar.mutateAsync({ id: m.id, ...c }), (x) => (c.nombre !== undefined ? 'Nombre cambiado' : x.activa ? `${x.nombre} volvió a la lista` : `${x.nombre} quedó de baja`))}
                  />
                ))}
              </ul>
            )
            : <p className="empty">Todavía no hay ninguna cargada.</p>)}
        </Datos>
        <p className="hint">Dar de baja no borra: deja de ofrecerse al marcar una habitación y su historial queda.</p>
      </div>
    </Dialogo>
  )
}
