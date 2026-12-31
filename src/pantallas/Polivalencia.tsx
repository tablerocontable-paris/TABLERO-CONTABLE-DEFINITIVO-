import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useMiembros } from '../lib/datos'
import { Marco } from './Marco'
import { Icono } from '../ui/Icono'

type Nivel = 'aprendiendo' | 'sabe' | 'ensena'
const NIVEL: Record<Nivel, string> = { aprendiendo: 'Aprendiendo', sabe: 'Sabe', ensena: 'Enseña' }
interface Celda { tarea_tipo_id: string; nombre: string; persona_id: string; nivel: Nivel | null; terminadas: number; sabe: boolean }
interface Riesgo { tarea_tipo_id: string; nombre: string; saben: number; unica_persona_id: string | null; ausente_desde: string | null; ausente_hasta: string | null }
const fecha = (iso: string) => { const [, m, d] = iso.split('-'); return `${d}/${m}` }

/** Matriz de polivalencia (gestión visual Lean): qué tareas del catálogo sabe hacer cada persona y cuáles dependen de una sola,
 *  con su próxima ausencia. Sin nivel cargado, haberla terminado en el último año cuenta como que sabe. Jefe y supervisores. */
export function Polivalencia() {
  const { areaId, areaNombre, rol } = useSesion()
  const { avisar } = useAvisos()
  const miembros = useMiembros()
  const [celdas, setCeldas] = useState<Celda[] | null>(null)
  const [riesgos, setRiesgos] = useState<Riesgo[]>([])
  const gestiona = rol !== 'empleado'
  const cargar = useCallback(async () => {
    const [m, r] = await Promise.all([supabase.rpc('matriz_polivalencia', { p_area: areaId }), supabase.rpc('riesgos_polivalencia', { p_area: areaId, p_dias: 30 })])
    if (m.error || r.error) avisar(textoError(m.error ?? r.error), 'error')
    setCeldas((m.data ?? []) as Celda[]); setRiesgos((r.data ?? []) as Riesgo[])
  }, [areaId, avisar])
  useEffect(() => { if (gestiona) cargar() }, [cargar, gestiona])
  const nombre = (id: string | null) => miembros.find(x => x.persona_id === id)?.personas?.nombre ?? ''
  const tipos = useMemo(() => [...new Map((celdas ?? []).map(c => [c.tarea_tipo_id, c.nombre])).entries()], [celdas])
  const personas = useMemo(() => [...new Set((celdas ?? []).map(c => c.persona_id))].sort((a, b) => nombre(a).localeCompare(nombre(b), 'es')), [celdas, miembros]) // eslint-disable-line react-hooks/exhaustive-deps
  const celda = (t: string, p: string) => celdas?.find(c => c.tarea_tipo_id === t && c.persona_id === p)

  async function fijar(t: string, p: string, nivel: Nivel | '') {
    const { error } = await supabase.rpc('fijar_habilidad', { p_persona: p, p_tarea_tipo: t, p_nivel: nivel || null })
    if (error) { avisar(textoError(error), 'error'); return }
    cargar()
  }

  if (!gestiona) return <Marco activo="polivalencia" seccion={areaNombre} titulo="Polivalencia"><div className="lista"><div className="vacio">La matriz de polivalencia es para el jefe y los supervisores.</div></div></Marco>
  return (
    <Marco activo="polivalencia" seccion={areaNombre} titulo="Polivalencia">
      <p className="texto-2">Qué tareas sabe hacer cada persona. Sirve para ver antes de una ausencia qué queda sin quién la haga y a quién conviene enseñarle.</p>
      <section className="bloque" aria-labelledby="poli-riesgos">
        <div className="bloque-titulo" id="poli-riesgos"><Icono n="alerta" t={16} />Tareas que dependen de una sola persona</div>
        {celdas && riesgos.length === 0 && <span className="texto-3">Todas las tareas con casos activos las saben hacer dos personas o más.</span>}
        {riesgos.map(r => (
          <div key={r.tarea_tipo_id} className="hallazgo">
            <span className={`insignia ${r.saben === 0 || r.ausente_desde ? 'insignia-riesgo' : ''}`} style={r.saben === 0 || r.ausente_desde ? undefined : { background: 'var(--hover)' }}>{r.saben === 0 ? 'Nadie' : 'Una persona'}</span>
            <span style={{ flex: 1 }}>{r.nombre}{r.unica_persona_id && <span className="texto-3"> · solo {nombre(r.unica_persona_id)}</span>}</span>
            {r.ausente_desde && <span className="texto-2">Falta del {fecha(r.ausente_desde)} al {fecha(r.ausente_hasta!)}</span>}
          </div>))}
      </section>
      <section className="bloque" aria-labelledby="poli-matriz">
        <div className="bloque-titulo" id="poli-matriz"><Icono n="equipo" t={16} />Matriz</div>
        <span className="texto-3">Sin nivel cargado, si la terminó en el último año cuenta como que sabe («La hizo»). Aprendiendo no cuenta todavía.</span>
        {celdas && tipos.length === 0 && <span className="texto-3">No hay tareas con casos activos en el catálogo.</span>}
        {tipos.length > 0 && <div style={{ overflowX: 'auto' }}>
          <table className="tabla-polivalencia">
            <thead><tr><th scope="col">Tarea</th>{personas.map(p => <th key={p} scope="col">{nombre(p)}</th>)}<th scope="col">Saben</th></tr></thead>
            <tbody>{tipos.map(([t, n]) => {
              const saben = personas.filter(p => celda(t, p)?.sabe).length
              return (
                <tr key={t}><th scope="row">{n}</th>
                  {personas.map(p => { const c = celda(t, p)
                    return <td key={p} className={c?.sabe ? 'sabe' : ''}>
                      <select aria-label={`${n}: ${nombre(p)}`} value={c?.nivel ?? ''} onChange={e => void fijar(t, p, e.target.value as Nivel | '')}>
                        <option value="">{c && !c.nivel && c.terminadas > 0 ? 'La hizo' : '·'}</option>
                        {(Object.keys(NIVEL) as Nivel[]).map(k => <option key={k} value={k}>{NIVEL[k]}</option>)}
                      </select></td> })}
                  <td className={`num ${saben <= 1 ? 'partida-vieja' : ''}`}>{saben}</td></tr>)
            })}</tbody>
          </table></div>}
      </section>
    </Marco>
  )
}
