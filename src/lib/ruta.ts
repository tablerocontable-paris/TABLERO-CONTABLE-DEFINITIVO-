import { startTransition, useEffect, useState } from 'react'

/** Rutas con # (no necesitan configuración del servidor): #/hoy, #/hoy/t/<id>, #/bajas/b/<id> */
export interface Ruta { pantalla: string; tarea: string | null; baja: string | null }
function leer(): Ruta {
  const partes = location.hash.replace(/^#\/?/, '').split('/')
  const pantalla = partes[0] || 'hoy'
  const i = partes.indexOf('t')
  const b = partes.indexOf('b')
  return { pantalla, tarea: i >= 0 ? partes[i + 1] ?? null : null, baja: b >= 0 ? partes[b + 1] ?? null : null }
}
export function useRuta(): Ruta {
  const [r, setR] = useState(leer)
  // En transición: si la pantalla nueva todavía se está bajando, queda la actual a la vista (sin parpadeo en blanco).
  useEffect(() => { const f = () => startTransition(() => setR(leer())); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}
export function ir(pantalla: string, tarea?: string | null) {
  const destino = `#/${pantalla}${tarea ? `/t/${tarea}` : ''}`
  if (location.hash === destino) return
  const doc = document as Document & { startViewTransition?: (f: () => void) => void }
  if (doc.startViewTransition && !tarea && !location.hash.includes('/t/')) doc.startViewTransition(() => { location.hash = destino })
  else location.hash = destino
}
/** Abre otra tarea en la pantalla en la que se está. */
export function irTarea(tarea: string) { ir(leer().pantalla, tarea) }
/** Abre el reparto de una baja (o la lista de bajas, sin id). */
export function irBaja(id: string | null) {
  const destino = id ? `#/bajas/b/${id}` : '#/bajas'
  if (location.hash !== destino) location.hash = destino
}
