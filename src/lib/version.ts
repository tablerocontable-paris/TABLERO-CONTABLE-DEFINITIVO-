/** Versión de la página frente a la versión de la base.
 *  Cada armado anota la última migración del repositorio (vite.config.ts). La base dice cuál es la última que tiene
 *  aplicada (función version_base). Si la base está atrasada, la página se publicó antes que su migración: algunas
 *  acciones van a fallar. Se anota como "falta en la base", y la revisión de salud de cada hora avisa a los
 *  administradores en la Bandeja. Ver VERSIONES.md. */
import { anotarFalla } from './registro'

declare const __MIGRACION_TABLERO__: string
/** Última migración que conoce esta página (AAAAMMDDHHMMSS). En las pruebas de pantalla no existe. */
export const MIGRACION = typeof __MIGRACION_TABLERO__ === 'string' ? __MIGRACION_TABLERO__ : ''

export type Compatibilidad = 'al_dia' | 'base_adelantada' | 'base_atrasada' | 'desconocida'

/** al_dia: misma migración. base_adelantada: la base tiene migraciones que esta página todavía no usa (normal mientras
 *  se prueba un cambio, o con una página que volvió a una versión anterior: las migraciones solo agregan).
 *  base_atrasada: a la base le faltan migraciones que esta página usa. */
export function compararConBase(base: string | null | undefined, pagina: string = MIGRACION): Compatibilidad {
  const valida = (v: string | null | undefined): v is string => !!v && /^\d{14}$/.test(v)
  if (!valida(base) || !valida(pagina)) return 'desconocida'
  if (base === pagina) return 'al_dia'
  return base > pagina ? 'base_adelantada' : 'base_atrasada'
}

export const TEXTO_COMPATIBILIDAD: Record<Compatibilidad, string> = {
  al_dia: 'página y base al día',
  base_adelantada: 'la base tiene migraciones más nuevas que esta página (compatible)',
  base_atrasada: 'a la base le faltan migraciones que esta página usa',
  desconocida: 'no se pudo comparar la página con la base',
}

type Rpc = (fn: 'version_base') => PromiseLike<{ data: unknown; error: unknown }>
let revisada = false

/** Una vez por página abierta y con sesión: si a la base le faltan migraciones, lo anota. Nunca tira error. */
export async function revisarVersionBase(
  rpc: Rpc, { pagina = MIGRACION, anotar = anotarFalla }: { pagina?: string; anotar?: typeof anotarFalla } = {},
): Promise<Compatibilidad> {
  if (revisada) return 'desconocida'
  revisada = true
  try {
    const { data, error } = await rpc('version_base')
    if (error) return 'desconocida' // base anterior a esta función: la anota el registro de funciones inexistentes
    const base = typeof data === 'string' ? data : null
    const r = compararConBase(base, pagina)
    if (r === 'base_atrasada') {
      anotar('funcion_inexistente',
        `La página espera la migración ${pagina} y la base tiene la ${base}: faltan migraciones en la base.`, null)
    }
    return r
  } catch {
    return 'desconocida'
  }
}

/** Solo para las pruebas. */
export function reiniciarVersion() { revisada = false }
