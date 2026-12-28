import { useEffect, useState } from 'react'

/** Rutas con # (no necesitan configuración del servidor): #/hoy, #/hoy/t/<id> */
export interface Ruta { pantalla: string; tarea: string | null }
function leer(): Ruta {
  const partes = location.hash.replace(/^#\/?/, '').split('/')
  const pantalla = partes[0] || 'hoy'
  const i = partes.indexOf('t')
  return { pantalla, tarea: i >= 0 ? partes[i + 1] ?? null : null }
}
export function useRuta(): Ruta {
  const [r, setR] = useState(leer)
  useEffect(() => { const f = () => setR(leer()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}
export function ir(pantalla: string, tarea?: string | null) {
  const destino = `#/${pantalla}${tarea ? `/t/${tarea}` : ''}`
  if (location.hash === destino) return
  const doc = document as Document & { startViewTransition?: (f: () => void) => void }
  if (doc.startViewTransition && !tarea && !location.hash.includes('/t/')) doc.startViewTransition(() => { location.hash = destino })
  else location.hash = destino
}
