import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { Icono } from './Icono'

/** Botón dentro del aviso (por ejemplo "Deshacer"). Se usa una sola vez: al tocarlo, el aviso se va. */
export interface AccionAviso { texto: string; hacer: () => void | Promise<unknown> }
interface Avisos {
  avisar: (texto: string, tipo?: 'ok' | 'error', accion?: AccionAviso) => void
  festejar: () => void
}
const Ctx = createContext<Avisos>({ avisar: () => {}, festejar: () => {} })
export const useAvisos = () => useContext(Ctx)

/** Cuánto queda el aviso. Con un botón "Deshacer" queda más, para que dé tiempo a leerlo y tocarlo (como Gmail). */
export const DURACION = { ok: 3200, error: 6000, conAccion: 8000 }

export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<{ id: number; texto: string; tipo: 'ok' | 'error'; accion?: AccionAviso }[]>([])
  const [festejo, setFestejo] = useState(0)
  const quitar = useCallback((id: number) => setLista(l => l.filter(x => x.id !== id)), [])
  const avisar = useCallback((texto: string, tipo: 'ok' | 'error' = 'ok', accion?: AccionAviso) => {
    const id = Date.now() + Math.random()
    setLista(l => [...l.slice(-2), { id, texto, tipo, accion }])
    setTimeout(() => quitar(id), accion ? DURACION.conAccion : DURACION[tipo])
  }, [quitar])
  const festejar = useCallback(() => {
    const n = Date.now(); setFestejo(n); setTimeout(() => setFestejo(f => (f === n ? 0 : f)), 1100)
  }, [])
  return (
    <Ctx.Provider value={{ avisar, festejar }}>
      {children}
      <div className="avisos-flotantes" aria-live="polite">
        {lista.map(a => (
          <div key={a.id} className={`aviso-flotante ${a.tipo === 'error' ? 'error' : ''} ${a.accion ? 'con-accion' : ''}`}>
            <span>{a.texto}</span>
            {a.accion && <button className="aviso-accion" onClick={() => { quitar(a.id); void a.accion!.hacer() }}>{a.accion.texto}</button>}
          </div>
        ))}
      </div>
      {festejo > 0 && (
        <div className="festejo" key={festejo} aria-hidden="true">
          <div className="festejo-circulo">
            <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <path pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </div>
        </div>
      )}
      <span className="oculto"><Icono n="tilde" /></span>
    </Ctx.Provider>
  )
}
