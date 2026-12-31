import { useState } from 'react'
import { supabase, textoError } from '../lib/supabase'
import { fechaHora } from '../lib/fechas'

interface Sugerencia { revisada_el: string; consulta: string; llamadas: number; ms_total: number; mejora_pct: number | null; indices: string[] }

/** Auditoría mensual: índices que index_advisor (Supabase) sugiere para las consultas más pesadas del mes. Solo
 *  se miran acá; agregar un índice es una migración, revisada como cualquier otra. */
export function IndicesSugeridos() {
  const [lista, setLista] = useState<Sugerencia[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  async function ver() {
    const { data, error } = await supabase.rpc('sugerencias_de_indices')
    if (error) { setError(textoError(error)); return }
    setLista((data ?? []) as Sugerencia[])
  }
  return (
    <section className="bloque">
      <h2 className="bloque-titulo">Índices sugeridos</h2>
      <p className="texto-2">El día 1 de cada mes la base mira las 20 consultas que más tiempo sumaron y anota los índices que bajarían su costo un 20 % o más. Agregar uno es una migración, que se revisa como cualquier otra.</p>
      {!lista && !error && <div><button className="btn btn-secundario" onClick={() => void ver()}>Ver los índices sugeridos</button></div>}
      {error && <div className="aviso-linea" role="alert">{error}</div>}
      {lista && lista.length === 0 && <div className="vacio"><strong>Sin sugerencias.</strong><span>La última revisión no encontró índices que valga la pena agregar.</span></div>}
      {lista && lista.length > 0 && (
        <div className="lista">
          {lista.map((s, i) => (
            <div key={i} className="nota"><div className="nota-texto">
              <p><strong>{s.indices.join('; ')}</strong></p>
              <span className="texto-3">Baja el costo {s.mejora_pct ?? '?'} % · {s.llamadas} veces · {Math.round(s.ms_total / 1000)} s en total · revisado {fechaHora(s.revisada_el)}</span>
              <code className="texto-3 consulta-sugerida">{s.consulta.slice(0, 300)}</code>
            </div></div>
          ))}
        </div>
      )}
    </section>
  )
}
