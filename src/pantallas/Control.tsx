import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { useMiembros } from '../lib/datos'
import { fechaHora, MESES } from '../lib/fechas'
import { ir } from '../lib/ruta'
import { Marco } from './Marco'
import { Ficha } from './Ficha'
import { Icono } from '../ui/Icono'
import { VentanaTexto } from '../ui/Ventana'

const TIPOS = { registracion: 'Registración', imputacion: 'Imputación', clasificacion: 'Clasificación', periodo: 'Período', duplicacion: 'Duplicación', omision: 'Omisión' } as const
type Tipo = keyof typeof TIPOS
const mesCorto = (anio: number, mes: number) => `${(MESES[mes - 1] ?? '').slice(0, 3)} ${String(anio).slice(2)}`

interface Muestra { id: string; tarea_id: string; elegida_el: string; resultado: string | null; nota: string | null; revisada_el: string | null; revisor_id: string
  tareas: { nombre: string; responsable_id: string; evidencia_ruta: string | null; asiento_quiter: string | null } | null }
interface Tendencia { anio: number; mes: number; tipo: Tipo; empresa_id: string | null; tarea_tipo_id: string | null; definicion: string; cantidad: number; sin_corregir: number }
interface Repetido { tipo: Tipo; empresa_id: string | null; definicion: string; meses_seguidos: number; desde_anio: number; desde_mes: number; hasta_anio: number; hasta_mes: number }
interface Analisis { id: string; tarea_tipo_id: string; tipo: Tipo; abierto_el: string; porques: string[] | null; causa: string | null; mejora_id: string | null; hecho_el: string | null; tareas_tipo: { nombre: string } | null }

/** Control: revisión por muestreo, hallazgos con tendencia y cinco porqués. Para el jefe y los supervisores. */
export function Control({ tareaAbierta }: { tareaAbierta: string | null }) {
  const { areaId, areaNombre, rol, persona, empresaPorId } = useSesion()
  const { avisar } = useAvisos()
  const miembros = useMiembros()
  const [muestras, setMuestras] = useState<Muestra[] | null>(null)
  const [tendencia, setTendencia] = useState<Tendencia[]>([])
  const [repetidos, setRepetidos] = useState<Repetido[]>([])
  const [analisis, setAnalisis] = useState<Analisis[]>([])
  const [observar, setObservar] = useState<Muestra | null>(null)
  const [enviando, enviar] = useEnvio()

  const cargar = useCallback(async () => {
    const [m, t, r, a] = await Promise.all([
      supabase.from('muestreos').select('id, tarea_id, elegida_el, resultado, nota, revisada_el, revisor_id, tareas(nombre, responsable_id, evidencia_ruta, asiento_quiter)').eq('area_id', areaId).order('elegida_el', { ascending: false }).limit(60),
      supabase.rpc('tendencia_hallazgos', { p_area: areaId, p_meses: 6 }),
      supabase.rpc('hallazgos_repetidos', { p_area: areaId }),
      supabase.from('analisis_causa').select('id, tarea_tipo_id, tipo, abierto_el, porques, causa, mejora_id, hecho_el, tareas_tipo(nombre)').eq('area_id', areaId).order('abierto_el', { ascending: false }).limit(30),
    ])
    const fallo = [m, t, r, a].map(x => x.error).find(Boolean)
    if (fallo) avisar(textoError(fallo), 'error')
    setMuestras((m.data ?? []) as unknown as Muestra[]); setTendencia((t.data ?? []) as Tendencia[]); setRepetidos((r.data ?? []) as Repetido[]); setAnalisis((a.data ?? []) as unknown as Analisis[])
  }, [areaId, avisar])
  useEffect(() => { cargar() }, [cargar])

  const nombre = (id: string) => miembros.find(x => x.persona_id === id)?.personas?.nombre ?? ''
  const pendientes = (muestras ?? []).filter(m => !m.resultado)
  const revisadas = (muestras ?? []).filter(m => m.resultado).slice(0, 10)

  // Hallazgos por tipo y mes (últimos 6 meses).
  const meses = useMemo(() => [...new Set(tendencia.map(x => x.anio * 12 + x.mes - 1))].sort((a, b) => a - b), [tendencia])
  const porTipo = useMemo(() => (Object.keys(TIPOS) as Tipo[]).map(tp => ({ tp, por: meses.map(n => tendencia.filter(x => x.tipo === tp && x.anio * 12 + x.mes - 1 === n).reduce((s, x) => s + Number(x.cantidad), 0)) }))
    .filter(x => x.por.some(Boolean)), [tendencia, meses])
  const porEmpresa = useMemo(() => {
    const m = new Map<string, number>()
    for (const x of tendencia) m.set(x.empresa_id ?? '', (m.get(x.empresa_id ?? '') ?? 0) + Number(x.cantidad))
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [tendencia])

  async function registrar(m: Muestra, resultado: 'sin_observaciones' | 'con_observaciones', nota: string | null) {
    const { error } = await supabase.rpc('registrar_muestreo', { p_muestreo: m.id, p_resultado: resultado, p_nota: nota })
    if (error) { avisar(textoError(error), 'error'); return false }
    avisar(resultado === 'sin_observaciones' ? 'Muestra revisada, sin observaciones' : 'Muestra revisada; le avisamos al responsable'); cargar(); return true
  }

  if (rol === 'empleado') return <Marco activo="control" seccion={areaNombre} titulo="Control"><div className="lista"><div className="vacio">Control es para el jefe y los supervisores.</div></div></Marco>
  return (
    <Marco activo="control" seccion={areaNombre} titulo="Control">
      <p className="texto-2">Lo que el tablero controla solo: la revisión por muestreo de lo terminado, los hallazgos que se repiten y el análisis de los cinco porqués.</p>

      <section className="bloque" aria-labelledby="c-muestreo">
        <div className="bloque-titulo" id="c-muestreo"><Icono n="revision" t={16} />Revisión por muestreo {pendientes.length > 0 && <span className="texto-3">{pendientes.length} para revisar</span>}</div>
        <span className="texto-3">Cada noche se elige al azar un porcentaje de lo terminado en el día (lo fija el jefe en Administración). Revisá la evidencia y anotá el resultado; si hay un error, cargá también el hallazgo en la tarea.</span>
        <div className="lista">
          {muestras === null && <div className="vacio" aria-busy="true">Cargando…</div>}
          {muestras && pendientes.length === 0 && <div className="vacio">No hay muestras para revisar.</div>}
          {pendientes.map(m => (
            <div key={m.id} className="fila fila-control">
              <span className="nombre"><strong>{m.tareas?.nombre}</strong>
                <span className="meta">{nombre(m.tareas?.responsable_id ?? '')} · elegida el {fechaHora(m.elegida_el)}{m.revisor_id !== persona.id && ` · revisa ${nombre(m.revisor_id)}`}
                  {m.tareas?.asiento_quiter && ` · asiento ${m.tareas.asiento_quiter}`}{m.tareas?.evidencia_ruta && ' · con papel de trabajo'}</span></span>
              <button className="btn btn-silencioso btn-chico" onClick={() => ir('control', m.tarea_id)}>Abrir tarea</button>
              <button className="btn btn-silencioso btn-chico" onClick={() => setObservar(m)}>Con observaciones</button>
              <button className="btn btn-secundario btn-chico" disabled={enviando} onClick={() => void enviar(() => registrar(m, 'sin_observaciones', null))}><Icono n="tilde" t={14} />Sin observaciones</button>
            </div>
          ))}
        </div>
        {revisadas.length > 0 && <details className="plegable"><summary className="texto-2">Últimas revisadas</summary>
          {revisadas.map(m => <div key={m.id} className="texto-3">{m.tareas?.nombre}: {m.resultado === 'sin_observaciones' ? 'sin observaciones' : `con observaciones (${m.nota})`} · {m.revisada_el ? fechaHora(m.revisada_el) : ''}</div>)}
        </details>}
      </section>

      <section className="bloque" aria-labelledby="c-tendencia">
        <div className="bloque-titulo" id="c-tendencia"><Icono n="alerta" t={16} />Hallazgos de los últimos meses</div>
        {porTipo.length === 0 ? <span className="texto-3">Sin hallazgos en los últimos seis meses.</span> : (
          <div className="tabla-control" style={{ gridTemplateColumns: `minmax(120px, 1fr) repeat(${meses.length}, 64px)` }} role="table" aria-label="Hallazgos por tipo y mes">
            <div role="row" style={{ display: 'contents' }}><span role="columnheader" className="texto-3">Tipo</span>{meses.map(n => <span key={n} role="columnheader" className="texto-3 num">{mesCorto(Math.floor(n / 12), n % 12 + 1)}</span>)}</div>
            {porTipo.map(x => <div key={x.tp} role="row" style={{ display: 'contents' }}><span role="cell">{TIPOS[x.tp]}</span>{x.por.map((c, i) => <span key={i} role="cell" className="num">{c || '·'}</span>)}</div>)}
          </div>)}
        {porEmpresa.length > 0 && <span className="texto-3">Por empresa: {porEmpresa.map(([e, n]) => `${empresaPorId.get(e)?.nombre ?? 'Sin empresa'} ${n}`).join(' · ')}</span>}
        <div className="bloque-titulo" style={{ marginTop: 8 }}>Se repiten tres meses seguidos</div>
        {repetidos.length === 0 ? <span className="texto-3">Ningún hallazgo se repite tres meses seguidos en la misma tarea.</span> :
          repetidos.map((r, i) => (
            <div key={i} className="hallazgo"><span className="insignia insignia-riesgo">{TIPOS[r.tipo]}</span>
              <span style={{ flex: 1 }}>{r.definicion}{r.empresa_id && ` · ${empresaPorId.get(r.empresa_id)?.nombre ?? ''}`}</span>
              <span className="texto-3">{r.meses_seguidos} meses seguidos, de {mesCorto(r.desde_anio, r.desde_mes)} a {mesCorto(r.hasta_anio, r.hasta_mes)}</span></div>))}
      </section>

      <section className="bloque" aria-labelledby="c-porques">
        <div className="bloque-titulo" id="c-porques"><Icono n="ayuda" t={16} />Cinco porqués</div>
        <span className="texto-3">Al tercer hallazgo del mismo tipo en la misma tarea se abre un análisis corto: por qué pasó (hasta cinco veces), la causa y la mejora que sale. La mejora queda en Mejoras.</span>
        {analisis.length === 0 && <span className="texto-3">No hay análisis abiertos.</span>}
        {analisis.map(a => a.hecho_el
          ? <div key={a.id} className="hallazgo corregido"><span className="insignia" style={{ background: 'var(--hover)' }}>{TIPOS[a.tipo]}</span><span style={{ flex: 1 }}>{a.tareas_tipo?.nombre}: {a.causa}</span>
              <button className="btn btn-silencioso btn-chico" onClick={() => ir('mejoras')}>Ver mejora</button></div>
          : <AnalisisAbierto key={a.id} a={a} alTerminar={cargar} />)}
      </section>

      {observar && <VentanaTexto titulo="Muestra con observaciones" etiqueta="Qué observaste" boton="Guardar" minimo={3}
        ayuda={`Le avisamos a quien hizo «${observar.tareas?.nombre}». Si es un error, cargá también el hallazgo en la tarea para que cuente en la tendencia.`}
        cerrar={() => setObservar(null)} enviar={async n => { if (await registrar(observar, 'con_observaciones', n)) setObservar(null) }} />}
      {tareaAbierta && <Ficha id={tareaAbierta} cerrar={() => ir('control')} alCambiar={cargar} cronometroEn={null} />}
    </Marco>
  )
}

function AnalisisAbierto({ a, alTerminar }: { a: Analisis; alTerminar: () => void }) {
  const { avisar } = useAvisos()
  const [porques, setPorques] = useState(['', '', '', '', ''])
  const [causa, setCausa] = useState(''); const [mejora, setMejora] = useState('')
  const [enviando, enviar] = useEnvio()
  async function guardar() {
    const { error } = await supabase.rpc('completar_analisis', { p_analisis: a.id, p_porques: porques.map(p => p.trim()).filter(Boolean), p_causa: causa.trim(), p_mejora: mejora.trim() })
    if (error) { avisar(textoError(error), 'error'); return }
    avisar('Análisis guardado; la mejora quedó propuesta en Mejoras'); alTerminar()
  }
  return (
    <div className="editor-catalogo">
      <strong>{TIPOS[a.tipo]} en «{a.tareas_tipo?.nombre}» · abierto el {fechaHora(a.abierto_el)}</strong>
      {porques.map((p, i) => <label key={i} className="campo"><span className="campo-etiqueta">{i === 0 ? '¿Por qué pasó?' : '¿Y por qué?'}</span>
        <input className="input" maxLength={500} value={p} onChange={e => setPorques(porques.map((x, j) => j === i ? e.target.value : x))} /></label>)}
      <label className="campo"><span className="campo-etiqueta">Causa de fondo</span><input className="input" maxLength={2000} value={causa} onChange={e => setCausa(e.target.value)} /></label>
      <label className="campo"><span className="campo-etiqueta">Mejora que sale del análisis</span><input className="input" maxLength={200} value={mejora} onChange={e => setMejora(e.target.value)} /></label>
      <div className="fila-botones" style={{ justifyContent: 'flex-end' }}>
        <button className="btn btn-primario btn-chico" disabled={enviando || !porques.some(p => p.trim()) || causa.trim().length < 5 || mejora.trim().length < 3} onClick={() => void enviar(guardar)}>Guardar análisis</button></div>
    </div>
  )
}
