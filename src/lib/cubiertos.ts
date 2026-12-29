import { supabase } from './supabase'
import { hoyISO } from './fechas'
import { FRESCO_MS, guardarCache, leerCache } from './cache'

/** A quién cubro hoy: por ausencia (toda su cartera) o por traspaso (toda o una tarea).
 *  Es lo mismo que la base usa para dejarme ver y trabajar esas tareas. */
export interface Cubiertos { personas: string[]; programaciones: string[] }
export function consultasCubiertos(yo: string, hoy = hoyISO()) {
  return [
    supabase.from('ausencias').select('persona_id').eq('reemplazo_id', yo).lte('desde', hoy).gte('hasta', hoy),
    supabase.from('traspasos').select('de_id, programacion_id, hasta').eq('a_id', yo).lte('desde', hoy),
  ] as const
}
export async function leerCubiertos(yo: string, hoy = hoyISO()): Promise<Cubiertos> {
  const clave = `cubiertos|${yo}|${hoy}`
  const g = leerCache<Cubiertos>(clave)
  if (g && Date.now() - g.cuando < FRESCO_MS) return g.valor
  const [ra, rt] = await Promise.all(consultasCubiertos(yo, hoy))
  if (ra.error || rt.error) throw ra.error ?? rt.error
  const c = armarCubiertos(yo, hoy, ra.data, rt.data)
  guardarCache(clave, c)
  return c
}
/** Las mismas dos consultas, pero por la cuenta con la que ingresó (sirve antes de saber el id de la persona: así el
 *  arranque las pide junto con todo lo demás, en un solo viaje). */
export function consultasCubiertosPorCuenta(cuenta: string, hoy = hoyISO()) {
  return [
    supabase.from('ausencias').select('persona_id, r:personas!ausencias_reemplazo_id_fkey!inner(auth_user_id)').eq('r.auth_user_id', cuenta).lte('desde', hoy).gte('hasta', hoy),
    supabase.from('traspasos').select('de_id, programacion_id, hasta, r:personas!traspasos_a_id_fkey!inner(auth_user_id)').eq('r.auth_user_id', cuenta).lte('desde', hoy),
  ] as const
}
/** Arma la lista con lo que devolvieron las dos consultas (también la usa el arranque, que las pide junto con todo). */
export function armarCubiertos(yo: string, hoy: string, a: unknown[] | null, t: unknown[] | null): Cubiertos {
  const personas = new Set<string>(((a ?? []) as { persona_id: string }[]).map(x => x.persona_id))
  const programaciones = new Set<string>()
  for (const x of (t ?? []) as { de_id: string; programacion_id: string | null; hasta: string | null }[]) {
    if (x.hasta && x.hasta < hoy) continue
    if (x.programacion_id) programaciones.add(x.programacion_id); else personas.add(x.de_id)
  }
  personas.delete(yo)
  return { personas: [...personas], programaciones: [...programaciones] }
}
