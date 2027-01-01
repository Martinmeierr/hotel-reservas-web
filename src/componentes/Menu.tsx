import { useEffect, useRef } from 'react'
import { sesion } from '../api/cliente.ts'
import { salir, useTablero } from '../api/consultas.ts'
import { useDialogos } from '../dialogos/contexto.ts'
import { media } from '../lib/fechas.ts'
import { alternarMenu, alternarTema, useMenuMini, useTema } from '../lib/preferencias.ts'
import { PANTALLAS, type Pantalla } from '../lib/rutas.ts'
import { plural } from '../lib/texto.ts'
import { Icono } from './Iconos.tsx'
import { ventanas } from './ventana.ts'

const mayus = (p: Pantalla) => p.charAt(0).toUpperCase() + p.slice(1)

function BotonSecundario({ icono, texto, alTocar }: { icono: 'luna' | 'llave' | 'salir'; texto: string; alTocar: () => void }) {
  return <button type="button" className="ghost" title={texto} aria-label={texto} onClick={alTocar}><Icono de={icono} /><span className="t">{texto}</span></button>
}

export function Menu({ pantalla, hoy }: { pantalla: Pantalla; hoy: string | undefined }) {
  const { abrir } = useDialogos()
  const mini = useMenuMini()
  const tema = useTema()
  const tablero = useTablero().data
  const urgentes = tablero?.recambios.length ?? 0
  const reclamos = tablero?.reclamos?.length ?? 0
  // En el celular el menú se desplaza a lo ancho: la pantalla actual tiene que quedar a la vista.
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    let vigente = true
    const centrar = () => {
      const n = nav.current
      const actual = n?.querySelector<HTMLElement>('[aria-current]')
      if (vigente && n && actual) n.scrollLeft += actual.getBoundingClientRect().left - n.getBoundingClientRect().left - (n.clientWidth - actual.offsetWidth) / 2
    }
    centrar()
    // Cuando termina de cargar la tipografía cambian los anchos. (jsdom no tiene `fonts`.)
    void (document.fonts as FontFaceSet | undefined)?.ready.then(centrar)
    return () => { vigente = false }
    // La cantidad de reclamos llega después y cambia los anchos.
  }, [pantalla, reclamos])
  const textoMenu = mini ? 'Agrandar el menú' : 'Achicar el menú'
  return (
    <aside className="sb">
      <button type="button" className="sb-tg" aria-label={textoMenu} title={textoMenu} aria-expanded={!mini} onClick={alternarMenu}><Icono de="flecha" /></button>
      <div className="who">
        <div className="logo">
          <span aria-hidden="true">H</span>
          {urgentes > 0 && <span className="badge" title={`Recambios pendientes: ${urgentes}`}>{urgentes}<span className="sr"> recambios pendientes</span></span>}
        </div>
        <div><b>Hotel</b><span className="d">{hoy && media(hoy)}</span></div>
      </div>
      <nav ref={nav} aria-label="Módulos">
        {PANTALLAS.map((p) => {
          const pendientes = p === 'reclamos' ? reclamos : 0
          const nombre = pendientes ? `${mayus(p)}, ${plural(pendientes, 'pendiente')}` : mayus(p)
          return (
            <a key={p} href={`#/${p}`} title={nombre} aria-label={nombre} aria-current={p === pantalla ? 'page' : undefined}>
              <Icono de={p} /><span className="t">{mayus(p)}</span>{pendientes > 0 && <span className="cuenta" aria-hidden="true">{pendientes}</span>}
            </a>
          )
        })}
      </nav>
      <div className="sb-foot">
        <button type="button" className="cta" title="Nueva reserva" aria-label="Nueva reserva" disabled={!hoy} onClick={() => abrir({ tipo: 'alta' })}><span aria-hidden="true">+</span><span className="t"> Nueva reserva</span></button>
        <BotonSecundario icono="luna" texto={tema === 'oscuro' ? 'Ver tema claro' : 'Ver tema oscuro'} alTocar={alternarTema} />
        <BotonSecundario icono="llave" texto="Cambiar contraseña" alTocar={() => abrir({ tipo: 'clave' })} />
        <BotonSecundario
          icono="salir" texto="Salir"
          alTocar={() => {
            const fuera = () => {
              // Se avisa al servidor, pero acá se sale igual aunque no haya conexión.
              void salir().catch(() => undefined)
              sesion.poner(null)
            }
            // Con una ventana abierta, primero lo que tenga cargado o guardándose.
            if (ventanas.actual) ventanas.actual.antesDe(fuera)
            else fuera()
          }}
        />
      </div>
    </aside>
  )
}
