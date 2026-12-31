/** Velocidad que ve la gente (Core Web Vitals reales, como Google y Vercel). En cada visita se mide cuánto tardó en
 *  dibujarse lo principal (LCP), en responder a un toque (INP), cuánto se movió (CLS), el primer dibujo (FCP) y la
 *  primera respuesta (TTFB). Se manda en tandas a la base (registrar_velocidad); se ve en Estado del sistema. */
import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from 'web-vitals'

export interface Medida { metrica: Metric['name']; valor: number; pantalla: string; equipo: 'celular' | 'compu'; version: string }

export function pantallaActual(): string {
  return (location.hash.replace(/^#\/?/, '').split('/')[0] || 'hoy').slice(0, 40)
}

/** Junta las medidas y las manda en tandas de hasta 10: al ocultar la pestaña o cada 30 segundos. Si falla, se pierde
 *  esa tanda (es una medida, no un dato del trabajo). */
export function iniciarMedicion(enviar: (m: Medida[]) => Promise<unknown>, version: string) {
  const cola: Medida[] = []
  const equipo: Medida['equipo'] = matchMedia('(max-width: 760px)').matches ? 'celular' : 'compu'
  const anotar = (m: Metric) => { cola.push({ metrica: m.name, valor: Math.round(m.value * 1000) / 1000, pantalla: pantallaActual(), equipo, version }) }
  onLCP(anotar); onINP(anotar); onCLS(anotar); onFCP(anotar); onTTFB(anotar)
  const vaciar = () => { if (cola.length) void enviar(cola.splice(0, 10)).catch(() => {}) }
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') vaciar() })
  setInterval(vaciar, 30_000)
}
