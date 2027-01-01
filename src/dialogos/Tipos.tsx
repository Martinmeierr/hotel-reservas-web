import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { esIncierto, mensajeDe } from '../api/cliente.ts'
import { admiteDesignar, useBorrarTipo, useEdicionTipo, useNuevoTipo, useTipos, type DatosTipo } from '../api/consultas.ts'
import type { TipoHabitacion } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoTexto } from '../componentes/CampoTexto.tsx'
import { Dialogo } from '../componentes/Dialogo.tsx'
import { useSinGuardar } from '../componentes/ventana.ts'
import { aLaVista, BotonConfirmar, Campo, Datos } from '../componentes/Partes.tsx'
import { MAX_PAX } from '../lib/pax.ts'
import { plural } from '../lib/texto.ts'

const MAX = 60
const limpio = (s: string) => s.replace(/\s+/g, ' ').trim()
const explicar = (e: unknown) => (esIncierto(e) ? 'No sabemos si se guardó. Fijate en la lista antes de repetirlo.' : mensajeDe(e))

const PERSONAS_MAL = `Las personas van de 1 a ${MAX_PAX}, o vacío si no se sabe.`
/** Vacío es null; undefined, si no se entiende. */
function leerPersonas(t: string): number | null | undefined {
  if (!t.trim()) return null
  const n = /^\d{1,2}$/.test(t.trim()) ? Number(t) : 0
  return n >= 1 && n <= MAX_PAX ? n : undefined
}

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
  const [personas, setPersonas] = useState('')
  const cuantas = useRef<HTMLInputElement>(null)
  const conPersonas = admiteDesignar(useTipos().data?.tipos)
  useSinGuardar(Boolean(limpio(texto) || personas.trim()))

  async function crear() {
    if (enviando.current || bloqueado) return
    const n = leerPersonas(personas)
    if (limpio(texto) && n === undefined) {
      cuantas.current?.focus()
      return setError(PERSONAS_MAL)
    }
    campo.current?.focus()
    const nombre = limpio(texto)
    if (!nombre) return setError('Escribí un nombre.')
    enviando.current = true
    alOcupar(true)
    setError('')
    try {
      const t = await nuevo.mutateAsync({ nombre, ...(n && { personas: n }) })
      setPersonas('')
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
  const alTeclear = (e: KeyboardEvent) => teclas(() => void crear(), alCancelar && (() => !enviando.current && alCancelar()))(e)
  return (
    <div>
      <div className="pay">
        <Campo etiqueta="Tipo nuevo">
          {(id) => (
            <CampoTexto
              ref={campo} id={id} maxLength={MAX} readOnly={nuevo.isPending} value={texto}
              alCambiar={(v) => {
                setError('')
                alCambiar(v)
              }}
              onKeyDown={alTeclear}
            />
          )}
        </Campo>
        {conPersonas && (
          <Campo clase="corto" etiqueta="Personas">
            {(id) => (
              <input
                ref={cuantas} id={id} inputMode="numeric" maxLength={2} autoComplete="off" readOnly={nuevo.isPending} value={personas}
                onChange={(e) => {
                  setError('')
                  setPersonas(e.target.value)
                }}
                onKeyDown={alTeclear}
              />
            )}
          </Campo>
        )}
        <button type="button" className="btn" disabled={ocupado} onClick={() => void crear()}>{accion}</button>
        {alCancelar && <button type="button" className="btn" disabled={ocupado} onClick={alCancelar}>No crear</button>}
      </div>
      {error && <p ref={aLaVista} className="hint saldo" role="alert">{error}</p>}
    </div>
  )
}

interface Fallo { id: number; texto: string }

function Fila({ t, ocupado, fallo, editar, borrar, limpiar }: {
  t: TipoHabitacion
  ocupado: boolean
  fallo: string | undefined
  editar: (cambios: Partial<DatosTipo>) => Promise<boolean>
  borrar: () => void
  limpiar: () => void
}) {
  const [texto, setTexto] = useState<string | null>(null)
  const [personas, setPersonas] = useState('')
  /** Como estaban al abrir: si otro las cambia mientras tanto, guardar el nombre no las pisa. */
  const [abiertas, setAbiertas] = useState('')
  const [mal, setMal] = useState(false)
  const cuantas = useRef<HTMLInputElement>(null)
  const conPersonas = t.personas !== undefined
  const editando = texto !== null
  const uso = useId()
  const campo = useRef<HTMLInputElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const volver = useRef(false)
  useSinGuardar(texto !== null && (texto !== t.nombre || personas !== abiertas))

  useEffect(() => {
    if (!editando) return
    campo.current?.focus()
    campo.current?.select()
  }, [editando])
  // Al terminar, el foco vuelve a «Editar», que mientras se guarda está deshabilitado.
  useEffect(() => {
    if (editando || ocupado || !volver.current) return
    volver.current = false
    boton.current?.focus()
  }, [editando, ocupado])

  function terminar() {
    volver.current = true
    limpiar()
    setMal(false)
    setTexto(null)
  }
  async function guardar() {
    if (ocupado || texto === null) return
    const n = leerPersonas(personas)
    if (n === undefined) {
      cuantas.current?.focus()
      return setMal(true)
    }
    if (document.activeElement !== cuantas.current) campo.current?.focus()
    const cambios: Partial<DatosTipo> = { ...(limpio(texto) !== t.nombre && { nombre: limpio(texto) }), ...(conPersonas && personas.trim() !== abiertas && { personas: n }) }
    if (!Object.keys(cambios).length || await editar(cambios)) terminar()
  }
  const alTeclear = (e: KeyboardEvent) => teclas(() => void guardar(), () => !ocupado && terminar())(e)
  return (
    <li aria-label={t.nombre}>
      {editando
        ? (
          <div className="pay">
            <Campo etiqueta={`Nombre nuevo de ${t.nombre}`}>
              {(id) => (
                <CampoTexto
                  ref={campo} id={id} maxLength={MAX} readOnly={ocupado} value={texto}
                  alCambiar={(v) => {
                    limpiar()
                    setTexto(v)
                  }}
                  onKeyDown={alTeclear}
                />
              )}
            </Campo>
            {conPersonas && (
              <Campo clase="corto" etiqueta="Personas">
                {(id) => (
                  <input
                    ref={cuantas} id={id} inputMode="numeric" maxLength={2} autoComplete="off" readOnly={ocupado} value={personas}
                    onChange={(e) => {
                      limpiar()
                      setMal(false)
                      setPersonas(e.target.value)
                    }}
                    onKeyDown={alTeclear}
                  />
                )}
              </Campo>
            )}
            <button type="button" className="btn sm" disabled={ocupado} onClick={() => void guardar()}>Guardar</button>
            <button type="button" className="btn sm" disabled={ocupado} onClick={terminar}>Cancelar</button>
          </div>
        )
        : (
          <div className="fila-tipo">
            <div>
              <b>{t.nombre}</b>
              <small>
                {conPersonas && !t.fijo && <><span>{t.personas ? plural(t.personas, 'persona') : 'Personas sin cargar'}</span> · </>}
                <span id={uso}>
                  {t.habitaciones.length ? `Hab. ${t.habitaciones.join(', ')}` : 'Sin habitaciones'}
                  {t.fijo && '. No se edita ni se borra.'}
                </span>
              </small>
            </div>
            {!t.fijo && (
              <div className="botones">
                <button ref={boton} type="button" className="btn sm" disabled={ocupado} onClick={() => { setPersonas(String(t.personas ?? '')); setAbiertas(String(t.personas ?? '')); setTexto(t.nombre) }}>Editar <span className="sr">{t.nombre}</span></button>
                <BotonConfirmar className="btn sm warn" descripcion={uso} disabled={ocupado || t.habitaciones.length > 0} alConfirmar={borrar}>Borrar <span className="sr">{t.nombre}</span></BotonConfirmar>
              </div>
            )}
          </div>
        )}
      {(mal || fallo) && <p ref={aLaVista} className="hint saldo" role="alert">{mal ? PERSONAS_MAL : fallo}</p>}
    </li>
  )
}

export function Tipos({ alCerrar }: { alCerrar: () => void }) {
  const consulta = useTipos()
  const editar = useEdicionTipo()
  const borrar = useBorrarTipo()
  const [nuevo, setNuevo] = useState('')
  const [creando, setCreando] = useState(false)
  const [fallo, setFallo] = useState<Fallo | null>(null)
  const enviando = useRef(false)
  const campo = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLUListElement>(null)
  const ocupado = editar.isPending || borrar.isPending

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
    <Dialogo tipo="tipos" titulo="Tipos de habitación" tamano="l" alCerrar={alCerrar} ocupado={ocupado || creando}>
      {/* Fuera del cuerpo: agregar queda a la vista por larga que sea la lista. */}
      <div className="mdl-fijo">
        <CrearTipo accion="Agregar" campo={campo} texto={nuevo} alCambiar={setNuevo} alCrear={() => setNuevo('')} alOcupar={setCreando} bloqueado={ocupado} />
      </div>
      <div className="mdl-b">
        {/* Su fila ya no está: otro lo borró. */}
        {huerfano && <div ref={aLaVista} className="msg bad" role="alert"><b>No se pudo.</b> {fallo.texto}</div>}
        <Datos de={consulta}>
          {({ tipos }) => (
            <ul className="tipos" ref={lista} tabIndex={-1} aria-label="Tipos cargados">
              {tipos.map((t) => (
                <Fila
                  key={t.id} t={t} ocupado={ocupado || creando} fallo={fallo?.id === t.id ? fallo.texto : undefined} limpiar={() => setFallo(null)}
                  editar={(cambios) => hacer(t.id, () => editar.mutateAsync({ id: t.id, ...cambios }))} borrar={() => void quitar(t)}
                />
              ))}
            </ul>
          )}
        </Datos>
        {admiteDesignar(consulta.data?.tipos) && <p className="hint">Las personas completan el Pax cuando una habitación se designa como ese tipo. Cambiarlas no toca las reservas ya cargadas.</p>}
        <p className="hint">Un tipo en uso no se puede borrar: primero cambiá el tipo de esas habitaciones, o la designación de esas reservas.</p>
      </div>
    </Dialogo>
  )
}
