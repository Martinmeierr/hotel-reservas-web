import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { esIncierto, mensajeDe } from '../api/cliente.ts'
import { useBorrarTipo, useNuevoTipo, useRenombrarTipo, useTipos } from '../api/consultas.ts'
import type { TipoHabitacion } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { BotonConfirmar, Campo, Datos, Dialogo } from '../componentes/Partes.tsx'

const MAX = 60
const limpio = (s: string) => s.replace(/\s+/g, ' ').trim()
const explicar = (e: unknown) => (esIncierto(e) ? 'No sabemos si se guardó. Fijate en la lista antes de repetirlo.' : mensajeDe(e))

/** Enter y Escape de un campo suelto. Sin cancelar la tecla, Enter envía el formulario de afuera y Escape cierra el diálogo. */
const teclas = (enter: () => void, escape?: () => void) => (e: KeyboardEvent) => {
  const hacer = e.key === 'Enter' ? enter : e.key === 'Escape' ? escape : undefined
  if (!hacer || e.nativeEvent.isComposing) return
  e.preventDefault()
  hacer()
}

/** Campo para crear un tipo. El texto es de quien lo usa, para que un error o un cierre no lo pierdan. */
export function CrearTipo({ texto, alCambiar, alCrear, alCancelar, alOcupar, accion, campo, bloqueado = false }: {
  texto: string
  alCambiar: (t: string) => void
  alCrear: (t: TipoHabitacion) => void
  alCancelar?: () => void
  /** Avisa mientras hay un pedido en curso, para que no se cierre el diálogo. */
  alOcupar: (ocupado: boolean) => void
  accion: string
  campo: RefObject<HTMLInputElement | null>
  bloqueado?: boolean
}) {
  const nuevo = useNuevoTipo()
  const enviando = useRef(false)
  const [error, setError] = useState('')

  async function crear() {
    if (enviando.current || bloqueado) return
    campo.current?.focus()
    const nombre = limpio(texto)
    if (!nombre) return setError('Escribí un nombre.')
    enviando.current = true
    alOcupar(true)
    setError('')
    try {
      const t = await nuevo.mutateAsync(nombre)
      avisar(`Se creó el tipo ${t.nombre}`)
      alCrear(t)
    } catch (e) {
      setError(explicar(e))
    } finally {
      enviando.current = false
      alOcupar(false)
    }
  }
  const ocupado = nuevo.isPending || bloqueado
  return (
    <div>
      <div className="pay">
        <Campo etiqueta="Tipo nuevo">
          {(id) => (
            <input
              ref={campo} id={id} maxLength={MAX} autoComplete="off" readOnly={nuevo.isPending} value={texto}
              onChange={(e) => {
                setError('')
                alCambiar(e.target.value)
              }}
              onKeyDown={teclas(() => void crear(), alCancelar && (() => !enviando.current && alCancelar()))}
            />
          )}
        </Campo>
        <button type="button" className="btn" disabled={ocupado} onClick={() => void crear()}>{accion}</button>
        {alCancelar && <button type="button" className="btn" disabled={ocupado} onClick={alCancelar}>No crear</button>}
      </div>
      {error && <p className="hint saldo" role="alert">{error}</p>}
    </div>
  )
}

interface Fallo { id: number; texto: string }

function Fila({ t, ocupado, fallo, renombrar, borrar, limpiar }: {
  t: TipoHabitacion
  ocupado: boolean
  fallo: string | undefined
  renombrar: (nombre: string) => Promise<boolean>
  borrar: () => void
  limpiar: () => void
}) {
  const [texto, setTexto] = useState<string | null>(null)
  const editando = texto !== null
  const uso = useId()
  const campo = useRef<HTMLInputElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const volver = useRef(false)

  useEffect(() => {
    if (!editando) return
    campo.current?.focus()
    campo.current?.select()
  }, [editando])
  // Al terminar, el foco vuelve a «Renombrar», que mientras se guarda está deshabilitado.
  useEffect(() => {
    if (editando || ocupado || !volver.current) return
    volver.current = false
    boton.current?.focus()
  }, [editando, ocupado])

  function terminar() {
    volver.current = true
    limpiar()
    setTexto(null)
  }
  async function guardar() {
    if (ocupado || texto === null) return
    campo.current?.focus()
    if (limpio(texto) === t.nombre) return terminar()
    if (await renombrar(limpio(texto))) terminar()
  }
  return (
    <li aria-label={t.nombre}>
      {editando
        ? (
          <div className="pay">
            <Campo etiqueta={`Nombre nuevo de ${t.nombre}`}>
              {(id) => (
                <input
                  ref={campo} id={id} maxLength={MAX} autoComplete="off" readOnly={ocupado} value={texto}
                  onChange={(e) => {
                    limpiar()
                    setTexto(e.target.value)
                  }}
                  onKeyDown={teclas(() => void guardar(), () => !ocupado && terminar())}
                />
              )}
            </Campo>
            <button type="button" className="btn sm" disabled={ocupado} onClick={() => void guardar()}>Guardar</button>
            <button type="button" className="btn sm" disabled={ocupado} onClick={terminar}>Cancelar</button>
          </div>
        )
        : (
          <div className="fila-tipo">
            <div>
              <b>{t.nombre}</b>
              <small id={uso}>
                {t.habitaciones.length ? `${t.habitaciones.length === 1 ? 'Habitación' : 'Habitaciones'}: ${t.habitaciones.join(', ')}` : 'Sin habitaciones'}
                {t.fijo && '. No se edita ni se borra.'}
              </small>
            </div>
            {!t.fijo && (
              <div className="botones">
                <button ref={boton} type="button" className="btn sm" disabled={ocupado} onClick={() => setTexto(t.nombre)}>Renombrar <span className="sr">{t.nombre}</span></button>
                <BotonConfirmar className="btn sm warn" descripcion={uso} disabled={ocupado || t.habitaciones.length > 0} alConfirmar={borrar}>Borrar <span className="sr">{t.nombre}</span></BotonConfirmar>
              </div>
            )}
          </div>
        )}
      {fallo && <p className="hint saldo" role="alert">{fallo}</p>}
    </li>
  )
}

export function Tipos({ alCerrar }: { alCerrar: () => void }) {
  const consulta = useTipos()
  const renombrar = useRenombrarTipo()
  const borrar = useBorrarTipo()
  const [nuevo, setNuevo] = useState('')
  const [creando, setCreando] = useState(false)
  const [fallo, setFallo] = useState<Fallo | null>(null)
  const enviando = useRef(false)
  const campo = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLUListElement>(null)
  const ocupado = renombrar.isPending || borrar.isPending

  /** De a un cambio por vez, aunque se insista. */
  async function hacer(id: number, accion: () => Promise<unknown>): Promise<boolean> {
    if (enviando.current) return false
    enviando.current = true
    setFallo(null)
    try {
      await accion()
      return true
    } catch (e) {
      setFallo({ id, texto: explicar(e) })
      return false
    } finally {
      enviando.current = false
    }
  }
  async function quitar(t: TipoHabitacion) {
    // El botón desaparece o se deshabilita: el foco queda en la lista.
    lista.current?.focus()
    if (await hacer(t.id, () => borrar.mutateAsync(t.id))) avisar(`Se borró el tipo ${t.nombre}`)
  }
  const huerfano = fallo && !consulta.data?.tipos.some((t) => t.id === fallo.id)
  return (
    <Dialogo titulo="Tipos de habitación" alCerrar={alCerrar} ocupado={ocupado || creando}>
      <div className="db">
        <CrearTipo accion="Agregar" campo={campo} texto={nuevo} alCambiar={setNuevo} alCrear={() => setNuevo('')} alOcupar={setCreando} bloqueado={ocupado} />
        {/* Su fila ya no está: otro lo borró. */}
        {huerfano && <div className="msg bad" role="alert"><b>No se pudo.</b> {fallo.texto}</div>}
        <Datos de={consulta}>
          {({ tipos }) => (
            <ul className="tipos" ref={lista} tabIndex={-1} aria-label="Tipos cargados">
              {tipos.map((t) => (
                <Fila
                  key={t.id} t={t} ocupado={ocupado || creando} fallo={fallo?.id === t.id ? fallo.texto : undefined} limpiar={() => setFallo(null)}
                  renombrar={(nombre) => hacer(t.id, () => renombrar.mutateAsync({ id: t.id, nombre }))} borrar={() => void quitar(t)}
                />
              ))}
            </ul>
          )}
        </Datos>
        <p className="hint">Un tipo en uso no se puede borrar: primero cambiá el tipo de esas habitaciones, con «Editar».</p>
      </div>
    </Dialogo>
  )
}
