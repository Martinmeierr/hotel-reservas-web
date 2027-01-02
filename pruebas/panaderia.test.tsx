import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Medialunas, Panaderia, PedidoPanaderia } from '../src/api/tiposOperacion.ts'
import type { Tablero } from '../src/api/tipos.ts'
import { aLas, cadaCuanto, faltanDocenas, leerDocenas, leerKilos, oferta } from '../src/lib/panaderia.ts'
import { HOY, montar } from './ayuda.tsx'

type T = ReturnType<typeof montar>
const dialogo = () => within(screen.getByRole('dialog', { name: 'Pedido a la panadería' }))
const franja = () => screen.findByRole('region', { name: 'Medialunas' })
/** 22 personas: 44 medialunas, 4 docenas. */
function escena({ configurada = true, ruta = '#/tablero', recordatorio = false } = {}) {
  const t = montar({ ruta, recordatorio })
  t.api.panaderia.configurada = configurada
  t.reservar({ habitacion: '4', nombre: 'Prueba Cuatro', desayuno: true, pax: 22 })
  return t
}
const medialunas = (t: T) => t.llamar<Medialunas>('GET', '/api/medialunas')
const pedirPorApi = (t: T, d: Partial<{ docenas: number; pan_kg: number; operacion: string }> = {}) => {
  const m = medialunas(t)
  t.llamar('POST', '/api/panaderia/pedidos', { fecha: m.fecha, docenas: m.docenas, pan_kg: 0, ultimo: m.panaderia!.ultimo, operacion: crypto.randomUUID(), ...d })
  return medialunas(t)
}
const envios = (t: T) => t.pedidos.filter((p) => p.metodo === 'POST' && p.ruta === '/api/panaderia/pedidos')
const armar = async (t: T, nombre = 'Armar pedido') => {
  await t.usuario.click(await within(await franja()).findByRole('button', { name: nombre }))
  await screen.findByRole('dialog', { name: 'Pedido a la panadería' })
  await dialogo().findByText(/Entrega mañana|Desayuno de hoy/)
}
const campo = () => dialogo().getByLabelText('Medialunas de manteca (docenas)')
const enviar = () => dialogo().getByRole('button', { name: /Enviar|Enviando/ })

describe('lógica del pedido', () => {
  it.each([['0', 0], ['125', 125], [' 7 ', 7], ['126', null], ['', null], ['2,5', null], ['-1', null], ['1e2', null]])('docenas «%s» → %s', (t, n) => expect(leerDocenas(t)).toBe(n))
  it.each([['3', 3], ['3,25', 3.25], ['3.5', 3.5], [',75', 0.75], ['125,75', 125.75], ['0', 0], ['126', null], ['0,3', null], ['', null], ['a', null], ['-1', null], ['1,2,5', null]])('kilos «%s» → %s', (t, n) => expect(leerKilos(t)).toBe(n))

  const base = { fecha: '2027-01-11', docenas: 4, pedido_el: null } as Medialunas
  const p = (d: Partial<Panaderia> = {}): Panaderia => ({ configurada: true, horario: { desde: '09:00', hasta: '19:45' }, abierta: true, abre_el: null, docenas_pedidas: 0, pan_pedido_kg: 0, faltan: 0, ultimo: 0, pedidos: [], ...d })
  const uno = (d: Partial<PedidoPanaderia>) => ({ id: 1, docenas: 2, pan_kg: 0, estado: 'confirmado', ...d }) as PedidoPanaderia
  it.each([
    ['sin configurar', p({ configurada: false }), null, null],
    ['sin pedidos', p(), null, { sugerido: 4, diferencia: false }],
    ['ya pedido por fuera', p(), 'x', null],
    ['pedido menos y sin subir', p({ pedidos: [uno({})] }), null, null],
    ['falta la diferencia', p({ faltan: 2, pedidos: [uno({})] }), null, { sugerido: 2, diferencia: true }],
    ['sólo pan', p({ pedidos: [uno({ docenas: 0, pan_kg: 3 })] }), null, { sugerido: 4, diferencia: false }],
    ['sin respuesta', p({ faltan: 2, pedidos: [uno({ estado: 'sin_respuesta' })] }), null, null],
    ['rechazado', p({ pedidos: [uno({ estado: 'rechazado' })] }), null, { sugerido: 4, diferencia: false }],
  ])('se ofrece: %s', (_, panaderia, pedido_el, esperado) => expect(oferta({ ...base, panaderia, pedido_el })).toEqual(esperado))

  it('refresca cada 2 s sólo con algo en camino', () => {
    expect(cadaCuanto([uno({ estado: 'en_cola' })], 30_000)).toBe(2000)
    expect(cadaCuanto([uno({ estado: 'enviando' })], 30_000)).toBe(2000)
    expect(cadaCuanto([uno({ estado: 'sin_respuesta' })], 30_000)).toBe(30_000)
    expect(cadaCuanto(undefined, 30_000)).toBe(30_000)
  })
  it('la hora es la del hotel', () => {
    expect(aLas('2027-01-10T22:35:00Z', '2027-01-10')).toBe('hoy a las 19:35')
    expect(aLas('2027-01-10T22:35:00Z', '2027-01-11')).toBe('ayer a las 19:35')
  })
})

describe('compatibilidad', () => {
  it.each([['configurada:false', false], ['sin el campo panaderia', true]])('%s: franja y detalle como siempre', async (_, sinCampo) => {
    const t = escena({ configurada: sinCampo })
    if (sinCampo) {
      const { panaderia: _p, ...m } = medialunas(t)
      const tablero = t.llamar<Tablero>('GET', '/api/tablero')
      const { panaderia: _q, ...resumen } = tablero.medialunas!
      t.control.interceptar = (_, r) => (r === '/api/tablero' ? { estado: 200, cuerpo: { ...tablero, medialunas: resumen } } : r === '/api/medialunas' ? { estado: 200, cuerpo: m } : undefined)
    }
    t.abrir()
    const f = await franja()
    expect(within(f).getAllByRole('button').map((b) => b.textContent)).toEqual(['Ver detalle'])
    expect(f.getAttribute('class')).toBe('franja')
    await t.usuario.click(within(f).getByRole('button', { name: 'Ver detalle' }))
    const d = within(await screen.findByRole('dialog'))
    expect(await d.findByRole('button', { name: 'Ya pedido' })).toHaveClass('cta')
    expect(d.queryByRole('button', { name: /Armar pedido|Historial/ })).toBeNull()
  })
})

describe('franja', () => {
  it('antes de pedir ofrece ver el detalle y armar el pedido', async () => {
    const t = escena()
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('Comprar 4 docenas de medialunas para mañana')
    expect(within(f).getByRole('button', { name: 'Ver detalle' })).toBeVisible()
    expect(within(f).getByRole('button', { name: 'Armar pedido' })).toBeVisible()
  })

  it('pedido hecho: cuándo, qué y en qué estado', async () => {
    const t = escena()
    pedirPorApi(t, { docenas: 2, pan_kg: 3 })
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('Pedido enviado hoy a las 15:00')
    expect(f).toHaveTextContent('2 docenas de medialunas y 3 kg de pan · Confirmado en los movimientos de la panadería.')
    expect(within(f).getAllByRole('button').map((b) => b.textContent)).toEqual(['Hacer otro pedido', 'Ver pedido'])
  })

  it('si sube la cuenta ofrece sólo la diferencia', async () => {
    const t = escena()
    pedirPorApi(t, { docenas: 2 })
    t.reservar({ habitacion: '5', nombre: 'Prueba Cinco', desayuno: true, pax: 10 })
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('Faltan 4 docenas')
    expect(f).toHaveTextContent('Pedido: 2 · Hacen falta: 6.')
    await armar(t, 'Pedir la diferencia')
    expect(campo()).toHaveValue('4')
  })

  it('en cola lo dice y no ofrece otro', async () => {
    const t = escena()
    t.api.panaderia.respuesta = 'demora'
    pedirPorApi(t)
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('Pedido en cola para enviar')
    expect(within(f).queryByRole('button', { name: 'Armar pedido' })).toBeNull()
  })

  it.each([
    ['Sí llegó', '¿Llegó? Tocá de nuevo', true, 'Marcado a mano como recibido.'],
    ['No llegó', '¿No llegó? Tocá de nuevo', false, 'Se marcó a mano que no llegó.'],
  ])('sin respuesta: avisa, y «%s» lo resuelve con dos toques', async (boton, otra, llego, queda) => {
    const t = escena()
    t.api.panaderia.respuesta = 'sin_respuesta'
    pedirPorApi(t)
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('No sabemos si el pedido llegó')
    expect(f).toHaveTextContent('No lo vuelvas a pedir sin mirar')
    expect(within(f).getByRole('button', { name: 'Comprobar' })).toBeVisible()
    await t.usuario.click(within(f).getByRole('button', { name: boton }))
    expect(t.pedidos.some((p) => p.ruta.endsWith('/resolver'))).toBe(false)
    await t.confirmar(new RegExp(otra.replace('?', '\\?')))
    await waitFor(async () => expect(await franja()).toHaveTextContent(queda))
    expect(t.pedidos.find((p) => p.ruta.endsWith('/resolver'))?.cuerpo).toEqual({ llego })
  })

  it('rechazado: por qué, que no se guardó, y se puede armar otro', async () => {
    const t = escena()
    t.api.panaderia.respuesta = 'usuario'
    pedirPorApi(t)
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('El pedido no se guardó')
    expect(f).toHaveTextContent('La panadería no aceptó el número de cliente o la clave.')
    expect(within(f).getByRole('button', { name: 'Armar pedido' })).toBeVisible()
  })

  it('«Ya pedido» a mano sin pedidos de la app: no ofrece otro', async () => {
    const t = escena()
    t.llamar('PUT', '/api/medialunas/pedido', { fecha: '2027-01-11', pedido: true })
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('Ya pedido, a las 15:00')
    expect(within(f).queryByRole('button', { name: 'Armar pedido' })).toBeNull()
    expect(within(f).getByRole('button', { name: 'Hacer otro pedido' })).toBeVisible()
  })

  it('sin desayunos se puede pedir igual', async () => {
    const t = montar()
    t.api.panaderia.configurada = true
    t.abrir()
    const f = await franja()
    expect(f).toHaveTextContent('No hay medialunas para comprar para mañana')
    await armar(t)
    expect(campo()).toHaveValue('0')
  })
})

describe('ventana', () => {
  it('abre con lo sugerido, sin pan, y avisa cuánto se aparta', async () => {
    const t = escena()
    t.abrir()
    await armar(t)
    expect(campo()).toHaveValue('4')
    expect(dialogo().getByRole('switch', { name: 'Pedir pan' })).not.toBeChecked()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Restar una docena' }))
    await t.usuario.click(dialogo().getByRole('button', { name: 'Restar una docena' }))
    expect(dialogo().getByText('Sugerido: 4 docenas. Vas a pedir 2 menos.')).toBeVisible()
  })

  it('con todo en 0 o mal cargado no se envía', async () => {
    const t = escena()
    t.abrir()
    await armar(t)
    await t.usuario.clear(campo())
    await t.usuario.type(campo(), '0')
    expect(enviar()).toBeDisabled()
    expect(dialogo().getByText('Poné docenas o pan para enviar.')).toBeVisible()
    await t.usuario.click(dialogo().getByRole('switch'))
    const pan = dialogo().getByLabelText('Pan sin marcar (kg)')
    await t.usuario.clear(pan)
    await t.usuario.type(pan, '0,3')
    expect(enviar()).toBeDisabled()
    await t.usuario.clear(pan)
    await t.usuario.type(pan, '2,75')
    expect(enviar()).toBeEnabled()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Sumar un cuarto kilo' }))
    expect(pan).toHaveValue('3')
  })

  it('el primer toque no envía; el segundo manda lo cargado y cierra', async () => {
    const t = escena()
    t.abrir()
    await armar(t)
    await t.usuario.click(dialogo().getByRole('switch'))
    await t.usuario.clear(dialogo().getByLabelText('Pan sin marcar (kg)'))
    await t.usuario.type(dialogo().getByLabelText('Pan sin marcar (kg)'), '1,5')
    await t.usuario.click(enviar())
    expect(enviar()).toHaveTextContent('¿Enviar? Tocá de nuevo')
    expect(envios(t)).toHaveLength(0)
    await t.confirmar(/Tocá de nuevo/)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(envios(t)).toHaveLength(1)
    expect(envios(t)[0]!.cuerpo).toMatchObject({ fecha: '2027-01-11', docenas: 4, pan_kg: 1.5, ultimo: 0, operacion: expect.stringMatching(/^[0-9a-f-]{36}$/) as string })
    expect(await franja()).toHaveTextContent('Pedido enviado')
  })

  it('un doble clic y un Enter sostenido no valen como los dos toques', async () => {
    const t = escena()
    t.abrir()
    await armar(t)
    await t.usuario.dblClick(enviar())
    expect(envios(t)).toHaveLength(0)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    enviar().focus()
    // La tecla queda apretada: lo que sigue son repeticiones del navegador.
    await t.usuario.keyboard('{Enter>}')
    await act(() => vi.advanceTimersByTimeAsync(900))
    const repetida = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
    act(() => void enviar().dispatchEvent(repetida))
    expect(repetida.defaultPrevented).toBe(true)
    expect(envios(t)).toHaveLength(0)
    vi.useRealTimers()
  })

  it('cambiar algo desarma el segundo toque, y pasados unos segundos también', async () => {
    const t = escena()
    t.abrir()
    await armar(t)
    await t.usuario.click(enviar())
    await t.usuario.click(dialogo().getByRole('button', { name: 'Sumar una docena' }))
    expect(enviar()).toHaveTextContent('Enviar pedido')
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await t.usuario.click(enviar())
    await act(() => vi.advanceTimersByTimeAsync(700))
    await act(() => vi.advanceTimersByTimeAsync(6100))
    expect(enviar()).toHaveTextContent('Enviar pedido')
    vi.useRealTimers()
  })

  it('cerrada la panadería no se envía y dice desde cuándo', async () => {
    const t = escena()
    t.reloj.momento = '2027-01-10T20:00:00'
    t.abrir()
    await armar(t)
    expect(enviar()).toBeDisabled()
    expect(dialogo().getByText('Cerrado por ahora: se puede enviar desde mañana a las 10:00.')).toBeVisible()
  })

  it('tras un error incierto, el reintento lleva la misma operación', async () => {
    const t = escena()
    t.abrir()
    await armar(t)
    t.control.interceptar = (m) => (m === 'POST' ? { estado: 500, cuerpo: { error: 'x', mensaje: 'x' } } : undefined)
    await t.usuario.click(enviar())
    await t.confirmar(/Tocá de nuevo/)
    expect(await dialogo().findByText('No sabemos si salió.')).toBeVisible()
    t.control.interceptar = undefined
    await t.usuario.click(enviar())
    await t.confirmar(/Tocá de nuevo/)
    await waitFor(() => expect(envios(t)).toHaveLength(2))
    const [a, b] = envios(t).map((p) => (p.cuerpo as { operacion: string }).operacion)
    expect(a).toBe(b)
  })

  /** La API lo anota, la respuesta se pierde y después se marca que no llegó. `aCiegas`: la pantalla no se entera. */
  const perderRespuesta = async (t: T, aCiegas = false) => {
    t.api.panaderia.respuesta = 'sin_respuesta'
    t.abrir()
    await armar(t)
    t.control.interceptar = (m) => {
      if (m !== 'POST') return undefined
      t.control.interceptar = undefined
      const { panaderia } = pedirPorApi(t, { operacion: (envios(t).at(-1)!.cuerpo as { operacion: string }).operacion })
      t.llamar('POST', `/api/panaderia/pedidos/${panaderia!.pedidos[0]!.id}/resolver`, { llego: false })
      t.api.panaderia.respuesta = 'ok'
      if (aCiegas) t.control.interceptar = (x) => (x === 'GET' ? { estado: 500, cuerpo: { error: 'x', mensaje: 'x' } } : undefined)
      return { estado: 500, cuerpo: { error: 'x', mensaje: 'x' } }
    }
    await t.usuario.click(enviar())
    await t.confirmar(/Tocá de nuevo/)
    expect(await dialogo().findByText('No sabemos si salió.')).toBeVisible()
  }

  it('tras uno dudoso que no llegó, el siguiente se manda de verdad', async () => {
    const t = escena()
    await perderRespuesta(t)
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Ya lo vi' }))
    await t.usuario.click(enviar())
    await t.confirmar(/Tocá de nuevo/)
    await waitFor(() => expect(medialunas(t).panaderia?.pedidos).toHaveLength(2))
    expect(medialunas(t).panaderia?.pedidos[0]?.estado).not.toBe('rechazado')
  })

  it('si la pantalla no se enteró de que no llegó, repetirlo no dice que salió', async () => {
    const t = escena()
    await perderRespuesta(t, true)
    await t.usuario.click(enviar())
    await t.confirmar(/Tocá de nuevo/)
    expect(await screen.findByText(/Ese pedido no se guardó en la panadería/)).toBeInTheDocument()
    expect(screen.queryByText('Pedido en camino a la panadería')).toBeNull()
    expect(await dialogo().findByRole('button', { name: 'Ya lo vi' })).toBeVisible()
  })

  it('uno dudoso no se cierra sin preguntar, aunque se toquen las cantidades', async () => {
    const t = escena()
    t.abrir()
    await armar(t)
    t.control.interceptar = (m) => (m === 'POST' ? { estado: 500, cuerpo: { error: 'x', mensaje: 'x' } } : undefined)
    await t.usuario.click(enviar())
    await t.confirmar(/Tocá de nuevo/)
    await dialogo().findByText('No sabemos si salió.')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Sumar una docena' }))
    await t.usuario.click(dialogo().getByRole('button', { name: 'Restar una docena' }))
    expect(dialogo().getByText('No sabemos si salió.')).toBeVisible()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByRole('button', { name: 'Descartar' })).toBeVisible()
  })

  it('si otro pide mientras está abierta, no pisa lo escrito y hay que verlo antes de enviar', async () => {
    const t = escena()
    t.abrir()
    await armar(t)
    await t.usuario.clear(campo())
    await t.usuario.type(campo(), '7')
    pedirPorApi(t)
    t.control.interceptar = (m) => (m === 'POST' ? { estado: 409, cuerpo: { error: 'pedido_cambio', mensaje: 'Recién se hizo otro pedido. Revisalo.' } } : undefined)
    await t.usuario.click(enviar())
    await t.confirmar(/Tocá de nuevo/)
    expect(await dialogo().findByText(/Recién se hizo otro pedido para esta entrega/)).toBeVisible()
    expect(campo()).toHaveValue('7')
    expect(enviar()).toBeDisabled()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Ya lo vi' }))
    expect(enviar()).toBeEnabled()
    t.control.interceptar = undefined
    await t.usuario.click(enviar())
    await t.confirmar(/Tocá de nuevo/)
    await waitFor(() => expect(envios(t)).toHaveLength(2))
    expect(envios(t)[1]!.cuerpo).toMatchObject({ docenas: 7, ultimo: 1 })
  })

  it('historial: lo sugerido y lo pedido', async () => {
    const t = escena()
    pedirPorApi(t, { docenas: 2, pan_kg: 3.25 })
    t.abrir()
    await armar(t, 'Ver pedido')
    expect(dialogo().queryByRole('button', { name: 'Enviar pedido' })).toBeNull()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Historial de pedidos' }))
    const tabla = await dialogo().findByRole('table', { name: 'Historial de pedidos' })
    expect(within(tabla).getByRole('row', { name: /dom 10\/1 15:00 4 docenas 2 docenas 3,25 kg Confirmado/ })).toBeInTheDocument()
  })
})

describe('otro pedido', () => {
  const otro = async (t: ReturnType<typeof escena>) => {
    await t.usuario.click(within(await franja()).getByRole('button', { name: 'Hacer otro pedido' }))
    return within(await screen.findByRole('dialog', { name: 'Pedido a la panadería' }))
  }

  it('con todo pedido, arranca en 0, muestra lo hecho y manda sólo lo nuevo', async () => {
    const t = escena()
    pedirPorApi(t, { docenas: 4 })
    t.abrir()
    const d = await otro(t)
    expect(campo()).toHaveValue('0')
    expect(d.getByText('Se suma a lo que ya esté pedido.')).toBeVisible()
    expect(d.getByRole('region', { name: 'Pedidos para esta entrega' })).toHaveTextContent('4 docenas de medialunas')
    expect(enviar()).toBeDisabled()
    await t.usuario.click(d.getByRole('switch', { name: 'Pedir pan' }))
    await t.usuario.clear(d.getByLabelText('Pan sin marcar (kg)'))
    await t.usuario.type(d.getByLabelText('Pan sin marcar (kg)'), '2,5')
    await t.usuario.click(enviar())
    await t.confirmar(/¿Enviar\? Tocá de nuevo/)
    await waitFor(() => expect(medialunas(t).panaderia?.pedidos).toHaveLength(2))
    expect(medialunas(t).panaderia).toMatchObject({ docenas_pedidas: 4, pan_pedido_kg: 2.5 })
    await waitFor(async () => expect(await franja()).toHaveTextContent('4 docenas de medialunas y 2,5 kg de pan (en 2 pedidos)'))
  })

  it('marcado «Ya pedido» por teléfono también se puede, y después no ofrece todo de nuevo', async () => {
    const t = escena()
    t.llamar('PUT', '/api/medialunas/pedido', { fecha: '2027-01-11', pedido: true })
    pedirPorApi(t, { docenas: 1 })
    expect(oferta(medialunas(t))).toBeNull()
    t.reservar({ habitacion: '5', nombre: 'Prueba Cinco', desayuno: true, pax: 10 })
    // Subió de 4 a 6: faltan 2, y no las 5 que dan al contar sólo lo pedido desde acá.
    expect(oferta(medialunas(t))).toEqual({ sugerido: 2, diferencia: true })
    t.abrir()
    expect(await franja()).toHaveTextContent('Faltan 2 docenas')
  })

  it('la diferencia pedida por teléfono después ya no se ofrece', () => {
    const t = escena()
    pedirPorApi(t, { docenas: 4 })
    t.reservar({ habitacion: '5', nombre: 'Prueba Cinco', desayuno: true, pax: 10 })
    const m = medialunas(t)
    expect(oferta(m)).toEqual({ sugerido: 2, diferencia: true })
    const despues = new Date(Date.parse(m.panaderia!.pedidos[0]!.creado_el) + 60_000).toISOString()
    expect(oferta({ ...m, pedido_el: despues })).toBeNull()
  })

  it('«Ya pedido» marcado en otro lado con la ventana abierta: hay que verlo antes de enviar', async () => {
    const t = escena()
    t.abrir()
    await armar(t)
    expect(enviar()).toBeEnabled()
    t.llamar('PUT', '/api/medialunas/pedido', { fecha: '2027-01-11', pedido: true })
    // Pasado el rato en que no se vuelve a preguntar.
    const ahora = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000)
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
    expect(await dialogo().findByText(/Recién se marcó que las medialunas ya están pedidas/)).toBeVisible()
    ahora.mockRestore()
    expect(enviar()).toBeDisabled()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Ya lo vi' }))
    expect(enviar()).toBeEnabled()
  })

  it('en el detalle también está', async () => {
    const t = escena()
    t.llamar('PUT', '/api/medialunas/pedido', { fecha: '2027-01-11', pedido: true })
    t.abrir()
    await t.usuario.click(within(await franja()).getByRole('button', { name: 'Ver detalle' }))
    await t.usuario.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Hacer otro pedido' }))
    await screen.findByRole('dialog', { name: 'Pedido a la panadería' })
    expect(campo()).toHaveValue('0')
  })

  it('sólo pan, con las medialunas pedidas por teléfono: no ofrece las medialunas', () => {
    const t = escena()
    t.llamar('PUT', '/api/medialunas/pedido', { fecha: '2027-01-11', pedido: true })
    pedirPorApi(t, { docenas: 0, pan_kg: 1 })
    expect(oferta(medialunas(t))).toBeNull()
  })

  it('desde «Ver pedido» también', async () => {
    const t = escena()
    pedirPorApi(t, { docenas: 4 })
    t.abrir()
    await t.usuario.click(within(await franja()).getByRole('button', { name: 'Ver pedido' }))
    const d = within(await screen.findByRole('dialog', { name: 'Pedido a la panadería' }))
    await t.usuario.click(await d.findByRole('button', { name: 'Hacer otro pedido' }))
    expect(campo()).toHaveValue('0')
  })

  it('con uno sin respuesta no se ofrece', async () => {
    const t = escena()
    t.api.panaderia.respuesta = 'sin_respuesta'
    pedirPorApi(t)
    t.abrir()
    expect(within(await franja()).queryByRole('button', { name: 'Hacer otro pedido' })).toBeNull()
  })
})

describe('el recordatorio con la panadería', () => {
  afterEach(() => vi.useRealTimers())
  const preparar = () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(`${HOY}T18:05:00-03:00`) })
    const t = escena({ ruta: '#/cobros', recordatorio: true })
    t.reloj.momento = `${HOY}T18:05:00`
    return t
  }
  const cartel = () => screen.queryByRole('alert', { name: 'Recordatorio de medialunas' })

  it('lo principal es armar el pedido; «Ya pedido» queda de segundo', async () => {
    const t = preparar()
    t.abrir()
    const c = within(await screen.findByRole('alert', { name: 'Recordatorio de medialunas' }))
    expect(await c.findByRole('button', { name: 'Armar pedido' })).toHaveClass('cta')
    expect(c.getByRole('button', { name: 'Ya pedido' })).toHaveClass('btn')
    await t.usuario.click(c.getByRole('button', { name: 'Armar pedido' }))
    expect(await screen.findByRole('dialog', { name: 'Pedido a la panadería' })).toBeInTheDocument()
  })

  it('con las docenas pedidas no sale', async () => {
    const t = preparar()
    pedirPorApi(t, { docenas: 2 })
    t.abrir()
    await waitFor(() => expect(t.pedidos.some((p) => p.ruta === '/api/medialunas')).toBe(true))
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(cartel()).toBeNull()
  })

  it('si falta la diferencia la recuerda', async () => {
    const t = preparar()
    pedirPorApi(t, { docenas: 4 })
    t.reservar({ habitacion: '5', nombre: 'Prueba Cinco', desayuno: true, pax: 10 })
    t.abrir()
    const c = within(await screen.findByRole('alert', { name: 'Recordatorio de medialunas' }))
    expect(await c.findByText('Faltan 2 docenas de medialunas para mañana')).toBeVisible()
    expect(c.getByRole('button', { name: 'Pedir la diferencia' })).toBeVisible()
  })
})

it('una docena sola va en singular', () => expect([1, 3].map(faltanDocenas)).toEqual(['Falta 1 docena', 'Faltan 3 docenas']))
