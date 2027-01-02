import { numerica } from '../src/lib/fechas.ts'
import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { sesion } from '../src/api/cliente.ts'
import { elegirPestana } from '../src/lib/preferencias.ts'
import { altaCerrada, HOY, montar, conLaLista, elegir, hab } from './ayuda.tsx'

const dialogo = () => within(screen.getByRole('dialog'))

describe('ingreso', () => {
  it('entra con la contraseña y muestra el tablero', async () => {
    const t = montar({ ingresado: false })
    t.abrir()
    await t.usuario.type(screen.getByLabelText('Contraseña'), 'mala{Enter}')
    expect(await screen.findByText('Contraseña incorrecta')).toBeVisible()
    expect(screen.getByLabelText('Contraseña')).toHaveValue('')
    await t.usuario.type(screen.getByLabelText('Contraseña'), '12345{Enter}')
    expect(await screen.findByRole('heading', { name: 'Tablero' })).toBeVisible()
    expect(localStorage.getItem('hotel-token')).toBe(sesion.token())
  })

  it('en 429 cuenta el tiempo y después deja probar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const t = montar({ ingresado: false })
      t.control.interceptar = (m, r) => (m === 'POST' && r === '/api/sesion' ? { estado: 429, cuerpo: { error: 'en_espera', mensaje: 'x', espera_segundos: 61 } } : undefined)
      t.abrir()
      await t.usuario.type(screen.getByLabelText('Contraseña'), 'x{Enter}')
      expect(await screen.findByRole('timer')).toHaveTextContent('1:01')
      expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled()
      await act(() => vi.advanceTimersByTimeAsync(31_000))
      expect(screen.getByRole('timer').textContent).toMatch(/0:(29|30)/)
      await act(() => vi.advanceTimersByTimeAsync(31_000))
      expect(screen.queryByRole('timer')).toBeNull()
      expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('un 401 en cualquier pedido vuelve al ingreso y no deja datos a la vista ni en caché', async () => {
    const t = montar()
    t.reservar({ nombre: 'Huésped Secreto' })
    t.abrir()
    expect(await screen.findByText('Huésped Secreto')).toBeVisible()
    t.control.interceptar = () => ({ estado: 401, cuerpo: { error: 'sin_sesion', mensaje: 'Vencida' } })
    await t.usuario.click(screen.getByRole('link', { name: 'Cobros' }))
    expect(await screen.findByLabelText('Contraseña')).toBeVisible()
    expect(screen.queryByText('Huésped Secreto')).toBeNull()
    expect(localStorage.getItem('hotel-token')).toBeNull()

    // Con otra sesión no aparece lo de la anterior mientras carga.
    t.control.interceptar = () => new Promise(() => undefined)
    act(() => sesion.poner('otro-token'))
    expect(screen.queryByText('Huésped Secreto')).toBeNull()
  })

  it('salir cierra la sesión aunque el servidor no responda', async () => {
    const t = montar()
    t.abrir()
    await screen.findByRole('tab', { name: /^Faltan entrar/ })
    t.control.interceptar = () => Promise.reject(new TypeError('sin red'))
    await t.usuario.click(screen.getByRole('button', { name: 'Salir' }))
    expect(screen.getByLabelText('Contraseña')).toBeVisible()
    expect(t.pedidos.at(-1)).toMatchObject({ metodo: 'DELETE', ruta: '/api/sesion' })
  })

  it('una contraseña actual equivocada no saca del sistema', async () => {
    const t = montar()
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: 'Cambiar contraseña' }))
    const d = await screen.findByRole('dialog')
    const [actual, nueva, otra] = ['Contraseña actual', 'Contraseña nueva', 'Repetí la nueva'].map((n) => within(d).getByLabelText(n)) as [HTMLElement, HTMLElement, HTMLElement]
    const guardar = within(d).getByRole('button', { name: 'Cambiar contraseña' })
    await t.usuario.type(actual, 'mala')
    await t.usuario.type(nueva, 'cuatro palabras')
    await t.usuario.type(otra, 'cuatro palabra')
    await t.usuario.click(guardar)
    expect(within(d).getByRole('alert')).toHaveTextContent('no coinciden')
    await t.usuario.type(otra, 's')
    await t.usuario.click(guardar)
    await waitFor(() => expect(within(d).getByRole('alert')).toHaveTextContent('La contraseña actual no es correcta'))
    await t.usuario.clear(actual)
    await t.usuario.type(actual, '12345')
    await t.usuario.click(guardar)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('heading', { name: 'Tablero' })).toBeVisible()
  })
})

describe('alta de reserva', () => {
  async function abrirAlta(t: ReturnType<typeof montar>) {
    t.abrir()
    await screen.findByRole('tab', { name: /^Faltan entrar/ })
    await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
    await screen.findByText(/habitaciones libres/)
  }

  it('usa el hoy de la API y no propone ningún precio, haya o no tarifa', async () => {
    const t = montar()
    t.llamar('POST', '/api/tipos', { nombre: 'Doble' })
    t.llamar('PATCH', '/api/habitaciones/7', { tarifa_base: 48000, tipo: 'Doble' })
    await abrirAlta(t)
    const d = dialogo()
    expect(d.getByLabelText('Entrada')).toHaveValue(numerica(HOY))
    await elegir(t.usuario, d.getByLabelText('Habitación'), hab('7'))
    expect(d.getByLabelText('Precio total de la estadía ($)')).toHaveValue('')
    expect(d.getByRole('button', { name: 'Guardar reserva' })).toBeDisabled()
  })

  it('las ocupadas no se pueden elegir y dicen por quién', async () => {
    const t = montar()
    t.reservar({ nombre: 'Beto Ocupa' })
    await abrirAlta(t)
    await conLaLista(t.usuario, dialogo().getByLabelText('Habitación'), (o) => {
      expect(o[3]).toHaveAccessibleName('4 · Sin definir Ocupada: Beto Ocupa')
      expect(o[3]).toHaveAttribute('aria-disabled', 'true')
    })
  })

  it('guarda una sola vez aunque se toque dos veces', async () => {
    const t = montar()
    await abrirAlta(t)
    const d = dialogo()
    await elegir(t.usuario, d.getByLabelText('Habitación'), hab('4'))
    await t.usuario.type(d.getByLabelText('Nombre'), 'Ana Prueba')
    await t.usuario.type(d.getByLabelText('Precio total de la estadía ($)'), '90000')
    await t.usuario.type(d.getByLabelText('Seña recibida ($)'), '30000')
    await elegir(t.usuario, d.getByLabelText('Medio de la seña'), 'Transferencia')
    expect(await d.findByText(/Saldo a cobrar: \$\s60\.000/)).toBeVisible()
    let soltar = () => undefined as void
    const espera = new Promise<void>((r) => (soltar = r))
    t.control.interceptar = async (m, r) => {
      if (m === 'POST' && r === '/api/reservas') await espera
      return undefined as never
    }
    const form = d.getByLabelText('Nombre').closest('form')
    act(() => {
      form?.requestSubmit()
      form?.requestSubmit()
    })
    expect(await d.findByRole('button', { name: 'Guardando…' })).toBeDisabled()
    soltar()
    await altaCerrada()
    const altas = t.pedidos.filter((p) => p.metodo === 'POST' && p.ruta === '/api/reservas')
    expect(altas).toHaveLength(1)
    expect(altas[0]?.cuerpo).toEqual({ habitacion: '4', nombre: 'Ana Prueba', entrada: HOY, salida: '2027-01-11', monto: 90000, sena: 30000, medio_sena: 'transferencia', hora_entrada: '14:00', hora_salida: '10:00', avisar_choque: true })
    expect(await screen.findByText('Ana Prueba')).toBeVisible()
  })

  it('un choque del servidor se explica sin perder lo cargado', async () => {
    const t = montar()
    await abrirAlta(t)
    const d = dialogo()
    await elegir(t.usuario, d.getByLabelText('Habitación'), hab('4'))
    await t.usuario.type(d.getByLabelText('Nombre'), 'Llega Tarde')
    await t.usuario.type(d.getByLabelText('Precio total de la estadía ($)'), '1000')
    await t.usuario.type(d.getByLabelText('Notas'), 'cama extra')
    // Otra persona reserva la misma habitación mientras tanto.
    t.reservar({ nombre: 'Se Adelantó' })
    await t.usuario.click(d.getByRole('button', { name: 'Guardar reserva' }))
    expect(await d.findByText(/La 4 ya está tomada del dom 10\/1 al mar 12\/1 \(Se Adelantó\)/)).toBeVisible()
    expect(d.getByLabelText('Nombre')).toHaveValue('Llega Tarde')
    expect(d.getByLabelText('Notas')).toHaveValue('Cama extra')
    expect(d.getByRole('button', { name: 'Guardar reserva' })).toBeDisabled()
    await elegir(t.usuario, d.getByLabelText('Habitación'), hab('5'))
    await t.usuario.click(d.getByRole('button', { name: 'Guardar reserva' }))
    await altaCerrada()
  })

  it('pide el nombre y pone el foco ahí', async () => {
    const t = montar()
    await abrirAlta(t)
    await elegir(t.usuario, dialogo().getByLabelText('Habitación'), hab('4'))
    await t.usuario.type(dialogo().getByLabelText('Precio total de la estadía ($)'), '1000')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Guardar reserva' }))
    expect(dialogo().getByText('Falta el nombre.')).toBeVisible()
    expect(dialogo().getByLabelText('Nombre')).toHaveFocus()
  })
})

describe('detalle', () => {
  async function abrirDetalle(t: ReturnType<typeof montar>, nombre = 'Ana Prueba') {
    t.abrir()
    await t.usuario.click((await screen.findAllByRole('button', { name: new RegExp(nombre) }))[0]!)
    await screen.findByRole('dialog')
    await dialogo().findByText('Huésped')
  }

  it('editar manda sólo lo que cambió', async () => {
    const t = montar()
    const { id } = t.reservar({ telefono: '11 5555-0000' })
    await abrirDetalle(t)
    await t.usuario.click(dialogo().getByRole('button', { name: 'Editar' }))
    await t.usuario.clear(await dialogo().findByLabelText('Teléfono'))
    await t.usuario.click(dialogo().getByRole('button', { name: 'Guardar reserva' }))
    expect((await dialogo().findByText('Teléfono', { selector: 'dt' })).nextElementSibling).toHaveTextContent('Sin cargar')
    expect(t.pedidos.find((p) => p.metodo === 'PATCH')).toEqual({ metodo: 'PATCH', ruta: `/api/reservas/${id}`, cuerpo: { telefono: '', avisar_choque: true } })
  })

  it('el check-out con saldo avisa y pide un segundo toque', async () => {
    const t = montar()
    const { id } = t.reservar({ salida: '2027-01-11' })
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    t.reloj.hoy = '2027-01-11'
    elegirPestana('salir')
    await abrirDetalle(t)
    expect(dialogo().getByText('Tiene saldo pendiente.')).toBeVisible()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Hacer check-out' }))
    expect(t.pedidos.some((p) => p.ruta.endsWith('/checkout'))).toBe(false)
    await t.confirmar(/Confirmar: quedan \$\s50\.000 sin cobrar/)
    expect(await dialogo().findByText('Finalizada')).toBeVisible()
  })

  it('deshacer un check-in pide un segundo toque y la reserva vuelve a quedar reservada', async () => {
    const t = montar()
    const { id } = t.reservar({})
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    await abrirDetalle(t)
    expect(dialogo().queryByRole('button', { name: 'Hacer check-in' })).toBeNull()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Deshacer check-in' }))
    expect(t.pedidos.some((p) => p.ruta.endsWith('/deshacer-checkin'))).toBe(false)
    await t.confirmar(/¿Deshacer\?/)
    expect(await dialogo().findByRole('button', { name: 'Hacer check-in' })).toBeEnabled()
    expect(dialogo().queryByRole('button', { name: 'Deshacer check-in' })).toBeNull()
    expect(t.pedidos.filter((p) => p.ruta.endsWith('/deshacer-checkin'))).toHaveLength(1)
  })

  it('no deja pagar más que el saldo ni importes raros', async () => {
    const t = montar()
    t.reservar({})
    await abrirDetalle(t)
    const campo = dialogo().getByLabelText('Registrar pago ($)')
    const boton = dialogo().getByRole('button', { name: 'Registrar pago' })
    expect(campo).toHaveValue('50.000')
    for (const [v, m] of [['50.001', /no puede superar/], ['0', /Ingresá un importe/], ['10,5', /Ingresá un importe/]] as const) {
      await t.usuario.clear(campo)
      await t.usuario.type(campo, v)
      expect(boton).toBeDisabled()
      expect(dialogo().getByText(m)).toBeVisible()
    }
  })

  it('un check-in rechazado explica por qué y queda deshabilitado', async () => {
    const t = montar()
    const { id } = t.reservar({ nombre: 'Sale Hoy', entrada: '2027-01-09', salida: HOY })
    t.reloj.hoy = '2027-01-09'
    t.llamar('POST', `/api/reservas/${id}/checkin`)
    t.reloj.hoy = HOY
    t.reservar({})
    await abrirDetalle(t)
    expect(dialogo().getByText('Falta que salga Sale Hoy.')).toBeVisible()
    expect(dialogo().getByRole('button', { name: 'Hacer check-in' })).toBeDisabled()
  })
})

describe('estados de una pantalla', () => {
  it('error con reintento', async () => {
    const t = montar({ ruta: '#/cobros' })
    t.control.interceptar = (_, r) => (r === '/api/cobros' ? { estado: 400, cuerpo: { error: 'x', mensaje: 'Algo falló' } } : undefined)
    t.abrir()
    expect(await screen.findByText(/Algo falló/)).toBeVisible()
    t.control.interceptar = undefined
    await t.usuario.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('No hay saldos pendientes.')).toBeVisible()
  })

  it('la limpieza no pierde lo que se ve si falla un refresco', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const t = montar({ ruta: '#/limpieza' })
      const { id } = t.reservar({})
      t.llamar('POST', `/api/reservas/${id}/checkin`)
      // El repaso es desde el día siguiente al que entró.
      t.reloj.hoy = '2027-01-11'
      t.abrir()
      expect(await screen.findByText(/Sigue Ana Prueba/)).toBeVisible()
      t.control.interceptar = (_, r) => (r === '/api/limpieza' ? { estado: 400, cuerpo: { error: 'x', mensaje: 'Se cayó' } } : undefined)
      await act(() => vi.advanceTimersByTimeAsync(31_000))
      expect(await screen.findByText(/desactualizado/)).toBeVisible()
      expect(screen.getByText(/Sigue Ana Prueba/)).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })
})
