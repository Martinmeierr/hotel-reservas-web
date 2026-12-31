import { Description, Field, Listbox, ListboxButton, ListboxOption, ListboxOptions, Portal } from '@headlessui/react'
import { useId, useRef, useSyncExternalStore, type KeyboardEvent, type Ref } from 'react'
import { Icono } from './Iconos.tsx'

export interface Opcion {
  valor: string
  texto: string
  /** Por qué no se puede elegir. */
  motivo?: string | undefined
  deshabilitada?: boolean | undefined
}

interface Props {
  id?: string
  valor: string
  opciones: Opcion[]
  alCambiar: (valor: string) => void
  /** Lo que se lee cuando no hay nada elegido. */
  vacio?: string
  disabled?: boolean | undefined
  invalido?: boolean | undefined
  error?: string | undefined
  'aria-label'?: string
  ref?: Ref<HTMLElement>
}

const dedo = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null
const suscribir = (f: () => void) => {
  dedo?.addEventListener('change', f)
  return () => dedo?.removeEventListener('change', f)
}
const conDedo = () => dedo?.matches ?? false

const conMotivo = ({ texto, motivo }: Opcion) => (motivo ? `${texto} (${motivo.charAt(0).toLowerCase()}${motivo.slice(1)})` : texto)

/** En la capa superior, la lista no la recorta ningún contenedor con scroll. */
function alMontarLista(lista: HTMLElement | null) {
  if (!lista) return
  // La biblioteca mide el campo recién en el cuadro siguiente: sin esto, la lista parpadea angosta.
  const campo = document.getElementById(lista.getAttribute('aria-labelledby') ?? '')
  lista.style.minWidth = `${campo?.offsetWidth ?? 0}px`
  if (typeof lista.showPopover === 'function' && !lista.matches(':popover-open')) lista.showPopover()
}

/** La biblioteca, con Enter en el campo cerrado, envía el formulario: acá abre la lista, como Espacio y la flecha. */
function abrirConEnter(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Enter') return
  e.preventDefault()
  e.currentTarget.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
}

/** El único desplegable del sistema. Con el dedo abre el del teléfono; el campo cerrado se ve igual. */
export function Selector({ id: propio, valor, opciones, alCambiar, vacio = '', disabled, invalido, error, 'aria-label': nombre, ref }: Props) {
  const generado = useId()
  const id = propio ?? generado
  const tactil = useSyncExternalStore(suscribir, conDedo)
  const elegida = opciones.find((o) => o.valor === valor)
  // Un diálogo modal deja inerte todo lo de afuera: la lista se monta adentro.
  const destino = useRef<HTMLElement | null>(null)
  const mal = invalido || Boolean(error) || undefined
  const idError = error ? `${id}-error` : undefined
  const mensaje = error && <p id={idError} className="selector-error">{error}</p>

  if (tactil) {
    return (
      <>
        <span className="selector-nativo">
          <select
            ref={ref as Ref<HTMLSelectElement>} id={id} className="selector" value={valor} disabled={disabled}
            aria-label={nombre} aria-invalid={mal} aria-describedby={idError} data-vacio={elegida ? undefined : ''}
            onChange={(e) => alCambiar(e.target.value)}
          >
            {!elegida && <option value={valor} disabled hidden>{vacio}</option>}
            {opciones.map((o) => <option key={o.valor} value={o.valor} disabled={o.deshabilitada}>{conMotivo(o)}</option>)}
          </select>
          <Icono de="abajo" />
        </span>
        {mensaje}
      </>
    )
  }

  return (
    <Field className="selector-caja" ref={(caja: HTMLElement | null) => { destino.current = caja && (caja.closest('dialog') ?? document.body) }}>
      <Portal.Group target={destino}>
        <Listbox value={valor} onChange={alCambiar} disabled={disabled ?? false}>
          <ListboxButton
            ref={ref as Ref<HTMLButtonElement>} id={id} className="selector" aria-label={nombre} aria-invalid={mal}
            data-vacio={elegida ? undefined : ''}
            onKeyDown={abrirConEnter}
          >
            {/* El nombre del campo es su etiqueta: el valor se anuncia como descripción. */}
            <Description as="span" className="selector-valor">{elegida?.texto ?? vacio}</Description>
            <Icono de="abajo" />
          </ListboxButton>
          <ListboxOptions ref={alMontarLista} popover="manual" className="selector-lista" modal={false} anchor={{ to: 'bottom start', gap: 6, padding: 8 }}>
            {opciones.map((o) => (
              <ListboxOption key={o.valor} value={o.valor} disabled={o.deshabilitada ?? false} className="selector-opcion">
                {({ selected }) => (
                  <>
                    <span className="selector-texto">{o.texto}</span>
                    {o.motivo && <>{' '}<small>{o.motivo}</small></>}
                    {selected && <Icono de="tilde" />}
                  </>
                )}
              </ListboxOption>
            ))}
          </ListboxOptions>
        </Listbox>
      </Portal.Group>
      {error && <Description className="selector-error">{error}</Description>}
    </Field>
  )
}
