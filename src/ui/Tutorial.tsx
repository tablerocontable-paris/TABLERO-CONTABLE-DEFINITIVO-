import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

const PASOS = [
  { sel: '.nav-principal', titulo: 'El menú', texto: 'Desde acá vas a cada pantalla. Hoy es tu punto de partida todos los días.' },
  { sel: '.resumen-dia', titulo: 'Tu mes de un vistazo', texto: 'Cuántas tareas te quedan, cuáles están en curso y si alguna se venció.' },
  { sel: '.filtros', titulo: 'Filtrá por empresa', texto: 'Al elegir una empresa, la pantalla toma su color para que no te confundas.' },
  { sel: '.lista', titulo: 'Tus tareas', texto: 'Tocá una tarea para abrir su ficha: checklist, cronómetro, comentarios y "¿Cómo se hace?". Cada grupo se puede plegar.' },
  { sel: '.encabezado .btn-primario', titulo: 'Algo nuevo', texto: 'Si te piden algo que no está, creá una tarea (de una vez o mensual) o anotala en el Anotador para no perderla.' },
  { sel: '.boton-buscar', titulo: 'Buscador', texto: 'Con Ctrl + K buscás cualquier tarea o pantalla.' },
  { sel: '.lateral-pie', titulo: 'Tu menú y la salida', texto: 'Acá cambiás el tema (claro u oscuro), repasás tus tareas y pesos, y cerrás la sesión.' },
]
const CLAVE = 'tablero.tutorialVisto'
const MARGEN = 12
const ANCHO_GLOBO = 320

/** Tutorial guiado la primera vez: resalta una pieza por vez y oscurece el resto.
 *  Lleva la pieza a la vista antes de medir y mantiene el cartel siempre dentro de la pantalla. */
export function Tutorial() {
  const [paso, setPaso] = useState<number | null>(() => localStorage.getItem(CLAVE) ? null : 0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [altoGlobo, setAltoGlobo] = useState(170)
  const globo = useRef<HTMLDivElement>(null)

  useEffect(() => { const f = () => { localStorage.removeItem(CLAVE); setPaso(0) }; addEventListener('tablero:tutorial', f); return () => removeEventListener('tablero:tutorial', f) }, [])

  const fin = useCallback(() => { localStorage.setItem(CLAVE, '1'); setPaso(null) }, [])
  const siguiente = useCallback(() => setPaso(p => {
    if (p === null) return null
    if (p + 1 < PASOS.length) return p + 1
    localStorage.setItem(CLAVE, '1'); return null
  }), [])
  const anterior = useCallback(() => setPaso(p => (p ? p - 1 : p)), [])

  useLayoutEffect(() => {
    if (paso === null) return
    setRect(null)
    // Si la pieza no se ve (o no existe en esta pantalla), se salta.
    const el = document.querySelector(PASOS[paso]!.sel) as HTMLElement | null
    if (!el || el.getClientRects().length === 0) { const t = setTimeout(siguiente, 0); return () => clearTimeout(t) }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const medir = () => setRect(el.getBoundingClientRect())
    const t = setTimeout(medir, 380)
    addEventListener('resize', medir); addEventListener('scroll', medir, true)
    return () => { clearTimeout(t); removeEventListener('resize', medir); removeEventListener('scroll', medir, true) }
  }, [paso, siguiente])

  useLayoutEffect(() => { if (globo.current) setAltoGlobo(globo.current.offsetHeight) }, [paso, rect])

  useEffect(() => {
    if (paso === null) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fin()
      else if (e.key === 'ArrowRight') siguiente()
      else if (e.key === 'ArrowLeft') anterior()
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [paso, fin, siguiente, anterior])

  if (paso === null) return null
  const p = PASOS[paso]!
  const vw = innerWidth, vh = innerHeight
  const ancho = Math.min(ANCHO_GLOBO, vw - MARGEN * 2)

  // Foco recortado a la parte visible de la pieza.
  const foco = rect ? {
    top: Math.max(MARGEN / 2, rect.top - 6), left: Math.max(MARGEN / 2, rect.left - 6),
    bottom: Math.min(vh - MARGEN / 2, rect.bottom + 6), right: Math.min(vw - MARGEN / 2, rect.right + 6),
  } : null

  // Cartel: abajo de la pieza si entra; si no, arriba; si tampoco, adentro de la pieza. Siempre en pantalla.
  let top = vh / 2 - altoGlobo / 2, left = vw / 2 - ancho / 2
  if (foco) {
    const angosta = foco.right - foco.left < 300 && foco.bottom - foco.top > vh * 0.5
    if (angosta && foco.right + MARGEN + ancho <= vw - MARGEN) {
      // Pieza alta y angosta (el menú): el cartel va al costado.
      left = foco.right + MARGEN; top = foco.top + 40
    } else {
      if (foco.bottom + MARGEN + altoGlobo <= vh - MARGEN) top = foco.bottom + MARGEN
      else if (foco.top - MARGEN - altoGlobo >= MARGEN) top = foco.top - MARGEN - altoGlobo
      else top = foco.bottom - altoGlobo - MARGEN * 2
      left = foco.left + MARGEN
    }
  }
  top = Math.max(MARGEN, Math.min(top, vh - altoGlobo - MARGEN))
  left = Math.max(MARGEN, Math.min(left, vw - ancho - MARGEN))

  return (
    <div className="tutorial" role="dialog" aria-modal="true" aria-label="Recorrido guiado">
      {foco ? <div className="tutorial-foco" style={{ top: foco.top, left: foco.left, width: foco.right - foco.left, height: foco.bottom - foco.top }} />
        : <div className="tutorial-velo" />}
      <div ref={globo} className="tutorial-globo entra-marcado" key={paso} style={{ top, left, width: ancho }}>
        <span className="texto-3">{paso + 1} de {PASOS.length}</span>
        <strong>{p.titulo}</strong><p>{p.texto}</p>
        <div className="fila-botones" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn-silencioso btn-chico" onClick={fin}>Saltar</button>
          <span className="fila-botones">
            {paso > 0 && <button className="btn btn-secundario btn-chico" onClick={anterior}>Atrás</button>}
            <button className="btn btn-primario btn-chico" autoFocus onClick={siguiente}>{paso + 1 < PASOS.length ? 'Siguiente' : 'Listo'}</button>
          </span>
        </div>
      </div>
    </div>
  )
}
