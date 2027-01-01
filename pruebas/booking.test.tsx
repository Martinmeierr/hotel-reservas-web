/** «Booking» como origen propio: al importar, al exportar y en el filtro de Reservas. La lectura de la celda está en excel.test.ts. */
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Reserva } from '../src/api/tipos.ts'
import { COLUMNAS, leerFilas, mapearColumnas } from '../src/lib/excel.ts'
import { conLaLista, elegir, montar } from './ayuda.tsx'

describe('Booking', () => {
  it('se importa como booking y se exporta como «Booking», que vuelve a leerse igual', () => {
    const t = montar()
    const encabezado = ['Habitación', 'Nombre', 'Entrada', 'Salida', 'Origen']
    const leer = (origen: string | number | null) => leerFilas([encabezado, ['4', 'Ana Prueba', '10/01/2027', '12/01/2027', origen]], 0, mapearColumnas(encabezado)).filas
    t.llamar('POST', '/api/importar', { filas: leer('Booking.com'), simular: false })
    const [guardada] = t.llamar<{ reservas: Reserva[] }>('GET', '/api/exportar').reservas
    expect(guardada?.origen).toBe('booking')
    const texto = COLUMNAS.find((c) => c.titulo === 'Origen')!.valor(guardada!)
    expect(texto).toBe('Booking')
    expect(leer(texto)[0]?.origen).toBe('booking')
  })

  it('se filtra por dónde llegó, junto con el estado', async () => {
    const t = montar({ ruta: '#/reservas' })
    t.reservar({ nombre: 'Ana Prueba', origen: 'booking' })
    t.reservar({ nombre: 'Beto Inventado', habitacion: '5', origen: 'plataforma' })
    t.abrir()
    const filtro = await screen.findByLabelText('Por dónde llegó')
    await conLaLista(t.usuario, filtro, (o) => expect(o.map((x) => x.textContent)).toEqual(['Todos', 'Teléfono', 'WhatsApp', 'Mostrador', 'Booking', 'Plataforma', 'Otro']))
    await screen.findByText('Beto Inventado')
    await elegir(t.usuario, filtro, 'Booking')
    await waitFor(() => expect(screen.queryByText('Beto Inventado')).toBeNull())
    expect(screen.getByText('Ana Prueba')).toBeVisible()
    expect(t.pedidos.at(-1)?.ruta).toBe('/api/reservas?estado=activas&origen=booking')
    await elegir(t.usuario, filtro, 'Todos')
    expect(await screen.findByText('Beto Inventado')).toBeVisible()
  })

  it('el detalle dice que llegó por Booking', async () => {
    const t = montar({ ruta: '#/reservas' })
    t.reservar({ origen: 'booking' })
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: /Abrir la reserva de Ana Prueba/ }))
    const d = within(await screen.findByRole('dialog'))
    expect((await d.findByText('Llegó por')).nextElementSibling).toHaveTextContent('Booking')
  })
})
