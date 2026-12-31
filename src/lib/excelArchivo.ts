import type { Reserva } from '../api/tipos.ts'
import { COLUMNAS, textoSeguro, type Hoja } from './excel.ts'

/** Este módulo se carga recién cuando alguien importa o exporta. */
const MAX_MEGAS = 5

/** Descomprimido. Un .xlsx chico puede esconder gigas. */
const MAX_DESCOMPRIMIDO = 150 * 1024 * 1024

export interface HojaLeida { nombre: string; hoja: Hoja }

/**
 * La librería da por vacía una celda con error de fórmula, y una seña perdida así pasa inadvertida.
 * Se marcan como texto para que lleguen como «#REF!». El archivo se rearma sin comprimir, sólo en memoria.
 */
async function mostrarErrores(archivo: File): Promise<Uint8Array<ArrayBuffer>> {
  const { strFromU8, strToU8, unzipSync, zipSync } = await import('fflate')
  let total = 0
  const partes = unzipSync(new Uint8Array(await archivo.arrayBuffer()), {
    filter: (f) => {
      total += f.originalSize
      if (total > MAX_DESCOMPRIMIDO) throw new Error('demasiado grande')
      return /\.(xml|rels)$/.test(f.name)
    },
  })
  for (const [ruta, datos] of Object.entries(partes)) {
    if (!/^\/?xl\/worksheets\/[^/]+\.xml$/.test(ruta)) continue
    // latin1 de ida y de vuelta: no toca los demás bytes.
    const xml = strFromU8(datos, true)
    const nuevo = xml.replace(/(<(?:\w+:)?c\s[^>]*?\bt=)(["'])e\2/g, '$1$2str$2')
    if (nuevo !== xml) partes[ruta] = strToU8(nuevo, true)
  }
  return zipSync(partes, { level: 0 })
}

/** Las hojas que tienen algo. */
export async function leerArchivo(archivo: File): Promise<HojaLeida[]> {
  if (archivo.size > MAX_MEGAS * 1024 * 1024) throw new Error(`El archivo pesa más de ${MAX_MEGAS} MB. Dejá sólo la hoja de reservas y probá de nuevo.`)
  // La versión de un solo hilo: la común abre un worker desde blob: con archivos grandes, y la CSP no lo permite.
  const { default: leer } = await import('read-excel-file/universal-single-thread')
  let hojas
  try {
    hojas = await leer(await mostrarErrores(archivo))
  } catch (e) {
    console.warn('No se pudo leer el Excel:', e instanceof Error ? e.message : e)
    throw new Error('No se pudo leer el archivo. Tiene que ser un Excel .xlsx; si es .xls, abrilo y guardalo como .xlsx.', { cause: e })
  }
  const llenas = hojas.filter((h) => h.data.some((f) => f.some((c) => c !== null && c !== '')))
  if (!llenas.length) throw new Error('El archivo no tiene ninguna hoja con datos.')
  return llenas.map((h) => ({ nombre: h.sheet, hoja: h.data }))
}

export async function armarArchivo(reservas: Reserva[]): Promise<Blob> {
  const { default: escribir } = await import('write-excel-file/browser')
  const encabezado = COLUMNAS.map((c) => ({ value: c.titulo, fontWeight: 'bold' as const }))
  const filas = reservas.map((r) =>
    COLUMNAS.map((c) => {
      const v = c.valor(r)
      if (v === null || v === '') return null
      if (c.tipo === 'fecha') return { type: Date, value: new Date(`${v}T00:00:00Z`), format: 'dd/mm/yyyy' }
      if (c.tipo === 'numero') return { type: Number, value: Number(v), format: c.titulo === 'Noches' ? '0' : '#,##0' }
      return { type: String, value: textoSeguro(String(v)) }
    }),
  )
  return escribir([encabezado, ...filas], { columns: COLUMNAS.map((c) => ({ width: c.ancho })), stickyRowsCount: 1, sheet: 'Reservas' }, { worker: false }).toBlob()
}

export function descargar(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
