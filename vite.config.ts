import { readdirSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Proyectos de Supabase (los identificadores no son secretos: están en la URL pública).
const PRUEBA = 'twzklwjsrlkujjrexgyw'
const PRODUCCION = 'bbhbyhswqvxbvpraaogc'
const CLAVE_PRUEBA = 'sb_publishable_4jYfzza4wtfbZRHaR2gU_Q_K0R0kJaP'

// Guardia de entorno: una página de prueba nunca apunta a la base de producción,
// y una de producción nunca sale con la base de prueba ni sin sus variables.
function verificarEntorno(mode: string) {
  const env = loadEnv(mode, '.', 'VITE_')
  const entorno = env.VITE_ENTORNO ?? 'prueba'
  const url = env.VITE_SUPABASE_URL ?? ''
  const clave = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''

  if (entorno !== 'prueba' && entorno !== 'produccion') {
    throw new Error(`VITE_ENTORNO tiene que ser "prueba" o "produccion" (llegó "${entorno}").`)
  }
  if (entorno === 'produccion') {
    const faltan = [!url && 'VITE_SUPABASE_URL', !clave && 'VITE_SUPABASE_PUBLISHABLE_KEY'].filter(Boolean)
    if (faltan.length) throw new Error(`Armado de producción sin ${faltan.join(' ni ')}.`)
    if (!url.startsWith('https://')) throw new Error('Armado de producción: VITE_SUPABASE_URL tiene que empezar con https://.')
    if (url.includes(PRUEBA) || clave === CLAVE_PRUEBA) {
      throw new Error('Armado de producción apuntando a la base de PRUEBA.')
    }
  } else if (url.includes(PRODUCCION)) {
    throw new Error('Armado de prueba apuntando a la base de PRODUCCIÓN. Para producción, VITE_ENTORNO=produccion.')
  }
}

// Versión que la página anota con cada falla: commit (Cloudflare o GitHub lo dan al armar) y hora del armado.
function version(): string {
  const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
  const commit = (env.WORKERS_CI_COMMIT_SHA ?? env.GITHUB_SHA ?? 'local').slice(0, 7)
  return `${commit} ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`
}

// Última migración del repositorio: la página la compara con la de la base al abrir (src/lib/version.ts).
function ultimaMigracion(): string {
  const versiones = readdirSync('supabase/migrations').map(f => f.match(/^(\d{14})_.*\.sql$/)?.[1]).filter(Boolean) as string[]
  return versiones.sort().pop() ?? ''
}

export default defineConfig(({ mode }) => {
  verificarEntorno(mode)
  return { plugins: [react()], define: { __VERSION_TABLERO__: JSON.stringify(version()), __MIGRACION_TABLERO__: JSON.stringify(ultimaMigracion()) } }
})
