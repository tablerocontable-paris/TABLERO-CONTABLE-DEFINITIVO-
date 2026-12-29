import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { useMiembros } from '../lib/datos'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../lib/avisos'
import { useEnvio } from '../lib/envio'
import { fechaHora } from '../lib/fechas'
import { Marco, type ItemNav } from './Marco'

type Estado = 'propuesta' | 'en_prueba' | 'adoptada' | 'descartada'
interface Mejora { id: string; titulo: string; detalle: string | null; estado: Estado; propuesta_por: string; creada_el: string }
const COL: { e: Estado; t: string }[] = [{ e: 'propuesta', t: 'Propuestas' }, { e: 'en_prueba', t: 'En prueba' }, { e: 'adoptada', t: 'Adoptadas' }, { e: 'descartada', t: 'Descartadas' }]

/** Mejoras (Kaizen): cualquiera del área propone; jefe y supervisor las prueban, adoptan o descartan. */
export function Mejoras({ items }: { items: (n: number) => ItemNav[] }) {
  const { areaId, areaNombre, rol, persona } = useSesion()
  const { avisar } = useAvisos()
  const miembros = useMiembros()
  const [lista, setLista] = useState<Mejora[]>([])
  const [titulo, setTitulo] = useState(''); const [detalle, setDetalle] = useState('')
  const [enviando, enviar] = useEnvio()
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('mejoras').select('id, titulo, detalle, estado, propuesta_por, creada_el').eq('area_id', areaId).order('creada_el', { ascending: false })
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
    <Marco items={items(0)} activo="mejoras" seccion={areaNombre} titulo="Mejoras">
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
              </div>))}</div>
          </section>
        ))}
      </div>
    </Marco>
  )
}
