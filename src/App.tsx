import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { sesion } from './api/cliente.ts'
import { crearCliente, useCambioDeDia, useSesion } from './api/consultas.ts'
import { Menu } from './componentes/Menu.tsx'
import { Aviso, Datos } from './componentes/Partes.tsx'
import { NuevoBloqueo, VerBloqueo } from './dialogos/Bloqueos.tsx'
import { CambiarClave } from './dialogos/CambiarClave.tsx'
import { ContextoDialogos, type Abierto } from './dialogos/contexto.ts'
import { DetalleReserva } from './dialogos/DetalleReserva.tsx'
import { EditarHabitacion } from './dialogos/EditarHabitacion.tsx'
import { FormReserva } from './dialogos/FormReserva.tsx'
import { Importar } from './dialogos/Importar.tsx'
import { Tipos } from './dialogos/Tipos.tsx'
import { VerComprobante } from './dialogos/VerComprobante.tsx'
import { useMenuMini } from './lib/preferencias.ts'
import { useRuta, type Pantalla } from './lib/rutas.ts'
import { Cobros } from './pantallas/Cobros.tsx'
import { Habitaciones } from './pantallas/Habitaciones.tsx'
import { Ingreso } from './pantallas/Ingreso.tsx'
import { Limpieza } from './pantallas/Limpieza.tsx'
import { Planilla } from './pantallas/Planilla.tsx'
import { Reservas } from './pantallas/Reservas.tsx'
import { ColumnaTablero, Tablero } from './pantallas/Tablero.tsx'

function Dialogos({ d, hoy, fecha, seguir }: { d: Abierto; hoy: string; fecha: string; seguir: (siguiente: Abierto | null) => void }) {
  const cerrar = () => seguir(null)
  switch (d.tipo) {
    case 'alta': return <FormReserva hoy={hoy} fecha={fecha} habitacion={d.habitacion} entrada={d.entrada} alCerrar={cerrar} alGuardar={(r) => seguir({ tipo: 'comprobante', id: r.id })} />
    case 'edicion': return <FormReserva hoy={hoy} fecha={fecha} reserva={d.reserva} alCerrar={() => seguir({ tipo: 'detalle', id: d.reserva.id })} alGuardar={(r) => seguir({ tipo: 'detalle', id: r.id })} />
    case 'detalle': return (
      <DetalleReserva
        key={d.id} id={d.id} hoy={hoy} fecha={fecha} alCerrar={cerrar} alEditar={(reserva) => seguir({ tipo: 'edicion', reserva })}
        alVer={(id) => seguir({ tipo: 'detalle', id })} alVerComprobante={() => seguir({ tipo: 'comprobante', id: d.id, volver: true })}
      />
    )
    case 'comprobante': return <VerComprobante id={d.id} alCerrar={() => seguir(d.volver ? { tipo: 'detalle', id: d.id } : null)} />
    case 'verBloqueo': return <VerBloqueo b={d.barra} alCerrar={cerrar} />
    case 'bloqueo': return <NuevoBloqueo desde={fecha} alCerrar={cerrar} />
    case 'habitacion': return <EditarHabitacion h={d.habitacion} alCerrar={cerrar} />
    case 'tipos': return <Tipos alCerrar={cerrar} />
    case 'importar': return <Importar alCerrar={cerrar} />
    case 'clave': return <CambiarClave alCerrar={cerrar} />
  }
}

function Vista({ pantalla, params, hoy, fecha }: { pantalla: Pantalla; params: URLSearchParams; hoy: string; fecha: string }) {
  switch (pantalla) {
    case 'tablero': return <Tablero fecha={fecha} />
    case 'planilla': return <Planilla params={params} hoy={hoy} />
    case 'reservas': return <Reservas hoy={hoy} />
    case 'limpieza': return <Limpieza />
    case 'cobros': return <Cobros />
    case 'habitaciones': return <Habitaciones />
  }
}

function Sistema() {
  const { pantalla, params } = useRuta()
  const consulta = useSesion()
  useCambioDeDia(consulta.data)
  const { hoy, fecha } = consulta.data ?? {}
  const [dialogo, setDialogo] = useState<Abierto | null>(null)
  const contexto = useMemo(() => ({ abrir: (d: Abierto) => setDialogo(d) }), [])
  const mini = useMenuMini()
  const principal = useRef<HTMLElement>(null)
  const anterior = useRef(pantalla)

  useEffect(() => {
    document.title = `${pantalla.charAt(0).toUpperCase() + pantalla.slice(1)} · Hotel`
    if (anterior.current === pantalla) return
    // Al cambiar de pantalla, el foco va al contenido nuevo.
    anterior.current = pantalla
    principal.current?.focus({ preventScroll: true })
    scrollTo(0, 0)
  }, [pantalla])

  return (
    <ContextoDialogos value={contexto}>
      <div className={mini ? 'app mini' : 'app'}>
        <Menu pantalla={pantalla} hoy={hoy} />
        <div className="panel">
          <main ref={principal} tabIndex={-1}>
            <Datos de={consulta}>{(s) => <Vista key={pantalla} pantalla={pantalla} params={params} hoy={s.hoy} fecha={s.fecha} />}</Datos>
          </main>
          {pantalla === 'tablero' && <ColumnaTablero />}
        </div>
      </div>
      {/* Cada diálogo sólo puede cerrarse a sí mismo: una respuesta tardía no toca el que se haya abierto después. */}
      {dialogo && hoy && fecha && <Dialogos d={dialogo} hoy={hoy} fecha={fecha} seguir={(n) => setDialogo((actual) => (actual === dialogo ? n : actual))} />}
    </ContextoDialogos>
  )
}

/** Cada sesión tiene su propia caché: al salir o vencer no queda nada de la anterior. */
function ConSesion() {
  const [cliente] = useState(crearCliente)
  useEffect(() => () => cliente.clear(), [cliente])
  return <QueryClientProvider client={cliente}><Sistema /></QueryClientProvider>
}

export function App() {
  const token = useSyncExternalStore(sesion.suscribir, sesion.token)
  useEffect(() => {
    if (!token) document.title = 'Hotel · Reservas'
  }, [token])
  return <>{token ? <ConSesion key={token} /> : <Ingreso />}<Aviso /></>
}
