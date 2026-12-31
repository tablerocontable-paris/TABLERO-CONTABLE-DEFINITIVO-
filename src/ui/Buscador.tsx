import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSesion } from '../lib/sesion'
import { ir } from '../lib/ruta'
import { ambiente } from '../lib/ambientes'
import type { ItemNav } from '../lib/navegacion'
import { Icono } from './Icono'
import { useSalida } from './Ventana'
import { useAtraparFoco } from './foco'
import { coincide, patronSinTildes } from '../lib/texto'
import { useInterruptor } from '../lib/interruptores'
import { Vacio } from './piezas'

/** Dónde encontró la palabra el buscador completo (si no fue en el nombre). */
const DONDE: Record<string, string> = { detalle: 'En el detalle · ', comentario: 'En un comentario · ', paso: 'En el checklist · ' }

interface Resultado { tipo: 'pantalla' | 'tarea'; id: string; texto: string; detalle?: string; color?: string }

/** Buscador universal (Ctrl + K): pantallas y tareas del área, primero las de los meses abiertos. Las de un mes cerrado
 *  se abren para leerlas y, si hay que corregir algo, crear la tarea anexa. `items` es el menú que esta persona ve. */
export function Buscador({ items, cerrar: cerrarYa }: { items: ItemNav[]; cerrar: () => void }) {
  const { saliendo, salir: cerrar } = useSalida(cerrarYa)
  const { periodos, empresaPorId, areaId } = useSesion()
  const [q, setQ] = useState(''); const [sel, setSel] = useState(0)
  const [tareas, setTareas] = useState<{ id: string; nombre: string; empresa_id: string | null; mes_nombre: string; periodo_id: string; estado: string; donde?: string; fragmento?: string | null }[]>([])
  const completo = useInterruptor('buscador_completo')
  const ref = useRef<HTMLInputElement>(null)
  const caja = useRef<HTMLDivElement>(null)
  useAtraparFoco(caja)
  useEffect(() => { ref.current?.focus() }, [])
  useEffect(() => {
    if (q.trim().length < 2) { setTareas([]); return }
    const t = setTimeout(() => {
      // Completo: nombre, detalle, comentarios y pasos, sin tildes y con errores de tipeo (función de la base).
      const pedido = completo
        ? supabase.rpc('buscar_en_el_area', { p_area: areaId, p_texto: q, p_limite: 24 })
        : supabase.from('tareas_con_mes').select('id, nombre, empresa_id, mes_nombre, periodo_id, estado').eq('area_id', areaId)
          .filter('nombre', 'imatch', patronSinTildes(q)).order('creada_el', { ascending: false }).limit(24)
      Promise.resolve(pedido)
        .then(({ data }) => {
          const abiertos = new Set(periodos.map(p => p.id))
          const lista = (data ?? []) as typeof tareas
          setTareas([...lista.filter(x => abiertos.has(x.periodo_id)), ...lista.filter(x => !abiertos.has(x.periodo_id))].slice(0, 12))
        })
    }, 150)
    return () => clearTimeout(t)
  }, [q, periodos, areaId, completo])
  const res: Resultado[] = useMemo(() => {
    const ps = items.filter(i => coincide(i.texto, q)).map(i => ({ tipo: 'pantalla' as const, id: i.id, texto: i.texto }))
    const ts = tareas.map(t => ({ tipo: 'tarea' as const, id: t.id, texto: t.nombre, detalle: `${DONDE[t.donde ?? ''] ?? ''}${t.empresa_id ? empresaPorId.get(t.empresa_id)?.nombre + ' · ' : ''}${t.mes_nombre}${periodos.some(p => p.id === t.periodo_id) ? '' : ' · mes cerrado'}${t.estado === 'anulada' ? ' · anulada' : ''}`, color: ambiente(t.empresa_id ? empresaPorId.get(t.empresa_id)?.color : null).color }))
    return [...ts, ...ps].slice(0, 16)
  }, [q, tareas, items, empresaPorId, periodos])
  useEffect(() => setSel(0), [q])
  function elegir(r: Resultado | undefined) { if (!r) return; cerrarYa(); r.tipo === 'pantalla' ? ir(r.id) : ir('hoy', r.id) }
  return (
    <div className={`ventana-velo ${saliendo ? 'sale' : ''}`} onMouseDown={e => { if (e.target === e.currentTarget) cerrar() }}>
      <div ref={caja} tabIndex={-1} data-capa-foco className="buscador" role="dialog" aria-modal="true" aria-label="Buscar">
        <div className="buscador-campo"><Icono n="buscar" /><input ref={ref} value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar tareas o pantallas"
          onKeyDown={e => {
            if (e.key === 'Escape') cerrar()
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(s + 1, res.length - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(s - 1, 0)) }
            if (e.key === 'Enter') elegir(res[sel])
          }} /><kbd>Esc</kbd></div>
        <div className="buscador-lista">
          {res.length === 0 && <Vacio titulo="Sin resultados." texto="Probá con una parte del nombre o con el nombre de la empresa." />}
          {res.map((r, i) => (
            <button key={r.tipo + r.id} className={`buscador-item ${i === sel ? 'sel' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => elegir(r)}>
              {r.tipo === 'tarea' ? <span className="punto" style={{ background: r.color }} /> : <Icono n="flecha" t={14} />}
              <span className="nombre-corto">{r.texto}</span><span className="texto-3">{r.tipo === 'tarea' ? r.detalle : 'Pantalla'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
