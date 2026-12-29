import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import { App } from './App'
import './styles.css'

// Si se publicó una versión nueva con la página abierta, las pantallas que se bajan aparte ya no existen con el nombre
// viejo: en vez de mostrar un error, la página se recarga una vez y trae la versión nueva.
addEventListener('vite:preloadError', e => {
  if (sessionStorage.getItem('tablero.recargaArchivos')) return
  sessionStorage.setItem('tablero.recargaArchivos', '1')
  e.preventDefault()
  location.reload()
})

const root = document.getElementById('root')
if (!root) throw new Error('Falta el elemento #root')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
