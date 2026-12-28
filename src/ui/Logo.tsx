import horizontal from '../assets/logo-horizontal.svg?raw'
import isotipo from '../assets/isotipo.svg?raw'

/** Logo de Grupo Paris. Con `dibujar`, el trazo se dibuja y después se rellena (stroke reveal). */
export function Logo({ variante = 'horizontal', dibujar = false, alto = 28 }: { variante?: 'horizontal' | 'isotipo'; dibujar?: boolean; alto?: number }) {
  const svg = variante === 'horizontal' ? horizontal : isotipo
  return (
    <span
      className={`logo ${dibujar ? 'logo-dibuja' : ''}`}
      style={{ height: alto }}
      role="img"
      aria-label="Grupo Paris"
      dangerouslySetInnerHTML={{ __html: svg.replaceAll('<path ', '<path pathLength="1" ') }}
    />
  )
}
