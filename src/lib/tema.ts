import { useEffect, useState } from 'react'

/** Tema de la pantalla: claro, oscuro o el del sistema. Se guarda en este navegador. */
export type Tema = 'claro' | 'oscuro' | 'sistema'
const CLAVE = 'tablero.tema'
const medio = () => matchMedia('(prefers-color-scheme: dark)')

export function temaGuardado(): Tema {
  const t = localStorage.getItem(CLAVE)
  return t === 'claro' || t === 'oscuro' ? t : 'sistema'
}
function aplicar(t: Tema) {
  const oscuro = t === 'oscuro' || (t === 'sistema' && medio().matches)
  document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oscuro ? '#0F1012' : '#FFFFFF')
}
export function useTema(): [Tema, (t: Tema) => void] {
  const [tema, setTema] = useState<Tema>(temaGuardado)
  useEffect(() => {
    aplicar(tema)
    if (tema !== 'sistema') return
    const m = medio(); const f = () => aplicar('sistema')
    m.addEventListener('change', f); return () => m.removeEventListener('change', f)
  }, [tema])
  return [tema, (t: Tema) => { localStorage.setItem(CLAVE, t); setTema(t); dispatchEvent(new Event('tablero:tema')) }]
}
