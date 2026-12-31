import { useLayoutEffect, useRef } from 'react'
import horizontal from '../assets/logo-horizontal.svg?raw'
import isotipo from '../assets/isotipo.svg?raw'

/** Los dos dibujos del logo, ya preparados para el trazo animado. Son archivos del propio repositorio. */
const DIBUJOS = {
  horizontal: horizontal.replaceAll('<path ', '<path pathLength="1" '),
  isotipo: isotipo.replaceAll('<path ', '<path pathLength="1" '),
}

/** Trusted Types: la política de seguridad (public/_headers) no deja escribir HTML en la página salvo por una
 *  política con nombre. Esta es la única, y solo acepta los dos dibujos del logo: cualquier otro texto se rechaza.
 *  Así, aunque algún día entrara texto de un usuario por error, el navegador no lo convierte en código. */
interface PoliticaTT { createHTML(s: string): unknown }
declare global { interface Window { trustedTypes?: { createPolicy(nombre: string, reglas: { createHTML(s: string): string }): PoliticaTT } } }
const PERMITIDOS = new Set(Object.values(DIBUJOS))
let politica: PoliticaTT | null | undefined
export function htmlDelLogo(svg: string): unknown {
  if (!PERMITIDOS.has(svg)) throw new Error('Solo se puede dibujar el logo')
  if (politica === undefined) {
    politica = typeof window !== 'undefined' && window.trustedTypes
      ? window.trustedTypes.createPolicy('tablero-logo', { createHTML: s => { if (!PERMITIDOS.has(s)) throw new Error('Solo se puede dibujar el logo'); return s } })
      : null
  }
  return politica ? politica.createHTML(svg) : svg
}

/** Logo de Grupo Paris. Con `dibujar`, el trazo se dibuja y después se rellena (stroke reveal). */
export function Logo({ variante = 'horizontal', dibujar = false, alto = 28 }: { variante?: 'horizontal' | 'isotipo'; dibujar?: boolean; alto?: number }) {
  const caja = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (caja.current) caja.current.innerHTML = htmlDelLogo(DIBUJOS[variante]) as string
  }, [variante])
  return (
    <span
      ref={caja}
      className={`logo ${dibujar ? 'logo-dibuja' : ''}`}
      style={{ height: alto }}
      role="img"
      aria-label="Grupo Paris"
    />
  )
}
