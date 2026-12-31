import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ErrorApi, mensajeDe, sesion } from '../api/cliente.ts'
import { ingresar } from '../api/consultas.ts'

const reloj = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** Cuenta regresiva con el reloj monotónico: no depende de la hora del dispositivo. */
function useEspera() {
  const [falta, setFalta] = useState(0)
  const hasta = useRef(0)
  useEffect(() => {
    if (falta <= 0) return
    const t = setInterval(() => setFalta(Math.max(0, Math.ceil((hasta.current - performance.now()) / 1000))), 250)
    return () => clearInterval(t)
  }, [falta])
  return [falta, (s: number) => {
    hasta.current = performance.now() + s * 1000
    setFalta(s)
  }] as const
}

export function Ingreso() {
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [falta, esperar] = useEspera()
  const campo = useRef<HTMLInputElement>(null)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    if (enviando || falta > 0) return
    if (!clave) {
      setError('Escribí la contraseña.')
      campo.current?.focus()
      return
    }
    setEnviando(true)
    setError('')
    try {
      const { token } = await ingresar(clave)
      sesion.poner(token)
    } catch (err) {
      setEnviando(false)
      setClave('')
      // El quinto fallo es un 401 que ya trae la espera.
      if (err instanceof ErrorApi && (err.espera || err.estado === 429)) esperar(err.espera ?? 60)
      else setError(mensajeDe(err))
      campo.current?.focus()
    }
  }

  return (
    <main className="ingreso">
      <form onSubmit={(e) => void entrar(e)} noValidate>
        <div className="logo" aria-hidden="true">H</div>
        <h1>Hotel</h1>
        <p>Ingresá la contraseña para entrar</p>
        <div className="f">
          <label htmlFor="clave" className="sr">Contraseña</label>
          <input
            ref={campo} id="clave" type="password" autoComplete="current-password" placeholder="Contraseña" autoFocus maxLength={200}
            value={clave} onChange={(e) => setClave(e.target.value)} aria-invalid={error !== ''} aria-describedby="ingreso-error"
          />
        </div>
        <button className="cta" disabled={enviando || falta > 0}>{enviando ? 'Entrando…' : 'Entrar'}</button>
        <div id="ingreso-error" role="alert">
          {falta > 0
            ? <div className="msg bad"><b>Demasiados intentos.</b> Vas a poder probar de nuevo en <span role="timer" aria-live="off">{reloj(falta)}</span>.</div>
            : error
              ? <div className="msg bad"><b>{error}</b></div>
              : sesion.vencida() && <div className="msg info"><b>La sesión venció o se cerró desde otro dispositivo.</b></div>}
        </div>
      </form>
    </main>
  )
}
