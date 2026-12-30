import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** CSP por <meta>, sólo en el compilado: el servidor de desarrollo necesita scripts en línea. */
function csp(api: string): Plugin {
  return {
    name: 'csp',
    transformIndexHtml(html, ctx) {
      if (ctx.server) return html.replace('<!-- csp -->', '')
      const politica = [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self'",
        "font-src 'self'",
        "img-src 'self' data:",
        `connect-src ${new URL(api).origin}`,
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; ')
      return html.replace('<!-- csp -->', `<meta http-equiv="Content-Security-Policy" content="${politica}" />`)
    },
  }
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const api = env.VITE_API_URL
  if (command === 'build' && !api) throw new Error('Falta VITE_API_URL: la dirección de la API.')
  return {
    base: env.VITE_BASE || '/',
    plugins: [react(), csp(api || 'http://127.0.0.1:8080')],
    build: { assetsInlineLimit: 0, target: 'es2022', modulePreload: { polyfill: false } },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}', 'pruebas/**/*.test.{ts,tsx}'],
      setupFiles: ['./pruebas/preparar.ts'],
      env: { VITE_API_URL: 'http://api.prueba', TZ: process.env.TZ ?? 'America/Los_Angeles' },
      maxWorkers: 3,
    },
  }
})
