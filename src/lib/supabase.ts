import { createClient } from '@supabase/supabase-js'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config'

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
})

/** Convierte el error de la base en un texto para mostrar. Las funciones de la base ya hablan en castellano. */
export function textoError(e: unknown): string {
  if (!e) return 'Algo salió mal.'
  if (typeof e === 'string') return e
  const m = (e as { message?: string }).message
  if (m && /Failed to fetch|NetworkError/i.test(m)) return 'No hay conexión. Probá de nuevo en un momento.'
  if (m && /JWT expired/i.test(m)) return 'Tu sesión venció. Volvé a ingresar.'
  return m || 'Algo salió mal.'
}
