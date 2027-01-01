import { createServer } from 'node:http'
import type { RespuestaPanaderia } from './panaderia.ts'
import { crearSimulado, fechasDe } from './simulado.ts'
import { sembrar } from './semilla.ts'

const puerto = Number(process.env.PUERTO ?? 8080)
/** Con HOTEL_AHORA (instante ISO) el reloj queda fijo. */
const fijo = process.env.HOTEL_AHORA
const momento = () => (fijo ? new Date(fijo) : new Date())
const hoy = () => fechasDe(momento()).hoy
const clave = process.env.HOTEL_CLAVE_INICIAL ?? '12345'
const simulado = crearSimulado({ momento, clave })
if (process.argv.includes('--semilla')) {
  const { token } = simulado.atender('POST', '/api/sesion', { clave }).cuerpo as { token: string }
  sembrar(simulado, hoy(), token)
}
const origenes = (process.env.HOTEL_ORIGENES ?? 'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173').split(',')

createServer((pedido, respuesta) => {
  const partes: Buffer[] = []
  pedido.on('data', (d: Buffer) => partes.push(d))
  pedido.on('end', () => {
    const origen = pedido.headers.origin
    if (origen && origenes.includes(origen)) {
      respuesta.setHeader('Access-Control-Allow-Origin', origen)
      respuesta.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE')
      respuesta.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      respuesta.setHeader('Vary', 'Origin')
    }
    if (pedido.method === 'OPTIONS') return respuesta.writeHead(204).end()
    const atras = /^\/_prueba\/retroceder\/(\d+)$/.exec(pedido.url ?? '')
    if (atras) {
      simulado.retroceder(Number(atras[1]))
      return respuesta.writeHead(204).end()
    }
    // Configura la panadería de mentira para la sesión que lo pide y elige qué responde.
    if (pedido.url === '/_prueba/panaderia') {
      const { configurada, respuesta: dice, figura, olvidar } = JSON.parse(Buffer.concat(partes).toString()) as Partial<{ configurada: boolean; respuesta: RespuestaPanaderia; figura: boolean; olvidar: boolean }>
      const token = pedido.headers.authorization?.replace(/^Bearer /, '') ?? ''
      if (configurada !== undefined) simulado.panaderia.sesiones[configurada ? 'add' : 'delete'](token)
      if (dice !== undefined) simulado.panaderia.respuesta = dice
      if (figura !== undefined) simulado.panaderia.figura = figura
      if (olvidar) simulado.panaderia.olvidar()
      return respuesta.writeHead(204).end()
    }
    const texto = Buffer.concat(partes).toString()
    let cuerpo: unknown
    try {
      cuerpo = texto ? JSON.parse(texto) : undefined
    } catch {
      return respuesta.writeHead(422, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'cuerpo_invalido', mensaje: 'El cuerpo no es JSON.' }))
    }
    const r = simulado.atender(pedido.method ?? 'GET', pedido.url ?? '/', cuerpo, pedido.headers.authorization?.replace(/^Bearer /, '') ?? null)
    respuesta.writeHead(r.estado, { 'Content-Type': 'application/json; charset=utf-8' }).end(r.cuerpo === undefined ? undefined : JSON.stringify(r.cuerpo))
  })
}).listen(puerto, '127.0.0.1', () => console.log(`API simulada en http://127.0.0.1:${puerto} (hoy ${hoy()})`))
