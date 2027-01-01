import '@fontsource/libre-baskerville/700.css'
import '@fontsource/poppins/latin-400.css'
import '@fontsource/poppins/latin-500.css'
import '@fontsource/poppins/latin-600.css'
import '@fontsource/poppins/latin-700.css'
import '@fontsource/source-sans-3/400.css'
import '@fontsource/source-sans-3/600.css'
import '@fontsource/source-sans-3/700.css'
import './estilos/base.css'
import './estilos/partes.css'
import './estilos/planilla.css'
import './estilos/comprobante.css'
import './estilos/operacion.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { aplicarTema } from './lib/preferencias.ts'

aplicarTema()
const raiz = document.getElementById('raiz')
if (raiz) createRoot(raiz).render(<StrictMode><App /></StrictMode>)
