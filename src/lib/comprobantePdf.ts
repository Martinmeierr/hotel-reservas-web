import fontkit from '@pdf-lib/fontkit'
import titulos from '@fontsource/libre-baskerville/files/libre-baskerville-latin-700-normal.woff?inline'
import titulosExt from '@fontsource/libre-baskerville/files/libre-baskerville-latin-ext-700-normal.woff?inline'
import comun from '@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff?inline'
import comunExt from '@fontsource/source-sans-3/files/source-sans-3-latin-ext-400-normal.woff?inline'
import media from '@fontsource/source-sans-3/files/source-sans-3-latin-600-normal.woff?inline'
import mediaExt from '@fontsource/source-sans-3/files/source-sans-3-latin-ext-600-normal.woff?inline'
import negrita from '@fontsource/source-sans-3/files/source-sans-3-latin-700-normal.woff?inline'
import negritaExt from '@fontsource/source-sans-3/files/source-sans-3-latin-ext-700-normal.woff?inline'
import { degrees, PDFDocument, rgb, setCharacterSpacing, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import { ANCHO } from '../componentes/HojaComprobante.tsx'

/**
 * Arma el PDF copiando lo que ya está dibujado: recorre la hoja, mide cada cosa y la vuelve a trazar.
 * Así el diseño vive en un solo lugar, el CSS. Se carga recién al pedir un PDF.
 * Las letras van dentro del código y no se bajan aparte porque la CSP sólo deja hablar con la API.
 */
const MM = 72 / 25.4
const HOJA: [number, number] = [210 * MM, 99 * MM]
/** De píxeles de la hoja a puntos de PDF. */
const K = HOJA[0] / ANCHO

const LETRAS = { serif: [titulos, titulosExt], comun: [comun, comunExt], media: [media, mediaExt], negrita: [negrita, negritaExt] }
type Letra = keyof typeof LETRAS
interface Archivo { dato: string; pdf?: PDFFont; tiene: Set<number> }

const bytes = (dato: string) => Uint8Array.from(atob(dato.slice(dato.indexOf(',') + 1)), (c) => c.charCodeAt(0))
const px = (s: string) => Number.parseFloat(s) || 0
function letraDe(e: CSSStyleDeclaration): Letra {
  const peso = px(e.fontWeight)
  return e.fontFamily.includes('Baskerville') ? 'serif' : peso >= 700 ? 'negrita' : peso >= 600 ? 'media' : 'comun'
}

function color(css: string) {
  const [r = 0, g = 0, b = 0, a = 1] = (css.match(/[\d.]+/g) ?? []).map(Number)
  return a === 0 ? null : rgb(r / 255, g / 255, b / 255)
}

/** Altura de la letra sobre y bajo la línea de base, en píxeles. */
function metrica(e: CSSStyleDeclaration) {
  const lienzo = document.createElement('canvas').getContext('2d')
  if (!lienzo) throw new Error('El navegador no deja medir el texto. Usá Imprimir y elegí «Guardar como PDF».')
  lienzo.font = `${e.fontWeight} ${e.fontSize} ${e.fontFamily}`
  const m = lienzo.measureText('Hg')
  return { sube: m.fontBoundingBoxAscent, baja: m.fontBoundingBoxDescent }
}

async function aPng(img: HTMLImageElement): Promise<ArrayBuffer> {
  if (!img.complete || !img.naturalWidth) throw new Error('No se pudo cargar una imagen. Recargá la página y probá de nuevo.')
  const c = document.createElement('canvas')
  c.width = img.naturalWidth
  c.height = img.naturalHeight
  c.getContext('2d')?.drawImage(img, 0, 0)
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'))
  if (!b) throw new Error('No se pudo preparar una imagen. Probá de nuevo.')
  return b.arrayBuffer()
}

interface Parte { texto: string; fuente: PDFFont }

export async function armarPdf(hojas: HTMLElement[], titulo: string): Promise<Blob> {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(titulo)
  pdf.setLanguage('es-AR')
  const fuentes = {} as Record<Letra, Archivo[]>
  for (const letra of Object.keys(LETRAS) as Letra[]) fuentes[letra] = LETRAS[letra].map((dato) => ({ dato, tiene: new Set(fontkit.create(bytes(dato)).characterSet) }))
  /** Sólo se incorporan las que se usan. */
  async function incorporar(texto: string, letra: Letra) {
    for (const c of texto) {
      const f = fuentes[letra].find((x) => x.tiene.has(c.codePointAt(0) ?? 0))
      if (!f) throw new Error(`El PDF no puede escribir «${c}». Usá Imprimir y elegí «Guardar como PDF».`)
      // Sin ligaduras: cada letra es una letra, para que se pueda buscar y copiar.
      f.pdf ??= await pdf.embedFont(bytes(f.dato), { subset: true, features: { liga: false, clig: false } })
    }
  }
  /** Parte el texto según qué archivo de la fuente trae cada letra: las menos usadas van en el segundo. */
  function partir(texto: string, letra: Letra): Parte[] {
    const partes: Parte[] = []
    for (const c of texto) {
      const fuente = fuentes[letra].find((x) => x.tiene.has(c.codePointAt(0) ?? 0))?.pdf
      if (!fuente) continue
      const u = partes.at(-1)
      if (u?.fuente === fuente) u.texto += c
      else partes.push({ texto: c, fuente })
    }
    return partes
  }
  const natural = (partes: Parte[], tamano: number) => partes.reduce((s, p) => s + p.fuente.widthOfTextAtSize(p.texto, tamano), 0)
  /** Una vez cada una, aunque haya varias hojas. */
  const imagenes = new Map<string, PDFImage>()
  /** La que ya viene en los datos (la firma) va tal cual, sin pedirla ni redibujarla. */
  async function imagen(img: HTMLImageElement): Promise<PDFImage> {
    const ya = imagenes.get(img.src) ?? (await pdf.embedPng(img.src.startsWith('data:image/png') ? bytes(img.src) : await aPng(img)))
    imagenes.set(img.src, ya)
    return ya
  }

  async function copiar(hoja: HTMLElement, pagina: PDFPage) {
    const base = hoja.getBoundingClientRect()
    // La vista previa puede estar reducida: se mide como si no.
    const escala = base.width / ANCHO
    const relativo = (r: DOMRect) => ({ x: (r.left - base.left) / escala, y: (r.top - base.top) / escala, an: r.width / escala, al: r.height / escala })
    const Y = (y: number) => HOJA[1] - y * K
    const caja = (x: number, y: number, an: number, al: number, c: ReturnType<typeof color>) => {
      if (c && an > 0 && al > 0) pagina.drawRectangle({ x: x * K, y: Y(y + al), width: an * K, height: al * K, color: c })
    }

    /** `ancho`: cuánto ocupa en pantalla. Lo que difiera se reparte entre las letras, y con eso entra también el espaciado del CSS. */
    function escribir(texto: string, e: CSSStyleDeclaration, x: number, y: number, ancho: number | null, giro = 0) {
      const partes = partir(texto, letraDe(e))
      const tamano = px(e.fontSize)
      const extra = ancho === null ? px(e.letterSpacing) : (ancho - natural(partes, tamano)) / [...texto].length
      const tinta = color(e.color)
      if (!tinta) return
      let avance = 0
      pagina.pushOperators(setCharacterSpacing(extra * K))
      for (const p of partes) {
        pagina.drawText(p.texto, {
          x: (x + avance * Math.cos(giro)) * K, y: Y(y + avance * Math.sin(giro)), size: tamano * K, font: p.fuente, color: tinta, opacity: Number(e.opacity), rotate: degrees((-giro * 180) / Math.PI),
        })
        avance += p.fuente.widthOfTextAtSize(p.texto, tamano) + extra * [...p.texto].length
      }
      pagina.pushOperators(setCharacterSpacing(0))
    }

    /** Los puntos suspensivos los pone el navegador al dibujar: no están en el texto. */
    function recortar(texto: string, e: CSSStyleDeclaration, disponible: number): string {
      const letras = [...texto]
      const recortado = () => `${letras.join('').trimEnd()}…`
      while (letras.length && natural(partir(recortado(), letraDe(e)), px(e.fontSize)) > disponible) letras.pop()
      return recortado()
    }

    async function texto(nodo: Text, el: HTMLElement, e: CSSStyleDeclaration) {
      const t = nodo.data.normalize('NFC').replace(/[^\S\u00a0]+/g, ' ').trim()
      if (!t) return
      const cortado = e.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth
      await incorporar(cortado ? `${t}…` : t, letraDe(e))
      const { sube, baja } = metrica(e)
      if (e.transform !== 'none') {
        // Girado: el centro no se mueve, y desde ahí se busca el comienzo de la línea de base.
        const m = new DOMMatrix(e.transform)
        const giro = Math.atan2(m.b, m.a)
        const c = relativo(el.getBoundingClientRect())
        const [dx, dy] = [-el.offsetWidth / 2, (sube - baja) / 2]
        return escribir(t, e, c.x + c.an / 2 + dx * Math.cos(giro) - dy * Math.sin(giro), c.y + c.al / 2 + dx * Math.sin(giro) + dy * Math.cos(giro), el.offsetWidth, giro)
      }
      const rango = document.createRange()
      rango.selectNodeContents(nodo)
      const r = relativo(rango.getBoundingClientRect())
      // La caja del texto mide lo que la letra: centrarla absorbe el redondeo de cada navegador.
      const linea = r.y + (r.al - sube - baja) / 2 + sube
      if (cortado) {
        const c = relativo(el.getBoundingClientRect())
        escribir(recortar(t, e, c.x + c.an - px(e.paddingRight) - r.x), e, r.x, linea, null)
      } else escribir(t, e, r.x, linea, r.an)
    }

    async function recorrer(el: HTMLElement): Promise<void> {
      const e = getComputedStyle(el)
      const b = relativo(el.getBoundingClientRect())
      caja(b.x, b.y, b.an, b.al, color(e.backgroundColor))
      const [ar, de, ab, iz] = [px(e.borderTopWidth), px(e.borderRightWidth), px(e.borderBottomWidth), px(e.borderLeftWidth)]
      caja(b.x, b.y, b.an, ar, color(e.borderTopColor))
      caja(b.x, b.y + b.al - ab, b.an, ab, color(e.borderBottomColor))
      caja(b.x + b.an - de, b.y, de, b.al, color(e.borderRightColor))
      if (e.borderLeftStyle === 'double') for (const i of [0, 2]) caja(b.x + (iz / 3) * i, b.y, iz / 3, b.al, color(e.borderLeftColor))
      else caja(b.x, b.y, iz, b.al, color(e.borderLeftColor))
      if (el instanceof HTMLImageElement) {
        pagina.drawImage(await imagen(el), { x: b.x * K, y: Y(b.y + b.al), width: b.an * K, height: b.al * K })
      }
      // Lo que en pantalla va encima (la firma sobre su línea) se traza después.
      const capa = (n: ChildNode) => (n instanceof HTMLElement ? Number(getComputedStyle(n).zIndex) || 0 : 0)
      for (const hijo of [...el.childNodes].sort((a, b) => capa(a) - capa(b))) {
        if (hijo instanceof Text) await texto(hijo, el, e)
        else if (hijo instanceof HTMLElement) await recorrer(hijo)
      }
    }
    await recorrer(hoja)
  }

  for (const hoja of hojas) await copiar(hoja, pdf.addPage(HOJA))
  return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' })
}
