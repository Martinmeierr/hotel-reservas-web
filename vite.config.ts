import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const NONCE = 'desarrollo'

/**
 * CSP por <meta>. En desarrollo es la misma política más lo mínimo que necesita Vite
 * (scripts y estilos en línea con nonce, y el websocket de recarga): si algo la rompe, se ve antes de publicar.
 */
function csp(api: string): Plugin {
  return {
    name: 'csp',
    transformIndexHtml(html, ctx) {
      const nonce = ctx.server ? ` 'nonce-${NONCE}'` : ''
      const politica = [
        "default-src 'none'",
        `script-src 'self'${nonce}`,
        `style-src 'self'${nonce}`,
        "font-src 'self'",
        "img-src 'self' data:",
        `connect-src ${new URL(api).origin}${ctx.server ? " 'self' ws:" : ''}`,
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
    ...(command === 'serve' && { html: { cspNonce: NONCE } }),
    plugins: [react(), csp(api || 'http://127.0.0.1:8080')],
    // Se cargan recién al usar Excel o el PDF: sin esto, el servidor de desarrollo las descubre tarde y recarga la página.
    optimizeDeps: { include: ['fflate', 'read-excel-file/universal-single-thread', 'write-excel-file/universal-single-thread', 'pdf-lib', '@pdf-lib/fontkit'] },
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
