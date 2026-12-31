import { useEffect, useRef, useState, type FormEvent } from 'react'
import { mensajeDe } from '../api/cliente.ts'
import { useEdicionHabitacion, useTipos, type EdicionHabitacion } from '../api/consultas.ts'
import type { Habitacion } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoPesos } from '../componentes/CampoPesos.tsx'
import { Campo, Dialogo } from '../componentes/Partes.tsx'
import { leerPesos, miles } from '../lib/plata.ts'
import { CrearTipo } from './Tipos.tsx'

export function EditarHabitacion({ h, alCerrar }: { h: Habitacion; alCerrar: () => void }) {
  const [tipo, setTipo] = useState(h.tipo)
  const [capacidad, setCapacidad] = useState(h.capacidad === null ? '' : String(h.capacidad))
  const [tarifa, setTarifa] = useState(h.tarifa_base === null ? '' : miles(h.tarifa_base))
  const [aviso, setAviso] = useState('')
  const editar = useEdicionHabitacion()
  const tipos = useTipos()
  const nombres = tipos.data?.tipos.map((t) => t.nombre) ?? []
  /** Nombre del tipo que se está creando; null si no se está creando ninguno. */
  const [nuevo, setNuevo] = useState<string | null>(null)
  const [creando, setCreando] = useState(false)
  const campoNuevo = useRef<HTMLInputElement>(null)
  const selector = useRef<HTMLSelectElement>(null)
  const abierto = nuevo !== null
  const antes = useRef(abierto)
  useEffect(() => {
    if (antes.current === abierto) return
    antes.current = abierto
    if (abierto) campoNuevo.current?.focus()
    else selector.current?.focus()
  }, [abierto])

  function guardar(e: FormEvent) {
    e.preventDefault()
    if (editar.isPending || creando) return
    const cambios: EdicionHabitacion = {}
    if (nuevo?.trim()) return setAviso('Falta terminar el tipo nuevo: tocá «Crear» o «No crear».')
    if (tipo !== h.tipo) cambios.tipo = tipo
    // La API no permite volver a «sin cargar»: vacío sólo vale si ya estaba vacío.
    if (capacidad.trim() || h.capacidad !== null) {
      const c = /^\d{1,2}$/.test(capacidad.trim()) ? Number(capacidad) : 0
      if (c < 1) return setAviso('La capacidad tiene que ser un número de personas, desde 1.')
      if (c !== h.capacidad) cambios.capacidad = c
    }
    if (tarifa.trim() || h.tarifa_base !== null) {
      const p = leerPesos(tarifa)
      if (p === null) return setAviso('La tarifa va en pesos enteros, por ejemplo 48.000.')
      if (p !== h.tarifa_base) cambios.tarifa_base = p
    }
    if (!Object.keys(cambios).length) return alCerrar()
    editar.mutate({ numero: h.numero, ...cambios }, {
      onSuccess: () => {
        avisar(`Se guardó la habitación ${h.numero}`)
        alCerrar()
      },
      onError: (err) => setAviso(mensajeDe(err)),
    })
  }

  return (
    <Dialogo titulo={`Habitación ${h.numero}`} alCerrar={alCerrar} ocupado={editar.isPending || creando}>
      <form onSubmit={guardar} onChange={() => setAviso('')} noValidate>
        <div className="db">
          <div className="fg">
            <Campo ancho etiqueta="Tipo">
              {(id) => (
                <div className="con-boton">
                  <select ref={selector} id={id} value={tipo} onChange={(e) => setTipo(e.target.value)}>
                    {!nombres.includes(tipo) && <option value={tipo}>{tipo}</option>}
                    {nombres.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  {!abierto && <button type="button" className="btn" onClick={() => setNuevo('')}>Crear un tipo</button>}
                </div>
              )}
            </Campo>
            {tipos.isError && !tipos.data && (
              <div className="msg bad falla w" role="alert">
                <p><b>No se pudo cargar la lista de tipos.</b> {mensajeDe(tipos.error)}</p>
                <button type="button" className="btn sm" onClick={() => void tipos.refetch()}>Reintentar</button>
              </div>
            )}
            {nuevo !== null && (
              <div className="w">
                <CrearTipo
                  accion="Crear" campo={campoNuevo} texto={nuevo} alCambiar={setNuevo} alCancelar={() => { setAviso(''); setNuevo(null) }} alOcupar={setCreando} bloqueado={editar.isPending}
                  alCrear={(t) => { setAviso(''); setTipo(t.nombre); setNuevo(null) }}
                />
              </div>
            )}
            <Campo etiqueta="Capacidad (personas)">{(id) => <input id={id} inputMode="numeric" maxLength={2} autoComplete="off" value={capacidad} onChange={(e) => setCapacidad(e.target.value)} />}</Campo>
            <CampoPesos etiqueta="Tarifa por noche ($)" valor={tarifa} alCambiar={setTarifa} />
          </div>
          {aviso
            ? <div className="msg bad" role="alert"><b>No se guardó.</b> {aviso}</div>
            : <p className="hint">La tarifa sirve para sugerir el monto en reservas nuevas. No cambia las ya cargadas.</p>}
        </div>
        <div className="df">
          <button type="button" className="btn" disabled={editar.isPending || creando} onClick={alCerrar}>Cancelar</button>
          <button className="cta" disabled={editar.isPending || creando}>{editar.isPending ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Dialogo>
  )
}
