/** Supabase simulado para las pruebas de pantalla: cada tabla devuelve las filas que le cargues,
 *  filtradas por los eq/in/lte/gte más comunes. Las funciones (rpc) quedan anotadas en `llamadas` y
 *  devuelven lo que cargues en `rpcs` (o nada). */
type Fila = Record<string, unknown>
export interface Falso { tablas: Record<string, Fila[]>; llamadas: { fn: string; args: unknown }[]; rpcs: Record<string, unknown>; errores?: Record<string, unknown> }
export function crearFalso(tablas: Record<string, Fila[]> = {}, rpcs: Record<string, unknown> = {}): Falso { return { tablas, llamadas: [], rpcs } }

export function clienteFalso(f: Falso) {
  function consulta(tabla: string) {
    let filas = [...(f.tablas[tabla] ?? [])]
    let uno = false
    const q = {
      select: () => q, order: () => q, limit: () => q,
      range: (desde: number, hasta: number) => { filas = filas.slice(desde, hasta + 1); return q }, neq: () => q, filter: () => q, ilike: () => q,
      or: (s: string) => { f.llamadas.push({ fn: `or:${tabla}`, args: s }); return q },
      eq: (c: string, v: unknown) => { filas = filas.filter(x => x[c] === v); return q },
      is: (c: string, v: unknown) => { filas = filas.filter(x => (x[c] ?? null) === v); return q },
      in: (c: string, v: unknown[]) => { filas = filas.filter(x => v.includes(x[c])); return q },
      lte: (c: string, v: string) => { filas = filas.filter(x => String(x[c]) <= v); return q },
      gte: (c: string, v: string) => { filas = filas.filter(x => String(x[c]) >= v); return q },
      maybeSingle: () => { uno = true; return q },
      single: () => { uno = true; return q },
      insert: () => q, update: () => q, delete: () => q, upsert: () => q,
      then: (ok: (r: { data: unknown; error: unknown }) => unknown) => Promise.resolve(f.errores?.[tabla] ? { data: null, error: f.errores[tabla] } : { data: uno ? filas[0] ?? null : filas, error: null }).then(ok),
    }
    return q
  }
  return {
    from: consulta,
    rpc: (fn: string, args: unknown) => { f.llamadas.push({ fn, args }); return Promise.resolve({ data: f.rpcs?.[fn] ?? null, error: null }) },
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  }
}
