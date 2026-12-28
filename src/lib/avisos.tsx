import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { Icono } from '../ui/Icono'

interface Avisos { avisar: (texto: string, tipo?: 'ok' | 'error') => void; festejar: () => void }
const Ctx = createContext<Avisos>({ avisar: () => {}, festejar: () => {} })
export const useAvisos = () => useContext(Ctx)

export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<{ id: number; texto: string; tipo: 'ok' | 'error' }[]>([])
  const [festejo, setFestejo] = useState(0)
  const avisar = useCallback((texto: string, tipo: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random()
    setLista(l => [...l.slice(-2), { id, texto, tipo }])
    setTimeout(() => setLista(l => l.filter(x => x.id !== id)), tipo === 'error' ? 6000 : 3200)
  }, [])
  const festejar = useCallback(() => {
    const n = Date.now(); setFestejo(n); setTimeout(() => setFestejo(f => (f === n ? 0 : f)), 1100)
  }, [])
  return (
    <Ctx.Provider value={{ avisar, festejar }}>
      {children}
      <div className="avisos-flotantes" aria-live="polite">
        {lista.map(a => <div key={a.id} className={`aviso-flotante ${a.tipo === 'error' ? 'error' : ''}`}>{a.texto}</div>)}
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
