import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { API, ARCHIVO_TOKEN } from './apoyo.ts'

/** Ingresa una sola vez y comparte la sesión con las demás pruebas. */
test('ingresar', async ({ baseURL }) => {
  const r = await fetch(`${API}/api/sesion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clave: '12345', dispositivo: 'e2e' }) })
  expect(r.status).toBe(200)
  const { token } = (await r.json()) as { token: string }
  mkdirSync('e2e/.sesion', { recursive: true })
  writeFileSync(ARCHIVO_TOKEN, token)
  writeFileSync('e2e/.sesion/estado.json', JSON.stringify({ cookies: [], origins: [{ origin: baseURL, localStorage: [{ name: 'hotel-token', value: token }] }] }))
})
