/** Lo que no se puede perder ni duplicar con la ventana abierta. */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ventanas } from '../src/componentes/ventana.ts'
import { HOY, elegir, hab, montar } from './ayuda.tsx'

type T = ReturnType<typeof montar>
/** La ventana; la pregunta de descartar es otro diálogo. */
const ventana = () => within(screen.getAllByRole('dialog')[0]!)
const pregunta = () => screen.queryByRole('dialog', { name: '¿Descartar lo cargado?' })
const boton = (name: string) => ventana().getByRole('button', { name })
const seguir = (t: T) => t.usuario.click(within(pregunta()!).getByRole('button', { name: 'Seguir cargando' }))
const descartar = (t: T) => t.usuario.click(within(pregunta()!).getByRole('button', { name: 'Descartar' }))
const salir = (t: T) => t.usuario.click(screen.getByRole('button', { name: 'Salir' }))
const sigueAdentro = () => expect(screen.queryByLabelText('Contraseña')).toBeNull()

/** El próximo pedido a esa ruta espera a que se lo suelte, y puede responder con un error. */
function colgar(t: T, ruta: RegExp, respuesta?: { estado: number; cuerpo: unknown }) {
  let soltar = () => undefined as void
  const espera = new Promise<void>((r) => (soltar = r))
  t.control.interceptar = async (m, r) => {
    if (m !== 'POST' || !ruta.test(r)) return undefined as never
    t.control.interceptar = undefined
    await espera
    return respuesta as never
  }
  return () => act(async () => { soltar(); await espera })
}
function fallar(t: T, metodo: string, ruta: RegExp, estado = 500) {
  t.control.interceptar = (m, r) => {
    if (m !== metodo || !ruta.test(r)) return undefined
    t.control.interceptar = undefined
    return { estado, cuerpo: { error: 'x', mensaje: 'Falló.' } }
  }
}

async function abrirAlta(t: T) {
  t.abrir()
  await screen.findByRole('tab', { name: /^Faltan entrar/ })
  await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
  await screen.findByText(/habitaciones libres/)
}
async function cargarAlta(t: T) {
  await abrirAlta(t)
  await elegir(t.usuario, ventana().getByLabelText('Habitación'), hab('4'))
  await t.usuario.type(ventana().getByLabelText('Nombre'), 'Ana Prueba')
  await t.usuario.type(ventana().getByLabelText('Precio total de la estadía ($)'), '50000')
}
async function abrirDetalle(t: T) {
  t.abrir()
  await t.usuario.click((await screen.findAllByRole('button', { name: /Ana Prueba/ }))[0]!)
  await screen.findByRole('dialog')
  await ventana().findByText('Huésped')
}
const escribirPago = async (t: T, v: string) => {
  const campo = ventana().getByLabelText('Registrar pago ($)')
  await t.usuario.clear(campo)
  await t.usuario.type(campo, v)
}

describe('«Salir» con una ventana abierta', () => {
  it('con algo cargado pregunta antes, y descartando sale', async () => {
    const t = montar()
    await cargarAlta(t)
    await t.usuario.click(boton('Minimizar'))
    await salir(t)
    expect(pregunta()).toBeInTheDocument()
    await seguir(t)
    sigueAdentro()
    expect(screen.getByRole('button', { name: /^Restaurar/ })).toBeInTheDocument()
    await salir(t)
    await descartar(t)
    expect(await screen.findByLabelText('Contraseña')).toBeInTheDocument()
  })

  it('mientras guarda no sale y avisa', async () => {
    const t = montar()
    await cargarAlta(t)
    const soltar = colgar(t, /\/api\/reservas$/)
    await t.usuario.click(boton('Guardar reserva'))
    await salir(t)
    expect(screen.getByText('Esperá a que termine de guardar.')).toBeInTheDocument()
    expect(pregunta()).toBeNull()
    sigueAdentro()
    await soltar()
  })
})

describe('un guardado sin respuesta', () => {
  it('el aviso queda, con la validación y en la barra, hasta que otro guardado tenga respuesta', async () => {
    const t = montar()
    await cargarAlta(t)
    fallar(t, 'POST', /\/api\/reservas$/)
    await t.usuario.click(boton('Guardar reserva'))
    expect(await ventana().findByText('No sabemos si se guardó.')).toBeInTheDocument()
    await elegir(t.usuario, ventana().getByLabelText('Habitación'), hab('5'))
    expect(ventana().getByText('No sabemos si se guardó.')).toBeInTheDocument()
    expect(await ventana().findByText('Habitación 5 libre.')).toBeInTheDocument()
    await t.usuario.click(boton('Minimizar'))
    expect(screen.getByRole('button', { name: /^Restaurar/ })).toHaveTextContent('No sabemos si se guardó.')
    await t.usuario.click(screen.getByRole('button', { name: /^Restaurar/ }))
    fallar(t, 'POST', /\/api\/reservas$/, 422)
    await t.usuario.click(boton('Guardar reserva'))
    expect(await ventana().findByText('No se guardó.')).toBeInTheDocument()
    expect(ventana().queryByText('No sabemos si se guardó.')).toBeNull()
  })

  it('en el alta, la pregunta de descartar no afirma que no se guardó', async () => {
    const t = montar()
    await cargarAlta(t)
    fallar(t, 'POST', /\/api\/reservas$/)
    await t.usuario.click(boton('Guardar reserva'))
    await ventana().findByText('No sabemos si se guardó.')
    await t.usuario.click(boton('Cancelar'))
    expect(pregunta()).toHaveTextContent('No se sabe si lo de «Nueva reserva» llegó a guardarse: antes de repetirlo, revisá Reservas.')
    expect(pregunta()).not.toHaveTextContent('no se guardó')
  })

  it('en la edición, tampoco', async () => {
    const t = montar()
    t.reservar({})
    await abrirDetalle(t)
    await t.usuario.click(boton('Editar'))
    await t.usuario.type(await ventana().findByLabelText('Notas'), 'Llega tarde')
    fallar(t, 'PATCH', /\/api\/reservas\/\d+$/)
    await t.usuario.click(boton('Guardar reserva'))
    await ventana().findByText('No sabemos si se guardó.')
    await t.usuario.click(boton('Cerrar'))
    expect(pregunta()).toHaveTextContent('No se sabe si lo de «Editar reserva» llegó a guardarse')
  })
})

describe('el detalle con un cambio en camino', () => {
  const noEntro = { estado: 409, cuerpo: { error: 'x', mensaje: 'La habitación no está lista.' } }
  async function enCamino(t: T) {
    expect(boton('Cerrar')).toBeDisabled()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
    expect(screen.getByRole('dialog')).not.toHaveAccessibleName('Nueva reserva')
    await t.usuario.click(boton('Editar'))
    expect(screen.getByRole('dialog')).not.toHaveAccessibleName('Editar reserva')
  }

  it('check-in: no se cierra ni se reemplaza, y el error se ve', async () => {
    const t = montar()
    t.reservar({})
    await abrirDetalle(t)
    const soltar = colgar(t, /\/checkin$/, noEntro)
    await t.usuario.click(boton('Hacer check-in'))
    await enCamino(t)
    await soltar()
    expect(await ventana().findByText('La habitación no está lista.')).toBeVisible()
    expect(boton('Cerrar')).toBeEnabled()
  })

  it('pago: tampoco; y si queda en duda, ahí sí se cierra', async () => {
    const t = montar()
    t.reservar({})
    await abrirDetalle(t)
    const soltar = colgar(t, /\/pagos$/, { estado: 500, cuerpo: { error: 'x', mensaje: 'Falló.' } })
    await t.usuario.click(boton('Registrar pago'))
    await enCamino(t)
    await soltar()
    await ventana().findByText(/No sabemos si el pago/)
    await t.usuario.click(boton('Cerrar'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('anular un pago: tampoco', async () => {
    const t = montar()
    const { id } = t.reservar({})
    t.llamar('POST', `/api/reservas/${id}/pagos`, { importe: 1000, medio: 'efectivo' })
    await abrirDetalle(t)
    const soltar = colgar(t, /\/anular$/)
    await t.usuario.click(boton('Anular'))
    await t.confirmar(/Tocá de nuevo/)
    expect(boton('Cerrar')).toBeDisabled()
    await soltar()
    await waitFor(() => expect(boton('Cerrar')).toBeEnabled())
  })

  it('cambio de habitación: tampoco', async () => {
    const t = montar()
    t.reservar({})
    await abrirDetalle(t)
    await t.usuario.click(boton('Cambiar de habitación'))
    await elegir(t.usuario, ventana().getByLabelText('Pasa a la habitación'), hab('5'))
    const soltar = colgar(t, /\/cambio$/, noEntro)
    await t.usuario.click(boton('Cambiar habitación'))
    expect(boton('Cerrar')).toBeDisabled()
    await t.usuario.click(boton('Volver'))
    expect(ventana().getByLabelText('Pasa a la habitación')).toBeInTheDocument()
    await soltar()
    expect(await ventana().findByText('No se pudo cambiar.')).toBeVisible()
  })
})

describe('los pasos del detalle con algo a medio cargar', () => {
  it.each([
    ['Editar', 'Editar reserva'],
    ['Ver comprobante', /^Comprobante/],
    ['Cambiar de habitación', 'Habitación 4'],
    ['Ver la 5', 'Habitación 5'],
  ])('«%s» pregunta antes de descartar el pago', async (paso, destino) => {
    const t = montar()
    t.llamar('POST', '/api/reservas', { habitaciones: ['4', '5'], nombre: 'Ana Prueba', entrada: HOY, salida: '2027-01-12', monto: 50_000 })
    await abrirDetalle(t)
    await escribirPago(t, '1000')
    await t.usuario.click(boton(paso))
    await seguir(t)
    expect(ventana().getByLabelText('Registrar pago ($)')).toHaveValue('1.000')
    await t.usuario.click(boton(paso))
    await descartar(t)
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveAccessibleName(destino))
  })

  it('«Volver» del cambio de habitación pregunta antes de descartar lo elegido', async () => {
    const t = montar()
    t.reservar({})
    await abrirDetalle(t)
    await t.usuario.click(boton('Cambiar de habitación'))
    await elegir(t.usuario, ventana().getByLabelText('Pasa a la habitación'), hab('5'))
    await t.usuario.click(boton('Volver'))
    await seguir(t)
    expect(ventana().getByLabelText('Pasa a la habitación')).toHaveTextContent(/^5 · /)
    await t.usuario.click(boton('Volver'))
    await descartar(t)
    expect(await ventana().findByText('Huésped')).toBeInTheDocument()
  })

  it('un refresco no borra el pago que se está escribiendo; el que nadie tocó sigue al saldo', async () => {
    const t = montar()
    const { id } = t.reservar({})
    await abrirDetalle(t)
    const otroPago = () => t.llamar('POST', `/api/reservas/${id}/pagos`, { importe: 10_000, medio: 'efectivo', operacion: crypto.randomUUID() })
    otroPago()
    // El check-in vuelve a pedir todo, y el saldo llega distinto.
    await t.usuario.click(boton('Hacer check-in'))
    await waitFor(() => expect(ventana().getByLabelText('Registrar pago ($)')).toHaveValue('40.000'))
    await escribirPago(t, '1000')
    otroPago()
    await t.usuario.click(boton('Hacer check-out'))
    await t.confirmar(/Confirmar:/)
    await waitFor(() => expect(ventana().getAllByText(/\$\s30\.000/)[0]).toBeInTheDocument())
    expect(ventana().getByLabelText('Registrar pago ($)')).toHaveValue('1.000')
  })
})

describe('el cambio de día con un formulario abierto', () => {
  afterEach(() => vi.useRealTimers())
  function preparar(momento: string) {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const t = montar()
    t.reloj.momento = momento
    return t
  }
  const pasar = async (t: T, momento: string) => {
    t.reloj.momento = momento
    await act(() => vi.advanceTimersByTimeAsync(61_000))
  }

  it.each(['a mano', 'con un casillero'])('la fecha elegida %s no se corre, aunque sea la propuesta', async (como) => {
    const t = preparar('2027-01-10T05:59:00')
    await abrirAlta(t)
    const entrada = () => ventana().getByLabelText('Entrada')
    if (como === 'a mano') {
      fireEvent.change(entrada(), { target: { value: '2027-01-12' } })
      fireEvent.change(entrada(), { target: { value: '2027-01-09' } })
      fireEvent.change(ventana().getByLabelText('Salida'), { target: { value: '2027-01-10' } })
    } else act(() => ventanas.actual!.completar('4', '2027-01-09'))
    expect(ventana().getByText('Es la noche que está terminando.')).toBeVisible()
    await pasar(t, '2027-01-10T06:00:00')
    await waitFor(() => expect(ventana().queryByText('Es la noche que está terminando.')).toBeNull())
    expect(entrada()).toHaveValue('09/01/2027')
  })

  it('con un guardado en duda las fechas no se corren: repetirlo choca, no carga otra', async () => {
    const t = preparar('2027-01-10T05:59:00')
    await cargarAlta(t)
    fallar(t, 'POST', /\/api\/reservas$/)
    await t.usuario.click(boton('Guardar reserva'))
    expect(await ventana().findByText('No sabemos si se guardó.')).toBeInTheDocument()
    await pasar(t, '2027-01-10T06:00:00')
    await waitFor(() => expect(ventana().queryByText('Es la noche que está terminando.')).toBeNull())
    expect(ventana().getByLabelText('Entrada')).toHaveValue('09/01/2027')
    expect(ventana().getByLabelText('Salida')).toHaveValue('10/01/2027')
  })

  it('un bloqueo sin tocar no pasa a tener cambios a medianoche', async () => {
    const t = preparar('2027-01-09T23:59:00')
    t.abrir()
    await t.usuario.click(await screen.findByRole('link', { name: 'Habitaciones' }))
    await t.usuario.click(await screen.findByRole('button', { name: 'Bloquear por fechas' }))
    await pasar(t, '2027-01-10T00:00:30')
    await t.usuario.click(boton('Cerrar'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('un cambio de habitación sin tocar, tampoco cuando cambia el día', async () => {
    const t = preparar('2027-01-09T23:59:00')
    const { id } = t.reservar({ entrada: '2027-01-08' })
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    t.abrir()
    await t.usuario.click(await screen.findByRole('link', { name: 'Reservas' }))
    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de/ }))
    await t.usuario.click(await screen.findByRole('button', { name: 'Cambiar de habitación' }))
    const desde = () => ventana().getByLabelText('Desde qué día').parentElement!.querySelector('input[type=date]')!
    const antes = desde().getAttribute('min')
    await pasar(t, '2027-01-10T00:00:00')
    await waitFor(() => expect(desde().getAttribute('min')).not.toBe(antes))
    await t.usuario.click(boton('Cerrar'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('imprimir', () => {
  it('si la impresión falla, el comprobante no queda esperando para salir con otra cosa', async () => {
    vi.stubGlobal('print', () => { throw new Error('La impresora no responde.') })
    const t = montar()
    t.reservar({})
    await abrirDetalle(t)
    await t.usuario.click(boton('Ver comprobante'))
    await waitFor(() => expect(boton('Imprimir')).toBeEnabled())
    await t.usuario.click(boton('Imprimir'))
    const otra = ventana().queryByRole('button', { name: 'Entendido, imprimir' })
    if (otra) await t.usuario.click(otra)
    await ventana().findByText('La impresora no responde.')
    await t.usuario.click(boton('Minimizar'))
    expect(document.querySelectorAll('.cmp-print')).toHaveLength(0)
  })
})
