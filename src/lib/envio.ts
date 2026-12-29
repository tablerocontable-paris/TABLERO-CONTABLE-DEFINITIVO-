import { useCallback, useRef, useState } from 'react'

/** Evita el doble envío (doble clic, Ctrl+Enter dos veces): mientras una acción está en curso, la siguiente se ignora.
 *  `enviando` sirve para deshabilitar el botón. */
export function useEnvio(): [boolean, <T>(f: () => Promise<T>) => Promise<T | undefined>] {
  const [enviando, setEnviando] = useState(false)
  const enCurso = useRef(false)
  const correr = useCallback(async <T,>(f: () => Promise<T>) => {
    if (enCurso.current) return undefined
    enCurso.current = true; setEnviando(true)
    try { return await f() } finally { enCurso.current = false; setEnviando(false) }
  }, [])
  return [enviando, correr]
}
