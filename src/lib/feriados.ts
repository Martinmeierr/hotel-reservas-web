import { diaSemana, sumarDias } from './fechas.ts'

/**
 * Feriados nacionales de la Argentina, por regla y no por lista: así andan todos los años.
 * - Ley 27.399: art. 1 (cuáles son; el Jueves Santo es día no laborable) y art. 6 (traslados).
 * - Decreto 614/2025: el trasladable que cae sábado o domingo puede moverse, si Jefatura de Gabinete lo dispone.
 */
export interface Feriado { fecha: string; nombre: string }

/** Días no laborables turísticos (art. 7). Los fija el Gobierno cada año: hay que sumarlos acá cuando se publican. */
const PUENTES: Record<string, string[]> = { 2026: ['2026-03-23', '2026-07-10', '2026-12-07'] }
/** Trasladables de fin de semana que el Gobierno movió: fecha original → nueva. Sin publicar, quedan en su día. */
const MOVIDOS: Record<string, string> = {}

/** La primera que se controló contra las normas. */
const DESDE = 2026

const FIJOS: [string, string][] = [
  ['01-01', 'Año Nuevo'], ['03-24', 'Memoria, Verdad y Justicia'], ['04-02', 'Veteranos de Malvinas'], ['05-01', 'Día del Trabajador'],
  ['05-25', 'Revolución de Mayo'], ['06-20', 'Belgrano'], ['07-09', 'Independencia'], ['12-08', 'Inmaculada Concepción'], ['12-25', 'Navidad'],
]
const TRASLADABLES: [string, string][] = [['06-17', 'Güemes'], ['08-17', 'San Martín'], ['10-12', 'Diversidad Cultural'], ['11-20', 'Soberanía Nacional']]

/** Domingo de Pascua, calendario gregoriano (Meeus). */
export function pascua(a: number): string {
  const [n, s, r] = [a % 19, Math.floor(a / 100), a % 100]
  const h = (19 * n + s - Math.floor(s / 4) - Math.floor((s - Math.floor((s + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (s % 4) + 2 * Math.floor(r / 4) - h - (r % 4)) % 7
  const x = h + l - 7 * Math.floor((n + 11 * h + 22 * l) / 451) + 114
  return `${a}-${String(Math.floor(x / 31)).padStart(2, '0')}-${String((x % 31) + 1).padStart(2, '0')}`
}

/** Martes y miércoles, al lunes anterior; jueves y viernes, al siguiente. */
export function trasladar(f: string): string {
  const d = diaSemana(f)
  return d === 2 || d === 3 ? sumarDias(f, 1 - d) : d === 4 || d === 5 ? sumarDias(f, 8 - d) : (MOVIDOS[f] ?? f)
}

function delAnio(a: number): Feriado[] {
  if (a < DESDE) return []
  const p = pascua(a)
  return [
    ...FIJOS.map(([d, nombre]) => ({ fecha: `${a}-${d}`, nombre })),
    ...TRASLADABLES.map(([d, nombre]) => ({ fecha: trasladar(`${a}-${d}`), nombre })),
    { fecha: sumarDias(p, -48), nombre: 'Carnaval' }, { fecha: sumarDias(p, -47), nombre: 'Carnaval' },
    { fecha: sumarDias(p, -3), nombre: 'Jueves Santo (no laborable)' }, { fecha: sumarDias(p, -2), nombre: 'Viernes Santo' },
    ...(PUENTES[a] ?? []).map((fecha) => ({ fecha, nombre: 'Puente turístico' })),
  ]
}

const anios = (desde: string, hasta: string): number[] => Array.from({ length: Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4)) + 1 }, (_, i) => Number(desde.slice(0, 4)) + i)

/** Los del rango, los dos días incluidos, en orden. Si dos caen el mismo día, van juntos. */
export function feriadosEntre(desde: string, hasta: string): Feriado[] {
  const dias = new Map<string, string>()
  for (const f of anios(desde, hasta).flatMap(delAnio)) {
    if (f.fecha >= desde && f.fecha <= hasta) dias.set(f.fecha, dias.has(f.fecha) ? `${dias.get(f.fecha)} y ${f.nombre}` : f.nombre)
  }
  return [...dias].map(([fecha, nombre]) => ({ fecha, nombre })).sort((a, b) => a.fecha.localeCompare(b.fecha))
}

/** Los años del rango cuyos puentes todavía no están cargados. */
export const sinPuentes = (desde: string, hasta: string): number[] => anios(desde, hasta).filter((a) => a >= DESDE && !PUENTES[a])
