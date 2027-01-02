import { defineConfig, devices } from '@playwright/test'

/**
 * Por defecto corre contra la API real: levanta el repo de la API con una base propia (hotel_e2e) recién creada.
 *   HOTEL_BASE_E2E  otro nombre para la base, para correr dos a la vez
 *   HOTEL_API_DIR   carpeta del repo de la API (../hotel-reservas-api)
 *   HOTEL_PUERTO_API, HOTEL_PUERTO_WEB   otros puertos, si los de siempre están ocupados
 *   HOTEL_E2E=simulado   contra el servidor simulado, para desarrollar sin base
 */
const simulado = process.env.HOTEL_E2E === 'simulado'
// El reloj del simulado queda en las 15:00 de hoy en Argentina: así las pruebas dan igual a cualquier hora y en cualquier huso.
const ahora = process.env.HOTEL_AHORA ?? `${new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10)}T15:00:00-03:00`
const puertoApi = Number(process.env.HOTEL_PUERTO_API ?? (simulado ? 8093 : 8092))
const puertoWeb = Number(process.env.HOTEL_PUERTO_WEB ?? (simulado ? 5193 : 5192))
const api = `http://127.0.0.1:${puertoApi}`
const web = `http://127.0.0.1:${puertoWeb}`
process.env.HOTEL_API_URL = api
const base = (process.env.HOTEL_BASE_E2E ??= 'hotel_e2e')

const pagina = { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }
const conSesion = { storageState: 'e2e/.sesion/estado.json' }

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: web,
    locale: 'es-AR',
    // A propósito, un huso donde «hoy» suele ser otro día: la fecha tiene que salir de la API.
    timezoneId: 'Pacific/Kiritimati',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'preparar', testMatch: 'preparar.setup.ts' },
    { name: 'escritorio', testIgnore: ['celular.spec.ts', 'acceso.spec.ts', 'modales.spec.ts', 'ventana.spec.ts', 'horarios.spec.ts'], use: { ...pagina, ...conSesion }, dependencies: ['preparar'] },
    { name: 'celular', testMatch: 'celular.spec.ts', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, ...conSesion }, dependencies: ['preparar'] },
    // Cómo se escribe una fecha depende del navegador. Sólo en Mac: el WebKit de Linux no trae el mismo campo que Safari.
    ...(process.platform === 'darwin' ? [{ name: 'webkit', testMatch: ['planilla.spec.ts', 'selectores.spec.ts', 'completa.spec.ts'], grep: /@webkit/, use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 }, ...conSesion }, dependencies: ['preparar'] }] : []),
    // Los diálogos y los horarios se miden en muchas pantallas y reusan habitaciones de las otras pruebas: van después y de a una.
    { name: 'modales', testMatch: ['modales.spec.ts', 'ventana.spec.ts', 'horarios.spec.ts'], workers: 1, use: { ...pagina, ...conSesion }, dependencies: process.platform === 'darwin' ? ['escritorio', 'celular', 'webkit'] : ['escritorio', 'celular'] },
    ...(process.platform === 'darwin' ? [{ name: 'ventana-webkit', testMatch: ['ventana.spec.ts', 'horarios.spec.ts'], grep: /@webkit/, workers: 1, use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 }, ...conSesion }, dependencies: ['modales'] }] : []),
    // Cambia la contraseña y bloquea el ingreso: va al final para no molestar al resto.
    { name: 'acceso', testMatch: 'acceso.spec.ts', use: { ...pagina, ...conSesion }, dependencies: process.platform === 'darwin' ? ['ventana-webkit'] : ['modales'] },
  ],
  webServer: [
    simulado
      ? { command: 'node e2e/simulado/servidor.ts', url: `${api}/salud`, env: { PUERTO: String(puertoApi), HOTEL_ORIGENES: web, HOTEL_AHORA: ahora }, reuseExistingServer: false }
      : {
          command: './scripts/dev.sh --limpiar',
          cwd: process.env.HOTEL_API_DIR ?? '../hotel-reservas-api',
          url: `${api}/salud`,
          env: { HOTEL_BASE: base, PORT: String(puertoApi), HOTEL_ORIGENES: web, HOTEL_CLAVE_INICIAL: '12345', HOTEL_ENTORNO: 'local' },
          timeout: 300_000,
          reuseExistingServer: false,
          stdout: 'pipe',
        },
    { command: `npx vite --port ${puertoWeb} --strictPort --host 127.0.0.1`, url: web, env: { VITE_API_URL: api }, reuseExistingServer: false },
  ],
})
