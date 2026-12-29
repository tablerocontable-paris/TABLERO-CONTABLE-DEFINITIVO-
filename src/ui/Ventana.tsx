import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useAtraparFoco } from './foco'

/** Ventana con entrada marcada y salida suave (la salida dura 180 ms antes de cerrar). */
export function useSalida(cerrar: () => void, ms = 180) {
  const [saliendo, setSaliendo] = useState(false)
  const salir = useCallback(() => { setSaliendo(true); setTimeout(cerrar, ms) }, [cerrar, ms])
  return { saliendo, salir }
}

export function Ventana({ titulo, cerrar, children, ancha = false }: { titulo: string; cerrar: () => void; children: ReactNode; ancha?: boolean }) {
  const { saliendo, salir } = useSalida(cerrar)
  const caja = useRef<HTMLDivElement>(null)
  useAtraparFoco(caja)
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') salir() }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [salir])
  return (
    <div className={`ventana-velo ${saliendo ? 'sale' : ''}`} onMouseDown={e => { if (e.target === e.currentTarget) salir() }}>
      <div ref={caja} tabIndex={-1} data-capa-foco className={`ventana ${ancha ? 'ventana-ancha' : ''}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <h2>{titulo}</h2>
        {children}
      </div>
    </div>
  )
}
