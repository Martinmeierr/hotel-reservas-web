import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import escribir from 'write-excel-file/universal-single-thread'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { altaCerrada, HOY, montar, conLaLista, elegir, hab } from './ayuda.tsx'

type T = ReturnType<typeof montar>
const dialogo = () => within(screen.getByRole('dialog'))
const cancelar = () => fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
/** Deja un pedido colgado hasta que se lo suelte. */
function colgar(t: T, metodo: string, ruta: string) {
  let soltar = () => undefined as void
  const espera = new Promise<void>((r) => (soltar = r))
  t.control.interceptar = async (m, r) => {
    if (m === metodo && r === ruta) await espera
    return undefined as never
  }
  return () => act(async () => { soltar(); await espera })
}
async function abrirAlta(t: T) {
  t.abrir()
  await screen.findByRole('tab', { name: /^Faltan entrar/ })
  await t.usuario.click(screen.getByRole('button', { name: 'Nueva reserva' }))
  await screen.findByText(/habitaciones libres/)
  await elegir(t.usuario, dialogo().getByLabelText('Habitación'), hab('4'))
  await t.usuario.type(dialogo().getByLabelText('Nombre'), 'Ana Prueba')
}
async function abrirDetalle(t: T) {
  t.abrir()
  await t.usuario.click((await screen.findAllByRole('button', { name: /Ana Prueba/ }))[0]!)
  await screen.findByRole('dialog')
  await dialogo().findByText('Huésped')
}
const guardar = () => dialogo().getByRole('button', { name: 'Guardar reserva' })

describe('monto', () => {
  it('vacío no se puede guardar; 0 escrito sí, con aviso', async () => {
    const t = montar()
    await abrirAlta(t)
    expect(dialogo().getByText(/Falta el precio total/)).toBeVisible()
    expect(guardar()).toBeDisabled()
    await t.usuario.type(dialogo().getByLabelText('Precio total de la estadía ($)'), '0')
    expect(dialogo().getByText(/el precio es \$\s0/i)).toBeVisible()
    await t.usuario.click(guardar())
    await altaCerrada()
    expect(t.pedidos.find((p) => p.metodo === 'POST' && p.ruta === '/api/reservas')?.cuerpo).toMatchObject({ monto: 0 })
  })
  it('tampoco se puede vaciar al editar', async () => {
    const t = montar()
    t.reservar({})
    await abrirDetalle(t)
    await t.usuario.click(dialogo().getByRole('button', { name: 'Editar' }))
    await t.usuario.clear(await dialogo().findByLabelText('Precio total de la estadía ($)'))
    expect(dialogo().getByText(/Falta el precio total/)).toBeVisible()
    expect(guardar()).toBeDisabled()
  })
})

describe('alta con resultado incierto', () => {
  it.each([[0], [500]])('estado %s: no afirma que no se guardó', async (estado) => {
    const t = montar()
    await abrirAlta(t)
    await t.usuario.type(dialogo().getByLabelText('Precio total de la estadía ($)'), '1000')
    t.control.interceptar = (m, r) => {
      if (m !== 'POST' || r !== '/api/reservas') return undefined
      if (estado === 0) throw new TypeError('Failed to fetch')
      return { estado, cuerpo: { error: 'error_interno', mensaje: 'Falló.' } }
    }
    await t.usuario.click(guardar())
    expect(await dialogo().findByText(/pudo haberse guardado/)).toHaveTextContent(/Reservas/)
    expect(dialogo().queryByText('No se guardó.')).toBeNull()
  })
  it('se guardó pero la respuesta se perdió: al reintentar avisa que puede ser ésa misma', async () => {
    const t = montar()
    await abrirAlta(t)
    await t.usuario.type(dialogo().getByLabelText('Precio total de la estadía ($)'), '1000')
    // La disponibilidad queda vieja: así el reintento llega a la API y vuelve con 409.
    const vieja = t.llamar('GET', `/api/disponibilidad?entrada=${HOY}&salida=2027-01-11`)
    let lista: unknown = vieja
    t.control.interceptar = (m, r) => {
      if (r.startsWith('/api/disponibilidad')) return lista ? { estado: 200, cuerpo: lista } : undefined
      if (m !== 'POST' || r !== '/api/reservas') return undefined
      t.control.interceptar = (_, otra) => (otra.startsWith('/api/disponibilidad') && lista ? { estado: 200, cuerpo: lista } : undefined)
      t.llamar('POST', r, t.pedidos.at(-1)?.cuerpo)
      throw new TypeError('Failed to fetch')
    }
    await t.usuario.click(guardar())
    await dialogo().findByText(/pudo haberse guardado/)
    await t.usuario.click(guardar())
    const aviso = await dialogo().findByText(/ya está tomada/)
    expect(aviso).toHaveTextContent(/Puede ser la reserva que acabás de cargar: revisá Reservas antes de elegir otra habitación/)
    expect(dialogo().queryByText('No se guardó.')).toBeNull()
    // Y también si lo dice el control previo, sin llegar a guardar.
    lista = undefined
    await t.usuario.clear(dialogo().getByLabelText('Salida'))
    await t.usuario.type(dialogo().getByLabelText('Salida'), '2027-01-12')
    expect(await dialogo().findByText(/No se puede guardar/)).toBeVisible()
    expect(dialogo().getByText(/ya está tomada/)).toHaveTextContent(/Puede ser la reserva que acabás de cargar/)
  })
  it('un 409 sin intento dudoso previo no lo insinúa', async () => {
    const t = montar()
    await abrirAlta(t)
    await t.usuario.type(dialogo().getByLabelText('Precio total de la estadía ($)'), '1000')
    const h = dialogo().getByLabelText('Habitación').textContent.split(' · ')[0]
    expect(h).toBe('4')
    t.reservar({ habitacion: h, nombre: 'Se Adelantó' })
    await t.usuario.click(guardar())
    expect(await dialogo().findByText(/ya está tomada/)).not.toHaveTextContent(/Puede ser la reserva/)
  })
})

describe('un diálogo no se cierra mientras guarda', () => {
  it('alta', async () => {
    const t = montar()
    await abrirAlta(t)
    await t.usuario.type(dialogo().getByLabelText('Precio total de la estadía ($)'), '1000')
    const soltar = colgar(t, 'POST', '/api/reservas')
    await t.usuario.click(guardar())
    expect(dialogo().getByRole('button', { name: 'Cerrar' })).toBeDisabled()
    expect(dialogo().getByRole('button', { name: 'Cancelar' })).toBeDisabled()
    cancelar()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await soltar()
    await altaCerrada()
  })
  it('edición', async () => {
    const t = montar()
    const { id } = t.reservar({})
    await abrirDetalle(t)
    await t.usuario.click(dialogo().getByRole('button', { name: 'Editar' }))
    await t.usuario.type(await dialogo().findByLabelText('Notas'), 'x')
    const soltar = colgar(t, 'PATCH', `/api/reservas/${id}`)
    await t.usuario.click(guardar())
    cancelar()
    expect(dialogo().getByRole('heading', { name: 'Editar reserva' })).toBeInTheDocument()
    await soltar()
    expect(await dialogo().findByText('Huésped')).toBeVisible()
  })
  it('contraseña', async () => {
    const t = montar()
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: 'Cambiar contraseña' }))
    await t.usuario.type(await dialogo().findByLabelText('Contraseña actual'), '12345')
    await t.usuario.type(dialogo().getByLabelText('Contraseña nueva'), 'cuatro palabras')
    await t.usuario.type(dialogo().getByLabelText('Repetí la nueva'), 'cuatro palabras')
    const soltar = colgar(t, 'PUT', '/api/acceso/clave')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cambiar contraseña' }))
    cancelar()
    expect(dialogo().getByRole('button', { name: 'Cerrar' })).toBeDisabled()
    await soltar()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

it('el doble clic no confirma una acción irreversible', async () => {
  const t = montar()
  const { id } = t.reservar({})
  await abrirDetalle(t)
  const estado = () => t.llamar<{ estado: string }>('GET', `/api/reservas/${id}`).estado
  await t.usuario.dblClick(dialogo().getByRole('button', { name: 'Cancelar reserva' }))
  await act(() => new Promise((r) => setTimeout(r, 50)))
  expect(estado()).toBe('reservada')
  await t.confirmar(/Tocá de nuevo/)
  await waitFor(() => expect(estado()).toBe('cancelada'))
})

it('alojado: no deja tocar lo que la API rechaza', async () => {
  const t = montar()
  const { id } = t.reservar({ origen: 'whatsapp' })
  t.llamar('POST', `/api/reservas/${id}/checkin`)
  await abrirDetalle(t)
  await t.usuario.click(dialogo().getByRole('button', { name: 'Editar' }))
  await dialogo().findByLabelText('Entrada')
  for (const c of ['Entrada', /^Habitación/, 'Por dónde llegó', 'Código externo']) expect(dialogo().getByLabelText(c), String(c)).toBeDisabled()
  for (const c of ['Salida', 'Nombre', 'Apellido', 'Teléfono', 'Documento', 'Precio total de la estadía ($)', 'Notas']) expect(dialogo().getByLabelText(c), c).toBeEnabled()
})

it('cambio de habitación desde el primer día: no dice que sigue en la anterior', async () => {
  const t = montar()
  t.reservar({ entrada: '2027-01-11', salida: '2027-01-14' })
  t.abrir()
  await t.usuario.click(screen.getByRole('link', { name: 'Reservas' }))
  await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))
  await t.usuario.click(await dialogo().findByRole('button', { name: 'Cambiar de habitación' }))
  expect(await dialogo().findByText(/Toda la estadía pasa a la nueva/)).toBeVisible()
  expect(dialogo().queryByText(/sigue en la 4/)).toBeNull()
  fireEvent.change(dialogo().getByLabelText('Desde qué día'), { target: { value: '2027-01-12' } })
  expect(await dialogo().findByText(/Hasta el mar 12\/1 sigue en la 4/)).toBeVisible()
})

describe('sesión', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('un 401 de fondo explica por qué volvió al ingreso; salir, no', async () => {
    const t = montar()
    t.abrir()
    await screen.findByRole('tab', { name: /^Faltan entrar/ })
    t.control.interceptar = () => ({ estado: 401, cuerpo: { error: 'sin_sesion', mensaje: 'x' } })
    await t.usuario.click(screen.getByRole('link', { name: 'Cobros' }))
    expect(await screen.findByText('La sesión venció o se cerró desde otro dispositivo.')).toBeVisible()
    t.control.interceptar = undefined
    await t.usuario.type(screen.getByLabelText('Contraseña'), '12345{Enter}')
    await t.usuario.click(await screen.findByRole('button', { name: 'Salir' }))
    expect(await screen.findByLabelText('Contraseña')).toBeVisible()
    expect(screen.queryByText(/La sesión venció/)).toBeNull()
  })
  it('el quinto fallo (401 con espera) ya muestra la cuenta regresiva', async () => {
    const t = montar({ ingresado: false })
    t.abrir()
    for (let i = 0; i < 5; i++) await t.usuario.type(screen.getByLabelText('Contraseña'), 'mala{Enter}')
    expect(await screen.findByRole('timer')).toHaveTextContent('1:00')
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled()
  })
  it('funciona sin AbortSignal.any (Safari anterior a 17.4)', async () => {
    vi.stubGlobal('AbortSignal', Object.assign(Object.create(AbortSignal) as object, { any: undefined }))
    const t = montar()
    t.abrir()
    expect(await screen.findByRole('tab', { name: /^Faltan entrar/ })).toBeVisible()
  })
})

describe('importar', () => {
  const s = (value: string | number) => ({ value })
  const libro = async (hojas: { nombre: string; filas: (string | number)[][] }[]) => {
    const blob = await escribir(hojas.map((h) => ({ sheet: h.nombre, data: h.filas.map((f) => f.map(s)) }))).toBlob()
    return new File([blob], 'reservas.xlsx')
  }
  const TITULOS = ['Hab', 'Nombre', 'Entrada', 'Salida']
  const fila = (h: number, n: string, ...mas: (string | number)[]) => [h, n, '20/01/2027', '23/01/2027', ...mas]
  async function subir(t: T, f: File) {
    t.abrir()
    await t.usuario.click(await screen.findByRole('link', { name: 'Reservas' }))
    await t.usuario.click(await screen.findByRole('button', { name: 'Importar Excel' }))
    await t.usuario.upload(dialogo().getByLabelText(/Archivo \.xlsx/), f)
  }
  const importadas = (t: T) => t.pedidos.filter((p) => p.ruta === '/api/importar').at(-1)?.cuerpo as { simular: boolean; filas: Record<string, unknown>[] }

  it('varias hojas: se elige una y avisa que las otras no entran', async () => {
    const t = montar()
    await subir(t, await libro([
      { nombre: 'Enero', filas: [[...TITULOS, 'Monto'], fila(4, 'De Enero', 100)] },
      { nombre: 'Vacía', filas: [] },
      { nombre: 'Febrero', filas: [[...TITULOS, 'Monto'], fila(5, 'De Febrero', 200), fila(6, 'Otro Más', 300)] },
    ]))
    const hoja = await dialogo().findByLabelText('Hoja')
    expect(await conLaLista(t.usuario, hoja, (o) => o.map((x) => x.textContent))).toEqual(['Enero', 'Febrero'])
    expect(dialogo().getByText(/Febrero no entra/)).toBeVisible()
    expect(await dialogo().findByText('Van a entrar 1 reserva.')).toBeVisible()
    await elegir(t.usuario, hoja, 'Febrero')
    expect(await dialogo().findByText('Van a entrar 2 reservas.')).toBeVisible()
    expect(dialogo().getByText(/Enero no entra/)).toBeVisible()
  })

  it('sólo precio por noche: hay que decidir, y multiplica por las noches', async () => {
    const t = montar()
    await subir(t, await libro([{ nombre: 'Hoja1', filas: [[...TITULOS, 'Total noches', 'Precio por noche'], fila(4, 'Ana Prueba', 3, 50000)] }]))
    expect(await dialogo().findByText(/«Precio por noche»/)).toBeVisible()
    expect(dialogo().getByLabelText('Monto')).toHaveTextContent('No está')
    expect(dialogo().getByRole('button', { name: 'Importar' })).toBeDisabled()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Multiplicar por las noches' }))
    expect(await dialogo().findByRole('button', { name: 'Importar 1 reserva' })).toBeEnabled()
    expect(importadas(t).filas[0]).toMatchObject({ monto: 150000 })
    await t.usuario.click(dialogo().getByRole('button', { name: 'Ignorar esa columna' }))
    await waitFor(() => expect(importadas(t).filas[0]).not.toHaveProperty('monto'))
    // Indicar el monto a mano también resuelve la duda.
    await elegir(t.usuario, dialogo().getByLabelText('Monto'), /Total noches/)
    await waitFor(() => expect(importadas(t).filas[0]).toMatchObject({ monto: 3 }))
    expect(dialogo().queryByRole('button', { name: 'Ignorar esa columna' })).toBeNull()
  })

  it('no se cierra mientras importa', async () => {
    const t = montar()
    await subir(t, await libro([{ nombre: 'Hoja1', filas: [[...TITULOS, 'Monto'], fila(4, 'Ana Prueba', 100)] }]))
    const boton = await dialogo().findByRole('button', { name: 'Importar 1 reserva' })
    const soltar = colgar(t, 'POST', '/api/importar')
    await t.usuario.click(boton)
    expect(dialogo().getByRole('button', { name: 'Cerrar' })).toBeDisabled()
    expect(dialogo().getByRole('button', { name: 'Cancelar' })).toBeDisabled()
    cancelar()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await soltar()
    expect(await dialogo().findByText('Se importaron 1 reserva.')).toBeVisible()
    expect(HOY).toBe('2027-01-10')
  })
})
