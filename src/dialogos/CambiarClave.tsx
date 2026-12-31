import { useRef, useState, type FormEvent } from 'react'
import { ErrorApi, mensajeDe, pedir } from '../api/cliente.ts'
import { cambiarClave } from '../api/consultas.ts'
import { avisar } from '../componentes/avisos.ts'
import { BotonCancelar, Dialogo } from '../componentes/Dialogo.tsx'
import { Campo } from '../componentes/Partes.tsx'

function revisarClaves(actual: string, nueva: string, otra: string): string {
  if (!actual) return 'Escribí la contraseña actual.'
  if ([...nueva].length < 12) return 'La nueva tiene que tener 12 caracteres o más.'
  if (new TextEncoder().encode(nueva).length > 72) return 'La nueva es demasiado larga.'
  if (nueva !== otra) return 'Las dos contraseñas nuevas no coinciden.'
  if (nueva === actual) return 'La nueva tiene que ser distinta de la actual.'
  return ''
}

export function CambiarClave({ alCerrar }: { alCerrar: () => void }) {
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [otra, setOtra] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enviando = useRef(false)

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (enviando.current) return
    const problema = revisarClaves(actual, nueva, otra)
    setError(problema)
    if (problema) return
    enviando.current = true
    setOcupado(true)
    try {
      await cambiarClave({ actual, nueva })
      avisar('Contraseña cambiada. Se cerraron las demás sesiones')
      alCerrar()
    } catch (err) {
      const espera = err instanceof ErrorApi ? err.espera : undefined
      setError(espera ? `Demasiados intentos. Probá de nuevo en ${espera} segundos.` : mensajeDe(err))
      // Un 401 puede ser «contraseña incorrecta» o sesión vencida: esta consulta lo aclara y, si venció, lleva al ingreso.
      if (err instanceof ErrorApi && err.estado === 401) await pedir('GET', '/api/sesion').catch(() => undefined)
      enviando.current = false
      setOcupado(false)
    }
  }
  const campo = (etiqueta: string, valor: string, poner: (v: string) => void, completar: string) => (
    <Campo clase="is-all" etiqueta={etiqueta}>
      {(id) => <input id={id} type="password" autoComplete={completar} maxLength={200} value={valor} onChange={(e) => { setError(''); poner(e.target.value) }} />}
    </Campo>
  )
  return (
    <Dialogo tipo="clave" titulo="Cambiar contraseña" alCerrar={alCerrar} ocupado={ocupado} sinGuardar={Boolean(actual || nueva || otra)}>
      <form className="mdl-form" onSubmit={(e) => void guardar(e)} noValidate>
        <div className="mdl-b">
          <div className="mdl-g">
            {campo('Contraseña actual', actual, setActual, 'current-password')}
            {campo('Contraseña nueva', nueva, setNueva, 'new-password')}
            {campo('Repetí la nueva', otra, setOtra, 'new-password')}
          </div>
          <div className="msg info"><b>Conviene una frase de cuatro palabras o más.</b> Al cambiarla se cierran las demás sesiones. Si se olvida, sólo se restablece desde el servidor.</div>
        </div>
        <div className="mdl-f">
          {error && <div className="mdl-sum bad" role="alert"><b>No se cambió.</b> {error}</div>}
          <BotonCancelar disabled={ocupado} />
          <button className="cta" disabled={ocupado}>{ocupado ? 'Cambiando…' : 'Cambiar contraseña'}</button>
        </div>
      </form>
    </Dialogo>
  )
}
