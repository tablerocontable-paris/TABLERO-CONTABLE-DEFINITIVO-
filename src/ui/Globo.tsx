import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react'

/** Globo flotante que aparece al pasar el cursor (sin clic) o al llegar con el teclado, y se va al salir o con Escape.
 *  usarGlobo() devuelve las props para el elemento que lo dispara y el globo para dibujar una sola vez por pantalla. */
interface Abierto { clave: string; caja: DOMRect; contenido: ReactNode }
/** Lo que hay que ponerle al elemento que muestra el globo. */
export interface PropsDisparador {
  onPointerEnter: (e: PointerEvent<HTMLElement>) => void
  onPointerLeave: () => void
  onFocus: (e: FocusEvent<HTMLElement>) => void
  onBlur: () => void
  'aria-describedby': string | undefined
}

export function useGlobo() {
  const id = useId()
  const [abierto, setAbierto] = useState<Abierto | null>(null)
  const espera = useRef<number | null>(null)
  const cancelar = () => { if (espera.current) { clearTimeout(espera.current); espera.current = null } }
  const cerrar = useCallback(() => { cancelar(); setAbierto(null) }, [])
  useEffect(() => {
    if (!abierto) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
    const s = () => cerrar()
    addEventListener('keydown', k); addEventListener('scroll', s, true)
    return () => { removeEventListener('keydown', k); removeEventListener('scroll', s, true) }
  }, [abierto, cerrar])
  useEffect(() => cancelar, [])

  /** Props para el elemento que muestra el globo. Sin contenido no hace nada. */
  const disparador = (clave: string, contenido: () => ReactNode | null): PropsDisparador => {
    const abrir = (el: HTMLElement, demora: number) => {
      const c = contenido(); if (!c) return
      cancelar()
      const mostrar = () => setAbierto({ clave, caja: el.getBoundingClientRect(), contenido: c })
      if (demora > 0) espera.current = window.setTimeout(mostrar, demora); else mostrar()
    }
    return {
      onPointerEnter: (e: PointerEvent<HTMLElement>) => { if (e.pointerType !== 'touch') abrir(e.currentTarget, 90) },
      onPointerLeave: () => cerrar(),
      onFocus: (e: FocusEvent<HTMLElement>) => abrir(e.currentTarget, 0),
      onBlur: () => cerrar(),
      'aria-describedby': abierto?.clave === clave ? id : undefined,
    }
  }
  const globo = abierto ? <GloboFlotante id={id} caja={abierto.caja}>{abierto.contenido}</GloboFlotante> : null
  return { disparador, globo, cerrar }
}

function GloboFlotante({ id, caja, children }: { id: string; caja: DOMRect; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; abajo: boolean } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight, m = 8
    const left = Math.min(Math.max(m, caja.left + caja.width / 2 - w / 2), innerWidth - w - m)
    const arriba = caja.top - h - 8
    const abajo = arriba < m
    setPos({ left, top: abajo ? Math.min(caja.bottom + 8, innerHeight - h - m) : arriba, abajo })
  }, [caja])
  return (
    <div ref={ref} id={id} role="tooltip" className={`globo ${pos ? 'entra-medio' : ''} ${pos?.abajo ? 'abajo' : ''}`}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}>
      {children}
    </div>
  )
}
