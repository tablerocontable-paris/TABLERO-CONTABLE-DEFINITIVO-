import { useEffect, useState } from 'react'
import { supabase, textoError } from '../lib/supabase'

interface Fila { metrica: string; equipo: string; p75: number; medidas: number; buenas_pct: number }

/** Metas de Google para una página rápida (percentil 75): MANTENIMIENTO.md, "Metas". */
export const METAS: Record<string, { texto: string; meta: number; unidad: 'ms' | '' }> = {
  LCP: { texto: 'Dibujar lo principal', meta: 2500, unidad: 'ms' },
  INP: { texto: 'Responder a un toque', meta: 200, unidad: 'ms' },
  CLS: { texto: 'Lo que se mueve al cargar', meta: 0.1, unidad: '' },
  FCP: { texto: 'Primer dibujo', meta: 1800, unidad: 'ms' },
  TTFB: { texto: 'Primera respuesta', meta: 800, unidad: 'ms' },
}
const valor = (m: string, v: number) => (METAS[m]?.unidad === 'ms' ? (v >= 1000 ? `${(v / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} s` : `${Math.round(v)} ms`) : v.toLocaleString('es-AR', { maximumFractionDigits: 3 }))

/** Velocidad que ve la gente en los últimos 7 días, contra la meta (como el informe de Core Web Vitals de Google). */
export function VelocidadReal() {
  const [filas, setFilas] = useState<Fila[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    supabase.rpc('velocidad_real', { p_dias: 7 }).then(({ data, error }) => {
      if (error) setError(textoError(error)); else setFilas((data ?? []) as Fila[])
    })
  }, [])
  return (
    <section className="bloque">
      <h2 className="bloque-titulo">Velocidad que ve la gente (7 días)</h2>
      <p className="texto-2">Medida en cada visita real. Se cuenta el 75 % más lento de las visitas, como hace Google; la meta está entre paréntesis.</p>
      {error && <div className="aviso-linea" role="alert">{error}</div>}
      {filas && filas.length === 0 && <div className="vacio"><strong>Todavía sin medidas.</strong><span>Aparecen a medida que la gente usa el tablero.</span></div>}
      {filas && filas.length > 0 && (
        <div className="lista">
          {filas.map(f => {
            const meta = METAS[f.metrica]; const bien = meta ? Number(f.p75) <= meta.meta : true
            return (
              <div key={f.metrica + f.equipo} className="fila fila-funcion">
                <span><strong>{meta?.texto ?? f.metrica} · {f.equipo === 'celular' ? 'celular' : 'compu'}</strong>
                  <span className="texto-3">{f.metrica} · {f.medidas} visitas · {f.buenas_pct} % dentro de la meta</span></span>
                <span className={bien ? 'texto-ok' : 'texto-tarde'}>{valor(f.metrica, Number(f.p75))} ({meta ? valor(f.metrica, meta.meta) : '—'})</span>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
