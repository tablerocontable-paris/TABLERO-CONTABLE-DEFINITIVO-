import type { Membresia, Persona } from './tipos'

/** Áreas que puede elegir cada persona en el lateral.
 *  - Las suyas, con su rol en cada una (alguien puede ser empleado en un área y supervisor en otra).
 *  - Gerencia (`ve_todas_las_areas`): además, todas las áreas activas, como jefe (la base la trata igual).
 *  - Un administrador sin área propia: todas las áreas activas, para dar altas y bajas; no ve el trabajo (la base no se lo muestra).
 *  La base vuelve a validar cada lectura y cada acción: esta lista solo arma el selector. */
export function areasDisponibles(persona: Pick<Persona, 'es_admin' | 've_todas_las_areas'>, propias: Membresia[],
  todas: { id: string; nombre: string }[]): Membresia[] {
  const extra = persona.ve_todas_las_areas || (persona.es_admin && propias.length === 0)
  if (!extra) return propias
  const tengo = new Set(propias.map(m => m.area_id))
  const rol = persona.ve_todas_las_areas ? 'jefe' as const : 'empleado' as const
  return [...propias, ...todas.filter(a => !tengo.has(a.id)).map(a => ({ area_id: a.id, rol, jefe_directo_id: null, areas: a }))]
}
