/** La fecha se escribe y se lee día/mes/año, sin depender del idioma del navegador. */
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { CampoFecha } from '../src/componentes/CampoFecha.tsx'
import { EntradaFecha } from '../src/componentes/EntradaFecha.tsx'
import { completarFecha, leerFecha } from '../src/lib/fechas.ts'

describe('leer', () => {
  it.each([
    ['04/01/2027', '2027-01-04'], ['4/1/2027', '2027-01-04'], ['4-1-2027', '2027-01-04'], ['4.1.2027', '2027-01-04'], [' 4 1 2027 ', '2027-01-04'], ['04012027', '2027-01-04'], ['2027-01-04', '2027-01-04'], ['29/02/2028', '2028-02-29'], ['31/12/1899', '1899-12-31'],
    ['', null], ['4/1', null], ['4/1/27', null], ['4/1/202', null], ['31/02/2027', null], ['29/02/2027', null], ['01/13/2027', null], ['00/01/2027', null], ['4/1/0202', null], ['hoy', null],
  ])('«%s» → %s', (t, f) => expect(leerFecha(t)).toBe(f))
  it.each([
    ['4/1/27', undefined, '2027-01-04'], ['040127', undefined, '2027-01-04'], ['14/3/78', '2027-01-04', '1978-03-14'], ['14/3/20', '2027-01-04', '2020-03-14'], ['4/1/2027', undefined, '2027-01-04'], ['4/1', undefined, null], ['31/2/27', undefined, null],
  ])('al salir, «%s» con tope %s → %s', (t, max, f) => expect(completarFecha(t, max)).toBe(f))
})

describe('el campo', () => {
  function Prueba({ inicial = '2027-01-04' }: { inicial?: string }) {
    const [v, setV] = useState(inicial)
    return <><label htmlFor="x">Día</label><EntradaFecha id="x" valor={v} alCambiar={setV} /><output>{v || 'nada'}</output><button onClick={() => setV('2027-02-10')}>Otra</button></>
  }
  const campo = () => screen.getByLabelText('Día')
  const sale = () => screen.getByRole('status').textContent

  it('se escribe encima con el día primero, y se acomoda al salir', async () => {
    const u = userEvent.setup()
    render(<Prueba />)
    expect(campo()).toHaveValue('04/01/2027')
    await u.click(campo())
    await u.keyboard('5/2/2027')
    expect(sale()).toBe('2027-02-05')
    await u.tab()
    expect(campo()).toHaveValue('05/02/2027')
  })
  it('a medio escribir o imposible no es ninguna fecha, queda a la vista y marcada', async () => {
    const u = userEvent.setup()
    render(<Prueba />)
    await u.click(campo())
    await u.keyboard('31/02/2027')
    await u.tab()
    expect(sale()).toBe('nada')
    expect(campo()).toHaveValue('31/02/2027')
    expect(campo()).toBeInvalid()
    await u.click(screen.getByRole('button', { name: 'Otra' }))
    expect(campo()).toHaveValue('10/02/2027')
    expect(campo()).toBeValid()
  })
  it('la del calendario se ve igual, con el día primero', () => {
    render(<Prueba />)
    fireEvent.change(campo().parentElement!.querySelector('input[type=date]')!, { target: { value: '2027-03-09' } })
    expect(campo()).toHaveValue('09/03/2027')
    expect(sale()).toBe('2027-03-09')
  })
})

it('en la planilla, lo escrito se aplica con Enter o al salir; lo del calendario, en el momento', async () => {
  const u = userEvent.setup()
  const cambio = vi.fn()
  function Prueba() {
    const [v, setV] = useState('2027-03-01')
    return <CampoFecha etiqueta="Desde" valor={v} alCambiar={(f) => { cambio(f); setV(f) }} />
  }
  render(<Prueba />)
  const campo = screen.getByLabelText('Desde')
  await u.click(campo)
  await u.keyboard('15/03/2027')
  expect(cambio).not.toHaveBeenCalled()
  await u.keyboard('{Enter}')
  expect(cambio.mock.calls).toEqual([['2027-03-15']])
  await u.clear(campo)
  await u.tab()
  expect(campo).toHaveValue('15/03/2027')
  fireEvent.change(campo.parentElement!.querySelector('input[type=date]')!, { target: { value: '2027-04-02' } })
  expect(cambio.mock.calls).toEqual([['2027-03-15'], ['2027-04-02']])
  await u.click(campo)
  await u.keyboard('5/4/27')
  await u.tab()
  expect(cambio).toHaveBeenLastCalledWith('2027-04-05')
})
