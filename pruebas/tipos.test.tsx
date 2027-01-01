import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { montar, elegir } from './ayuda.tsx'

type T = ReturnType<typeof montar>
const dialogo = () => within(screen.getByRole('dialog'))
const fila = (nombre: string) => within(dialogo().getByRole('listitem', { name: nombre }))
const nombres = () => dialogo().getAllByRole('listitem').map((e) => e.getAttribute('aria-label'))
const tarjeta = (n: string) => screen.getByRole('article', { name: `Habitación ${n}` })
const crear = (t: T, nombre: string) => t.llamar<{ id: number }>('POST', '/api/tipos', { nombre })
const de = (t: T, metodo: string) => t.pedidos.filter((p) => p.metodo === metodo && p.ruta.startsWith('/api/tipos'))
/** El próximo pedido que coincida responde esto. */
function responder(t: T, metodo: string, r: { estado: number; mensaje?: string }) {
  t.control.interceptar = (m, ruta) => {
    if (m !== metodo || !ruta.startsWith('/api/tipos')) return undefined
    t.control.interceptar = undefined
    if (r.estado === 0) throw new TypeError('Failed to fetch')
    return { estado: r.estado, cuerpo: { error: 'x', mensaje: r.mensaje } }
  }
}
function colgar(t: T, metodo: string) {
  let soltar = () => undefined as void
  const espera = new Promise<void>((r) => (soltar = r))
  t.control.interceptar = async (m, r) => {
    if (m === metodo && r.startsWith('/api/tipos')) await espera
    return undefined as never
  }
  return () => act(async () => { soltar(); await espera })
}
async function abrirTipos(t: T) {
  t.abrir()
  await t.usuario.click(await screen.findByRole('button', { name: 'Tipos de habitación' }))
  await dialogo().findByRole('listitem', { name: 'Sin definir' })
}
async function abrirEdicion(t: T, n: string) {
  t.abrir()
  await t.usuario.click(await screen.findByRole('button', { name: `Editar la ${n}` }))
  await t.usuario.click(dialogo().getByLabelText('Tipo'))
  await waitFor(() => expect(screen.getAllByRole('option').length).toBeGreaterThan(1))
  await t.usuario.keyboard('{Escape}')
}
const RUTA = { ruta: '#/habitaciones' }

describe('tipos de habitación', () => {
  it('lista cada tipo con sus habitaciones; el fijo no se toca y el que está en uso no se borra', async () => {
    const t = montar(RUTA)
    crear(t, 'Suite Prueba')
    crear(t, 'Doble Prueba')
    for (const n of ['4', '7']) t.llamar('PATCH', `/api/habitaciones/${n}`, { tipo: 'doble prueba' })
    await abrirTipos(t)
    expect(nombres()).toEqual(['Doble Prueba', 'Sin definir', 'Suite Prueba'])
    const fijo = fila('Sin definir')
    expect(fijo.queryByRole('button')).toBeNull()
    expect(fijo.getByText(/no se edita ni se borra/i)).toBeVisible()
    const borrar = fila('Doble Prueba').getByRole('button', { name: /^Borrar/ })
    expect(borrar).toBeDisabled()
    expect(borrar).toHaveAccessibleDescription(/4, 7/)
    expect(fila('Suite Prueba').getByText('Sin habitaciones')).toBeVisible()
    expect(fila('Suite Prueba').getByRole('button', { name: /^Borrar/ })).toBeEnabled()
  })

  it('crea con Enter, sin repetir por insistir, y deja el campo listo para otro', async () => {
    const t = montar(RUTA)
    await abrirTipos(t)
    const campo = dialogo().getByLabelText('Tipo nuevo')
    await t.usuario.type(campo, '  Suite   Prueba ')
    const soltar = colgar(t, 'POST')
    fireEvent.keyDown(campo, { key: 'Enter' })
    fireEvent.keyDown(campo, { key: 'Enter' })
    await soltar()
    expect(await dialogo().findByRole('listitem', { name: 'Suite Prueba' })).toBeInTheDocument()
    expect(de(t, 'POST').map((p) => p.cuerpo)).toEqual([{ nombre: 'Suite Prueba' }])
    expect(campo).toHaveValue('')
    expect(campo).toHaveFocus()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Agregar' }))
    expect(dialogo().getByText('Escribí un nombre.')).toBeVisible()
    expect(de(t, 'POST')).toHaveLength(1)
  })

  it('un nombre repetido lo explica y no borra lo escrito', async () => {
    const t = montar(RUTA)
    crear(t, 'Cuádruple Prueba')
    await abrirTipos(t)
    const campo = dialogo().getByLabelText('Tipo nuevo')
    await t.usuario.type(campo, 'cuadruple prueba{Enter}')
    expect(await dialogo().findByRole('alert')).toHaveTextContent(/ya (existe|hay)/i)
    expect(campo).toHaveValue('Cuadruple prueba')
    expect(campo).toHaveFocus()
    await t.usuario.type(campo, ' 2')
    expect(dialogo().queryByRole('alert')).toBeNull()
  })

  it.each([[0], [500]])('sin respuesta clara (%s) no afirma que no se guardó', async (estado) => {
    const t = montar(RUTA)
    await abrirTipos(t)
    responder(t, 'POST', { estado, mensaje: 'Falló.' })
    await t.usuario.type(dialogo().getByLabelText('Tipo nuevo'), 'Suite Prueba{Enter}')
    expect(await dialogo().findByRole('alert')).toHaveTextContent(/No sabemos si se guardó/)
    expect(dialogo().getByLabelText('Tipo nuevo')).toHaveValue('Suite Prueba')
  })

  it('renombra en el lugar, se ve en la habitación, y el foco vuelve a su botón', async () => {
    const t = montar(RUTA)
    crear(t, 'Doble Prueba')
    t.llamar('PATCH', '/api/habitaciones/4', { tipo: 'Doble Prueba' })
    await abrirTipos(t)
    await t.usuario.click(fila('Doble Prueba').getByRole('button', { name: /^Editar/ }))
    const campo = dialogo().getByLabelText('Nombre nuevo de Doble Prueba')
    expect(campo).toHaveFocus()
    await t.usuario.clear(campo)
    await t.usuario.type(campo, 'Doble Interna{Enter}')
    const boton = await dialogo().findByRole('button', { name: 'Editar Doble Interna' })
    await waitFor(() => expect(boton).toHaveFocus())
    await waitFor(() => expect(tarjeta('4')).toHaveTextContent('Doble Interna'))
  })

  it('Escape al renombrar deja el nombre como estaba sin cerrar el diálogo, y sin cambios no pide nada', async () => {
    const t = montar(RUTA)
    crear(t, 'Doble Prueba')
    await abrirTipos(t)
    const renombrar = () => t.usuario.click(fila('Doble Prueba').getByRole('button', { name: /^Editar/ }))
    await renombrar()
    const campo = dialogo().getByLabelText('Nombre nuevo de Doble Prueba')
    await t.usuario.type(campo, 'x')
    // Si no se cancela la tecla, el navegador cierra el diálogo.
    expect(fireEvent.keyDown(campo, { key: 'Escape' })).toBe(false)
    expect(fila('Doble Prueba').getByRole('button', { name: /^Editar/ })).toHaveFocus()
    await renombrar()
    expect(dialogo().getByLabelText('Nombre nuevo de Doble Prueba')).toHaveValue('Doble Prueba')
    await t.usuario.keyboard('{Enter}')
    expect(de(t, 'PATCH')).toEqual([])
    expect(dialogo().queryByLabelText(/Nombre nuevo/)).toBeNull()
  })

  it('un error al renombrar no borra lo escrito', async () => {
    const t = montar(RUTA)
    crear(t, 'Doble Prueba')
    crear(t, 'Suite Prueba')
    await abrirTipos(t)
    await t.usuario.click(fila('Doble Prueba').getByRole('button', { name: /^Editar/ }))
    const campo = dialogo().getByLabelText('Nombre nuevo de Doble Prueba')
    await t.usuario.clear(campo)
    await t.usuario.type(campo, 'SUITE prueba{Enter}')
    expect(await fila('Doble Prueba').findByRole('alert')).toHaveTextContent(/ya (existe|hay)/i)
    expect(campo).toHaveValue('SUITE prueba')
  })

  it('borra con dos toques; un doble clic no alcanza', async () => {
    const t = montar(RUTA)
    crear(t, 'Suite Prueba')
    await abrirTipos(t)
    await t.usuario.dblClick(fila('Suite Prueba').getByRole('button', { name: /^Borrar/ }))
    expect(de(t, 'DELETE')).toEqual([])
    await t.confirmar(/Tocá de nuevo/)
    await waitFor(() => expect(nombres()).toEqual(['Sin definir']))
    expect(de(t, 'DELETE')).toHaveLength(1)
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
  })

  it('si mientras tanto alguien lo usó, el 409 se explica y el borrado queda deshabilitado', async () => {
    const t = montar(RUTA)
    crear(t, 'Suite Prueba')
    await abrirTipos(t)
    t.llamar('PATCH', '/api/habitaciones/4', { tipo: 'Suite Prueba' })
    await t.usuario.click(fila('Suite Prueba').getByRole('button', { name: /^Borrar/ }))
    await t.confirmar(/Tocá de nuevo/)
    expect(await dialogo().findByRole('alert')).toHaveTextContent(/4/)
    await waitFor(() => expect(fila('Suite Prueba').getByRole('button', { name: /^Borrar/ })).toBeDisabled())
    expect(dialogo().getByRole('alert')).toBeInTheDocument()
  })

  it('si otro ya lo borró, el error queda a la vista aunque la fila desaparezca', async () => {
    const t = montar(RUTA)
    const { id } = crear(t, 'Suite Prueba')
    await abrirTipos(t)
    t.llamar('DELETE', `/api/tipos/${id}`)
    await t.usuario.click(fila('Suite Prueba').getByRole('button', { name: /^Borrar/ }))
    await t.confirmar(/Tocá de nuevo/)
    await waitFor(() => expect(nombres()).toEqual(['Sin definir']))
    expect(dialogo().getByRole('alert')).toBeInTheDocument()
  })

  it('no se cierra con un pedido en curso', async () => {
    const t = montar(RUTA)
    await abrirTipos(t)
    const soltar = colgar(t, 'POST')
    await t.usuario.type(dialogo().getByLabelText('Tipo nuevo'), 'Suite Prueba{Enter}')
    await waitFor(() => expect(dialogo().getByRole('button', { name: 'Cerrar' })).toBeDisabled())
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await soltar()
    await waitFor(() => expect(dialogo().getByRole('button', { name: 'Cerrar' })).toBeEnabled())
  })
})

describe('tipo en Editar habitación', () => {
  it('se elige de la lista', async () => {
    const t = montar(RUTA)
    crear(t, 'Doble Prueba')
    await abrirEdicion(t, '4')
    const tipo = dialogo().getByLabelText('Tipo')
    expect(tipo).toHaveTextContent('Sin definir')
    await elegir(t.usuario, tipo, 'Doble Prueba')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(t.pedidos.find((p) => p.metodo === 'PATCH')?.cuerpo).toEqual({ tipo: 'Doble Prueba' })
    await waitFor(() => expect(tarjeta('4')).toHaveTextContent('Doble Prueba'))
  })

  it('se crea uno ahí mismo, queda elegido y no se pierde lo demás', async () => {
    const t = montar(RUTA)
    crear(t, 'Doble Prueba')
    await abrirEdicion(t, '4')
    await t.usuario.type(dialogo().getByLabelText('Capacidad (personas)'), '6')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Crear un tipo' }))
    const campo = dialogo().getByLabelText('Tipo nuevo')
    expect(campo).toHaveFocus()
    // Un nombre a medio cargar no se descarta sin avisar.
    await t.usuario.type(campo, 'Doble prueba')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Guardar' }))
    expect(dialogo().getByRole('alert')).toHaveTextContent(/tipo nuevo/)
    expect(t.pedidos.some((p) => p.metodo === 'PATCH')).toBe(false)
    await t.usuario.type(campo, '{Enter}')
    expect(await dialogo().findByText(/ya (existe|hay)/i)).toBeVisible()
    expect(campo).toHaveValue('Doble prueba')
    await t.usuario.clear(campo)
    await t.usuario.type(campo, 'Dpto Prueba{Enter}')
    await waitFor(() => expect(dialogo().getByLabelText('Tipo')).toHaveTextContent('Dpto Prueba'))
    expect(dialogo().getByLabelText('Tipo')).toHaveFocus()
    expect(dialogo().getByLabelText('Capacidad (personas)')).toHaveValue('6')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(tarjeta('4')).toHaveTextContent('Dpto Prueba · 6 personas'))
  })

  it('si la lista de tipos no carga, se puede editar lo demás y reintentar', async () => {
    const t = montar(RUTA)
    crear(t, 'Doble Prueba')
    t.control.interceptar = (m, r) => (m === 'GET' && r === '/api/tipos' ? { estado: 404, cuerpo: { error: 'no_existe', mensaje: 'No existe.' } } : undefined)
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: 'Editar la 4' }))
    expect(await dialogo().findByText(/No se pudo cargar la lista de tipos/)).toBeVisible()
    expect(dialogo().getByLabelText('Tipo')).toHaveTextContent('Sin definir')
    t.control.interceptar = undefined
    await t.usuario.click(dialogo().getByRole('button', { name: 'Reintentar' }))
    await t.usuario.click(dialogo().getByLabelText('Tipo'))
    expect(await dialogo().findByRole('option', { name: 'Doble Prueba' })).toBeInTheDocument()
  })
})
