import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { useMiembros } from '../lib/datos'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { fechaHora } from '../lib/fechas'
import { Marco } from './Marco'

type Estado = 'propuesta' | 'en_prueba' | 'adoptada' | 'descartada'
interface Mejora { id: string; titulo: string; detalle: string | null; estado: Estado; propuesta_por: string; creada_el: string; adoptada_el: string | null; mejoras_tareas: { tarea_tipo_id: string }[] }
interface Impacto { tarea_tipo_id: string; nombre: string; antes_tareas: number; antes_minutos: number | null; antes_hallazgos: number; despues_tareas: number; despues_minutos: number | null; despues_hallazgos: number }
const COL: { e: Estado; t: string }[] = [{ e: 'propuesta', t: 'Propuestas' }, { e: 'en_prueba', t: 'En prueba' }, { e: 'adoptada', t: 'Adoptadas' }, { e: 'descartada', t: 'Descartadas' }]

/** Mejoras (Kaizen): cualquiera del área propone; jefe y supervisor las prueban, adoptan o descartan. */
export function Mejoras() {
  const { areaId, areaNombre, rol, persona } = useSesion()
  const { avisar } = useAvisos()
  const miembros = useMiembros()
  const [lista, setLista] = useState<Mejora[]>([])
  const [titulo, setTitulo] = useState(''); const [detalle, setDetalle] = useState('')
  const [enviando, enviar] = useEnvio()
  const [midiendo, setMidiendo] = useState<string | null>(null)
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('mejoras').select('id, titulo, detalle, estado, propuesta_por, creada_el, adoptada_el, mejoras_tareas(tarea_tipo_id)').eq('area_id', areaId).order('creada_el', { ascending: false })
    if (error) avisar(textoError(error), 'error'); else setLista((data ?? []) as Mejora[])
  }, [areaId, avisar])
  useEffect(() => { cargar() }, [cargar])
  async function proponer(e: FormEvent) {
    e.preventDefault(); if (titulo.trim().length < 3) return
    const { error } = await supabase.from('mejoras').insert({ area_id: areaId, propuesta_por: persona.id, titulo: titulo.trim(), detalle: detalle.trim() || null })
    if (error) avisar(textoError(error), 'error'); else { setTitulo(''); setDetalle(''); cargar() }
  }
  async function mover(m: Mejora, estado: Estado) {
    const { error } = await supabase.from('mejoras').update({ estado }).eq('id', m.id)
    if (error) avisar(textoError(error), 'error'); else cargar()
  }
  const nombre = (id: string) => miembros.find(x => x.persona_id === id)?.personas?.nombre ?? ''
  return (
    <Marco activo="mejoras" seccion={areaNombre} titulo="Mejoras">
      <form className="anotador-caja" onSubmit={e => { e.preventDefault(); void enviar(() => proponer(e)) }}>
        <input className="input" placeholder="¿Qué se podría hacer mejor o más simple?" aria-label="Mejora propuesta" maxLength={140} value={titulo} onChange={e => setTitulo(e.target.value)} />
        <textarea rows={2} maxLength={1000} aria-label="Detalle de la mejora" placeholder="Detalle (opcional)" value={detalle} onChange={e => setDetalle(e.target.value)} />
        <div className="fila-botones" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primario" disabled={titulo.trim().length < 3 || enviando}>Proponer</button></div>
      </form>
      <div className="kanban" style={{ gridTemplateColumns: 'repeat(4, minmax(220px, 1fr))' }}>
        {COL.map(c => (
          <section key={c.e} className="kanban-columna"><header><h2>{c.t}</h2><span className="cuenta">{lista.filter(m => m.estado === c.e).length}</span></header>
            <div className="kanban-lista">{lista.filter(m => m.estado === c.e).map(m => (
              <div key={m.id} className="tarjeta-tarea" style={{ cursor: 'default' }}>
                <strong>{m.titulo}</strong>{m.detalle && <span className="texto-2" style={{ fontSize: 13 }}>{m.detalle}</span>}
                <span className="texto-3">{nombre(m.propuesta_por)} · {fechaHora(m.creada_el)}</span>
                {rol !== 'empleado' && <select className="input" style={{ height: 30 }} aria-label={`Estado de «${m.titulo}»`} value={m.estado} onChange={e => mover(m, e.target.value as Estado)}>{COL.map(x => <option key={x.e} value={x.e}>{x.t}</option>)}</select>}
                {m.estado !== 'descartada' && (rol !== 'empleado' || m.estado === 'adoptada') && <button className="btn btn-silencioso btn-chico" style={{ justifySelf: 'start' }} aria-expanded={midiendo === m.id} onClick={() => setMidiendo(midiendo === m.id ? null : m.id)}>
                  {m.mejoras_tareas.length ? `Medir (${m.mejoras_tareas.length === 1 ? '1 tarea' : `${m.mejoras_tareas.length} tareas`})` : 'Medir'}</button>}
                {midiendo === m.id && <MedirMejora m={m} edita={rol !== 'empleado'} alCambiar={cargar} />}
              </div>))}</div>
          </section>
        ))}
      </div>
    </Marco>
  )
}

/** Kaizen medido: a qué tareas del catálogo afecta la mejora y, una vez adoptada, cómo les fue tres meses antes y después
 *  (tareas terminadas, minutos promedio del cronómetro y hallazgos). Las tareas las eligen jefe o supervisor. */
function MedirMejora({ m, edita, alCambiar }: { m: Mejora; edita: boolean; alCambiar: () => void }) {
  const { areaId } = useSesion()
  const { avisar } = useAvisos()
  const [catalogo, setCatalogo] = useState<{ id: string; nombre: string }[]>([])
  const [elegidas, setElegidas] = useState<Set<string>>(new Set(m.mejoras_tareas.map(x => x.tarea_tipo_id)))
  const [impacto, setImpacto] = useState<Impacto[]>([])
  const [enviando, enviar] = useEnvio()
  useEffect(() => {
    if (edita) supabase.from('tareas_tipo').select('id, nombre').eq('area_id', areaId).eq('activa', true).order('nombre').then(({ data }) => setCatalogo((data ?? []) as { id: string; nombre: string }[]))
    if (m.adoptada_el) supabase.rpc('impacto_mejora', { p_mejora: m.id }).then(({ data, error }) => { if (error) avisar(textoError(error), 'error'); else setImpacto((data ?? []) as Impacto[]) })
  }, [areaId, edita, m.id, m.adoptada_el, avisar])
  async function guardar() {
    const { error } = await supabase.rpc('atar_mejora', { p_mejora: m.id, p_tareas_tipo: [...elegidas] })
    if (error) { avisar(textoError(error), 'error'); return }
    avisar('Tareas de la mejora guardadas'); alCambiar()
  }
  const min = (n: number | null) => n == null ? 'sin cronómetro' : `${Number(n).toLocaleString('es-AR')} min`
  return (
    <div className="campo" style={{ gap: 8 }}>
      {m.adoptada_el ? <span className="texto-3">Adoptada el {fechaHora(m.adoptada_el)}. Tres meses antes contra tres meses después:</span>
        : <span className="texto-3">Cuando se adopte, el tablero compara tres meses antes y después en las tareas que elijas.</span>}
      {impacto.map(x => (
        <span key={x.tarea_tipo_id} style={{ fontSize: 13 }}><strong>{x.nombre}</strong>: {min(x.antes_minutos)} → {min(x.despues_minutos)} · hallazgos {x.antes_hallazgos} → {x.despues_hallazgos} · {x.antes_tareas} y {x.despues_tareas} terminadas</span>))}
      {edita && <details><summary className="texto-2" style={{ cursor: 'pointer' }}>Tareas a las que afecta</summary>
        <div style={{ display: 'grid', gap: 4, maxHeight: 220, overflow: 'auto', marginTop: 6 }}>
          {catalogo.map(t => <label key={t.id} style={{ display: 'flex', gap: 8, fontSize: 13 }}><input type="checkbox" checked={elegidas.has(t.id)} onChange={e => { const n = new Set(elegidas); if (e.target.checked) n.add(t.id); else n.delete(t.id); setElegidas(n) }} />{t.nombre}</label>)}
        </div>
        <div className="fila-botones" style={{ justifyContent: 'flex-end', marginTop: 6 }}><button className="btn btn-secundario btn-chico" disabled={enviando} onClick={() => void enviar(guardar)}>Guardar tareas</button></div>
      </details>}
    </div>
  )
}
