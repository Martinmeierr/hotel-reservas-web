import { useState, type FormEvent } from 'react'
import { mensajeDe } from '../api/cliente.ts'
import { useEdicionHabitacion, type EdicionHabitacion } from '../api/consultas.ts'
import type { Habitacion } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { CampoPesos } from '../componentes/CampoPesos.tsx'
import { Campo, Dialogo } from '../componentes/Partes.tsx'
import { leerPesos, miles } from '../lib/plata.ts'

export function EditarHabitacion({ h, alCerrar }: { h: Habitacion; alCerrar: () => void }) {
  const [tipo, setTipo] = useState(h.tipo)
  const [capacidad, setCapacidad] = useState(h.capacidad === null ? '' : String(h.capacidad))
  const [tarifa, setTarifa] = useState(h.tarifa_base === null ? '' : miles(h.tarifa_base))
  const [aviso, setAviso] = useState('')
  const editar = useEdicionHabitacion()

  function guardar(e: FormEvent) {
    e.preventDefault()
    if (editar.isPending) return
    const cambios: EdicionHabitacion = {}
    const t = tipo.trim()
    if (!t) return setAviso('Falta el tipo.')
    if (t !== h.tipo) cambios.tipo = t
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
    <Dialogo titulo={`Habitación ${h.numero}`} alCerrar={alCerrar} ocupado={editar.isPending}>
      <form onSubmit={guardar} onChange={() => setAviso('')} noValidate>
        <div className="db">
          <div className="fg">
            <Campo ancho etiqueta="Tipo">
              {(id) => (
                <>
                  <input id={id} list={`${id}-tipos`} maxLength={60} autoComplete="off" value={tipo} onChange={(e) => setTipo(e.target.value)} />
                  <datalist id={`${id}-tipos`}>{['Simple', 'Doble', 'Matrimonial', 'Triple', 'Cuádruple'].map((t) => <option key={t} value={t} />)}</datalist>
                </>
              )}
            </Campo>
            <Campo etiqueta="Capacidad (personas)">{(id) => <input id={id} inputMode="numeric" maxLength={2} autoComplete="off" value={capacidad} onChange={(e) => setCapacidad(e.target.value)} />}</Campo>
            <CampoPesos etiqueta="Tarifa por noche ($)" valor={tarifa} alCambiar={setTarifa} />
          </div>
          {aviso
            ? <div className="msg bad" role="alert"><b>No se guardó.</b> {aviso}</div>
            : <p className="hint">La tarifa sirve para sugerir el monto en reservas nuevas. No cambia las ya cargadas.</p>}
        </div>
        <div className="df">
          <button type="button" className="btn" disabled={editar.isPending} onClick={alCerrar}>Cancelar</button>
          <button className="cta" disabled={editar.isPending}>{editar.isPending ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Dialogo>
  )
}
