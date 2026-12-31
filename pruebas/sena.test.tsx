/** Editar la seña desde el detalle: los nueve casos del pedido, y lo que puede salir mal. */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ReservaDetalle } from '../src/api/tipos.ts'
import { ventanas } from '../src/componentes/ventana.ts'
import { HOY, elegir, hab, montar } from './ayuda.tsx'

const ventana = () => within(screen.getAllByRole('dialog')[0]!)
const boton = (name: string | RegExp) => ventana().getByRole('button', { name })
const llano = (t: string | null | undefined) => (t ?? '').replaceAll('\u00a0', ' ')
const dato = (titulo: string) => llano(ventana().getByText(titulo, { selector: 'dt' }).nextElementSibling?.textContent)
const editor = () => screen.queryByRole('form', { name: /Editar seña|Cargar seña/ })
const monto = () => ventana().getByLabelText('Monto de la seña ($)')
const medio = () => ventana().getByLabelText('Medio de la seña')
const TOTAL = 65_000

async function escena(reserva: object = { sena: 20_000, medio_sena: 'efectivo' }, antes?: (t: ReturnType<typeof montar>, id: number) => void) {
  const t = montar({ ruta: '#/reservas' })
  const { id } = t.reservar({ monto: TOTAL, ...reserva })
  antes?.(t, id)
  t.abrir()
  const abrir = async () => {
    await elegir(t.usuario, await screen.findByLabelText('Filtrar por estado'), 'Todas')
    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))
    await ventana().findByText('Huésped')
  }
  await abrir()
  const ver = () => t.llamar<ReservaDetalle>('GET', `/api/reservas/${id}`)
  return {
    ...t, id, ver, abrir,
    pedidosSena: () => t.pedidos.filter((p) => p.metodo === 'PUT').map((p) => p.cuerpo as Record<string, unknown>),
    async editar() {
      await t.usuario.click(boton(/^(Editar|Cargar) seña$/))
    },
    async escribir(v: string) {
      await t.usuario.clear(monto())
      if (v) await t.usuario.type(monto(), v)
    },
    guardar: () => t.usuario.click(boton('Guardar seña')),
    async cerrado() {
      await waitFor(() => expect(editor()).toBeNull())
    },
  }
}

describe('los nueve casos del pedido', () => {
  it('1: de 20.000 a 30.000, saldo 35.000, y se ve al reabrir', async () => {
    const t = await escena()
    expect(dato('Seña')).toContain('$ 20.000Efectivo · 10/01/2027')
    await t.editar()
    expect(monto()).toHaveValue('20.000')
    await t.escribir('30000')
    expect(llano(ventana().getByText(/Saldo nuevo/).textContent)).toBe('Saldo nuevo: $ 35.000')
    await t.guardar()
    await t.cerrado()
    await waitFor(() => expect(dato('Saldo')).toBe('$ 35.000'))
    expect(t.pedidosSena()).toEqual([{ importe: 30_000, medio: 'efectivo', fecha: HOY, anterior: 20_000 }])
    await t.usuario.click(boton('Cerrar'))
    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))
    await ventana().findByText('Huésped')
    expect(dato('Seña')).toContain('$ 30.000')
  })

  it('2: sin seña, «Cargar seña» de 20.000 en efectivo; el medio es obligatorio', async () => {
    const t = await escena({})
    expect(boton('Cargar seña')).toBeVisible()
    await t.editar()
    await t.escribir('20000')
    expect(ventana().getByText('Elegí el medio de pago')).toBeVisible()
    expect(boton('Guardar seña')).toBeDisabled()
    await elegir(t.usuario, medio(), 'Efectivo')
    await t.guardar()
    await t.cerrado()
    await waitFor(() => expect(dato('Saldo')).toBe('$ 45.000'))
    expect(dato('Seña')).toContain('Efectivo · 10/01/2027')
    expect(boton('Editar seña')).toHaveFocus()
  })

  it('3: 70.000 con total 65.000 no guarda y dice el máximo', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('70000')
    expect(llano(ventana().getByText(/La seña supera/).textContent)).toBe('La seña supera lo que falta pagar. Máximo: $ 65.000')
    expect(boton('Guardar seña')).toBeDisabled()
    expect(t.pedidosSena()).toEqual([])
  })

  it('4: con un pago posterior de 45.000, subirla a 30.000 no se puede', async () => {
    const t = await escena(undefined, (t, id) => t.llamar('POST', `/api/reservas/${id}/pagos`, { importe: 45_000, medio: 'efectivo' }))
    await t.editar()
    await t.escribir('30000')
    expect(llano(ventana().getByText(/La seña supera/).textContent)).toContain('Máximo: $ 20.000')
    expect(boton('Guardar seña')).toBeDisabled()
  })

  it('5: cambiar sólo el medio deja igual monto y saldo', async () => {
    const t = await escena()
    await t.editar()
    await elegir(t.usuario, medio(), 'Transferencia')
    await t.guardar()
    await t.cerrado()
    await waitFor(() => expect(dato('Seña')).toContain('Transferencia'))
    expect(t.ver()).toMatchObject({ sena: 20_000, saldo: 45_000 })
  })

  it('6: en cero pide confirmación, no manda medio ni fecha, y el saldo vuelve al total', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('0')
    await t.guardar()
    expect(t.pedidosSena()).toEqual([])
    await t.confirmar(/¿Quitar la seña\? Tocá de nuevo/)
    await t.cerrado()
    expect(t.pedidosSena()).toEqual([{ importe: 0, anterior: 20_000 }])
    await waitFor(() => expect(dato('Saldo')).toBe('$ 65.000'))
    expect(boton('Cargar seña')).toBeVisible()
  })

  it('7: el comprobante muestra la seña y el saldo nuevos', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('30000')
    await t.guardar()
    await t.cerrado()
    await t.usuario.click(boton('Ver comprobante'))
    const hoja = await within(await screen.findByRole('dialog', { name: /^Comprobante/ })).findByRole('article')
    await waitFor(() => expect(llano(hoja.textContent)).toMatch(/Saldo \$ 35\.000\$ 30\.000/))
  })

  it('8: editar fechas o habitación no toca la seña', async () => {
    const t = await escena()
    await t.usuario.click(boton('Editar'))
    await t.usuario.clear(await ventana().findByLabelText('Salida'))
    await t.usuario.type(ventana().getByLabelText('Salida'), '2027-01-15')
    await ventana().findByText(/Habitación 4 libre/)
    await elegir(t.usuario, ventana().getByLabelText('Habitación'), hab('5'))
    await t.usuario.click(await ventana().findByRole('button', { name: 'Confirmar ese total' }))
    await t.usuario.click(boton('Guardar reserva'))
    await ventana().findByText('Huésped')
    await waitFor(() => expect(t.ver()).toMatchObject({ habitacion: '5', salida: '2027-01-15', sena: 20_000, saldo: 45_000 }))
    expect(t.ver().pagos).toHaveLength(1)
  })

  it('9: el historial dice el valor anterior, el nuevo, el medio y la fecha', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('30000')
    await elegir(t.usuario, medio(), 'Transferencia')
    fireEvent.change(ventana().getByLabelText('Fecha de la seña'), { target: { value: '2027-01-08' } })
    await t.guardar()
    await t.cerrado()
    await t.editar()
    await t.escribir('0')
    await t.guardar()
    await t.confirmar(/Tocá de nuevo/)
    await t.cerrado()
    await t.usuario.click(boton('Ver historial de cambios'))
    await waitFor(() => expect(llano(ventana().getByText('Se cambió la seña').parentElement?.textContent)).toContain('Importe: $ 20.000 → $ 30.000 · Fecha del pago: 10/01/2027 → 08/01/2027 · Medio: Efectivo → Transferencia'))
    expect(llano(ventana().getByText('Se quitó la seña').parentElement?.textContent)).toContain('Importe: $ 30.000 → sin seña · Fecha del pago: 08/01/2027 · Medio: Transferencia')
  })
})

describe('validación', () => {
  it.each(['-100', 'mil', '100,50', '48.000,00', '1e5'])('«%s»: «Ingresá un monto válido»', async (v) => {
    const t = await escena()
    await t.editar()
    await t.escribir(v)
    expect(ventana().getByText('Ingresá un monto válido')).toBeVisible()
    expect(boton('Guardar seña')).toBeDisabled()
  })
  it('vacío no es cero: no guarda', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('')
    expect(boton('Guardar seña')).toBeDisabled()
  })
  it('una fecha futura no se manda', async () => {
    const t = await escena()
    await t.editar()
    fireEvent.change(ventana().getByLabelText('Fecha de la seña'), { target: { value: '2027-01-11' } })
    expect(ventana().getByText('La fecha del pago no puede ser futura')).toBeVisible()
    expect(boton('Guardar seña')).toBeDisabled()
  })
})

describe('lo demás del detalle', () => {
  it('la fila de la seña no tiene «Anular»; los demás pagos sí', async () => {
    const t = await escena(undefined, (t, id) => t.llamar('POST', `/api/reservas/${id}/pagos`, { importe: 5_000, medio: 'tarjeta' }))
    const filas = ventana().getAllByRole('row')
    expect(within(filas.find((f) => f.textContent.includes('Seña'))!).queryByRole('button')).toBeNull()
    expect(within(filas.find((f) => f.textContent.includes('Tarjeta'))!).getByRole('button', { name: 'Anular' })).toBeVisible()
    expect(t.ver().sena).toBe(20_000)
  })
  it('el detalle muestra el número de comprobante', async () => {
    await escena()
    expect(dato('Comprobante')).toBe('N° 000001')
  })
  it.each([['cancelar', 'está cancelada'], ['noshow', 'no se presentó']])('después de %s se puede, con confirmación', async (accion, texto) => {
    const t = await escena(undefined, (t, id) => t.llamar('POST', `/api/reservas/${id}/${accion}`))
    await t.editar()
    await t.escribir('25000')
    // Con Enter no se saltea la pregunta.
    await t.usuario.type(monto(), '{Enter}')
    await t.guardar()
    expect(t.pedidosSena()).toEqual([])
    await t.confirmar(new RegExp(`${texto}.*Tocá de nuevo`))
    await t.cerrado()
    expect(t.ver().sena).toBe(25_000)
  })
  it('en una de varias habitaciones aclara que es la parte de ésa', async () => {
    const t = montar({ ruta: '#/reservas' })
    t.llamar('POST', '/api/reservas', { nombre: 'Ana Prueba', entrada: HOY, salida: '2027-01-12', habitaciones: ['4', '5'], monto: 1000 })
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: 'Abrir la reserva de Ana Prueba, habitación 5' }))
    await t.usuario.click(await screen.findByRole('button', { name: 'Cargar seña' }))
    expect(ventana().getByText(/Es la seña de la habitación 5 solamente/)).toBeVisible()
  })
})

describe('lo escrito no se pierde ni pisa lo de otro', () => {
  const corte = (t: Awaited<ReturnType<typeof escena>>, entra: boolean, sinVer = false) => {
    t.control.interceptar = (metodo, ruta) => {
      if (metodo !== 'PUT') return undefined
      if (entra) t.llamar(metodo, ruta, t.pedidos.at(-1)?.cuerpo)
      t.control.interceptar = sinVer ? (m) => { if (m === 'GET') throw new TypeError('Failed to fetch'); return undefined } : undefined
      throw new TypeError('Failed to fetch')
    }
  }

  it('otra persona la cambia mientras tanto: avisa, y se puede guardar sobre el valor nuevo', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('30000')
    t.llamar('PUT', `/api/reservas/${t.id}/sena`, { importe: 25_000, medio: 'tarjeta', anterior: 20_000 })
    await t.guardar()
    expect(llano((await ventana().findByRole('alert')).textContent)).toContain('La seña cambió mientras la editabas: ahora es de $ 25.000. Revisala y volvé a guardar.')
    expect(monto()).toHaveValue('30.000')
    expect(t.ver().sena).toBe(25_000)
    await waitFor(() => expect(dato('Seña')).toContain('$ 25.000Tarjeta'))
    await t.guardar()
    await t.cerrado()
    expect(t.pedidosSena().map((p) => p.anterior)).toEqual([20_000, 25_000])
    expect(t.ver().sena).toBe(30_000)
  })

  it('si otra persona cambió el monto y acá sólo se tocó el medio, volver a guardar no lo deshace', async () => {
    const t = await escena()
    await t.editar()
    await elegir(t.usuario, ventana().getByLabelText('Medio de la seña'), 'Tarjeta')
    t.llamar('PUT', `/api/reservas/${t.id}/sena`, { importe: 25_000, medio: 'efectivo', anterior: 20_000 })
    await t.guardar()
    await ventana().findByRole('alert')
    await waitFor(() => expect(monto()).toHaveValue('25.000'))
    await t.guardar()
    await t.cerrado()
    expect(t.ver().sena).toBe(25_000)
    expect(t.pedidosSena().at(-1)).toMatchObject({ importe: 25_000, medio: 'tarjeta', anterior: 25_000 })
  })

  it('un refresco no pisa lo escrito ni cambia el `anterior`', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('30000')
    t.llamar('PUT', `/api/reservas/${t.id}/sena`, { importe: 25_000, medio: 'tarjeta', anterior: 20_000 })
    // Cualquier cambio desde el detalle refresca todo: el detalle muestra lo nuevo y el editor, lo escrito.
    await t.usuario.clear(ventana().getByLabelText('Registrar pago ($)'))
    await t.usuario.type(ventana().getByLabelText('Registrar pago ($)'), '1000')
    await t.usuario.click(boton('Registrar pago'))
    await waitFor(() => expect(dato('Seña')).toContain('$ 25.000'))
    expect(monto()).toHaveValue('30.000')
    await t.guardar()
    await ventana().findByRole('alert')
    expect(t.pedidosSena()[0]?.anterior).toBe(20_000)
  })

  it('corte de red y había entrado: lo comprueba, lo dice y cierra, sin mandarlo de nuevo', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('30000')
    corte(t, true)
    await t.guardar()
    await t.cerrado()
    expect(await screen.findByText(/Seña guardada/)).toBeInTheDocument()
    expect(t.pedidosSena()).toHaveLength(1)
    expect(t.ver().sena).toBe(30_000)
  })

  it('corte de red y no había entrado: muestra cómo está y decide la persona', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('30000')
    corte(t, false)
    await t.guardar()
    expect(llano((await ventana().findByRole('alert')).textContent)).toContain('No quedó como la pediste. La seña ahora es de $ 20.000 (Efectivo · 10/01/2027).')
    expect(t.pedidosSena()).toHaveLength(1)
    expect(t.pedidos.at(-1)?.metodo).toBe('GET')
    await t.guardar()
    await t.cerrado()
    expect(t.pedidosSena()).toHaveLength(2)
  })

  it('corte de red sin poder comprobar: no deja guardar hasta verlo, y cerrar avisa que no se sabe', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('30000')
    corte(t, true, true)
    await t.guardar()
    expect(await ventana().findByText('No sabemos si se guardó.', {}, { timeout: 10_000 })).toBeVisible()
    expect(boton('Guardar seña')).toBeDisabled()
    await t.usuario.click(boton('Cerrar'))
    const pregunta = screen.getByRole('dialog', { name: '¿Descartar lo cargado?' })
    expect(pregunta).toHaveTextContent('No se sabe si')
    await t.usuario.click(within(pregunta).getByRole('button', { name: 'Seguir cargando' }))
    t.control.interceptar = undefined
    await t.usuario.click(boton('Comprobar cómo quedó'))
    await t.cerrado()
    expect(t.pedidosSena()).toHaveLength(1)
  })

  it('mientras guarda no se cierra; minimizar no pierde nada', async () => {
    const t = await escena()
    await t.editar()
    await t.escribir('30000')
    await t.usuario.click(boton('Minimizar'))
    expect(ventanas.actual?.retiene()).toBe(true)
    await t.usuario.click(boton(/^Restaurar/))
    expect(monto()).toHaveValue('30.000')
    let soltar = () => {}
    const espera = new Promise<void>((r) => { soltar = r })
    t.control.interceptar = (m) => (m === 'PUT' ? espera.then(() => ({ estado: 409, cuerpo: { error: 'supera_saldo', mensaje: 'La seña supera lo que falta pagar. Máximo: $ 1' } })) : undefined)
    await t.guardar()
    expect(boton('Cerrar')).toBeDisabled()
    soltar()
    expect(await ventana().findByText(/Máximo: \$ 1/)).toBeVisible()
    expect(boton('Cerrar')).toBeEnabled()
  })
})
