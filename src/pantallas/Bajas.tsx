import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../lib/avisos'
import { irBaja } from '../lib/ruta'
import { cuandoVence, fechaConAnio, fechaHora } from '../lib/fechas'
import { estadoVisible } from '../lib/ambientes'
import type { Empresa, EstadoTarea, Rol } from '../lib/tipos'
import { Marco, avisarCambioBajas, type ItemNav } from './Marco'
import { Avatar, ChipEstado, EtiquetaEmpresa } from '../ui/piezas'
import { Icono } from '../ui/Icono'
import { ordenEs } from '../lib/texto'

type Que = 'programacion' | 'tarea' | 'revision_tarea' | 'revision_programacion' | 'persona_a_cargo'
interface FilaBaja { id: string; persona_id: string; persona_nombre: string; rol: Rol; dada_el: string; efectiva_el: string; dada_por_nombre: string; pendientes: number; repartida_el: string | null; volvio: boolean }
interface Abierta { id: string; estado: EstadoTarea; vence_el: string | null; mes: string; revisor_id: string | null }
interface Candidato { persona_id: string; nombre: string; rol: Rol; jefe_directo_id: string | null; puntos: number; tareas: number; ausente_hasta: string | null }
interface Panel {
  baja: { id: string; persona_id: string; nombre: string; rol: Rol; dada_el: string; efectiva_el: string; dada_por: string; jefe_directo: string | null; notas: string[]; repartida_el: string | null; pendientes: number; volvio: boolean }
  mensuales: { id: string; nombre: string; empresa_id: string | null; peso: number; revisor_id: string | null; regla: string; dia: number | null; meses: number[] | null; abiertas: Abierta[] }[]
  tareas: { id: string; nombre: string; estado: EstadoTarea; vence_el: string | null; empresa_id: string | null; peso: number; revisor_id: string | null; urgente: boolean; mes: string; de_otro_mes: boolean; mes_origen: string | null }[]
  revisiones: { id: string; nombre: string; estado: EstadoTarea; vence_el: string | null; empresa_id: string | null; responsable_id: string; responsable: string; mes: string }[]
  revisiones_mensuales: { id: string; nombre: string; empresa_id: string | null; responsable_id: string; responsable: string }[]
  a_cargo: { persona_id: string; nombre: string; rol: Rol }[]
  candidatos: Candidato[]
  hecho: { que: Que; descripcion: string; a: string; por: string; cuando: string }[]
}
/** Cada cosa a repartir, con lo que hace falta para mostrarla y validarla. */
interface Item {
  clave: string; que: Que; id: string; grupo: 'mensuales' | 'tareas' | 'revisiones' | 'a_cargo'
  nombre: string; empresa_id: string | null; puntos: number
  meta: string[]; estados: { estado: EstadoTarea; vence_el: string | null; texto?: string }[]
  /** Personas que no pueden recibirla, con el motivo. */
  bloqueo: (c: Candidato) => string | null
}

const ROL = { jefe: 'Jefe', supervisor: 'Supervisor', empleado: 'Empleado' } as const
const QUE_TEXTO: Record<Que, string> = {
  programacion: 'Tarea mensual', tarea: 'Tarea del mes', revision_tarea: 'Revisión', revision_programacion: 'Revisión mensual', persona_a_cargo: 'Persona a cargo',
}
const GRUPOS: { id: Item['grupo']; titulo: string; ayuda: string }[] = [
  { id: 'mensuales', titulo: 'Tareas mensuales', ayuda: 'se arman solas cada mes; pasan con la tarea abierta de este mes' },
  { id: 'tareas', titulo: 'Tareas del mes', ayuda: 'sueltas, pedidos o de un traspaso' },
  { id: 'revisiones', titulo: 'Revisiones', ayuda: 'tareas de otros que revisaba' },
  { id: 'a_cargo', titulo: 'Personas a cargo', ayuda: 'eligí su nuevo jefe directo' },
]

function regla(r: string, dia: number | null, meses: number[] | null): string {
  const cuando = r === 'dia_fijo' ? `día ${dia}` : r === 'dia_habil' ? `${dia}° día hábil` : r === 'vencimiento' ? 'según vencimiento'
    : r === 'cierre_empresa' ? 'al cierre de la empresa' : 'sin fecha fija'
  const cada = !meses || meses.length === 0 || meses.length === 12 ? 'todos los meses' : `${meses.length} ${meses.length === 1 ? 'mes' : 'meses'} al año`
  return `${cada}, ${cuando}`
}

/** Bajas: cuando alguien deja el área, el jefe reparte acá lo que tenía a cargo (de a una o en bloque). */
export function Bajas({ items, bajaAbierta }: { items: (n: number) => ItemNav[]; bajaAbierta: string | null }) {
  const { areaId, areaNombre, rol, persona } = useSesion()
  const puede = rol === 'jefe' || persona.es_admin
  if (!puede) return <Marco items={items(0)} activo="bajas" seccion={areaNombre} titulo="Bajas"><div className="lista"><div className="vacio">Las bajas y el reparto de tareas los maneja el jefe del área.</div></div></Marco>
  return bajaAbierta ? <Reparto key={bajaAbierta} items={items} id={bajaAbierta} /> : <ListaBajas items={items} areaId={areaId} areaNombre={areaNombre} />
}

function ListaBajas({ items, areaId, areaNombre }: { items: (n: number) => ItemNav[]; areaId: string; areaNombre: string }) {
  const { avisar } = useAvisos()
  const [filas, setFilas] = useState<FilaBaja[] | null>(null)
  useEffect(() => {
    supabase.rpc('bajas_del_area', { p_area: areaId }).then(({ data, error }) => {
      if (error) avisar(textoError(error), 'error'); else setFilas((data ?? []) as FilaBaja[])
    })
  }, [areaId, avisar])
  const pendientes = (filas ?? []).filter(f => f.pendientes > 0)
  const resto = (filas ?? []).filter(f => f.pendientes === 0)
  return (
    <Marco items={items(0)} activo="bajas" seccion={areaNombre} titulo="Bajas">
      <div className="aviso-linea"><Icono n="equipo" />Cuando das de baja a alguien en Administración, acá aparece todo lo que tenía a cargo para repartirlo entre el equipo.</div>
      <section className="seccion">
        <div className="seccion-titulo"><h2>Para repartir</h2>{pendientes.length > 0 && <span className="cuenta">{pendientes.length}</span>}</div>
        <div className="lista cascada">
          {filas && pendientes.length === 0 && <div className="vacio"><strong>No hay nada para repartir.</strong><span>Todo lo de las personas que se fueron ya tiene nuevo responsable.</span></div>}
          {pendientes.map((f, i) => <FilaDeBaja key={f.id} f={f} i={i} />)}
        </div>
      </section>
      {resto.length > 0 && (
        <details className="plegable">
          <summary className="seccion-titulo"><Icono n="flecha" t={14} /><h2>Ya repartidas</h2><span className="cuenta">{resto.length}</span></summary>
          <div className="lista" style={{ marginTop: 10 }}>{resto.map((f, i) => <FilaDeBaja key={f.id} f={f} i={i} />)}</div>
        </details>
      )}
    </Marco>
  )
}

function FilaDeBaja({ f, i }: { f: FilaBaja; i: number }) {
  return (
    <button className="fila fila-baja" style={{ '--i': i } as CSSProperties} onClick={() => irBaja(f.id)}>
      <span className="persona"><Avatar nombre={f.persona_nombre} /><span><strong>{f.persona_nombre}</strong><span className="texto-3">{ROL[f.rol]} · dejó el área el {fechaConAnio(f.efectiva_el)} · baja de {f.dada_por_nombre}</span></span></span>
      {f.volvio ? <span className="chip chip-esperando"><span className="chip-icono">↺</span>Volvió al área</span>
        : f.pendientes > 0 ? <span className="chip chip-por-vencer"><span className="chip-icono">△</span>Faltan {f.pendientes}</span>
        : <span className="chip chip-terminada"><span className="chip-icono">✓</span>Repartida</span>}
      <Icono n="flecha" className="ir" />
    </button>
  )
}

function armarItems(p: Panel): Item[] {
  const revisa = (rev: string | null) => (c: Candidato) => (rev && c.persona_id === rev ? 'la revisa' : null)
  const hace = (resp: string) => (c: Candidato) => (c.persona_id === resp ? 'la hace' : null)
  // Para un jefe directo: que sea supervisor o jefe y que no dependa (directa o indirectamente) de esa persona.
  const dependeDe = (c: Candidato, de: string) => {
    const vistos = new Set<string>(); let x: string | null = c.jefe_directo_id
    while (x && !vistos.has(x)) { if (x === de) return true; vistos.add(x); x = p.candidatos.find(k => k.persona_id === x)?.jefe_directo_id ?? null }
    return false
  }
  const r: Item[] = []
  for (const m of p.mensuales) {
    const revisores = new Set([m.revisor_id, ...m.abiertas.map(a => a.revisor_id)].filter(Boolean) as string[])
    r.push({ clave: `programacion:${m.id}`, que: 'programacion', id: m.id, grupo: 'mensuales', nombre: m.nombre, empresa_id: m.empresa_id,
      puntos: m.peso * m.abiertas.length, meta: [regla(m.regla, m.dia, m.meses), `peso ${m.peso}`],
      estados: m.abiertas.map(a => ({ estado: a.estado, vence_el: a.vence_el, texto: a.mes })),
      bloqueo: c => (revisores.has(c.persona_id) ? 'la revisa' : null) })
  }
  for (const t of p.tareas) {
    r.push({ clave: `tarea:${t.id}`, que: 'tarea', id: t.id, grupo: 'tareas', nombre: t.nombre, empresa_id: t.empresa_id, puntos: t.peso,
      meta: [t.de_otro_mes && t.mes_origen ? `de ${t.mes_origen}` : t.mes, `peso ${t.peso}`, ...(t.urgente ? ['urgente'] : [])],
      estados: [{ estado: t.estado, vence_el: t.vence_el }], bloqueo: revisa(t.revisor_id) })
  }
  for (const t of p.revisiones) {
    r.push({ clave: `revision_tarea:${t.id}`, que: 'revision_tarea', id: t.id, grupo: 'revisiones', nombre: t.nombre, empresa_id: t.empresa_id, puntos: 0,
      meta: [`la hace ${t.responsable}`, t.mes], estados: [{ estado: t.estado, vence_el: t.vence_el }], bloqueo: hace(t.responsable_id) })
  }
  for (const t of p.revisiones_mensuales) {
    r.push({ clave: `revision_programacion:${t.id}`, que: 'revision_programacion', id: t.id, grupo: 'revisiones', nombre: t.nombre, empresa_id: t.empresa_id, puntos: 0,
      meta: ['revisión de todos los meses', `la hace ${t.responsable}`], estados: [], bloqueo: hace(t.responsable_id) })
  }
  for (const a of p.a_cargo) {
    r.push({ clave: `persona_a_cargo:${a.persona_id}`, que: 'persona_a_cargo', id: a.persona_id, grupo: 'a_cargo', nombre: a.nombre, empresa_id: null, puntos: 0,
      meta: [ROL[a.rol]], estados: [],
      bloqueo: c => c.persona_id === a.persona_id ? 'es la misma persona' : c.rol === 'empleado' ? 'es empleado' : dependeDe(c, a.persona_id) ? 'depende de esa persona' : null })
  }
  return r
}

function Reparto({ items, id }: { items: (n: number) => ItemNav[]; id: string }) {
  const { areaNombre, empresaPorId } = useSesion()
  const { avisar, festejar } = useAvisos()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [destino, setDestino] = useState<Map<string, string>>(new Map())
  const [elegidas, setElegidas] = useState<Set<string>>(new Set())
  const [enBloque, setEnBloque] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.rpc('panel_baja', { p_baja: id })
    if (error) { avisar(textoError(error), 'error'); irBaja(null); return }
    setPanel(data as Panel)
  }, [id, avisar])
  useEffect(() => { cargar() }, [cargar])

  const lista = useMemo(() => (panel ? armarItems(panel) : []), [panel])
  const cand = panel?.candidatos ?? []

  // Carga de cada persona con lo que ya tiene más lo que le estás asignando ahora.
  const extra = useMemo(() => {
    const m = new Map<string, { puntos: number; cosas: number }>()
    for (const it of lista) {
      const d = destino.get(it.clave); if (!d) continue
      const x = m.get(d) ?? { puntos: 0, cosas: 0 }; x.puntos += it.puntos; x.cosas += 1; m.set(d, x)
    }
    return m
  }, [lista, destino])
  const maxPuntos = Math.max(1, ...cand.map(c => c.puntos + (extra.get(c.persona_id)?.puntos ?? 0)))

  function poner(clave: string, pid: string) {
    setDestino(prev => { const n = new Map(prev); if (pid) n.set(clave, pid); else n.delete(clave); return n })
    setError(null)
  }
  function asignarElegidas(pid: string) {
    if (!pid || elegidas.size === 0) return
    const c = cand.find(x => x.persona_id === pid); if (!c) return
    const n = new Map(destino); const saltadas: string[] = []
    for (const it of lista) {
      if (!elegidas.has(it.clave)) continue
      const motivo = it.bloqueo(c)
      if (motivo) saltadas.push(`${it.nombre} (${motivo})`); else n.set(it.clave, pid)
    }
    setDestino(n); setElegidas(new Set()); setEnBloque('')
    if (saltadas.length) avisar(`${c.nombre} no puede recibir ${saltadas.length === 1 ? 'una' : saltadas.length}: ${saltadas.join(', ')}. Elegí a otra persona para ${saltadas.length === 1 ? 'esa' : 'esas'}.`, 'error')
  }
  /** Reparto parejo: lo elegido (o todo lo que falta) va a quien tiene menos carga y puede recibirlo. No guarda: lo revisás y guardás. */
  function sugerir() {
    const base = elegidas.size ? lista.filter(it => elegidas.has(it.clave)) : lista.filter(it => !destino.has(it.clave))
    const carga = new Map(cand.map(c => [c.persona_id, c.puntos + (extra.get(c.persona_id)?.puntos ?? 0)]))
    const cosas = new Map(cand.map(c => [c.persona_id, extra.get(c.persona_id)?.cosas ?? 0]))
    const n = new Map(destino); let sin = 0
    for (const it of [...base].sort((x, y) => y.puntos - x.puntos)) {
      if (n.has(it.clave) && !elegidas.has(it.clave)) continue
      const posibles = cand.filter(c => !c.ausente_hasta && !it.bloqueo(c))
      const elegido = posibles.sort((x, y) => (carga.get(x.persona_id)! - carga.get(y.persona_id)!) || (cosas.get(x.persona_id)! - cosas.get(y.persona_id)!) || ordenEs(x.nombre, y.nombre))[0]
      if (!elegido) { sin++; continue }
      n.set(it.clave, elegido.persona_id)
      carga.set(elegido.persona_id, carga.get(elegido.persona_id)! + it.puntos); cosas.set(elegido.persona_id, cosas.get(elegido.persona_id)! + 1)
    }
    setDestino(n); setElegidas(new Set())
    avisar(sin ? `Propuesta lista. ${sin} quedaron sin sugerencia: elegilas a mano.` : 'Propuesta lista: revisala y guardá el reparto.')
  }
  async function guardar() {
    const cambios = lista.filter(it => destino.has(it.clave)).map(it => ({ que: it.que, id: it.id, a: destino.get(it.clave)! }))
    if (!cambios.length) return
    setGuardando(true); setError(null)
    const { data, error } = await supabase.rpc('repartir_baja', { p_baja: id, p_cambios: cambios })
    setGuardando(false)
    if (error) { setError(textoError(error)); return }
    setDestino(new Map()); setElegidas(new Set()); avisarCambioBajas()
    if (data === 0) { festejar(); avisar(`Listo: no queda nada de ${panel?.baja.nombre} por repartir`) }
    else avisar(`${cambios.length === 1 ? 'Guardado 1 cambio' : `Guardados ${cambios.length} cambios`}. Quedan ${data} por repartir.`)
    cargar()
  }

  if (!panel) return <Marco items={items(0)} activo="bajas" seccion={areaNombre} titulo="Bajas"><div className="carga-contenedor"><span className="carga-punto" /></div></Marco>
  const b = panel.baja
  const total = b.pendientes + panel.hecho.length
  const hechos = panel.hecho.length
  const sinGuardar = destino.size
  return (
    <Marco items={items(0)} activo="bajas" seccion={`${areaNombre} · Bajas`} titulo={`Repartir lo de ${b.nombre}`}
      acciones={<button className="btn btn-silencioso" onClick={() => irBaja(null)}><Icono n="flecha" t={16} className="giro-atras" />Todas las bajas</button>}>
      <div className="baja-cabecera tarjeta entra-marcado">
        <Avatar nombre={b.nombre} t={48} />
        <div className="baja-quien">
          <strong>{b.nombre}</strong>
          <span className="texto-2">{ROL[b.rol]}{b.jefe_directo ? ` · dependía de ${b.jefe_directo}` : ''}</span>
          <span className="texto-3">Dejó el área el {fechaConAnio(b.efectiva_el)} · baja de {b.dada_por} el {fechaHora(b.dada_el)}</span>
        </div>
        <div className="baja-avance" aria-label={`Repartido ${hechos} de ${total}`}>
          {b.volvio ? <span className="chip chip-esperando"><span className="chip-icono">↺</span>Volvió al área</span>
            : b.pendientes === 0 ? <span className="chip chip-terminada"><span className="chip-icono">✓</span>Todo repartido</span>
            : <><span className="baja-numero">{b.pendientes}</span><span className="texto-3">por repartir</span></>}
          {total > 0 && <span className="barra-empresa"><span style={{ width: `${(100 * hechos) / total}%`, background: 'var(--tinta)' }} /></span>}
        </div>
      </div>
      {b.notas.map((n, i) => <div key={i} className="aviso-linea"><Icono n="alerta" />{n}</div>)}

      {lista.length === 0 ? (
        <div className="lista"><div className="vacio"><strong>{b.volvio ? `${b.nombre} volvió al área.` : 'No queda nada por repartir.'}</strong><span>Cada cosa que repartiste quedó registrada abajo, con quién la asignó.</span></div></div>
      ) : (
        <div className="baja-grilla">
          <div className="baja-trabajo">
            {GRUPOS.map(g => {
              const del = lista.filter(it => it.grupo === g.id)
              if (!del.length) return null
              const todas = del.every(it => elegidas.has(it.clave))
              return (
                <section key={g.id} className="seccion">
                  <div className="seccion-titulo">
                    <h2>{g.titulo}</h2><span className="cuenta">{del.length}</span><span className="texto-3">· {g.ayuda}</span>
                    <button className="btn btn-silencioso btn-chico empuja" onClick={() => setElegidas(prev => { const n = new Set(prev); del.forEach(it => todas ? n.delete(it.clave) : n.add(it.clave)); return n })}>
                      {todas ? 'Quitar selección' : 'Elegir todas'}</button>
                  </div>
                  <div className="lista cascada">
                    {del.map((it, i) => (
                      <FilaReparto key={it.clave} it={it} i={i} elegida={elegidas.has(it.clave)} destino={destino.get(it.clave) ?? ''} candidatos={cand}
                        empresa={it.empresa_id ? empresaPorId.get(it.empresa_id) : undefined}
                        alternar={() => setElegidas(prev => { const n = new Set(prev); if (n.has(it.clave)) n.delete(it.clave); else n.add(it.clave); return n })}
                        poner={pid => poner(it.clave, pid)} />
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
          <aside className="baja-equipo tarjeta">
            <div className="baja-equipo-titulo"><h2>Equipo</h2><span className="texto-3">{elegidas.size ? `Tocá a quién le pasás ${elegidas.size === 1 ? 'la elegida' : `las ${elegidas.size} elegidas`}` : 'Puntos de las tareas abiertas; en gris, lo que le estás pasando'}</span></div>
            <div className="baja-equipo-lista">
              {cand.map(c => {
                const ex = extra.get(c.persona_id)
                return (
                  <button key={c.persona_id} className={`baja-persona ${elegidas.size ? 'activa' : ''}`} disabled={!elegidas.size} onClick={() => asignarElegidas(c.persona_id)}>
                    <Avatar nombre={c.nombre} t={30} />
                    <span className="baja-persona-datos">
                      <span className="baja-persona-nombre"><strong>{c.nombre}</strong>{c.ausente_hasta && <span className="insignia insignia-otro-mes">Ausente hasta el {fechaConAnio(c.ausente_hasta)}</span>}</span>
                      <span className="barra-carga" aria-hidden="true">
                        <span className="total" style={{ width: `${(100 * (c.puntos + (ex?.puntos ?? 0))) / maxPuntos}%` }}>
                          <span className="hecho" style={{ width: c.puntos + (ex?.puntos ?? 0) ? `${(100 * c.puntos) / (c.puntos + (ex?.puntos ?? 0))}%` : 0 }} />
                        </span>
                      </span>
                      <span className="texto-3">{ROL[c.rol]} · {c.puntos} pts en {c.tareas} {c.tareas === 1 ? 'tarea' : 'tareas'}{ex ? <b className="baja-mas"> +{ex.cosas} {ex.cosas === 1 ? 'cosa' : 'cosas'}{ex.puntos ? ` · +${ex.puntos} pts` : ''}</b> : null}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </aside>
        </div>
      )}

      {(sinGuardar > 0 || elegidas.size > 0 || error) && (
        <div className="barra-reparto entra-medio" role="region" aria-label="Reparto">
          {elegidas.size > 0 ? (<>
            <span><strong>{elegidas.size}</strong> {elegidas.size === 1 ? 'elegida' : 'elegidas'}</span>
            <select className="input" value={enBloque} onChange={e => { setEnBloque(e.target.value); asignarElegidas(e.target.value) }} aria-label="Asignar las elegidas a">
              <option value="">Asignar a…</option>
              {cand.map(c => <option key={c.persona_id} value={c.persona_id}>{c.nombre}{c.ausente_hasta ? ' (ausente)' : ''}</option>)}
            </select>
            <button className="btn btn-secundario" onClick={sugerir}>Repartir parejo</button>
            <button className="btn btn-silencioso" onClick={() => setElegidas(new Set())}>Cancelar</button>
          </>) : (<>
            <span><strong>{sinGuardar}</strong> {sinGuardar === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}</span>
            {sinGuardar < lista.length && <button className="btn btn-silencioso" onClick={sugerir}>Repartir parejo lo que falta</button>}
          </>)}
          <span className="empuja" />
          {error && <span className="error" role="alert">{error}</span>}
          {sinGuardar > 0 && elegidas.size === 0 && <button className="btn btn-silencioso" onClick={() => { setDestino(new Map()); setError(null) }}>Descartar</button>}
          {sinGuardar > 0 && elegidas.size === 0 && <button className="btn btn-primario" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar reparto'}</button>}
        </div>
      )}
      {sinGuardar === 0 && elegidas.size === 0 && lista.length > 0 && (
        <div className="aviso-linea"><Icono n="ayuda" />Elegí una persona en cada fila, o marcá varias y tocá a quién se las pasás. "Repartir parejo" propone un reparto según la carga de cada uno; nada se guarda hasta que tocás Guardar reparto.</div>
      )}

      {panel.hecho.length > 0 && (
        <details className="plegable" open={lista.length === 0}>
          <summary className="seccion-titulo"><Icono n="flecha" t={14} /><h2>Ya repartido</h2><span className="cuenta">{panel.hecho.length}</span></summary>
          <div className="lista" style={{ marginTop: 10 }}>
            {panel.hecho.map((h, i) => (
              <div key={i} className="nota"><div className="nota-texto"><p><strong>{h.descripcion}</strong> → {h.a}</p>
                <span className="texto-3">{QUE_TEXTO[h.que]} · lo asignó {h.por} el {fechaHora(h.cuando)}</span></div></div>
            ))}
          </div>
        </details>
      )}
    </Marco>
  )
}

function FilaReparto({ it, i, elegida, destino, candidatos, empresa, alternar, poner }: {
  it: Item; i: number; elegida: boolean; destino: string; candidatos: Candidato[]; empresa: Empresa | undefined
  alternar: () => void; poner: (pid: string) => void
}) {
  return (
    <div className={`fila fila-reparto ${elegida ? 'elegida' : ''} ${destino ? 'con-destino' : ''}`} style={{ '--i': i } as CSSProperties}>
      <label className="marca-fila" title="Elegir para asignar en bloque">
        <input type="checkbox" checked={elegida} onChange={alternar} aria-label={`Elegir ${it.nombre}`} />
        <span className="caja"><Icono n="tilde" t={14} /></span>
      </label>
      <span className="nombre">
        <strong>{it.nombre}</strong>
        <span className="meta">
          {it.que !== 'persona_a_cargo' && <EtiquetaEmpresa empresa={empresa} />}
          {it.meta.map((m, k) => <span key={k}>{m}</span>)}
        </span>
        {it.estados.length > 0 && (
          <span className="baja-estados">
            {it.estados.map((e, k) => (
              <span key={k} className="baja-estado">{e.texto && <span className="texto-3">{e.texto}:</span>}<ChipEstado estado={estadoVisible(e)} chico />
                {e.vence_el && e.estado !== 'en_revision' && <span className="texto-3">{cuandoVence(e.vence_el)}</span>}</span>
            ))}
          </span>
        )}
      </span>
      <select className={`input selector-destino ${destino ? 'elegido' : ''}`} value={destino} onChange={e => poner(e.target.value)} aria-label={`A quién va ${it.nombre}`}>
        <option value="">{it.que === 'persona_a_cargo' ? 'Nuevo jefe directo…' : 'Elegir persona…'}</option>
        {candidatos.map(c => {
          const motivo = it.bloqueo(c)
          return <option key={c.persona_id} value={c.persona_id} disabled={!!motivo}>{c.nombre}{motivo ? ` (${motivo})` : c.ausente_hasta ? ' (ausente)' : ''}</option>
        })}
      </select>
    </div>
  )
}
