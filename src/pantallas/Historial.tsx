import { useCallback, useEffect, useState } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useMiembros } from '../lib/datos'
import { fechaHora } from '../lib/fechas'
import { ir } from '../lib/ruta'
import { Marco } from './Marco'

/** Una fila del historial en palabras (función historial_de_cambios de la base). */
export interface Cambio {
  id: number; cuando: string; quien: string; automatico: boolean; tipo: string; objeto: string
  accion: 'alta' | 'cambio' | 'baja'; nombre: string; detalle: string; tarea_id: string | null; area: string | null
}
interface Auditoria {
  filas: number; sellos: number; sin_sellar: number; sin_cobertura: string | null; revisado_el: string
  ultimo_sello: { sellado_el: string; hasta_id: number } | null
  problemas: { sello: number; sellado_el: string; motivo: string }[]
}

export const TIPOS: { id: string; texto: string }[] = [
  { id: '', texto: 'Todo' },
  { id: 'tareas', texto: 'Tareas del mes' },
  { id: 'catalogo', texto: 'Catálogo y tareas mensuales' },
  { id: 'personas', texto: 'Personas, roles, ausencias y bajas' },
  { id: 'cierres', texto: 'Meses y cierres' },
  { id: 'accesos', texto: 'Accesos' },
  { id: 'pedidos', texto: 'Pedidos, anotador y mejoras' },
  { id: 'configuracion', texto: 'Configuración' },
]
const ACCION: Record<Cambio['accion'], { texto: string; clase: string }> = {
  alta: { texto: 'Alta', clase: 'chip-terminada' }, cambio: { texto: 'Cambio', clase: 'chip-en-curso' }, baja: { texto: 'Baja', clase: 'chip-vencida' },
}
const PAGINA = 100

/** Historial de cambios: quién hizo qué y cuándo, en palabras. Lo ven el jefe del área (su área) y el administrador (todo).
 *  El historial no se puede editar ni borrar; la base lo sella cada hora y avisa si alguien lo tocó. */
export function Historial() {
  const { persona, rol, areaNombre } = useSesion()
  const puede = rol === 'jefe' || persona.es_admin
  const miembros = useMiembros()
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [quien, setQuien] = useState('')
  const [tipo, setTipo] = useState('')
  const [filas, setFilas] = useState<Cambio[]>([])
  const [hayMas, setHayMas] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [auditoria, setAuditoria] = useState<Auditoria | null>(null)

  const pedir = useCallback(async (antesDe: number | null) => {
    if (desde && hasta && hasta < desde) { setError('La fecha "hasta" no puede ser anterior a "desde".'); return }
    setCargando(true)
    const { data, error } = await supabase.rpc('historial_de_cambios', {
      p_desde: desde || null, p_hasta: hasta || null, p_persona: quien || null, p_tipo: tipo || null,
      p_antes_de: antesDe, p_limite: PAGINA,
    })
    setCargando(false)
    if (error) { setError(textoError(error)); return }
    setError(null)
    const nuevas = (data ?? []) as Cambio[]
    setFilas(prev => (antesDe ? [...prev, ...nuevas] : nuevas))
    setHayMas(nuevas.length === PAGINA)
  }, [desde, hasta, quien, tipo])

  useEffect(() => { if (puede) void pedir(null) }, [pedir, puede])
  useEffect(() => {
    if (!persona.es_admin) return
    supabase.rpc('auditoria_del_historial').then(({ data }) => { if (data) setAuditoria(data as Auditoria) })
  }, [persona.es_admin])

  if (!puede) {
    return <Marco activo="historial" seccion={areaNombre} titulo="Historial de cambios"><div className="lista"><div className="vacio">Esta pantalla es para el jefe del área y el administrador.</div></div></Marco>
  }
  return (
    <Marco activo="historial" seccion={areaNombre} titulo="Historial de cambios"
      acciones={<button className="btn btn-secundario" onClick={() => void pedir(null)}>Actualizar</button>}>
      <p className="texto-2">Cada alta, cambio y baja queda registrado con quién lo hizo y cuándo. Nadie lo puede editar ni borrar, tampoco el administrador.</p>
      {auditoria && (
        <div className="aviso-linea" role={auditoria.problemas.length || auditoria.sin_cobertura ? 'alert' : undefined}>
          {auditoria.problemas.length || auditoria.sin_cobertura
            ? `El historial tiene un problema: ${[...auditoria.problemas.map(p => `sello del ${fechaHora(p.sellado_el)}: ${p.motivo}`), auditoria.sin_cobertura].filter(Boolean).join('; ')}. Qué hacer: INCIDENTES.md.`
            : `Historial verificado: ${auditoria.filas.toLocaleString('es-AR')} registros, ninguno alterado${auditoria.ultimo_sello ? ` (último sello ${fechaHora(auditoria.ultimo_sello.sellado_el)})` : ''}.`}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
        <label className="campo"><span className="campo-etiqueta">Desde</span><input type="date" value={desde} max={hasta || undefined} onChange={e => setDesde(e.target.value)} /></label>
        <label className="campo"><span className="campo-etiqueta">Hasta</span><input type="date" value={hasta} min={desde || undefined} onChange={e => setHasta(e.target.value)} /></label>
        <label className="campo"><span className="campo-etiqueta">Quién</span>
          <select value={quien} onChange={e => setQuien(e.target.value)}>
            <option value="">Todos</option>
            {miembros.map(m => <option key={m.persona_id} value={m.persona_id}>{m.personas?.nombre ?? '—'}</option>)}
          </select>
        </label>
        <label className="campo"><span className="campo-etiqueta">Qué</span>
          <select value={tipo} onChange={e => setTipo(e.target.value)}>
            {TIPOS.map(t => <option key={t.id} value={t.id}>{t.texto}</option>)}
          </select>
        </label>
      </div>

      {error && <div className="aviso-linea" role="alert">{error}</div>}
      <div className="lista">
        {!cargando && filas.length === 0 && !error && <div className="vacio"><strong>Sin cambios con estos filtros.</strong><span>Probá con otras fechas o con "Todo".</span></div>}
        {filas.map(c => (
          <div key={c.id} className="nota">
            <span className={`chip chip-chico ${ACCION[c.accion].clase}`}>{ACCION[c.accion].texto}</span>
            <div className="nota-texto">
              <p><strong>{c.objeto}</strong>{c.nombre ? ` · ${c.nombre}` : ''}</p>
              {c.accion === 'cambio' && <p className="texto-2">{c.detalle}</p>}
              <span className="texto-3">{c.automatico ? 'Automático' : c.quien} · {fechaHora(c.cuando)}{persona.es_admin && c.area ? ` · ${c.area}` : ''}</span>
            </div>
            {c.tarea_id && <button className="btn btn-secundario btn-chico" onClick={() => ir('tablero', c.tarea_id)}>Ver tarea</button>}
          </div>
        ))}
      </div>
      {hayMas && <div><button className="btn btn-secundario" disabled={cargando} onClick={() => void pedir(filas[filas.length - 1]?.id ?? null)}>{cargando ? 'Cargando…' : 'Ver más'}</button></div>}
    </Marco>
  )
}
