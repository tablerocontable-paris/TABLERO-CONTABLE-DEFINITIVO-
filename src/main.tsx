import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import { App } from './App'
import { supabase } from './lib/supabase'
import { instalarRegistro, reenviarPendientes, VERSION } from './lib/registro'
import { revisarVersionBase } from './lib/version'
import { iniciarMedicion } from './lib/velocidad'
import './styles.css'

// Registro de fallas: solo con sesión (sin sesión la base no acepta nada); lo de antes de ingresar se manda después.
instalarRegistro(async f => {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return false
  await supabase.rpc('registrar_error', { ...f })
  return true
})
supabase.auth.onAuthStateChange((evento, sesion) => {
  if (evento === 'SIGNED_IN') setTimeout(reenviarPendientes, 0)
  // Una vez por página abierta: ¿la base tiene todas las migraciones que usa esta página? (lib/version.ts)
  if (sesion && (evento === 'SIGNED_IN' || evento === 'INITIAL_SESSION')) setTimeout(() => revisarVersionBase(fn => supabase.rpc(fn)), 0)
})

// Velocidad real de cada visita (lib/velocidad.ts): solo con sesión.
iniciarMedicion(async medidas => {
  const { data } = await supabase.auth.getSession()
  if (data.session) await supabase.rpc('registrar_velocidad', { p_metricas: medidas })
}, VERSION)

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
