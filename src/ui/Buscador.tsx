import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSesion } from '../lib/sesion'
import { ir } from '../lib/ruta'
import { ambiente } from '../lib/ambientes'
import type { ItemNav } from '../pantallas/Marco'
import { Icono } from './Icono'
import { useSalida } from './Ventana'
import { useAtraparFoco } from './foco'
import { coincide, patronSinTildes } from '../lib/texto'

interface Resultado { tipo: 'pantalla' | 'tarea'; id: string; texto: string; detalle?: string; color?: string }

/** Buscador universal (Ctrl + K): pantallas y tareas de los meses abiertos. */
export function Buscador({ items, cerrar: cerrarYa }: { items: ItemNav[]; cerrar: () => void }) {
  const { saliendo, salir: cerrar } = useSalida(cerrarYa)
  const { periodos, empresaPorId, rol } = useSesion()
  const [q, setQ] = useState(''); const [sel, setSel] = useState(0)
  const [tareas, setTareas] = useState<{ id: string; nombre: string; empresa_id: string | null; mes_nombre: string }[]>([])
  const ref = useRef<HTMLInputElement>(null)
  const caja = useRef<HTMLDivElement>(null)
  useAtraparFoco(caja)
  useEffect(() => { ref.current?.focus() }, [])
  useEffect(() => {
    if (q.trim().length < 2) { setTareas([]); return }
    const t = setTimeout(() => {
      supabase.from('tareas_con_mes').select('id, nombre, empresa_id, mes_nombre').in('periodo_id', periodos.map(p => p.id)).filter('nombre', 'imatch', patronSinTildes(q)).limit(12)
        .then(({ data }) => setTareas((data ?? []) as typeof tareas))
    }, 150)
    return () => clearTimeout(t)
  }, [q, periodos])
  const res: Resultado[] = useMemo(() => {
    const ps = items.filter(i => (!i.solo || i.solo.includes(rol)) && coincide(i.texto, q)).map(i => ({ tipo: 'pantalla' as const, id: i.id, texto: i.texto }))
    const ts = tareas.map(t => ({ tipo: 'tarea' as const, id: t.id, texto: t.nombre, detalle: `${t.empresa_id ? empresaPorId.get(t.empresa_id)?.nombre + ' · ' : ''}${t.mes_nombre}`, color: ambiente(t.empresa_id ? empresaPorId.get(t.empresa_id)?.color : null).color }))
    return [...ts, ...ps].slice(0, 16)
  }, [q, tareas, items, empresaPorId, rol])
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
          {res.length === 0 && <div className="vacio">Sin resultados.</div>}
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
