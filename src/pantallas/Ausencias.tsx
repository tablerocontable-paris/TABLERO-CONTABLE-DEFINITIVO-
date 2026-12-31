import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { useMiembros } from '../lib/datos'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { diasEntre, fechaConAnio, fechaCorta, hoyISO } from '../lib/fechas'
import { estadoVisible } from '../lib/estados'
import type { EstadoTarea } from '../lib/tipos'
import { ChipEstado, EtiquetaEmpresa, Vacio } from '../ui/piezas'
import { errorRango } from '../lib/texto'
import { Marco } from './Marco'
import { Ventana } from '../ui/Ventana'
import { Icono } from '../ui/Icono'

interface Ausencia { id: string; persona_id: string; desde: string; hasta: string; reemplazo_id: string | null }
interface Traspaso { id: string; de_id: string; a_id: string; desde: string; hasta: string | null; programacion_id: string | null }

/** Ausencias y reemplazos + traspaso de cartera (definitivo o temporal). Sin motivo: no se guardan licencias médicas. */
export function Ausencias() {
  const { areaNombre, rol } = useSesion()
  const { avisar } = useAvisos()
  const miembros = useMiembros()
  const [aus, setAus] = useState<Ausencia[]>([]); const [tras, setTras] = useState<Traspaso[]>([])
  const [ventana, setVentana] = useState<null | 'ausencia' | 'traspaso'>(null)
  const nombre = (id: string | null) => miembros.find(m => m.persona_id === id)?.personas?.nombre ?? '—'
  const hoy = hoyISO()
  const cargar = useCallback(async () => {
    const [a, t] = await Promise.all([
      supabase.from('ausencias').select('id, persona_id, desde, hasta, reemplazo_id').order('desde'),
      supabase.from('traspasos').select('id, de_id, a_id, desde, hasta, programacion_id').order('desde', { ascending: false }),
    ])
    if (a.error) avisar(textoError(a.error), 'error')
    setAus((a.data ?? []) as Ausencia[]); setTras(((t.data ?? []) as Traspaso[]).filter(x => !x.hasta || x.hasta >= hoy))
  }, [avisar, hoy])
  useEffect(() => { cargar() }, [cargar])
  const gestiona = rol !== 'empleado'
  const vigentes = aus.filter(a => a.hasta >= hoy)
  const pasadas = aus.filter(a => a.hasta < hoy).reverse()
  async function quitar(tabla: 'ausencias' | 'traspasos', id: string) {
    const { error } = await supabase.from(tabla).delete().eq('id', id)
    if (error) avisar(textoError(error), 'error'); else cargar()
  }
  return (
    <Marco activo="ausencias" seccion={areaNombre} titulo="Ausencias y traspasos"
      acciones={gestiona ? <><button className="btn btn-secundario" onClick={() => setVentana('ausencia')}><Icono n="mas" t={16} />Ausencia</button>
        <button className="btn btn-secundario" onClick={() => setVentana('traspaso')}><Icono n="mas" t={16} />Traspaso</button></> : undefined}>
      <section className="seccion">
        <div className="seccion-titulo"><h2>Ausencias vigentes y próximas</h2><span className="texto-3">· quien reemplaza ve y trabaja las tareas mientras dure; abrí cada una para ver cuáles toma</span></div>
        <div className="lista">
          {vigentes.length === 0 && <Vacio titulo="No hay ausencias vigentes ni próximas." texto="Cargá vacaciones o licencias con tiempo: las tareas de esos días pasan solas a quien reemplaza." />}
          {vigentes.map(a => <FilaAusencia key={a.id} a={a} hoy={hoy} nombre={nombre} quitar={gestiona ? () => quitar('ausencias', a.id) : undefined} contarAlAbrir />)}
        </div>
        {pasadas.length > 0 && (
          <details className="plegable">
            <summary className="seccion-titulo"><Icono n="flecha" t={14} /><h2>Ya tomadas</h2><span className="cuenta">{pasadas.length}</span></summary>
            <div className="lista" style={{ marginTop: 10 }}>{pasadas.map(a => <FilaAusencia key={a.id} a={a} hoy={hoy} nombre={nombre} />)}</div>
          </details>
        )}
      </section>
      <section className="seccion">
        <div className="seccion-titulo"><h2>Traspasos de cartera</h2><span className="texto-3">· definitivos o temporales; el mes nuevo ya se arma con el nuevo responsable</span></div>
        <div className="lista">
          {tras.length === 0 && <Vacio titulo="No hay traspasos vigentes." texto="Un traspaso pasa una tarea mensual a otra persona por un tiempo, sin cambiar quién la tiene a cargo." />}
          {tras.map(t => <div key={t.id} className="nota"><div className="nota-texto"><p>De <strong>{nombre(t.de_id)}</strong> a <strong>{nombre(t.a_id)}</strong></p>
            <span className="texto-3">Desde el {fechaCorta(t.desde)}{t.hasta ? ` hasta el ${fechaCorta(t.hasta)}` : ' · definitivo'} · {t.programacion_id ? 'una tarea' : 'toda la cartera'}</span></div>
            {gestiona && <button className="btn btn-silencioso btn-chico" onClick={() => quitar('traspasos', t.id)}>Quitar</button>}</div>)}
        </div>
      </section>
      {ventana && <VentanaCarga tipo={ventana} miembros={miembros.map(m => ({ id: m.persona_id, nombre: m.personas?.nombre ?? '' }))} cerrar={() => setVentana(null)} listo={() => { setVentana(null); cargar() }} />}
    </Marco>
  )
}

function VentanaCarga({ tipo, miembros, cerrar, listo }: { tipo: 'ausencia' | 'traspaso'; miembros: { id: string; nombre: string }[]; cerrar: () => void; listo: () => void }) {
  const { persona } = useSesion()
  const [de, setDe] = useState(''); const [a, setA] = useState(''); const [desde, setDesde] = useState(hoyISO()); const [hasta, setHasta] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, enviar] = useEnvio()
  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (!de || !a || de === a) { setError('Elegí dos personas distintas.'); return }
    if (tipo === 'ausencia' && !hasta) { setError('Poné hasta cuándo.'); return }
    const rango = errorRango(desde, hasta); if (rango) { setError(rango); return }
    const fila: Record<string, string | null> = tipo === 'ausencia'
      ? { persona_id: de, reemplazo_id: a, desde, hasta, creada_por: persona.id }
      : { de_id: de, a_id: a, desde, hasta: hasta || null, creado_por: persona.id }
    const { error } = await supabase.from(tipo === 'ausencia' ? 'ausencias' : 'traspasos').insert(fila)
    if (error) setError(textoError(error)); else listo()
  }
  const sel = (v: string, f: (x: string) => void, et: string) => (
    <label className="campo"><span className="campo-etiqueta">{et}</span><select value={v} onChange={e => f(e.target.value)}><option value="">Elegí</option>{miembros.map(m => <option key={m.id} value={m.id}>{m.nombre}</option>)}</select></label>)
  return (
    <Ventana titulo={tipo === 'ausencia' ? 'Cargar ausencia' : 'Traspasar cartera'} cerrar={cerrar}>
      <form onSubmit={e => { e.preventDefault(); void enviar(() => guardar(e)) }} style={{ display: 'grid', gap: 14 }}>
        {sel(de, setDe, tipo === 'ausencia' ? 'Quién falta' : 'De')}
        {sel(a, setA, tipo === 'ausencia' ? 'Quién lo reemplaza' : 'A')}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label className="campo"><span className="campo-etiqueta">Desde</span><input type="date" value={desde} onChange={e => setDesde(e.target.value)} /></label>
          <label className="campo"><span className="campo-etiqueta">{tipo === 'ausencia' ? 'Hasta' : 'Hasta (vacío = definitivo)'}</span><input type="date" value={hasta} min={desde || undefined} onChange={e => setHasta(e.target.value)} /></label>
        </div>
        {tipo === 'ausencia' && <p className="texto-3">No se guarda el motivo.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila-botones"><button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button><button className="btn btn-primario" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button></div>
      </form>
    </Ventana>
  )
}

interface TareaAusencia { origen: 'tarea' | 'prevista'; tarea_id: string | null; nombre: string; empresa_id: string | null; fecha: string | null; estado: EstadoTarea; peso: number }

/** Una ausencia con las tareas que toma quien reemplaza: las del mes abierto que vencen en esos días (y las atrasadas,
 *  si ya empezó) y las que el catálogo va a crear en los meses que todavía no se abrieron. */
function FilaAusencia({ a, hoy, nombre, quitar, contarAlAbrir = false }: { a: Ausencia; hoy: string; nombre: (id: string | null) => string; quitar?: () => void; contarAlAbrir?: boolean }) {
  const { empresaPorId } = useSesion()
  const dias = diasEntre(a.desde, a.hasta) + 1
  const ahora = a.desde <= hoy && a.hasta >= hoy
  const [tareas, setTareas] = useState<TareaAusencia[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [abierta, setAbierta] = useState(false)
  const leer = useCallback(async () => {
    const { data, error } = await supabase.rpc('tareas_de_ausencia', { p_ausencia: a.id })
    if (error) setError(textoError(error)); else { setError(null); setTareas((data ?? []) as TareaAusencia[]) }
  }, [a.id])
  useEffect(() => { if (contarAlAbrir) void leer() }, [contarAlAbrir, leer])
  useEffect(() => { if (abierta && tareas === null) void leer() }, [abierta, tareas, leer])
  const n = tareas?.length ?? 0
  const previstas = tareas?.filter(t => t.origen === 'prevista').length ?? 0
  const quien = a.reemplazo_id ? nombre(a.reemplazo_id) : null
  const cuantas = tareas === null ? '' : n === 0 ? 'no tiene tareas que venzan en esos días' : `${n} ${n === 1 ? 'tarea' : 'tareas'}`
  return (
    <div className={`nota fila-ausencia ${abierta ? 'abierta' : ''}`}>
      <div className="nota-texto">
        <p><strong>{nombre(a.persona_id)}</strong> del {fechaConAnio(a.desde)} al {fechaConAnio(a.hasta)}<span className="texto-3"> · {dias} {dias === 1 ? 'día' : 'días'}</span>
          {ahora && <span className="insignia insignia-hoy">Ausente hoy</span>}</p>
        <span className="texto-3">
          {quien ? <>Lo reemplaza {quien}{tareas !== null && <> · {n ? 'toma ' : ''}{cuantas}</>}</>
            : <span className="texto-alerta">Sin reemplazo cargado{tareas !== null && n > 0 ? `: ${cuantas} quedan sin quien las tome` : ''}</span>}
        </span>
        <button type="button" className="btn btn-silencioso btn-chico ver-tareas" aria-expanded={abierta} onClick={() => setAbierta(v => !v)}>
          <Icono n="flecha" t={14} className={`giro-flecha ${abierta ? 'abierto' : ''}`} />{abierta ? 'Ocultar tareas' : 'Ver qué tareas toma'}
        </button>
        {abierta && (
          <div className="tareas-ausencia entra-medio">
            {error && <p className="error" role="alert">{error}</p>}
            {!error && tareas === null && <p className="texto-3" aria-busy="true">Buscando las tareas…</p>}
            {tareas !== null && n === 0 && <p className="texto-3">Ninguna tarea de {nombre(a.persona_id)} vence entre el {fechaCorta(a.desde)} y el {fechaCorta(a.hasta)}.</p>}
            {n > 0 && (
              <ul>
                {tareas!.map((t, i) => (
                  <li key={t.tarea_id ?? `p${i}`}>
                    <span className="ta-fecha">{t.fecha ? fechaCorta(t.fecha) : 'Sin fecha'}</span>
                    <span className="ta-nombre">{t.nombre}</span>
                    <EtiquetaEmpresa empresa={t.empresa_id ? empresaPorId.get(t.empresa_id) : undefined} />
                    {t.origen === 'prevista' ? <span className="insignia insignia-prevista" title="El mes todavía no se abrió: es la tarea que va a crear el catálogo">Prevista</span>
                      : <ChipEstado estado={estadoVisible({ estado: t.estado, vence_el: t.fecha }, hoy)} chico />}
                  </li>
                ))}
              </ul>
            )}
            {previstas > 0 && <p className="texto-3">Las previstas son de meses que todavía no se abrieron: salen del catálogo y pueden cambiar si cambia el catálogo o los vencimientos.</p>}
          </div>
        )}
      </div>
      {quitar && <button className="btn btn-silencioso btn-chico" onClick={quitar}>Quitar</button>}
    </div>
  )
}
