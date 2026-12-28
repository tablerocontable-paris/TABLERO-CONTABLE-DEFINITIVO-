import { useEffect, useLayoutEffect, useState } from 'react'

const PASOS = [
  { sel: '.nav', titulo: 'El menú', texto: 'Desde acá vas a cada pantalla. Hoy es tu punto de partida todos los días.' },
  { sel: '.resumen-dia', titulo: 'Tu mes de un vistazo', texto: 'Cuántas tareas te quedan, cuáles están en curso y si alguna se venció.' },
  { sel: '.filtros', titulo: 'Filtrá por empresa', texto: 'Al elegir una empresa, la pantalla toma su color para que no te confundas.' },
  { sel: '.lista', titulo: 'Tus tareas', texto: 'Tocá una tarea para abrir su ficha: checklist, cronómetro, comentarios y "¿Cómo se hace?".' },
  { sel: '.encabezado .btn-primario', titulo: 'Algo nuevo', texto: 'Si te piden algo que no está, creá una tarea o anotala en el Anotador para no perderla.' },
  { sel: '.boton-buscar', titulo: 'Buscador', texto: 'Con Ctrl + K buscás cualquier tarea o pantalla.' },
]
const CLAVE = 'tablero.tutorialVisto'

/** Tutorial guiado la primera vez: resalta una pieza por vez y oscurece el resto. */
export function Tutorial() {
  const [paso, setPaso] = useState<number | null>(() => localStorage.getItem(CLAVE) ? null : 0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  useEffect(() => { const f = () => { localStorage.removeItem(CLAVE); setPaso(0) }; addEventListener('tablero:tutorial', f); return () => removeEventListener('tablero:tutorial', f) }, [])
  useLayoutEffect(() => {
    if (paso === null) return
    const medir = () => { const el = document.querySelector(PASOS[paso]!.sel); setRect(el ? el.getBoundingClientRect() : null) }
    const t = setTimeout(medir, 400); addEventListener('resize', medir)
    return () => { clearTimeout(t); removeEventListener('resize', medir) }
  }, [paso])
  if (paso === null) return null
  const p = PASOS[paso]!
  const fin = () => { localStorage.setItem(CLAVE, '1'); setPaso(null) }
  const r = rect ?? new DOMRect(innerWidth / 2 - 150, innerHeight / 2 - 40, 300, 80)
  const abajo = r.bottom + 180 < innerHeight
  return (
    <div className="tutorial" role="dialog" aria-label="Recorrido guiado">
      <div className="tutorial-foco" style={{ top: r.top - 6, left: r.left - 6, width: r.width + 12, height: Math.min(r.height + 12, innerHeight - r.top) }} />
      <div className="tutorial-globo entra-marcado" key={paso} style={{ top: abajo ? Math.min(r.bottom + 14, innerHeight - 180) : Math.max(12, r.top - 170), left: Math.min(Math.max(12, r.left), innerWidth - 340) }}>
        <span className="texto-3">{paso + 1} de {PASOS.length}</span>
        <strong>{p.titulo}</strong><p>{p.texto}</p>
        <div className="fila-botones" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn-silencioso btn-chico" onClick={fin}>Saltar</button>
          <button className="btn btn-primario btn-chico" onClick={() => paso + 1 < PASOS.length ? setPaso(paso + 1) : fin()}>{paso + 1 < PASOS.length ? 'Siguiente' : 'Listo'}</button>
        </div>
      </div>
    </div>
  )
}
