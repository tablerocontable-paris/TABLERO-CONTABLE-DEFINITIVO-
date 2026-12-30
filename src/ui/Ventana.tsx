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

/** Ventana que pide un texto (motivo, a quién se espera, comentario) con un mínimo de letras antes de habilitar el botón. */
export function VentanaTexto({ titulo, etiqueta, ayuda, boton, minimo, cerrar, enviar }: { titulo: string; etiqueta: string; ayuda?: string; boton: string; minimo: number; cerrar: () => void; enviar: (t: string) => void }) {
  const [v, setV] = useState('')
  return (
    <Ventana titulo={titulo} cerrar={cerrar}>
      <form onSubmit={e => { e.preventDefault(); if (v.trim().length >= minimo) enviar(v.trim()) }} style={{ display: 'grid', gap: 14 }}>
        <label className="campo"><span className="campo-etiqueta">{etiqueta}</span><textarea autoFocus rows={3} maxLength={1000} value={v} onChange={e => setV(e.target.value)} /></label>
        {ayuda && <p className="texto-3">{ayuda}</p>}
        <div className="fila-botones"><button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button>
          <button className="btn btn-primario" disabled={v.trim().length < minimo}>{boton}</button></div>
      </form>
    </Ventana>
  )
}
