/** Caché en memoria de lo que ya se leyó, para no volver a pedir lo mismo al pasar de una pantalla a otra.
 *  Se muestra lo guardado al instante y, si tiene más de FRESCO_MS, se vuelve a leer por detrás.
 *  Vive solo en la pestaña (nada queda guardado en la computadora), se vacía al cerrar la sesión
 *  y cada acción propia vuelve a leer de la base igual. */
interface Guardado<T> { valor: T; cuando: number }
const cache = new Map<string, Guardado<unknown>>()
export function leerCache<T>(clave: string): Guardado<T> | undefined { return cache.get(clave) as Guardado<T> | undefined }
export function guardarCache<T>(clave: string, valor: T) { cache.set(clave, { valor, cuando: Date.now() }) }
export function vaciarCache() { cache.clear() }
/** Lo guardado se usa sin volver a leer durante este tiempo. */
export const FRESCO_MS = 30_000
