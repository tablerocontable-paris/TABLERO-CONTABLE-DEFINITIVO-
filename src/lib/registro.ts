/** Registro de fallas de la pantalla.
 *  Anota en la base (función registrar_error, solo con sesión) lo que se rompe en el navegador de cada persona:
 *  errores de código, promesas sin atender, pantallas que no se pudieron dibujar, respuestas 5xx de la base y
 *  funciones que la página pide y la base no tiene (página publicada sin su migración).
 *  Nunca manda correos, tokens ni claves, no repite la misma falla y nunca traba la pantalla. */

declare const __VERSION_TABLERO__: string
/** Versión de la página: commit y hora del armado (la pone vite.config.ts; en las pruebas no existe). */
export const VERSION = typeof __VERSION_TABLERO__ === 'string' ? __VERSION_TABLERO__ : 'local'

export interface Falla {
  p_tipo: string; p_mensaje: string; p_detalle: string | null; p_pantalla: string; p_version: string; p_navegador: string
}
/** Manda una falla a la base. Devuelve false si todavía no se puede (sin sesión): queda guardada para después. */
export type Enviar = (f: Falla) => Promise<boolean>

const REPETIR_CADA_MS = 10 * 60_000
const MAXIMO_POR_PAGINA = 30
const MAXIMO_PENDIENTES = 5

let enviar: Enviar | null = null
let escuchando = false
let enviadas = 0
const vistas = new Map<string, number>()
const pendientes: Falla[] = []

/** Lo mismo que limpia la base: sin correos, tokens ni claves, y cortado. */
export function limpiar(texto: string, largo: number): string {
  return texto
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[correo]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.?[A-Za-z0-9_-]*/g, '[token]')
    .replace(/(sb_(secret|publishable)_|access_token=|refresh_token=|code=)[A-Za-z0-9_.-]+/g, '[clave]')
    .slice(0, largo)
}

function textoDe(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`
  if (typeof e === 'string') return e
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message)
  try { return JSON.stringify(e) ?? String(e) } catch { return String(e) }
}

/** Ruido que no es del tablero ni se puede arreglar: extensiones del navegador, avisos del propio navegador,
 *  errores de otros sitios sin detalle y cortes de red (sin red tampoco se podría mandar). */
export function esRuido(mensaje: string, detalle: string): boolean {
  return /ResizeObserver loop|^Script error\.?$|Failed to fetch|NetworkError|Load failed|AbortError/i.test(mensaje)
    || /(chrome|moz|safari)-extension:\/\//.test(detalle)
}

/** Navegador y sistema en pocas palabras (para saber si una falla es de un navegador en particular). */
export function navegador(ua = navigator.userAgent): string {
  // En orden: Edge y Opera también dicen "Chrome", y Chrome también dice "Safari".
  const nombres: [string, string][] = [['Edg', 'Edge'], ['OPR', 'Opera'], ['Firefox', 'Firefox'], ['Chrome', 'Chrome'], ['Version', 'Safari']]
  let nombre = 'otro'; let numero = ''
  for (const [clave, texto] of nombres) {
    const m = ua.match(new RegExp(`${clave}/(\\d+)`))
    if (m) { nombre = texto; numero = ' ' + m[1]; break }
  }
  const so = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'otro'
  return `${nombre}${numero} · ${so}${innerWidth < 700 ? ' · celular' : ''}`
}

function despachar(f: Falla) {
  if (!enviar) { guardar(f); return }
  enviar(f).then(ok => { if (!ok) guardar(f) }, () => {})
}
function guardar(f: Falla) { if (pendientes.length < MAXIMO_PENDIENTES) pendientes.push(f) }

/** Anota una falla. tipo: error | promesa | pantalla_rota | servidor | funcion_inexistente. Nunca tira error. */
export function anotarFalla(tipo: string, error: unknown, detalle?: string | null) {
  try {
    const mensaje = limpiar(textoDe(error), 500)
    const pila = detalle ?? (error instanceof Error ? error.stack ?? '' : '')
    if (esRuido(mensaje, pila)) return
    const huella = `${tipo}|${mensaje}`
    const ahora = Date.now()
    const antes = vistas.get(huella)
    if (antes !== undefined && ahora - antes < REPETIR_CADA_MS) return
    vistas.set(huella, ahora)
    if (enviadas >= MAXIMO_POR_PAGINA) return
    enviadas++
    despachar({
      p_tipo: tipo, p_mensaje: mensaje,
      p_detalle: limpiar(pila.split('\n').slice(0, 8).join('\n'), 2000) || null,
      p_pantalla: (location.hash || '#/hoy').slice(0, 120),
      p_version: VERSION, p_navegador: navegador(),
    })
  } catch { /* el registro nunca rompe la pantalla */ }
}

/** Manda lo que quedó guardado (por ejemplo, fallas de antes de ingresar). */
export function reenviarPendientes() { for (const f of pendientes.splice(0)) despachar(f) }

/** Conecta el registro: errores de código y promesas sin atender de toda la página. */
export function instalarRegistro(fn: Enviar) {
  enviar = fn
  if (escuchando) return
  escuchando = true
  addEventListener('error', e => {
    if (!e.error && !e.message) return // recurso que no cargó (imagen, archivo): no es del código
    anotarFalla('error', e.error ?? e.message, e.error instanceof Error ? undefined : `${e.filename}:${e.lineno}:${e.colno}`)
  })
  addEventListener('unhandledrejection', e => anotarFalla('promesa', e.reason))
}

/** Solo para las pruebas. */
export function reiniciarRegistro() { enviar = null; enviadas = 0; vistas.clear(); pendientes.splice(0) }
