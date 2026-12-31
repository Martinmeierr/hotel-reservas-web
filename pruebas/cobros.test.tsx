import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { montar, elegir } from './ayuda.tsx'
import type { Medio } from '../src/api/tipos.ts'
import { nombreMedio } from '../src/lib/textos.ts'

const dialogo = () => within(screen.getByRole('dialog'))
interface Cuerpo { operacion: string; importe: number; medio: string }

async function escena() {
  const t = montar()
  const { id } = t.reservar({})
  const abrirDetalle = async () => {
    await t.usuario.click((await screen.findAllByRole('button', { name: /Ana Prueba/ }))[0]!)
    await screen.findByRole('dialog')
    await dialogo().findByText('Huésped')
  }
  t.abrir()
  await abrirDetalle()
  return {
    ...t, id, abrirDetalle,
    cobros: () => t.pedidos.filter((p) => p.metodo === 'POST' && p.ruta.endsWith('/pagos')).map((p) => p.cuerpo as Cuerpo),
    pagado: () => t.llamar<{ pagado: number }>('GET', `/api/reservas/${id}`).pagado,
    async cobrar(importe: string, medio = 'efectivo') {
      const campo = await dialogo().findByLabelText('Registrar pago ($)')
      await t.usuario.clear(campo)
      await t.usuario.type(campo, importe)
      await elegir(t.usuario, dialogo().getByLabelText('Medio'), nombreMedio(medio as Medio))
      await t.usuario.click(dialogo().getByRole('button', { name: 'Registrar pago' }))
    },
    /** El próximo cobro falla así; `entra` dice si igual quedó guardado. */
    fallar(estado: number, entra: boolean) {
      t.control.interceptar = (metodo, ruta) => {
        if (metodo !== 'POST' || !ruta.endsWith('/pagos')) return undefined
        t.control.interceptar = undefined
        if (entra) t.llamar(metodo, ruta, t.pedidos.at(-1)?.cuerpo)
        if (estado === 0) throw new TypeError('Failed to fetch')
        return { estado, cuerpo: { error: 'x', mensaje: 'Falló el cobro.' } }
      }
    },
  }
}
const DUDA = /No sabemos si el pago de \$\s20\.000 por Transferencia se registró/

describe('cobro con resultado incierto', () => {
  it.each([['se corta la red', 0], ['el servidor falla', 503]])('%s: queda a la vista, sobrevive a cerrar el detalle, y verificar no duplica', async (_, estado) => {
    const t = await escena()
    t.fallar(estado, true)
    await t.cobrar('20000', 'transferencia')
    expect(await dialogo().findByText(DUDA)).toBeVisible()
    // Aunque el saldo ya se haya actualizado, no se puede cargar otro cobro.
    await waitFor(() => expect(dialogo().getAllByText(/\$\s30\.000/)[0]).toBeVisible())
    expect(dialogo().queryByLabelText('Registrar pago ($)')).toBeNull()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
    await t.abrirDetalle()
    expect(dialogo().getByText(DUDA)).toBeVisible()

    await t.usuario.click(dialogo().getByRole('button', { name: 'Verificar y registrar' }))
    expect(await dialogo().findByLabelText('Registrar pago ($)')).toHaveValue('30.000')
    expect(t.cobros()[1]).toEqual(t.cobros()[0])
    expect(t.pagado()).toBe(20000)

    // Un cobro igual, después, es otro cobro.
    await t.cobrar('20000', 'transferencia')
    await waitFor(() => expect(t.pagado()).toBe(40000))
    expect(t.cobros()[2]?.operacion).not.toBe(t.cobros()[0]?.operacion)
  })

  it('verificar registra el pago si no había entrado', async () => {
    const t = await escena()
    t.fallar(0, false)
    await t.cobrar('20000', 'transferencia')
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Verificar y registrar' }))
    await waitFor(() => expect(t.pagado()).toBe(20000))
    expect(dialogo().queryByText(DUDA)).toBeNull()
  })

  it('si verificar vuelve a fallar, sigue pendiente', async () => {
    const t = await escena()
    t.fallar(0, false)
    await t.cobrar('20000', 'transferencia')
    const verificar = await dialogo().findByRole('button', { name: 'Verificar y registrar' })
    t.fallar(503, false)
    await t.usuario.click(verificar)
    await waitFor(() => expect(t.cobros()).toHaveLength(2))
    expect(await dialogo().findByText(DUDA)).toBeVisible()
    await waitFor(() => expect(dialogo().getByRole('button', { name: 'Verificar y registrar' })).toBeEnabled())
    await t.usuario.click(dialogo().getByRole('button', { name: 'Verificar y registrar' }))
    await waitFor(() => expect(t.pagado()).toBe(20000))
  })

  it('descartar pide mirar la lista, y el cobro siguiente es otro', async () => {
    const t = await escena()
    t.fallar(0, true)
    await t.cobrar('20000', 'transferencia')
    await dialogo().findByText(DUDA)
    expect(dialogo().getByText(/mirá la lista de pagos/i)).toBeVisible()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Descartar' }))
    expect(dialogo().getByText(DUDA)).toBeVisible()
    await t.confirmar(/Tocá de nuevo/)
    expect(dialogo().queryByText(DUDA)).toBeNull()
    await t.cobrar('20000', 'transferencia')
    await waitFor(() => expect(t.pagado()).toBe(40000))
    expect(t.cobros()[1]?.operacion).not.toBe(t.cobros()[0]?.operacion)
  })

  it('un rechazo del servidor no deja nada pendiente', async () => {
    const t = await escena()
    t.fallar(409, false)
    await t.cobrar('20000', 'transferencia')
    expect(await dialogo().findByText('Falló el cobro.')).toBeVisible()
    expect(dialogo().queryByText(/No sabemos/)).toBeNull()
    await t.usuario.click(dialogo().getByRole('button', { name: 'Registrar pago' }))
    await waitFor(() => expect(t.pagado()).toBe(20000))
    expect(t.cobros()[1]?.operacion).not.toBe(t.cobros()[0]?.operacion)
  })
})
