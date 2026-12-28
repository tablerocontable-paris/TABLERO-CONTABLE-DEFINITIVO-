import { useEffect, type ReactNode } from 'react'

export function Ventana({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [cerrar])
  return (
    <div className="ventana-velo" onMouseDown={e => { if (e.target === e.currentTarget) cerrar() }}>
      <div className="ventana" role="dialog" aria-modal="true" aria-label={titulo}>
        <h2>{titulo}</h2>
        {children}
      </div>
    </div>
  )
}
