import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import type { Database, Json } from './base.types'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config'
import { anotarFalla } from './registro'
import { vaciarCache } from './cache'

/** Motivo por el que se cerró la sesión sola (lo muestra el ingreso una vez). */
export const MOTIVO_SALIDA = 'tablero.motivoSalida'
/** Marca que deja el ingreso al pedir el enlace: al volver con el correo confirmado, se pide crear o cambiar la contraseña. */
export const MARCA_PEDIR_CLAVE = 'tablero.pedirClave'

let renovando: Promise<string | null> | null = null
/** Renueva el acceso una sola vez aunque fallen varias consultas juntas. Devuelve el token nuevo o null. */
function renovar(): Promise<string | null> {
  renovando ??= supabase.auth.refreshSession()
    .then(({ data }) => data.session?.access_token ?? null)
    .catch(() => null)
    .finally(() => { renovando = null })
  return renovando
}

const espera = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Una respuesta 5xx (la base falló) o 404 (la página pide una tabla o función que la base no tiene: se publicó
 *  la página sin su migración) queda en el registro de fallas. Solo la ruta, sin los datos de la consulta. */
function anotarRespuesta(url: string, metodo: string, status: number) {
  let ruta = url
  try { ruta = new URL(url).pathname.replace(/^\/rest\/v1\//, '') } catch { /* queda la url */ }
  if (status === 404) anotarFalla('funcion_inexistente', ruta, `${metodo} ${ruta} respondió 404`)
  else anotarFalla('servidor', `${metodo} ${ruta} respondió ${status}`)
}

/** Funciones de la base que solo leen (van por POST, pero no cambian nada). */
const SOLO_LEEN = new Set<string>((['avance_del_mes', 'bajas_del_area', 'calendario', 'correos_por_enviar', 'estado_sistema', 'panel_baja',
  'registrar_error', 'revision_de_accesos', 'tareas_de_ausencia', 'version_base',
  'buscar_en_el_area', 'exportar_tareas', 'mis_interruptores', 'sugerencias_de_indices', 'registrar_velocidad', 'velocidad_real', 'reporte_de_gestion'] satisfies NombreFuncion[]))
/** ¿Este pedido cambió algo en la base? Entonces lo guardado en memoria de cualquier pantalla puede estar viejo
 *  (por ejemplo, terminar una tarea en Hoy y pasar al Tablero): se vacía y cada pantalla vuelve a leer al abrirse.
 *  Una función nueva que solo lee y no está en la lista solo hace que se vuelva a leer de más, nunca de menos. */
export function cambiaDatos(url: string, metodo: string): boolean {
  if (metodo === 'GET' || metodo === 'HEAD') return false
  const rpc = url.match(/\/rest\/v1\/rpc\/([a-z_0-9]+)/)
  return !rpc || !SOLO_LEEN.has(rpc[1]!)
}

/** Clave única de una acción (idempotencia, como Stripe y Mercado Pago). */
export function nuevaClave(): string {
  const c = globalThis.crypto as Crypto & { randomUUID?: () => string }
  if (typeof c.randomUUID === 'function') return c.randomUUID()
  const b = c.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40; b[8] = (b[8]! & 0x3f) | 0x80
  const h = Array.from(b, (x: number) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
/** La clave viaja en X-Client-Info ("tablero-paris; accion=<uuid>"): ese encabezado ya lo permite Supabase. */
export function conClave(headers: Headers, clave = nuevaClave()): Headers {
  const info = headers.get('X-Client-Info') ?? 'tablero-paris'
  if (!/accion=/.test(info)) headers.set('X-Client-Info', `${info}; accion=${clave}`)
  return headers
}
/** ¿La base cortó el pedido porque ya lo había hecho (mismo pedido repetido con la misma clave)? */
async function yaAplicada(r: Response): Promise<boolean> {
  if (r.status !== 409) return false
  try { return (await r.clone().json() as { message?: string }).message === 'ya_aplicada' } catch { return false }
}

/** Cómo habla la pantalla con la base:
 *  - Lecturas (GET): si se corta la red, reintenta una vez antes de mostrar el error.
 *  - Cambios (funciones que escriben, altas, cambios y bajas): cada uno lleva su clave única. Si se corta la red,
 *    se repite una vez con la misma clave: si el primero había llegado, la base contesta "ya aplicada" y se toma
 *    como hecho; si no había llegado, se hace ahora. Nunca se hace dos veces (ver migración clave_por_accion).
 *  - Acceso vencido (401) en datos o funciones: renueva el acceso y repite una vez (con 401 la base no hizo nada,
 *    así que repetir no duplica). Si no se puede renovar, cierra la sesión y el ingreso explica por qué. */
export async function fetchTablero(entrada: RequestInfo | URL, initOriginal?: RequestInit): Promise<Response> {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  const metodo = (initOriginal?.method ?? (entrada instanceof Request ? entrada.method : 'GET')).toUpperCase()
  const esDatos = url.includes('/rest/v1/')
  const lee = metodo === 'GET' || metodo === 'HEAD'
  const escribe = esDatos && !lee && cambiaDatos(url, metodo)
  const init: RequestInit | undefined = escribe
    ? { ...initOriginal, headers: conClave(new Headers(initOriginal?.headers ?? (entrada instanceof Request ? entrada.headers : undefined))) }
    : initOriginal
  let r: Response
  try { r = await fetch(entrada, init) } catch (e) {
    if (!esDatos || (!lee && !escribe)) throw e
    await espera(700)
    r = await fetch(entrada, init)
  }
  if (escribe && await yaAplicada(r)) r = new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } })
  if (esDatos && (r.status >= 500 || r.status === 404) && !url.includes('/rpc/registrar_error')) anotarRespuesta(url, metodo, r.status)
  if (esDatos && r.ok && cambiaDatos(url, metodo)) vaciarCache()
  if (r.status !== 401 || !esDatos) return r
  const token = await renovar()
  if (!token) {
    sessionStorage.setItem(MOTIVO_SALIDA, 'vencida')
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    return r
  }
  const headers = new Headers(init?.headers ?? (entrada instanceof Request ? entrada.headers : undefined))
  headers.set('Authorization', `Bearer ${token}`)
  return fetch(entrada, { ...init, headers })
}

/** Cliente liviano de Supabase: solo ingreso (auth) y datos (rest). El paquete completo trae además Realtime,
 *  Storage y Functions, que el tablero no usa y pesaban ~85 KB de JavaScript en cada carga.
 *  Arma las piezas igual que createClient de @supabase/supabase-js 2.121, así la sesión guardada sigue valiendo
 *  (misma clave en el navegador) y cada consulta lleva los mismos encabezados. */
const base = new URL(SUPABASE_URL.endsWith('/') ? SUPABASE_URL : SUPABASE_URL + '/')
const CLIENTE = { 'X-Client-Info': 'tablero-paris' }

const auth = new AuthClient({
  url: new URL('auth/v1', base).href,
  headers: { Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`, apikey: SUPABASE_PUBLISHABLE_KEY, ...CLIENTE },
  storageKey: `sb-${base.hostname.split('.')[0]}-auth-token`,
  persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce',
  fetch: fetchTablero,
})

/** Cada consulta lleva la clave publicable y el acceso de la persona (o la clave, si no ingresó). */
async function fetchConAcceso(entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const { data } = await auth.getSession()
  const headers = new Headers(init?.headers)
  if (!headers.has('apikey')) headers.set('apikey', SUPABASE_PUBLISHABLE_KEY)
  if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${data.session?.access_token ?? SUPABASE_PUBLISHABLE_KEY}`)
  return fetchTablero(entrada, { ...init, headers })
}

const rest = new PostgrestClient(new URL('rest/v1', base).href, { headers: CLIENTE, schema: 'public', fetch: fetchConAcceso })

/** Nombres reales de la base (tipos generados): un nombre mal escrito o una función que ya no existe no compila. */
type Publico = Database['public']
export type NombreFuncion = keyof Publico['Functions']
export type NombreTabla = keyof Publico['Tables'] | keyof Publico['Views']
// Los nombres de los parámetros se controlan; los valores aceptan null (Postgres los recibe) y los jsonb cualquier dato.
type Valor<T> = T | null | (Json extends T ? unknown : never)
type ArgsDe<F extends NombreFuncion> = Publico['Functions'][F] extends { Args: infer A }
  ? (A extends Record<string, unknown> ? { [K in keyof A]: Valor<A[K]> } : A) : never

export const supabase = {
  auth,
  from: (tabla: NombreTabla) => rest.from(tabla),
  rpc: rest.rpc.bind(rest) as <F extends NombreFuncion>(
    fn: F, args?: ArgsDe<F>, opciones?: Parameters<PostgrestClient['rpc']>[2],
  ) => ReturnType<PostgrestClient['rpc']>,
}

/** ¿La base no guardó porque otra persona guardó lo mismo mientras la pantalla estaba abierta? */
export function esConflicto(e: unknown): boolean {
  return !!e && typeof e === 'object' && (e as { hint?: string }).hint === 'conflicto'
}

/** Convierte el error de la base en un texto para mostrar. Las funciones de la base ya hablan en castellano. */
export function textoError(e: unknown): string {
  if (!e) return 'Algo salió mal.'
  if (typeof e === 'string') return e
  const m = (e as { message?: string }).message
  if (m && /Failed to fetch|NetworkError|Load failed/i.test(m)) return 'No hay conexión. Probá de nuevo en un momento.'
  if (m && /JWT expired|PGRST30[13]/i.test(m)) return 'Tu sesión venció. Volvé a ingresar.'
  if (m && /^permission denied|row-level security/i.test(m)) return 'No tenés permiso para hacer esto.'
  // Choques que frena la base cuando dos personas cargan lo mismo a la vez (los controles de siempre ya avisan con su texto).
  if (m && /^duplicate key value/i.test(m)) return 'Eso ya está cargado: puede que otra persona lo haya cargado recién. Actualizá la pantalla para verlo.'
  if (m && /exclusion constraint/i.test(m)) return 'Se superpone con algo que ya está cargado en esas fechas: puede que otra persona lo haya cargado recién. Actualizá la pantalla para verlo.'
  if (m && /deadlock detected|could not serialize|could not obtain lock|lock timeout/i.test(m)) return 'Otra persona estaba cambiando lo mismo en ese momento. Probá de nuevo.'
  if (m && /statement timeout|canceling statement/i.test(m)) return 'La base tardó demasiado en responder. Probá de nuevo en un momento; si vuelve a pasar, avisale al administrador.'
  return m || 'Algo salió mal.'
}
