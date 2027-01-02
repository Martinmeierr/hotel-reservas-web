import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { sesion } from './api/cliente.ts'
import { crearCliente, useCambioDeDia, useSesion } from './api/consultas.ts'
import { Menu } from './componentes/Menu.tsx'
import { Aviso, Datos } from './componentes/Partes.tsx'
import { avisar } from './componentes/avisos.ts'
import { RecordatorioMedialunas } from './componentes/RecordatorioMedialunas.tsx'
import { lugares, ventanas } from './componentes/ventana.ts'
import { NuevoBloqueo, VerBloqueo } from './dialogos/Bloqueos.tsx'
import { CambiarClave } from './dialogos/CambiarClave.tsx'
import { AjusteRecargo } from './dialogos/AjusteRecargo.tsx'
import { ContextoDialogos, type Abierto } from './dialogos/contexto.ts'
import { DetalleReserva } from './dialogos/DetalleReserva.tsx'
import { EditarHabitacion } from './dialogos/EditarHabitacion.tsx'
import { FormReserva } from './dialogos/FormReserva.tsx'
import { HistorialLimpieza } from './dialogos/HistorialLimpieza.tsx'
import { Horarios } from './dialogos/Horarios.tsx'
import { Importar } from './dialogos/Importar.tsx'
import { Medialunas } from './dialogos/Medialunas.tsx'
import { PedidoPanaderia } from './dialogos/PedidoPanaderia.tsx'
import { Mucamas } from './dialogos/Mucamas.tsx'
import { NuevoReclamo } from './dialogos/NuevoReclamo.tsx'
import { Tipos } from './dialogos/Tipos.tsx'
import { VerComprobante } from './dialogos/VerComprobante.tsx'
import { useMenuMini } from './lib/preferencias.ts'
import { useRuta, type Pantalla } from './lib/rutas.ts'
import { Cobros } from './pantallas/Cobros.tsx'
import { Habitaciones } from './pantallas/Habitaciones.tsx'
import { Ingreso } from './pantallas/Ingreso.tsx'
import { Limpieza } from './pantallas/Limpieza.tsx'
import { Planilla } from './pantallas/Planilla.tsx'
import { Reclamos } from './pantallas/Reclamos.tsx'
import { Reservas } from './pantallas/Reservas.tsx'
import { ColumnaTablero, Tablero } from './pantallas/Tablero.tsx'

function Dialogos({ d, hoy, fecha, madrugada, volverA, seguir }: { d: Abierto; hoy: string; fecha: string; madrugada: boolean; volverA: Abierto | undefined; seguir: (siguiente: Abierto | null) => void }) {
  const cerrar = () => seguir(null)
  // Cerrada desde la barra, se va: no vuelve al detalle tapando lo que se estaba mirando.
  const volver = (a: Abierto) => seguir(ventanas.actual?.minimizada() ? null : a)
  const guardado = (a: Abierto) => {
    ventanas.seguirMinimizada = ventanas.actual?.minimizada() ?? false
    seguir(a)
  }
  const verOtra = (id: number) => seguir({ tipo: 'detalle', id })
  switch (d.tipo) {
    case 'alta': return <FormReserva madrugada={madrugada} hoy={hoy} fecha={fecha} habitacion={d.habitacion} entrada={d.entrada} alCerrar={cerrar} alGuardar={cerrar} alVer={verOtra} />
    case 'edicion': return <FormReserva hoy={hoy} fecha={fecha} reserva={d.reserva} alCerrar={() => volver({ tipo: 'detalle', id: d.reserva.id })} alGuardar={(r) => guardado({ tipo: 'detalle', id: r.id })} alVer={verOtra} />
    case 'detalle': return (
      <DetalleReserva
        key={d.id} id={d.id} hoy={hoy} fecha={fecha} alCerrar={() => (volverA ? volver(volverA) : cerrar())} alEditar={(reserva) => seguir({ tipo: 'edicion', reserva })}
        alVer={verOtra} alCambiarHorarios={() => seguir({ tipo: 'horarios', id: d.id })} alVerComprobante={() => seguir({ tipo: 'comprobante', id: d.id, volver: true })}
      />
    )
    case 'horarios': return <Horarios id={d.id} alCerrar={() => volver({ tipo: 'detalle', id: d.id })} alGuardar={() => guardado({ tipo: 'detalle', id: d.id })} alVer={verOtra} />
    case 'comprobante': return <VerComprobante id={d.id} fecha={fecha} alCerrar={() => (d.volver ? volver({ tipo: 'detalle', id: d.id }) : cerrar())} />
    case 'verBloqueo': return <VerBloqueo b={d.barra} alCerrar={cerrar} />
    case 'bloqueo': return <NuevoBloqueo desde={fecha} alCerrar={cerrar} />
    case 'sacar': return <NuevoBloqueo desde={fecha} sacar={d.habitacion} alCerrar={cerrar} />
    case 'ajuste': return <AjusteRecargo alCerrar={cerrar} />
    case 'habitacion': return <EditarHabitacion h={d.habitacion} alCerrar={cerrar} />
    case 'tipos': return <Tipos alCerrar={cerrar} />
    case 'importar': return <Importar alCerrar={cerrar} />
    case 'clave': return <CambiarClave alCerrar={cerrar} />
    case 'medialunas': return <Medialunas fecha={fecha} alCerrar={cerrar} />
    case 'pedido': return <PedidoPanaderia otro={d.otro ?? false} fecha={fecha} alCerrar={() => (volverA ? volver(volverA) : cerrar())} />
    case 'mucamas': return <Mucamas alCerrar={cerrar} />
    case 'historialLimpieza': return <HistorialLimpieza hoy={hoy} alCerrar={cerrar} />
    case 'nuevoReclamo': return <NuevoReclamo habitacion={d.habitacion} alCerrar={cerrar} />
  }
}

function Vista({ pantalla, params, hoy, fecha }: { pantalla: Pantalla; params: URLSearchParams; hoy: string; fecha: string }) {
  switch (pantalla) {
    case 'tablero': return <Tablero fecha={fecha} />
    case 'planilla': return <Planilla params={params} hoy={hoy} />
    case 'reservas': return <Reservas hoy={hoy} />
    case 'limpieza': return <Limpieza fecha={fecha} />
    case 'reclamos': return <Reclamos params={params} fecha={fecha} />
    case 'cobros': return <Cobros />
    case 'habitaciones': return <Habitaciones />
  }
}

function Sistema() {
  const { pantalla, params } = useRuta()
  const consulta = useSesion()
  useCambioDeDia(consulta.data)
  const { hoy, fecha, madrugada = false } = consulta.data ?? {}
  /** `vez`: cada pedido de la pantalla es un diálogo nuevo; los pasos propios de uno, no. */
  const [{ dialogo, vez, volverA }, setAbierto] = useState<{ dialogo: Abierto | null; vez: number; volverA?: Abierto | undefined }>({ dialogo: null, vez: 0 })
  const abierto = useRef(dialogo)
  useEffect(() => {
    abierto.current = dialogo
  }, [dialogo])
  const contexto = useMemo(() => ({
    abrir: (d: Abierto, volverA?: Abierto) => {
      // Hay una sola ventana: la que tiene algo cargado no se reemplaza.
      const v = ventanas.actual
      if (v?.tipo === 'alta' && d.tipo === 'alta') {
        if (d.habitacion && d.entrada) v.completar(d.habitacion, d.entrada)
        else v.traer()
      } else if (v?.retiene()) {
        v.traer()
        if (JSON.stringify(abierto.current) !== JSON.stringify(d)) avisar('Primero guardá o cerrá la ventana que está abierta.')
      } else setAbierto((a) => ({ dialogo: d, vez: a.vez + 1, volverA }))
    },
  }), [])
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
      {fecha && <RecordatorioMedialunas fecha={fecha} />}
      {/* Cada diálogo sólo puede cerrarse a sí mismo: una respuesta tardía no toca el que se haya abierto después. */}
      {dialogo && hoy && fecha && <Dialogos key={vez} d={dialogo} hoy={hoy} fecha={fecha} madrugada={madrugada} volverA={volverA} seguir={(n) => setAbierto((a) => (a.dialogo === dialogo ? { ...a, dialogo: n } : a))} />}
    </ContextoDialogos>
  )
}

/** Cada sesión tiene su propia caché: al salir o vencer no queda nada de la anterior. */
function ConSesion() {
  const [cliente] = useState(crearCliente)
  useEffect(() => () => {
    cliente.clear()
    lugares.clear()
  }, [cliente])
  return <QueryClientProvider client={cliente}><Sistema /></QueryClientProvider>
}

export function App() {
  const token = useSyncExternalStore(sesion.suscribir, sesion.token)
  useEffect(() => {
    if (!token) document.title = 'Hotel · Reservas'
  }, [token])
  return <>{token ? <ConSesion key={token} /> : <Ingreso />}<Aviso /></>
}
