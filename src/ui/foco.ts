import { useEffect, useRef, type RefObject } from 'react'

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'

function enfocables(caja: HTMLElement): HTMLElement[] {
  return [...caja.querySelectorAll<HTMLElement>(ENFOCABLES)].filter(el => !el.closest('[inert],[hidden]') && (el.checkVisibility?.() ?? true))
}

/** Ventanas y paneles: al abrir, el foco entra (si nada tiene autofoco); Tab no se escapa al fondo;
 *  al cerrar, el foco vuelve a lo que la abrió. Así se usa todo con el teclado. */
export function useAtraparFoco(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const caja = ref.current
    if (!caja) return
    const antes = document.activeElement as HTMLElement | null
    const t = setTimeout(() => {
      if (!caja.contains(document.activeElement)) (enfocables(caja)[0] ?? caja).focus({ preventScroll: true })
    }, 0)
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      // Si hay otra ventana abierta encima (por ejemplo, la de "Terminar en cero" sobre la ficha), manda esa.
      const capas = document.querySelectorAll('[data-capa-foco]')
      if (capas[capas.length - 1] !== caja) return
      const lista = enfocables(caja)
      if (!lista.length) { e.preventDefault(); return }
      const primero = lista[0]!, ultimo = lista[lista.length - 1]!
      if (e.shiftKey && (document.activeElement === primero || !caja.contains(document.activeElement))) { e.preventDefault(); ultimo.focus() }
      else if (!e.shiftKey && (document.activeElement === ultimo || !caja.contains(document.activeElement))) { e.preventDefault(); primero.focus() }
    }
    document.addEventListener('keydown', tecla)
    return () => {
      clearTimeout(t); document.removeEventListener('keydown', tecla)
      if (antes && document.contains(antes)) antes.focus({ preventScroll: true })
    }
  }, [ref])
}

/** Menús flotantes: se cierran al tocar afuera o con Escape. Devuelve la referencia para la caja del menú. */
export function useCerrarAfuera<T extends HTMLElement>(activo: boolean, cerrar: () => void) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!activo) return
    const f = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) cerrar() }
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
    addEventListener('pointerdown', f); addEventListener('keydown', k)
    return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', k) }
  }, [activo, cerrar])
  return ref
}
