import { useCallback, useEffect, useState } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { useMiembros } from '../lib/datos'
import { hoyISO, MESES } from '../lib/fechas'
import { ir } from '../lib/ruta'
import { Marco } from './Marco'
import { Icono } from '../ui/Icono'

/** Mejora continua (5S y Kaizen medidos): objetivos del trimestre, duración del cierre por empresa (jefe), estándar contra real,
 *  Ordenar la semana (Seiri) e instructivos para revisar. Para el jefe y los supervisores. */

type Indicador = 'dia_habil_cierre' | 'hallazgos' | 'hallazgos_periodo' | 'vencidas_pct' | 'muestras_con_observaciones_pct'
const INDICADORES: Record<Indicador, { texto: string; unidad: string }> = {
  dia_habil_cierre: { texto: 'Día hábil del cierre (promedio)', unidad: 'día hábil' },
  hallazgos: { texto: 'Hallazgos', unidad: 'hallazgos' },
  hallazgos_periodo: { texto: 'Hallazgos de período', unidad: 'hallazgos' },
  vencidas_pct: { texto: 'Tareas terminadas después de vencer', unidad: '%' },
  muestras_con_observaciones_pct: { texto: 'Muestras con observaciones', unidad: '%' },
}
interface Objetivo { id: string; indicador: Indicador; empresa_id: string | null; meta: number; descripcion: string | null; actual: number | null; anterior: number | null; cumple: boolean | null }
interface Cierre { anio: number; mes: number; empresa_id: string; fecha_estimada: string | null; tareas: number; abiertas: number; ultima_terminada: string | null; dia_habil_cierre: number | null; dias_contra_estimada: number | null; estado: 'cerrado' | 'atrasado' | 'en_riesgo' | 'a_tiempo' }
interface Estandar { tarea_tipo_id: string; programacion_id: string | null; nombre: string; empresa_id: string | null; minutos_estandar: number; promedio_real: number; tareas: number; desvio_pct: number; fuera: boolean }
interface Seiri { tipo: 'siempre_en_cero' | 'nadie_la_termina' | 'instructivo_sin_uso'; objeto_id: string; nombre: string; empresa_id: string | null; detalle: string }
interface Instructivo { id: string; nombre: string; instructivo_dueno_id: string | null; instructivo_revisado_hasta: string | null; instructivo_para_revisar: string | null }

const ESTADO_CIERRE = { cerrado: 'Cerrado', atrasado: 'Atrasado', en_riesgo: 'En riesgo', a_tiempo: 'A tiempo' } as const
const fecha = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${a}` }
const num = (n: number | null, unidad: string) => n === null || n === undefined ? 'sin datos' : unidad === '%' ? `${Number(n).toLocaleString('es-AR')} %` : Number(n).toLocaleString('es-AR')

export function MejoraContinua() {
  const { areaId, areaNombre, rol, empresaPorId, empresas } = useSesion()
  const { avisar } = useAvisos()
  const miembros = useMiembros()
  const hoy = hoyISO(); const anio = Number(hoy.slice(0, 4)); const trimestre = Math.floor((Number(hoy.slice(5, 7)) - 1) / 3) + 1
  const [objetivos, setObjetivos] = useState<Objetivo[]>([])
  const [cierres, setCierres] = useState<Cierre[]>([])
  const [estandar, setEstandar] = useState<Estandar[]>([])
  const [seiri, setSeiri] = useState<Seiri[]>([])
  const [instructivos, setInstructivos] = useState<Instructivo[]>([])
  const [cargando, setCargando] = useState(true)
  const [enviando, enviar] = useEnvio()
  const jefe = rol === 'jefe'

  const cargar = useCallback(async () => {
    const [o, c, e, s, i] = await Promise.all([
      supabase.rpc('avance_objetivos', { p_area: areaId, p_anio: anio, p_trimestre: trimestre }),
      jefe ? supabase.rpc('duracion_cierres', { p_area: areaId, p_meses: 6 }) : Promise.resolve({ data: [], error: null }),
      supabase.rpc('estandar_contra_real', { p_area: areaId, p_meses: 3 }),
      supabase.rpc('ordenar_la_semana', { p_area: areaId }),
      supabase.from('tareas_tipo').select('id, nombre, instructivo_dueno_id, instructivo_revisado_hasta, instructivo_para_revisar').eq('area_id', areaId).eq('activa', true).order('nombre'),
    ])
    const fallo = [o, c, e, s, i].map(x => x.error).find(Boolean)
    if (fallo) avisar(textoError(fallo), 'error')
    setObjetivos((o.data ?? []) as Objetivo[]); setCierres((c.data ?? []) as Cierre[]); setEstandar((e.data ?? []) as Estandar[]); setSeiri((s.data ?? []) as Seiri[])
    setInstructivos(((i.data ?? []) as Instructivo[]).filter(x => x.instructivo_para_revisar || (x.instructivo_revisado_hasta && x.instructivo_revisado_hasta < hoy)))
    setCargando(false)
  }, [areaId, anio, trimestre, jefe, avisar, hoy])
  useEffect(() => { cargar() }, [cargar])

  const empresa = (id: string | null) => (id ? empresaPorId.get(id)?.nombre : null) ?? 'Todas las empresas'
  const nombre = (id: string | null) => miembros.find(m => m.persona_id === id)?.personas?.nombre ?? 'sin dueño'

  async function decidir(p: Seiri, decision: 'mantener' | 'quitar' | 'revisar') {
    if (decision === 'quitar' && !confirm(`¿Quitar «${p.nombre}»? No se abre más desde el mes que viene. La tarea de este mes queda como está.`)) return
    const { error } = await supabase.rpc('decidir_seiri', { p_area: areaId, p_tipo: p.tipo, p_objeto: p.objeto_id, p_decision: decision })
    if (error) { avisar(textoError(error), 'error'); return }
    avisar(decision === 'mantener' ? 'Se mantiene; no se vuelve a proponer en 90 días' : decision === 'quitar' ? 'Caso quitado' : 'Instructivo marcado para revisar'); cargar()
  }

  if (rol === 'empleado') return <Marco activo="mejora" seccion={areaNombre} titulo="Mejora continua"><div className="lista"><div className="vacio">Mejora continua es para el jefe y los supervisores.</div></div></Marco>
  return (
    <Marco activo="mejora" seccion={areaNombre} titulo="Mejora continua">
      <p className="texto-2">5S y Kaizen con los datos del tablero: los objetivos del trimestre, cuánto tarda el cierre, qué tareas pesan más de lo que dice el catálogo, qué sobra y qué instructivo hay que poner al día.</p>

      <section className="bloque" aria-labelledby="mc-objetivos">
        <div className="bloque-titulo" id="mc-objetivos"><Icono n="tilde" t={16} />Objetivos del {trimestre}.º trimestre de {anio}</div>
        <span className="texto-3">En todos, menos es mejor. El valor actual lo calcula el tablero con lo cargado en el trimestre.</span>
        {!cargando && objetivos.length === 0 && <span className="texto-3">Todavía no hay objetivos para este trimestre.{jefe && ' Cargá dos o tres abajo.'}</span>}
        {objetivos.map(o => {
          const u = INDICADORES[o.indicador].unidad
          return (
            <div key={o.id} className={`hallazgo ${o.cumple ? 'corregido' : ''}`}>
              <span className={`insignia ${o.cumple === false ? 'insignia-riesgo' : ''}`} style={o.cumple === false ? undefined : { background: 'var(--hover)' }}>{o.cumple === null ? 'Sin datos' : o.cumple ? 'Se cumple' : 'No se cumple'}</span>
              <span style={{ flex: 1 }}>{INDICADORES[o.indicador].texto} · {empresa(o.empresa_id)}{o.descripcion && <span className="texto-3"> · {o.descripcion}</span>}</span>
              <span className="texto-2">Meta {num(o.meta, u)} · hoy {num(o.actual, u)} · trimestre anterior {num(o.anterior, u)}</span>
              {jefe && <button className="btn btn-silencioso btn-chico" aria-label={`Quitar el objetivo ${INDICADORES[o.indicador].texto}`} onClick={() => void enviar(async () => {
                const { error } = await supabase.rpc('quitar_objetivo', { p_objetivo: o.id }); if (error) avisar(textoError(error), 'error'); else cargar()
              })}><Icono n="cerrar" t={14} /></button>}
            </div>
          )
        })}
        {jefe && <NuevoObjetivo anio={anio} trimestre={trimestre} empresas={empresas.map(e => ({ id: e.id, nombre: e.nombre }))} alGuardar={cargar} />}
      </section>

      {jefe && <section className="bloque" aria-labelledby="mc-cierre">
        <div className="bloque-titulo" id="mc-cierre"><Icono n="cierre" t={16} />Duración del cierre por empresa</div>
        <span className="texto-3">En qué día hábil del mes se terminó la última tarea de cierre, contra la fecha estimada. En riesgo: faltan dos días hábiles o menos y hay tareas abiertas.</span>
        {cierres.length === 0 ? <span className="texto-3">Sin tareas de cierre en los últimos meses.</span> : (
          <div className="tabla-control" style={{ gridTemplateColumns: 'minmax(80px, auto) minmax(120px, 1fr) repeat(3, auto)' }} role="table" aria-label="Duración del cierre">
            <div role="row" style={{ display: 'contents' }}><span role="columnheader" className="texto-3">Mes</span><span role="columnheader" className="texto-3">Empresa</span>
            <span role="columnheader" className="texto-3">Estado</span><span role="columnheader" className="texto-3 num">Día hábil</span><span role="columnheader" className="texto-3 num">Contra lo estimado</span></div>
            {cierres.map(c => <div key={`${c.anio}${c.mes}${c.empresa_id}`} role="row" style={{ display: 'contents' }}>{[
              <span key={`${c.anio}${c.mes}${c.empresa_id}m`} role="cell" style={{ textTransform: 'capitalize' }}>{MESES[c.mes - 1]} {c.anio}</span>,
              <span key={`${c.anio}${c.mes}${c.empresa_id}e`} role="cell">{empresa(c.empresa_id)}</span>,
              <span key={`${c.anio}${c.mes}${c.empresa_id}s`} role="cell" className={c.estado === 'atrasado' || c.estado === 'en_riesgo' ? 'partida-vieja' : ''}>{ESTADO_CIERRE[c.estado]}{c.abiertas > 0 && ` · ${c.abiertas} abiertas`}</span>,
              <span key={`${c.anio}${c.mes}${c.empresa_id}d`} role="cell" className="num">{c.dia_habil_cierre ?? '·'}</span>,
              <span key={`${c.anio}${c.mes}${c.empresa_id}c`} role="cell" className="num">{c.dias_contra_estimada == null ? (c.fecha_estimada ? `estimada ${fecha(c.fecha_estimada)}` : 'sin fecha estimada') : c.dias_contra_estimada === 0 ? 'el día estimado' : c.dias_contra_estimada > 0 ? `${c.dias_contra_estimada} hábiles después` : `${-c.dias_contra_estimada} hábiles antes`}</span>,
            ]}</div>)}
          </div>)}
      </section>}

      <section className="bloque" aria-labelledby="mc-estandar">
        <div className="bloque-titulo" id="mc-estandar"><Icono n="historial" t={16} />Estándar contra real (últimos tres meses)</div>
        <span className="texto-3">Minutos del catálogo contra el promedio del cronómetro en lo terminado. Más de 30 % de diferencia: revisar el estándar, el peso o la tarea.</span>
        {estandar.length === 0 ? <span className="texto-3">Sin tareas terminadas con cronómetro y minutos estándar.</span> :
          estandar.map(x => (
            <div key={`${x.tarea_tipo_id}${x.programacion_id}`} className={`hallazgo ${x.fuera ? '' : 'corregido'}`}>
              {x.fuera && <span className="insignia insignia-riesgo">{x.desvio_pct > 0 ? `+${x.desvio_pct} %` : `${x.desvio_pct} %`}</span>}
              <span style={{ flex: 1 }}>{x.nombre}{x.empresa_id && <span className="texto-3"> · {empresa(x.empresa_id)}</span>}</span>
              <span className="texto-2">{x.minutos_estandar} min estándar · {Number(x.promedio_real).toLocaleString('es-AR')} min reales · {x.tareas === 1 ? '1 tarea' : `${x.tareas} tareas`}</span>
            </div>))}
        {estandar.some(x => x.fuera) && <button className="btn btn-silencioso btn-chico" style={{ justifySelf: 'start' }} onClick={() => ir('catalogo')}>Ir al catálogo</button>}
      </section>

      <section className="bloque" aria-labelledby="mc-seiri">
        <div className="bloque-titulo" id="mc-seiri"><Icono n="tablero" t={16} />Ordenar la semana (Seiri)</div>
        <span className="texto-3">Lo que según los datos sobra. Si se mantiene, no se vuelve a proponer en 90 días; quitar un caso lo hace el jefe y vale desde el mes que viene.</span>
        {!cargando && seiri.length === 0 && <span className="texto-3">No hay nada para ordenar esta semana.</span>}
        {seiri.map(p => (
          <div key={`${p.tipo}${p.objeto_id}`} className="hallazgo">
            <span style={{ flex: 1 }}>{p.nombre}{p.empresa_id && <span className="texto-3"> · {empresa(p.empresa_id)}</span>}<span className="texto-3" style={{ display: 'block' }}>{p.detalle}</span></span>
            <button className="btn btn-silencioso btn-chico" disabled={enviando} onClick={() => void enviar(() => decidir(p, 'mantener'))}>Mantener</button>
            {p.tipo === 'instructivo_sin_uso'
              ? <button className="btn btn-secundario btn-chico" disabled={enviando} onClick={() => void enviar(() => decidir(p, 'revisar'))}>Marcar para revisar</button>
              : jefe && <button className="btn btn-secundario btn-chico" disabled={enviando} onClick={() => void enviar(() => decidir(p, 'quitar'))}>Quitar caso</button>}
          </div>))}
      </section>

      <section className="bloque" aria-labelledby="mc-instructivos">
        <div className="bloque-titulo" id="mc-instructivos"><Icono n="ayuda" t={16} />Instructivos para poner al día (Seiketsu)</div>
        {!cargando && instructivos.length === 0 && <span className="texto-3">Todos los instructivos con fecha de revisión están al día.</span>}
        {instructivos.map(x => (
          <div key={x.id} className="hallazgo">
            <span style={{ flex: 1 }}>{x.nombre}<span className="texto-3" style={{ display: 'block' }}>{x.instructivo_para_revisar ?? `La revisión venció el ${fecha(x.instructivo_revisado_hasta!)}`} · dueño: {nombre(x.instructivo_dueno_id)}</span></span>
            <button className="btn btn-silencioso btn-chico" onClick={() => ir('catalogo')}>Abrir el catálogo</button>
          </div>))}
      </section>
    </Marco>
  )
}

function NuevoObjetivo({ anio, trimestre, empresas, alGuardar }: { anio: number; trimestre: number; empresas: { id: string; nombre: string }[]; alGuardar: () => void }) {
  const { areaId } = useSesion()
  const { avisar } = useAvisos()
  const [ind, setInd] = useState<Indicador>('dia_habil_cierre'); const [emp, setEmp] = useState(''); const [meta, setMeta] = useState(''); const [desc, setDesc] = useState('')
  const [enviando, enviar] = useEnvio()
  async function guardar() {
    const m = Number(meta.replace(',', '.'))
    if (!meta.trim() || Number.isNaN(m) || m < 0) { avisar('La meta va con un número desde 0.', 'error'); return }
    const { error } = await supabase.rpc('guardar_objetivo', { p_area: areaId, p_anio: anio, p_trimestre: trimestre, p_indicador: ind, p_empresa: emp || null, p_meta: m, p_descripcion: desc.trim() || null })
    if (error) { avisar(textoError(error), 'error'); return }
    setMeta(''); setDesc(''); avisar('Objetivo guardado'); alGuardar()
  }
  return (
    <div className="conciliacion" style={{ alignItems: 'end' }}>
      <label className="campo"><span className="campo-etiqueta">Indicador</span><select value={ind} onChange={e => setInd(e.target.value as Indicador)}>{(Object.keys(INDICADORES) as Indicador[]).map(k => <option key={k} value={k}>{INDICADORES[k].texto}</option>)}</select></label>
      <label className="campo"><span className="campo-etiqueta">Empresa</span><select value={emp} onChange={e => setEmp(e.target.value)}><option value="">Todas</option>{empresas.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label>
      <label className="campo"><span className="campo-etiqueta">Meta ({INDICADORES[ind].unidad}, como máximo)</span><input inputMode="decimal" value={meta} onChange={e => setMeta(e.target.value)} /></label>
      <label className="campo"><span className="campo-etiqueta">Para qué (opcional)</span><input maxLength={300} value={desc} onChange={e => setDesc(e.target.value)} /></label>
      <div className="fila-botones" style={{ gridColumn: '1 / -1', justifyContent: 'flex-end' }}><button className="btn btn-primario btn-chico" disabled={enviando || !meta.trim()} onClick={() => void enviar(guardar)}>Guardar objetivo</button></div>
    </div>
  )
}
