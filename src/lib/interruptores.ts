import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useSesion } from './sesion'

/** Funciones que el jefe puede prender o apagar por área o por persona (tabla interruptores de la base). */
export type Interruptor = 'seleccion_multiple' | 'descargar_excel' | 'buscador_completo'

let memo: { area: string; valores: Record<string, boolean> } | null = null
let pedido: Promise<Record<string, boolean>> | null = null
export function olvidarInterruptores() { memo = null; pedido = null; dispatchEvent(new Event('tablero:interruptores')) }

/** ¿Esta función está prendida para mí en esta área? Mientras no llegó la respuesta, vale el valor de siempre (prendida). */
export function useInterruptor(clave: Interruptor): boolean {
  const { areaId } = useSesion()
  const [v, setV] = useState<Record<string, boolean> | null>(() => (memo?.area === areaId ? memo.valores : null))
  useEffect(() => {
    let vivo = true
    const leer = () => {
      if (memo?.area === areaId) { setV(memo.valores); return }
      pedido ??= Promise.resolve(supabase.rpc('mis_interruptores', { p_area: areaId })).then(({ data, error }) => {
        const valores = !error && data && typeof data === 'object' ? data as Record<string, boolean> : {}
        memo = { area: areaId, valores }; return valores
      }).finally(() => { pedido = null })
      pedido.then(x => { if (vivo) setV(x) })
    }
    leer(); addEventListener('tablero:interruptores', leer)
    return () => { vivo = false; removeEventListener('tablero:interruptores', leer) }
  }, [areaId])
  return v?.[clave] ?? true
}
