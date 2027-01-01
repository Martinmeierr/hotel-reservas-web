import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { conMayuscula } from '../src/lib/texto.ts'
import { montar } from './ayuda.tsx'

describe('conMayuscula', () => {
  it.each([
    ['pintura del baño', 'Pintura del baño'], ['ángel', 'Ángel'], ['ñandú', 'Ñandú'], ['Ya estaba', 'Ya estaba'], ['ANA', 'ANA'],
    ['  ana', '  Ana'], ['¿por qué?', '¿Por qué?'], ['2 camas', '2 camas'], ['-sin cargo', '-sin cargo'], ['ana maría', 'Ana maría'], ['', ''], ['a', 'A'],
  ])('«%s» → «%s»', (a, b) => expect(conMayuscula(a)).toBe(b))
})

describe('los campos de texto empiezan con mayúscula', () => {
  const dialogo = () => within(screen.getByRole('dialog'))

  it('en la reserva: nombre, apellido y notas sí; teléfono y código externo quedan como se escriben', async () => {
    const t = montar()
    const { id } = t.reservar({})
    t.abrir()
    await t.usuario.click((await screen.findAllByRole('button', { name: /Ana Prueba/ }))[0]!)
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Editar' }))
    const poner = async (campo: RegExp, texto: string) => {
      const c = await dialogo().findByLabelText(campo)
      await t.usuario.clear(c)
      await t.usuario.type(c, texto)
      return c
    }
    expect(await poner(/^Nombre/, 'juana inés')).toHaveValue('Juana inés')
    expect(await poner(/^Apellido/, 'de la prueba')).toHaveValue('De la prueba')
    expect(await poner(/^Notas/, 'llega tarde')).toHaveValue('Llega tarde')
    expect(await poner(/^Teléfono/, 'int. 4')).toHaveValue('int. 4')
    expect(await poner(/^Código/, 'abc1')).toHaveValue('abc1')
    await t.usuario.click(dialogo().getByRole('button', { name: /^Guardar/ }))
    await waitFor(() => expect(t.llamar('GET', `/api/reservas/${id}`)).toMatchObject({ nombre: 'Juana inés', apellido: 'De la prueba', notas: 'Llega tarde', codigo_externo: 'abc1' }))
  })

  it('lo guardado en minúscula se abre como está y no cuenta como un cambio', async () => {
    const t = montar()
    t.reservar({ nombre: 'pedro viejo' })
    t.abrir()
    await t.usuario.click((await screen.findAllByRole('button', { name: /pedro viejo/ }))[0]!)
    await t.usuario.click(await dialogo().findByRole('button', { name: 'Editar' }))
    expect(await dialogo().findByLabelText(/^Nombre/)).toHaveValue('pedro viejo')
    await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
    // Sin nada cargado vuelve al detalle, sin preguntar.
    expect(await dialogo().findByRole('button', { name: 'Editar' })).toBeVisible()
  })

  it('en el motivo, los tipos, las mucamas y los reclamos', async () => {
    const t = montar({ ruta: '#/habitaciones' })
    t.abrir()
    const probar = async (boton: string, campo: string) => {
      await t.usuario.click(await screen.findByRole('button', { name: boton }))
      const c = await dialogo().findByLabelText(campo)
      await t.usuario.type(c, 'élida')
      expect(c).toHaveValue('Élida')
      await t.usuario.clear(c)
      await t.usuario.click(dialogo().getByRole('button', { name: 'Cerrar' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
    await probar('Bloquear por fechas', 'Motivo')
    await probar('Tipos de habitación', 'Tipo nuevo')
    location.hash = '#/limpieza'
    await probar('Mucamas', 'Mucama nueva')
    location.hash = '#/reclamos'
    await probar('+ Nuevo reclamo', 'Qué pasa')
  })

  it('al agregar una letra adelante, el cursor no salta al final; y un acento a medio escribir se corrige al terminar', async () => {
    const t = montar({ ruta: '#/reclamos' })
    t.abrir()
    await t.usuario.click(await screen.findByRole('button', { name: '+ Nuevo reclamo' }))
    const c = await dialogo().findByLabelText<HTMLTextAreaElement>('Qué pasa')
    await t.usuario.type(c, 'Zapatos')
    await t.usuario.type(c, 'a', { initialSelectionStart: 0, initialSelectionEnd: 0 })
    expect(c).toHaveValue('AZapatos')
    expect(c.selectionStart).toBe(1)
    await t.usuario.clear(c)
    fireEvent.compositionStart(c)
    fireEvent.input(c, { target: { value: 'á' }, isComposing: true })
    expect(c, 'a medio componer no se toca').toHaveValue('á')
    fireEvent.compositionEnd(c)
    expect(c).toHaveValue('Á')
  })
})
