import type { Reserva } from '../api/tipos.ts'
import { COLUMNAS, textoSeguro, type Hoja } from './excel.ts'

/** Este módulo se carga recién cuando alguien importa o exporta. */
const MAX_MEGAS = 5

export async function leerArchivo(archivo: File): Promise<Hoja> {
  if (archivo.size > MAX_MEGAS * 1024 * 1024) throw new Error(`El archivo pesa más de ${MAX_MEGAS} MB. Dejá sólo la hoja de reservas y probá de nuevo.`)
  const { readSheet } = await import('read-excel-file/browser')
  try {
    // Sin workers: la CSP no permite scripts desde blob:.
    return await readSheet(archivo, { worker: false })
  } catch (e) {
    console.warn('No se pudo leer el Excel:', e instanceof Error ? e.message : e)
    throw new Error('No se pudo leer el archivo. Tiene que ser un Excel .xlsx; si es .xls, abrilo y guardalo como .xlsx.', { cause: e })
  }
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
