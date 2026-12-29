import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useSesion } from '../lib/sesion'
import { useTareas, useMiembros, acciones, type Avance } from '../lib/datos'
import { supabase, textoError } from '../lib/supabase'
import { ir } from '../lib/ruta'
import { useAvisos } from '../lib/avisos'
import { ambiente, estadoVisible, mesAnterior, varsAmbiente } from '../lib/ambientes'
import { cuandoVence, diasEntre, duracion, fechaLarga, hoyISO, saludo } from '../lib/fechas'
import type { CierreEmpresa, Tarea } from '../lib/tipos'
import { ChipEstado, EtiquetaEmpresa, Progreso } from '../ui/piezas'
import { Icono } from '../ui/Icono'
import { Marco, type ItemNav } from './Marco'
import { Ficha } from './Ficha'
import { ordenEs } from '../lib/texto'

const ABIERTAS = new Set(['pendiente', 'en_curso', 'esperando', 'en_revision'])

export function Hoy({ items, tareaAbierta }: { items: (contadorHoy: number) => ItemNav[]; tareaAbierta: string | null }) {
  const { persona, empresas, empresaPorId, periodos, areaNombre } = useSesion()
  const { tareas, avance, cronometro, error, recargar } = useTareas({ soloMias: true })
  const miembros = useMiembros()
  // Tareas que cubro por una ausencia o un traspaso: se marcan con el nombre de quien las tiene a cargo.
  const cubiertas = useMemo(() => new Map(miembros.filter(m => m.persona_id !== persona.id).map(m => [m.persona_id, m.personas?.nombre ?? 'otra persona'])), [miembros, persona.id])
  const [filtro, setFiltro] = useState<string | null>(() => sessionStorage.getItem('tablero.filtroEmpresa'))
  const [cierres, setCierres] = useState<CierreEmpresa[]>([])
  const hoy = hoyISO()
  const periodo = periodos[0]
  const [plegadas, setPlegadas] = useState<Set<string>>(() => {
    try { const g = localStorage.getItem('tablero.hoy.plegadas'); return new Set(g ? JSON.parse(g) as string[] : ['terminadas']) } catch { return new Set(['terminadas']) }
  })
  const alternar = (id: string) => setPlegadas(prev => {
    const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id)
    localStorage.setItem('tablero.hoy.plegadas', JSON.stringify([...n])); return n
  })

  useEffect(() => { filtro ? sessionStorage.setItem('tablero.filtroEmpresa', filtro) : sessionStorage.removeItem('tablero.filtroEmpresa') }, [filtro])
  useEffect(() => {
    if (!periodo) return
    supabase.from('cierres_empresa').select('empresa_id, fecha_estimada, fecha_real').eq('periodo_id', periodo.id).then(({ data }) => setCierres((data ?? []) as CierreEmpresa[]))
  }, [periodo?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const visibles = useMemo(() => (tareas ?? []).filter(t => !filtro || t.empresa_id === filtro), [tareas, filtro])
  const grupos = useMemo(() => agrupar(visibles, hoy), [visibles, hoy])
  const abiertas = (tareas ?? []).filter(t => ABIERTAS.has(t.estado))
  const empresaFiltro = filtro ? empresaPorId.get(filtro) : undefined
  const amb = empresaFiltro ? ambiente(empresaFiltro.color) : null
  const conteoEmpresa = useMemo(() => {
    const m = new Map<string, number>(); for (const t of tareas ?? []) if (ABIERTAS.has(t.estado) && t.empresa_id) m.set(t.empresa_id, (m.get(t.empresa_id) ?? 0) + 1); return m
  }, [tareas])

  const total = visibles.length
  const terminadas = visibles.filter(t => t.estado === 'terminada').length
  const vencidas = visibles.filter(t => estadoVisible(t, hoy) === 'vencida').length
  const enCurso = visibles.filter(t => t.estado === 'en_curso').length

  return (
    <Marco items={items(abiertas.length)} activo="hoy" seccion={`${areaNombre} · ${periodo ? cap(periodoNombre(periodo.anio, periodo.mes)) : 'Sin mes abierto'}`}
      titulo={empresaFiltro ? `Hoy · ${empresaFiltro.nombre}` : 'Hoy'} estilo={varsAmbiente(amb)} conAmbiente={!!amb} alCrear={recargar}>
      <div className="hoy-cabecera entra-marcado">
        <div style={{ display: 'grid', gap: 4 }}>
          <span className="texto-2">{cap(fechaLarga(hoy))}</span>
          <h2>{saludo()}, {persona.nombre.split(' ')[0]}</h2>
        </div>
        <div className="resumen-dia">
          <div className="dato"><strong>{total - terminadas}</strong><span>Por hacer este mes</span></div>
          <div className="dato"><strong>{enCurso}</strong><span>En curso</span></div>
          <div className={`dato ${vencidas ? 'alerta' : ''}`}><strong>{vencidas}</strong><span>Vencidas</span></div>
          <div className="dato"><strong>{terminadas}<span className="texto-3"> / {total}</span></strong><span>Terminadas</span></div>
        </div>
      </div>

      {cronometro && <Cronometro inicio={cronometro.inicio} nombre={cronometro.tarea_nombre} tareaId={cronometro.tarea_id} alDetener={recargar} />}

      <CuentaCierre cierres={cierres} hoy={hoy} />

      <div className="filtros" role="toolbar" aria-label="Filtrar por empresa">
        <button className={`filtro ${!filtro ? 'activo' : ''}`} onClick={() => setFiltro(null)}>Todas<span className="n">{abiertas.length}</span></button>
        {empresas.filter(e => conteoEmpresa.has(e.id)).map(e => (
          <button key={e.id} className={`filtro ${filtro === e.id ? 'activo' : ''}`} onClick={() => setFiltro(filtro === e.id ? null : e.id)}
            style={filtro === e.id ? { background: ambiente(e.color).color, borderColor: ambiente(e.color).color, color: ambiente(e.color).sobre } : undefined}>
            <span className="punto" style={{ background: filtro === e.id ? ambiente(e.color).sobre : ambiente(e.color).color }} />{e.nombre}<span className="n">{conteoEmpresa.get(e.id)}</span>
          </button>
        ))}
      </div>

      {error ? <div className="aviso-linea"><Icono n="alerta" />{textoError(error)}<button className="btn btn-secundario btn-chico" onClick={recargar}>Reintentar</button></div>
        : tareas === null ? <Esqueleto />
        : tareas.length === 0 ? <div className="lista"><div className="vacio"><strong>No tenés tareas en el mes abierto.</strong><span>Cuando tu jefe te asigne tareas, aparecen acá.</span></div></div>
        : (
          <div className="cascada" style={{ display: 'grid', gap: 20 }} key={filtro ?? 'todas'}>
            {grupos.map((g, gi) => g.tareas.length > 0 && (
              <SeccionPlegable key={g.id} id={g.id} titulo={g.titulo} cuenta={g.tareas.length} ayuda={g.ayuda} indice={gi}
                plegada={plegadas.has(g.id)} alternar={() => alternar(g.id)}>
                <Lista tareas={g.tareas} avance={avance} hoy={hoy} abierta={tareaAbierta} yo={persona.id} nombres={cubiertas} />
              </SeccionPlegable>
            ))}
          </div>
        )}

      {tareaAbierta && <Ficha id={tareaAbierta} cerrar={() => ir('hoy')} alCambiar={recargar} cronometroEn={cronometro?.tarea_id ?? null} />}
    </Marco>
  )
}

interface Grupo { id: string; titulo: string; ayuda?: string; tareas: Tarea[] }
function agrupar(ts: Tarea[], hoy: string): Grupo[] {
  const orden = (a: Tarea, b: Tarea) => Number(b.urgente) - Number(a.urgente) || (a.vence_el ?? '9').localeCompare(b.vence_el ?? '9') || ordenEs(a.nombre, b.nombre)
  const g: Record<string, Tarea[]> = { vencidas: [], hoy: [], semana: [], curso: [], esperando: [], revision: [], mes: [], terminadas: [] }
  for (const t of ts) {
    if (t.estado === 'terminada') { g.terminadas!.push(t); continue }
    if (t.estado === 'en_revision') { g.revision!.push(t); continue }
    if (t.estado === 'esperando') { g.esperando!.push(t); continue }
    const d = t.vence_el ? diasEntre(hoy, t.vence_el) : null
    if (d !== null && d < 0) g.vencidas!.push(t)
    else if (d === 0) g.hoy!.push(t)
    else if (d !== null && d <= 7) g.semana!.push(t)
    else if (t.estado === 'en_curso') g.curso!.push(t)
    else g.mes!.push(t)
  }
  for (const k in g) g[k]!.sort(orden)
  return [
    { id: 'vencidas', titulo: 'Vencidas', tareas: g.vencidas! },
    { id: 'hoy', titulo: 'Para hoy', tareas: g.hoy! },
    { id: 'semana', titulo: 'Esta semana', tareas: g.semana! },
    { id: 'curso', titulo: 'En curso', tareas: g.curso! },
    { id: 'esperando', titulo: 'Esperando a otro', tareas: g.esperando! },
    { id: 'revision', titulo: 'En revisión', tareas: g.revision! },
    { id: 'mes', titulo: 'Resto del mes', ayuda: 'sin fecha o más adelante', tareas: g.mes! },
    { id: 'terminadas', titulo: 'Terminadas', tareas: g.terminadas! },
  ]
}

function Lista({ tareas, avance, hoy, abierta, yo, nombres }: { tareas: Tarea[]; avance: Map<string, Avance>; hoy: string; abierta: string | null; yo: string; nombres: Map<string, string> }) {
  const { empresaPorId, periodos } = useSesion()
  return (
    <div className="lista">
      {tareas.map(t => {
        const emp = t.empresa_id ? empresaPorId.get(t.empresa_id) : undefined
        const est = estadoVisible(t, hoy)
        const a = avance.get(t.id)
        return (
          <button key={t.id} className={`fila ${abierta === t.id ? 'seleccionada' : ''}`} onClick={() => ir('hoy', t.id)}>
            <span className="franja" style={{ background: ambiente(emp?.color).color }} aria-hidden="true" />
            <ChipEstado estado={est} />
            <span className="nombre">
              <strong>{t.nombre}</strong>
              <span className="meta">
                <EtiquetaEmpresa empresa={emp} />
                {t.urgente && <span className="insignia insignia-urgente">Urgente</span>}
                {mesAnterior(t, periodos) && <span className="insignia insignia-otro-mes" title="Es de un mes anterior: cuando la termines, cuenta para ese mes">De {mesAnterior(t, periodos)}</span>}
                {t.responsable_id !== yo && <span className="insignia insignia-cubro" title="La cubrís por una ausencia o un traspaso">Cubrís a {nombres.get(t.responsable_id) ?? 'otra persona'}</span>}
                {t.estado === 'esperando' && t.esperando_a && <span>Esperando a {t.esperando_a}</span>}
                {t.tipo === 'conciliacion' && <span>Conciliación</span>}
              </span>
            </span>
            <span className="col-progreso">{a && <Progreso hechos={a.hechos} total={a.total} />}</span>
            <span className={`vence ${est === 'vencida' ? 'tarde' : ''}`}>{t.estado === 'terminada' ? (t.resultado === 'en_cero' ? 'En cero' : 'Hecha') : t.vence_el ? cuandoVence(t.vence_el, hoy) : 'Sin fecha'}</span>
            <Icono n="flecha" t={16} className="ir" />
          </button>
        )
      })}
    </div>
  )
}

function Cronometro({ inicio, nombre, tareaId, alDetener }: { inicio: string; nombre: string; tareaId: string; alDetener: () => void }) {
  const [ahora, setAhora] = useState(Date.now())
  const { avisar } = useAvisos()
  useEffect(() => { const i = setInterval(() => setAhora(Date.now()), 1000); return () => clearInterval(i) }, [])
  return (
    <div className="cronometro entra-marcado" role="status">
      <span className="pulso" aria-hidden="true" />
      <span className="tiempo">{duracion(ahora - new Date(inicio).getTime())}</span>
      <button className="que" style={{ background: 'none', border: 0, textAlign: 'left', color: 'inherit', padding: 0 }} onClick={() => ir('hoy', tareaId)}>
        <span>Estás trabajando en</span><strong>{nombre}</strong>
      </button>
      <button className="btn btn-secundario btn-chico" onClick={async () => {
        const { error } = await acciones.detenerCronometro(); if (error) avisar(textoError(error), 'error'); else { avisar('Cronómetro detenido'); alDetener() }
      }}><Icono n="pausa" t={14} />Detener</button>
    </div>
  )
}

function CuentaCierre({ cierres, hoy }: { cierres: CierreEmpresa[]; hoy: string }) {
  const { empresaPorId } = useSesion()
  const conFecha = cierres.filter(c => c.fecha_estimada && !c.fecha_real)
  if (conFecha.length === 0) return (
    <div className="aviso-linea"><Icono n="cierre" />Las fechas de cierre del mes todavía no están cargadas. Cuando tu jefe las ponga, acá ves cuánto falta para cada empresa.</div>
  )
  return (
    <div className="cuenta-cierre">
      {conFecha.map(c => {
        const e = empresaPorId.get(c.empresa_id); const d = diasEntre(hoy, c.fecha_estimada!)
        return (
          <div key={c.empresa_id} className="cierre-empresa" style={{ borderLeft: `3px solid ${ambiente(e?.color).color}` }}>
            <strong>{d < 0 ? 0 : d}</strong><span>{d === 1 ? 'día' : 'días'} para el cierre de <b style={{ color: ambiente(e?.color).oscuro }}>{e?.nombre}</b></span>
          </div>
        )
      })}
    </div>
  )
}

function Esqueleto() {
  return <div className="lista" aria-busy="true">{[0, 1, 2, 3, 4].map(i => <div key={i} className="fila" style={{ opacity: 1 - i * 0.15 }}><span className="esq" style={{ width: 84 }} /><span className="esq" style={{ width: '60%' }} /></div>)}</div>
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
function periodoNombre(a: number, m: number) { return `${MESES[m - 1]} ${a}` }
function cap(s: string) { return s.charAt(0).toUpperCase() + s.slice(1) }

/** Grupo de tareas que se pliega y despliega con movimiento (todos los grupos de Hoy). */
function SeccionPlegable({ id, titulo, cuenta, ayuda, indice, plegada, alternar, children }: {
  id: string; titulo: string; cuenta: number; ayuda?: string; indice: number; plegada: boolean; alternar: () => void; children: React.ReactNode
}) {
  return (
    <section className={`seccion seccion-plegable ${plegada ? 'plegada' : ''}`} style={{ '--i': indice } as CSSProperties}>
      <button className="seccion-titulo seccion-boton" onClick={alternar} aria-expanded={!plegada} aria-controls={`grupo-${id}`}>
        <Icono n="flecha" t={14} className="giro-seccion" /><h2>{titulo}</h2><span className="cuenta">{cuenta}</span>{ayuda && <span className="texto-3">· {ayuda}</span>}
        <span className="texto-3 seccion-accion">{plegada ? 'Mostrar' : 'Ocultar'}</span>
      </button>
      <div className="seccion-cuerpo" id={`grupo-${id}`}><div>{children}</div></div>
    </section>
  )
}
