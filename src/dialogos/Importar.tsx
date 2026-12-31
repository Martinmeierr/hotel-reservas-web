import { useMemo, useRef, useState } from 'react'
import { esIncierto, mensajeDe } from '../api/cliente.ts'
import { simularImportacion, useImportar } from '../api/consultas.ts'
import type { Rechazo, ResultadoImportar } from '../api/tipos.ts'
import { avisar } from '../componentes/avisos.ts'
import { BotonCancelar, Dialogo } from '../componentes/Dialogo.tsx'
import { Campo } from '../componentes/Partes.tsx'
import { Selector } from '../componentes/Selector.tsx'
import { buscarEncabezado, CAMPOS, columnaPorNoche, leerFilas, leerTexto, mapearColumnas, MAX_FILAS, OBLIGATORIOS, type Campo as CampoExcel, type Hoja, type Mapeo } from '../lib/excel.ts'
import { cargar } from '../lib/cargar.ts'
import { corta } from '../lib/fechas.ts'
import { pesos } from '../lib/plata.ts'
import { plural } from '../lib/texto.ts'
import { nombreCompleto, nombreDesayuno, nombreEstacionamiento, SIN_CARGAR } from '../lib/textos.ts'

interface Archivo { nombre: string; hojas: { nombre: string; hoja: Hoja }[]; elegida: number; hoja: Hoja; encabezado: number }
/** Qué hacer con una columna de precio por noche cuando no hay monto total. */
type PorNoche = 'multiplicar' | 'ignorar' | null

const precioNoche = (a: Archivo) => columnaPorNoche(a.hoja[a.encabezado] ?? [])
const hayDuda = (a: Archivo, m: Mapeo) => m.monto === undefined && precioNoche(a) >= 0

const letra = (i: number): string => (i < 26 ? '' : letra(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26))

function Rechazadas({ lista }: { lista: Rechazo[] }) {
  if (!lista.length) return null
  return (
    <div className="rechazos" tabIndex={0} role="region" aria-label="Filas rechazadas">
      <table>
        <thead><tr><th>Fila del Excel</th><th>Por qué no entra</th></tr></thead>
        <tbody>{lista.map((r, i) => <tr key={i}><td>{r.fila}</td><td className="wr">{r.motivo}</td></tr>)}</tbody>
      </table>
    </div>
  )
}

export function Importar({ alCerrar }: { alCerrar: () => void }) {
  const [archivo, setArchivo] = useState<Archivo | null>(null)
  const [mapeo, setMapeo] = useState<Mapeo>({})
  const [porNoche, setPorNoche] = useState<PorNoche>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState('')
  const [previa, setPrevia] = useState<ResultadoImportar | null>(null)
  const [final, setFinal] = useState<ResultadoImportar | null>(null)
  const pedido = useRef(0)
  const importar = useImportar()

  const leer = (a: Archivo, m: Mapeo, p: PorNoche) => leerFilas(a.hoja, a.encabezado, m, p === 'multiplicar' ? precioNoche(a) : undefined)
  const lectura = useMemo(() => (archivo ? leer(archivo, mapeo, porNoche) : null), [archivo, mapeo, porNoche])
  const faltan = OBLIGATORIOS.filter((c) => mapeo[c] === undefined)
  const columnas = archivo ? Math.max(0, ...archivo.hoja.map((f) => f.length)) : 0
  const titulo = (i: number) => {
    const t = archivo && archivo.encabezado >= 0 ? leerTexto(archivo.hoja[archivo.encabezado]?.[i] ?? null) : ''
    return `${letra(i)}${t && ` · ${t}`}`
  }

  /** Junta las filas que no se entienden acá con las que rechaza el servidor. */
  const juntar = (local: Rechazo[], r: ResultadoImportar): ResultadoImportar => ({ importadas: r.importadas, rechazadas: [...local, ...r.rechazadas].sort((a, b) => a.fila - b.fila) })

  async function simular(a: Archivo, m: Mapeo, p: PorNoche) {
    const n = ++pedido.current
    setPrevia(null)
    setError('')
    setOcupado('')
    if (OBLIGATORIOS.some((c) => m[c] === undefined) || (hayDuda(a, m) && !p)) return
    const l = leer(a, m, p)
    if (l.filas.length > MAX_FILAS) return setError(`Son ${l.filas.length} filas y el máximo es ${MAX_FILAS}. Partí el archivo en dos.`)
    if (!l.filas.length) return l.rechazadas.length ? setPrevia({ importadas: 0, rechazadas: l.rechazadas }) : setError('La hoja no tiene filas con datos.')
    setOcupado('Controlando las filas…')
    try {
      const r = await simularImportacion(l.filas)
      if (n === pedido.current) setPrevia(juntar(l.rechazadas, r))
    } catch (e) {
      if (n === pedido.current) setError(mensajeDe(e))
    } finally {
      if (n === pedido.current) setOcupado('')
    }
  }

  async function elegir(f: File | undefined) {
    if (!f) return
    const n = ++pedido.current
    setArchivo(null)
    setPrevia(null)
    setError('')
    setOcupado('Leyendo el archivo…')
    try {
      const { leerArchivo } = await cargar(() => import('../lib/excelArchivo.ts'))
      const hojas = await leerArchivo(f)
      if (n !== pedido.current) return
      await elegirHoja(f.name, hojas, Math.max(0, hojas.findIndex((h) => buscarEncabezado(h.hoja) >= 0)))
    } catch (e) {
      if (n === pedido.current) {
        setError(mensajeDe(e))
        setOcupado('')
      }
    }
  }

  async function elegirHoja(nombre: string, hojas: Archivo['hojas'], elegida: number) {
    const hoja = hojas[elegida]?.hoja ?? []
    const encabezado = buscarEncabezado(hoja)
    const a = { nombre, hojas, elegida, hoja, encabezado }
    const m = encabezado >= 0 ? mapearColumnas(hoja[encabezado] ?? []) : {}
    setArchivo(a)
    setMapeo(m)
    setPorNoche(null)
    await simular(a, m, null)
  }

  function confirmar() {
    if (!lectura || importar.isPending) return
    setError('')
    importar.mutate(lectura.filas, {
      onSuccess: (r) => {
        setFinal(juntar(lectura.rechazadas, r))
        avisar(`Se importaron ${plural(r.importadas, 'reserva')}`)
      },
      onError: (e) => setError(`${mensajeDe(e)} Podés volver a importar el mismo archivo: lo que ya entró no se duplica.`),
    })
  }

  const otras = archivo?.hojas.filter((_, i) => i !== archivo.elegida).map((h) => h.nombre) ?? []
  const duda = archivo && hayDuda(archivo, mapeo) ? leerTexto(archivo.hoja[archivo.encabezado]?.[precioNoche(archivo)] ?? null) : ''
  const resolver = (p: PorNoche) => {
    setPorNoche(p)
    if (archivo) void simular(archivo, mapeo, p)
  }
  const muestra = duda && !porNoche ? [] : lectura?.filas.slice(0, 5) ?? []
  return (
    <Dialogo
      tipo="importar" tamano="l" titulo="Importar desde Excel" alCerrar={alCerrar} ocupado={importar.isPending}
      sinGuardar={!final && (archivo !== null || ocupado !== '')} incierto={importar.isError && esIncierto(importar.error) ? 'revisá Reservas' : undefined} resumen={archivo?.nombre ?? ''}
    >
      <div className="mdl-b">
        {final ? (
          <>
            <div className="msg" role="status"><b>Se importaron {plural(final.importadas, 'reserva')}.</b> {final.rechazadas.length ? `${plural(final.rechazadas.length, 'fila')} no ${final.rechazadas.length === 1 ? 'entró' : 'entraron'}.` : 'No se rechazó ninguna fila.'}</div>
            <Rechazadas lista={final.rechazadas} />
          </>
        ) : (
          <>
            <Campo etiqueta="Archivo .xlsx con las reservas" ayuda="Primero se muestra qué va a pasar. No se guarda nada hasta que confirmes.">
              {(id) => (
                <input
                  id={id} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={importar.isPending}
                  onChange={(e) => {
                    void elegir(e.target.files?.[0])
                    // Permite volver a elegir el mismo archivo después de corregirlo.
                    e.target.value = ''
                  }}
                />
              )}
            </Campo>
            {archivo && archivo.hojas.length > 1 && (
              <>
                <Campo etiqueta="Hoja">
                  {(id) => (
                    <Selector
                      id={id} valor={String(archivo.elegida)} disabled={importar.isPending}
                      alCambiar={(i) => void elegirHoja(archivo.nombre, archivo.hojas, Number(i))} opciones={archivo.hojas.map((h, i) => ({ valor: String(i), texto: h.nombre }))}
                    />
                  )}
                </Campo>
                <div className="msg info"><b>Se importa una hoja por vez.</b> {otras.join(', ')} no {otras.length === 1 ? 'entra' : 'entran'} ahora: para cargarlas, repetí la importación.</div>
              </>
            )}
            {archivo && (
              <>
                <h3>Columnas de «{archivo.nombre}»</h3>
                {archivo.encabezado < 0 && <div className="msg info"><b>No encontré los títulos de las columnas.</b> Indicá cuál es cada una.</div>}
                <div className="mdl-g">
                  {(Object.keys(CAMPOS) as CampoExcel[]).filter((c) => c !== 'apellido' || mapeo.apellido !== undefined || archivo.encabezado < 0).map((c) => (
                    <Campo key={c} etiqueta={CAMPOS[c] + (OBLIGATORIOS.includes(c) ? ' *' : '')}>
                      {(id) => (
                        <Selector
                          id={id} valor={String(mapeo[c] ?? '')} disabled={importar.isPending} error={faltan.includes(c) ? 'Elegí la columna' : undefined}
                          opciones={[{ valor: '', texto: 'No está' }, ...Array.from({ length: columnas }, (_, i) => ({ valor: String(i), texto: titulo(i) }))]}
                          alCambiar={(v) => {
                            const m = { ...mapeo }
                            if (v === '') delete m[c]
                            else m[c] = Number(v)
                            setMapeo(m)
                            void simular(archivo, m, porNoche)
                          }}
                        />
                      )}
                    </Campo>
                  ))}
                </div>
                {duda && (
                  <div className={porNoche ? 'msg info' : 'msg bad'} role="status">
                    <b>No hay un monto total, pero sí «{duda}».</b> Parece el precio de una noche. ¿Qué hacemos? Si en realidad es el total, indicalo arriba en «Monto».
                    <div className="botones">
                      <button type="button" className="btn sm" aria-pressed={porNoche === 'multiplicar'} disabled={importar.isPending} onClick={() => resolver('multiplicar')}>Multiplicar por las noches</button>
                      <button type="button" className="btn sm" aria-pressed={porNoche === 'ignorar'} disabled={importar.isPending} onClick={() => resolver('ignorar')}>Ignorar esa columna</button>
                    </div>
                  </div>
                )}
                {mapeo.monto === undefined && porNoche !== 'multiplicar' && (!duda || porNoche) && <div className="msg info"><b>Sin columna de monto.</b> Las reservas entran con monto {pesos(0)}.</div>}
                {faltan.length > 0 && <div className="msg bad" role="status"><b>Falta indicar columnas:</b> {faltan.map((c) => CAMPOS[c]).join(', ')}.</div>}
                {faltan.length === 0 && muestra.length > 0 && (
                  <div className="tw">
                    <table aria-label="Vista previa">
                      <thead><tr><th>Hab.</th><th>Nombre</th><th>Entrada</th><th>Salida</th><th className="n">Monto</th><th className="n">Seña</th><th>Desayuno</th><th>Estacionamiento</th></tr></thead>
                      <tbody>{muestra.map((f) => <tr key={f.fila}><td>{f.habitacion}</td><td className="wr">{nombreCompleto({ nombre: f.nombre, apellido: f.apellido ?? '' })}</td><td>{corta(f.entrada)}</td><td>{corta(f.salida)}</td><td className="n">{pesos(f.monto ?? 0)}</td><td className="n">{pesos(f.sena ?? 0)}</td><td>{nombreDesayuno(f.desayuno, f.desayuno_personas) || SIN_CARGAR}</td><td>{nombreEstacionamiento(f.estacionamiento) || SIN_CARGAR}</td></tr>)}</tbody>
                    </table>
                  </div>
                )}
              </>
            )}
            {previa && <Rechazadas lista={previa.rechazadas} />}
          </>
        )}
      </div>
      <div className="mdl-f">
        {!final && (
          <div className="mdl-sum">
            <div role="status">
              {(ocupado || importar.isPending) && <div className="info"><b>{importar.isPending ? 'Importando…' : ocupado}</b></div>}
              {previa && !importar.isPending && (
                <div className={previa.importadas ? 'ok' : 'bad'}><b>{previa.importadas ? `Van a entrar ${plural(previa.importadas, 'reserva')}.` : 'No entra ninguna fila.'}</b> {previa.rechazadas.length > 0 && `${plural(previa.rechazadas.length, 'fila')} con problemas, en la lista.`}</div>
              )}
            </div>
            {error && <div className="bad" role="alert"><b>No se pudo.</b> {error}</div>}
          </div>
        )}
        {final ? (
          <button type="button" className="cta" onClick={alCerrar}>Listo</button>
        ) : (
          <>
            <BotonCancelar disabled={importar.isPending} />
            <button type="button" className="cta" disabled={!previa?.importadas || importar.isPending} onClick={confirmar}>{previa?.importadas ? `Importar ${plural(previa.importadas, 'reserva')}` : 'Importar'}</button>
          </>
        )}
      </div>
    </Dialogo>
  )
}
