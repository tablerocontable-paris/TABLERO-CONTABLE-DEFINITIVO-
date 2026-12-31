import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as PE, type KeyboardEvent as KE } from 'react'
import { useSesion } from '../lib/sesion'
import { acciones, avisoAlReabrir, useTareas, type Avance } from '../lib/datos'
import { guardarCache, leerCache } from '../lib/cache'
import { supabase, textoError } from '../lib/supabase'
import { ir } from '../lib/ruta'
import { useAvisos } from '../ui/avisos'
import { ambiente, varsAmbiente } from '../lib/ambientes'
import { estadoVisible, estaAbierta, textoVence } from '../lib/estados'
import { diasEntre, hoyISO } from '../lib/fechas'
import { normalizar, ordenEs } from '../lib/texto'
import type { Tarea } from '../lib/tipos'
import { ChipEstado, EtiquetaEmpresa, FiltroEmpresas, InsigniaMesAnterior, Progreso, Avatar } from '../ui/piezas'
import { Icono } from '../ui/Icono'
import { useCerrarAfuera } from '../ui/foco'
import { useInterruptor } from '../lib/interruptores'
import { crearXlsx, descargar, type Columna as ColumnaXlsx } from '../lib/excel'
import { Ventana, VentanaTexto } from '../ui/Ventana'
import { Marco } from './Marco'
import { Ficha } from './Ficha'

type Columna = 'pendiente' | 'en_curso' | 'esperando' | 'en_revision' | 'terminada'
const COLUMNAS: { estado: Columna; titulo: string }[] = [
  { estado: 'pendiente', titulo: 'Pendientes' },
  { estado: 'en_curso', titulo: 'En curso' },
  { estado: 'esperando', titulo: 'Esperando a otro' },
  { estado: 'en_revision', titulo: 'En revisión' },
  { estado: 'terminada', titulo: 'Terminadas' },
]
type Orden = 'auto' | 'az' | 'za' | 'vence' | 'vence_desc' | 'empresa' | 'peso'
const ORDENES: { id: Orden; texto: string }[] = [
  { id: 'auto', texto: 'Automático (vencidas y urgentes primero)' },
  { id: 'az', texto: 'Nombre de la A a la Z' },
  { id: 'za', texto: 'Nombre de la Z a la A' },
  { id: 'vence', texto: 'Vencimiento: lo más próximo primero' },
  { id: 'vence_desc', texto: 'Vencimiento: lo más lejano primero' },
  { id: 'empresa', texto: 'Empresa' },
  { id: 'peso', texto: 'Peso: lo más pesado primero' },
]
type FiltroVence = 'todas' | 'vencidas' | 'semana' | 'sin_fecha'
interface Prefs { plegadas: Columna[]; orden: Partial<Record<Columna, Orden>> }
interface Filtros { busca: string; empresa: string | null; responsable: string; vence: FiltroVence; tipo: 'todas' | 'conciliacion'; urgentes: boolean }
const FILTROS_VACIOS: Filtros = { busca: '', empresa: null, responsable: '', vence: 'todas', tipo: 'todas', urgentes: false }

function leerPrefs(): Prefs {
  try { const p = JSON.parse(localStorage.getItem('tablero.kanban') ?? '') as Prefs; return { plegadas: p.plegadas ?? [], orden: p.orden ?? {} } } catch { return { plegadas: [], orden: {} } }
}
function leerFiltros(): Filtros {
  try { return { ...FILTROS_VACIOS, ...JSON.parse(sessionStorage.getItem('tablero.kanban.filtros') ?? '{}') } } catch { return FILTROS_VACIOS }
}

/** Movimiento "marcado" aprobado: spring con rebote de 440 ms (se toma de la hoja de estilos). */
function spring(): { easing: string; duration: number } {
  const e = getComputedStyle(document.documentElement).getPropertyValue('--spring-marcado').trim()
  return { easing: e || 'cubic-bezier(.2,.9,.3,1.2)', duration: 440 }
}

export function Tablero({ tareaAbierta }: { tareaAbierta: string | null }) {
  const { persona, rol, empresas, empresaPorId, areaNombre, periodos } = useSesion()
  const puedeElegir = useInterruptor('seleccion_multiple')
  const puedeBajar = useInterruptor('descargar_excel')
  // Elegir varias tarjetas y cambiarlas juntas (como Linear y GitHub): todo o nada, en una sola función de la base.
  const [eligiendo, setEligiendo] = useState(false)
  const [elegidas, setElegidas] = useState<Set<string>>(new Set())
  const alternar = useCallback((id: string) => { setEligiendo(true); setElegidas(e => { const n = new Set(e); if (n.has(id)) n.delete(id); else n.add(id); return n }) }, [])
  const dejarDeElegir = useCallback(() => { setEligiendo(false); setElegidas(new Set()) }, [])
  const { avisar, festejar } = useAvisos()
  const veEquipo = rol !== 'empleado'
  const [todo, setTodo] = useState(veEquipo)
  const { tareas, avance, cronometro, recargar } = useTareas({ soloMias: !todo })
  const [personas, setPersonas] = useState<Map<string, string>>(new Map())
  const [prefs, setPrefs] = useState<Prefs>(leerPrefs)
  const [f, setF] = useState<Filtros>(leerFiltros)
  const [movidas, setMovidas] = useState<Map<string, Columna>>(new Map())
  const [pedido, setPedido] = useState<null | { t: Tarea; destino: Columna; tipo: 'reabrir' | 'esperar' | 'revision' }>(null)
  const hoy = hoyISO()
  const kanban = useRef<HTMLDivElement>(null)
  const antes = useRef<Map<string, DOMRect> | null>(null)

  useEffect(() => {
    if (!todo) return
    const g = leerCache<Map<string, string>>('personas')
    if (g) setPersonas(g.valor)
    if (g && Date.now() - g.cuando < 5 * 60_000) return
    supabase.from('personas').select('id, nombre').then(({ data, error }) => {
      if (error) return
      const m = new Map((data ?? []).map((p: { id: string; nombre: string }) => [p.id, p.nombre]))
      guardarCache('personas', m); setPersonas(m)
    })
  }, [todo])
  useEffect(() => { localStorage.setItem('tablero.kanban', JSON.stringify(prefs)) }, [prefs])
  useEffect(() => { sessionStorage.setItem('tablero.kanban.filtros', JSON.stringify(f)) }, [f])

  // Se recuerda dónde estaba cada tarjeta para animar el cambio (FLIP).
  const capturar = useCallback((extra?: [string, DOMRect]) => {
    const m = new Map<string, DOMRect>()
    kanban.current?.querySelectorAll<HTMLElement>('[data-tarjeta]').forEach(el => m.set(el.dataset.tarjeta!, el.getBoundingClientRect()))
    if (extra) m.set(extra[0], extra[1])
    antes.current = m
  }, [])

  const columnaDe = useCallback((t: Tarea): Columna => movidas.get(t.id) ?? (t.estado as Columna), [movidas])
  // Mientras se escribe en el buscador, la página responde primero a la tecla y después filtra (con miles de tareas se notaba).
  const busca = normalizar(useDeferredValue(f.busca))
  const nombres = useMemo(() => new Map((tareas ?? []).map(t => [t.id, normalizar(t.nombre)])), [tareas])
  const filtrar = useCallback((t: Tarea) => {
    if (f.empresa && t.empresa_id !== f.empresa) return false
    if (f.responsable && t.responsable_id !== f.responsable) return false
    if (f.urgentes && !t.urgente) return false
    if (f.tipo === 'conciliacion' && t.tipo !== 'conciliacion') return false
    if (busca && !nombres.get(t.id)?.includes(busca)) return false
    if (f.vence === 'vencidas' && estadoVisible(t, hoy) !== 'vencida') return false
    if (f.vence === 'semana' && !(t.vence_el && diasEntre(hoy, t.vence_el) >= 0 && diasEntre(hoy, t.vence_el) <= 7)) return false
    if (f.vence === 'sin_fecha' && t.vence_el) return false
    return true
  }, [f.empresa, f.responsable, f.urgentes, f.tipo, f.vence, busca, nombres, hoy])
  const visibles = useMemo(() => (tareas ?? []).filter(filtrar), [tareas, filtrar])
  const porColumna = useMemo(() => {
    const m = new Map<Columna, Tarea[]>(COLUMNAS.map(c => [c.estado, []]))
    for (const t of visibles) m.get(columnaDe(t))?.push(t)
    for (const c of COLUMNAS) m.get(c.estado)!.sort(comparar(prefs.orden[c.estado] ?? 'auto', hoy, empresaPorId))
    return m
  }, [visibles, columnaDe, prefs.orden, hoy, empresaPorId])

  useLayoutEffect(() => {
    const prev = antes.current
    if (!prev || !kanban.current) return
    antes.current = null
    const { easing, duration } = spring()
    kanban.current.querySelectorAll<HTMLElement>('[data-tarjeta]').forEach(el => {
      el.getAnimations().forEach(a => a.cancel())
      const r = el.getBoundingClientRect(); const p = prev.get(el.dataset.tarjeta!)
      if (!p) { el.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration, easing }); return }
      const dx = p.left - r.left, dy = p.top - r.top
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
      el.animate([{ transform: `translate(${dx}px, ${dy}px) rotate(${dx === 0 ? 0 : dx > 0 ? -1.5 : 1.5}deg)` }, { transform: 'none' }], { duration, easing })
    })
  }, [porColumna, prefs.plegadas])

  const mias = (tareas ?? []).filter(t => t.responsable_id === persona.id && estaAbierta(t)).length
  const emp = f.empresa ? empresaPorId.get(f.empresa) : undefined
  const amb = emp ? ambiente(emp.color) : null
  const hayFiltros = JSON.stringify({ ...f, empresa: null }) !== JSON.stringify({ ...FILTROS_VACIOS, empresa: null }) || !!f.empresa

  /** Cómo deshacer un movimiento entre Pendientes, En curso y Esperando (los que no piden motivo ni firma). */
  function volverA(t: Tarea, origen: Columna): { origen: Columna; accion: () => PromiseLike<{ error: unknown }> } | undefined {
    if (origen === 'pendiente') return { origen, accion: () => acciones.volverAPendiente(t.id) }
    if (origen === 'en_curso') return { origen, accion: () => acciones.iniciar(t.id) }
    if (origen === 'esperando' && t.esperando_a) return { origen, accion: () => acciones.esperar(t.id, t.esperando_a!) }
    return undefined
  }

  // Mover una tarjeta: cada destino llama a la acción de la base que corresponde.
  /** Devuelve si la base aceptó el cambio (así un aviso de "listo" no aparece después de un error). */
  async function ejecutar(t: Tarea, destino: Columna, accion: () => PromiseLike<{ error: unknown; data?: unknown }>, festejo = false,
    deshacer?: { origen: Columna; accion: () => PromiseLike<{ error: unknown }> }): Promise<boolean> {
    setMovidas(m => new Map(m).set(t.id, destino))
    const { error, data } = await accion()
    if (error) {
      capturar(); setMovidas(m => { const n = new Map(m); n.delete(t.id); return n })
      avisar(textoError(error), 'error'); return false
    }
    if (data === 'en_revision' && destino === 'terminada') { capturar(); setMovidas(m => new Map(m).set(t.id, 'en_revision')); avisar('Lleva doble firma: pasó a revisión') }
    else if (festejo) festejar()
    else if (deshacer) {
      const titulo = COLUMNAS.find(c => c.estado === destino)!.titulo
      // Sin "¿Seguro?": el cambio se hace y el aviso trae "Deshacer", que la devuelve a donde estaba.
      avisar(`«${t.nombre}» pasó a ${titulo}.`, 'ok', { texto: 'Deshacer', hacer: () => {
        capturar(); void ejecutar({ ...t, estado: destino }, deshacer.origen, deshacer.accion)
      } })
    }
    await recargar()
    setMovidas(m => { const n = new Map(m); n.delete(t.id); return n })
    return true
  }

  function soltar(t: Tarea, destino: Columna, rectSoltada: DOMRect) {
    const origen = columnaDe(t)
    if (origen === destino) return
    const responsable = t.responsable_id === persona.id || rol !== 'empleado'
    const reviso = t.responsable_id !== persona.id && (t.revisor_id === persona.id || rol === 'jefe')
    if (origen === 'en_revision' && !(destino === 'terminada' && reviso)) {
      avisar(reviso ? 'Para devolverla, abrí la ficha y usá "Devolver" con un comentario.' : 'Está en revisión: si hay que corregir, el revisor la devuelve.', 'error'); return
    }
    if (!responsable && origen !== 'en_revision') { avisar('Esta tarea no está a tu cargo.', 'error'); return }
    capturar([t.id, rectSoltada])
    if (origen === 'terminada') {
      if (destino === 'en_curso' || destino === 'pendiente') { setPedido({ t, destino, tipo: 'reabrir' }); return }
      avisar('Primero reabrila: arrastrala a En curso o a Pendientes.', 'error'); return
    }
    switch (destino) {
      case 'en_curso': return void ejecutar(t, destino, () => acciones.iniciar(t.id), false, volverA(t, origen))
      case 'pendiente': return void ejecutar(t, destino, () => acciones.volverAPendiente(t.id), false, volverA(t, origen))
      case 'esperando': setPedido({ t, destino, tipo: 'esperar' }); return
      case 'en_revision':
        if (t.doble_firma) return void ejecutar(t, destino, () => acciones.terminar(t.id))
        setPedido({ t, destino, tipo: 'revision' }); return
      case 'terminada':
        if (origen === 'en_revision') return void ejecutar(t, destino, () => acciones.revisar(t.id, true, null), true)
        return void ejecutar(t, destino, () => acciones.terminar(t.id), true)
    }
  }

  const [enLote, setEnLote] = useState(false)
  async function lote(accion: 'urgente' | 'no_urgente' | 'iniciar' | 'pendiente' | 'reasignar', valor?: string) {
    if (enLote || elegidas.size === 0) return
    setEnLote(true); capturar()
    const { data, error } = await supabase.rpc('cambiar_en_lote', { p_tareas: [...elegidas], p_accion: accion, p_valor: valor ?? null })
    setEnLote(false)
    if (error) { avisar(textoError(error), 'error'); return }
    avisar(`${data} ${data === 1 ? 'tarea cambiada' : 'tareas cambiadas'}.`)
    dejarDeElegir(); await recargar()
  }
  async function exportar(soloElegidas: boolean) {
    const { data, error } = await supabase.rpc('exportar_tareas', { p_periodos: periodos.map(p => p.id), p_tareas: soloElegidas ? [...elegidas] : (visibles.length < (tareas?.length ?? 0) ? visibles.map(t => t.id) : null) })
    if (error) { avisar(textoError(error), 'error'); return }
    const filas = (data ?? []) as { mes: string; empresa: string | null; tarea: string; responsable: string | null; estado: string; vence: string | null; terminada: string | null; pasos_hechos: number; pasos_total: number; minutos: number; peso: number; urgente: boolean; origen: string }[]
    const cols: ColumnaXlsx[] = [{ titulo: 'Mes', ancho: 14 }, { titulo: 'Empresa', ancho: 22 }, { titulo: 'Tarea', ancho: 48 }, { titulo: 'Responsable', ancho: 24 },
      { titulo: 'Estado', ancho: 14 }, { titulo: 'Vence', tipo: 'fecha', ancho: 12 }, { titulo: 'Terminada', tipo: 'fecha', ancho: 12 }, { titulo: 'Pasos hechos', ancho: 12 },
      { titulo: 'Pasos totales', ancho: 12 }, { titulo: 'Minutos', ancho: 10 }, { titulo: 'Peso', ancho: 8 }, { titulo: 'Urgente', ancho: 10 }, { titulo: 'Origen', ancho: 12 }]
    const estado = (e: string) => COLUMNAS.find(c => c.estado === e)?.titulo.replace(/s$/, '') ?? e
    descargar(crearXlsx('Tablero', cols, filas.map(f => [f.mes, f.empresa, f.tarea, f.responsable, estado(f.estado), f.vence, f.terminada,
      f.pasos_hechos, f.pasos_total, f.minutos, f.peso, f.urgente, f.origen]
    )), `Tablero ${areaNombre} ${hoy}.xlsx`)
    avisar(`Se bajaron ${filas.length} tareas a Excel.`)
  }

  const cambiarPrefs = (p: Prefs | ((x: Prefs) => Prefs)) => { capturar(); setPrefs(p) }
  const cambiarFiltros = (n: Filtros) => { capturar(); setF(n) }

  return (
    <Marco contadorHoy={mias} activo="tablero" seccion={areaNombre} titulo={emp ? `Tablero · ${emp.nombre}` : 'Tablero'}
      estilo={varsAmbiente(amb)} conAmbiente={!!amb} alCrear={recargar} aPantalla
      acciones={veEquipo ? (
        <div className="segmentado" role="group" aria-label="Qué tareas ver">
          <button className={!todo ? 'activo' : ''} onClick={() => setTodo(false)}>Mías</button>
          <button className={todo ? 'activo' : ''} onClick={() => setTodo(true)}>{rol === 'jefe' ? 'Todo el área' : 'Mi equipo'}</button>
        </div>) : undefined}>
      <FiltroEmpresas empresas={empresas} activa={f.empresa} elegir={empresa => cambiarFiltros({ ...f, empresa })} />
      <div className="barra-filtros">
        <label className="buscar-tablero"><Icono n="buscar" t={15} /><input value={f.busca} onChange={e => cambiarFiltros({ ...f, busca: e.target.value })} placeholder="Buscar en el tablero" aria-label="Buscar en el tablero" /></label>
        {todo && <select className="input input-chico" value={f.responsable} onChange={e => cambiarFiltros({ ...f, responsable: e.target.value })} aria-label="Responsable">
          <option value="">Todas las personas</option>
          {[...personas].sort((a, b) => ordenEs(a[1], b[1])).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>}
        <select className="input input-chico" value={f.vence} onChange={e => cambiarFiltros({ ...f, vence: e.target.value as FiltroVence })} aria-label="Vencimiento">
          <option value="todas">Cualquier vencimiento</option><option value="vencidas">Vencidas</option><option value="semana">Vencen esta semana</option><option value="sin_fecha">Sin fecha</option>
        </select>
        <select className="input input-chico" value={f.tipo} onChange={e => cambiarFiltros({ ...f, tipo: e.target.value as Filtros['tipo'] })} aria-label="Tipo">
          <option value="todas">Todos los tipos</option><option value="conciliacion">Solo conciliaciones</option>
        </select>
        <button className={`filtro ${f.urgentes ? 'activo' : ''}`} onClick={() => cambiarFiltros({ ...f, urgentes: !f.urgentes })} aria-pressed={f.urgentes}>Urgentes</button>
        {hayFiltros && <button className="btn btn-silencioso btn-chico" onClick={() => cambiarFiltros(FILTROS_VACIOS)}><Icono n="cerrar" t={14} />Limpiar filtros</button>}
        {puedeElegir && <button className={`filtro ${eligiendo ? 'activo' : ''}`} onClick={() => eligiendo ? dejarDeElegir() : setEligiendo(true)} aria-pressed={eligiendo}
          title="Elegí varias tarjetas y cambialas juntas. Con el teclado: X sobre una tarjeta.">Elegir varias</button>}
        {puedeBajar && <button className="btn btn-silencioso btn-chico" onClick={() => void exportar(false)} title="Baja a Excel las tareas que se ven ahora (con los filtros de arriba)."><Icono n="carpeta" t={14} />Descargar a Excel</button>}
        <span className="texto-3 ayuda-arrastre" title="Arrastrá las tarjetas con el mouse, o con el teclado: Alt + flecha derecha o izquierda sobre la tarjeta. También con el botón ⋯ de cada tarjeta.">Arrastrá las tarjetas, o Alt + flechas</span>
      </div>
      {tareas !== null && hayFiltros && visibles.length === 0 && tareas.length > 0 && (
        <div className="vacio vacio-filtros"><strong>Ninguna tarea coincide con los filtros.</strong>
          <span>Hay {tareas.length} tareas que no se ven por los filtros de arriba.</span>
          <button className="btn btn-chico" onClick={() => cambiarFiltros(FILTROS_VACIOS)}><Icono n="cerrar" t={14} />Limpiar filtros</button></div>
      )}
      {tareas === null ? <div className="lista"><div className="vacio">Cargando…</div></div> : (
        <div className="kanban" ref={kanban}
          style={{ gridTemplateColumns: COLUMNAS.map(c => prefs.plegadas.includes(c.estado) ? 'minmax(150px, .6fr)' : 'minmax(200px, 1fr)').join(' ') }}>
          {COLUMNAS.map((c, i) => (
            <ColumnaKanban key={c.estado} col={c} indice={i} tareas={porColumna.get(c.estado)!} hoy={hoy} avance={avance} abierta={tareaAbierta}
              personas={todo ? personas : undefined} plegada={prefs.plegadas.includes(c.estado)} orden={prefs.orden[c.estado] ?? 'auto'}
              plegar={() => cambiarPrefs(p => ({ ...p, plegadas: p.plegadas.includes(c.estado) ? p.plegadas.filter(x => x !== c.estado) : [...p.plegadas, c.estado] }))}
              ordenar={o => cambiarPrefs(p => ({ ...p, orden: { ...p.orden, [c.estado]: o } }))}
              soltar={soltar} eligiendo={eligiendo} elegidas={elegidas} alternar={alternar} />
          ))}
        </div>
      )}
      {eligiendo && (
        <div className="barra-lote entra-marcado" role="toolbar" aria-label="Tareas elegidas">
          <strong aria-live="polite">{elegidas.size === 0 ? 'Tocá las tarjetas para elegirlas' : `${elegidas.size} ${elegidas.size === 1 ? 'elegida' : 'elegidas'}`}</strong>
          {elegidas.size > 0 && <>
            {veEquipo && <button className="btn btn-silencioso btn-chico" disabled={enLote} onClick={() => void lote('urgente')}>Marcar urgentes</button>}
            {veEquipo && <button className="btn btn-silencioso btn-chico" disabled={enLote} onClick={() => void lote('no_urgente')}>Quitar urgente</button>}
            <button className="btn btn-silencioso btn-chico" disabled={enLote} onClick={() => void lote('iniciar')}>Pasar a En curso</button>
            <button className="btn btn-silencioso btn-chico" disabled={enLote} onClick={() => void lote('pendiente')}>Volver a Pendientes</button>
            {veEquipo && <select className="input input-chico" aria-label="Reasignar las elegidas a" value="" disabled={enLote}
              onChange={e => { if (e.target.value) void lote('reasignar', e.target.value) }}>
              <option value="">Reasignar a…</option>
              {[...personas].sort((a, b) => ordenEs(a[1], b[1])).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>}
            {puedeBajar && <button className="btn btn-silencioso btn-chico" onClick={() => void exportar(true)}>Descargar</button>}
          </>}
          <button className="btn btn-primario btn-chico" onClick={dejarDeElegir}>Listo</button>
        </div>
      )}
      {pedido?.tipo === 'reabrir' && <VentanaTexto titulo="Reabrir la tarea" etiqueta="Por qué la reabrís" boton="Reabrir" minimo={3}
        ayuda={avisoAlReabrir(rol, pedido.t.responsable_id === persona.id).ayuda}
        cerrar={() => setPedido(null)} enviar={m => { const p = pedido; setPedido(null); capturar(); ejecutar(p.t, p.destino, () => acciones.reabrir(p.t.id, m, p.destino === 'pendiente')).then(ok => { if (ok) avisar(avisoAlReabrir(rol, p.t.responsable_id === persona.id).listo) }) }} />}
      {pedido?.tipo === 'esperar' && <VentanaTexto titulo="Esperando a otro" etiqueta="A quién o qué estás esperando" ayuda="Por ejemplo: el resumen del banco, la respuesta de Tesorería." boton="Guardar" minimo={2}
        cerrar={() => setPedido(null)} enviar={m => { const p = pedido; setPedido(null); capturar(); ejecutar(p.t, p.destino, () => acciones.esperar(p.t.id, m), false, volverA(p.t, columnaDe(p.t))) }} />}
      {pedido?.tipo === 'revision' && <Ventana titulo="Pedir revisión" cerrar={() => setPedido(null)}>
        <p className="texto-2">«{pedido.t.nombre}» se da por terminada y pasa a En revisión. La revisa el jefe directo del responsable (o el jefe del área), que recibe un aviso y la aprueba o la devuelve con un comentario.</p>
        <p className="texto-3">Necesita el checklist completo, igual que al terminarla.</p>
        <div className="fila-botones"><button className="btn btn-silencioso" onClick={() => setPedido(null)}>Cancelar</button>
          <button className="btn btn-primario" onClick={() => { const p = pedido; setPedido(null); capturar(); ejecutar(p.t, p.destino, () => acciones.pedirRevision(p.t.id)).then(() => avisar('Pasó a revisión')) }}>Pedir revisión</button></div>
      </Ventana>}
      {tareaAbierta && <Ficha id={tareaAbierta} cerrar={() => ir('tablero')} alCambiar={recargar} cronometroEn={cronometro?.tarea_id ?? null} />}
    </Marco>
  )
}

function comparar(o: Orden, hoy: string, empresas: Map<string, { nombre: string }>) {
  const nombre = (a: Tarea, b: Tarea) => ordenEs(a.nombre, b.nombre)
  const vence = (a: Tarea, b: Tarea) => (a.vence_el ?? '9999').localeCompare(b.vence_el ?? '9999')
  switch (o) {
    case 'az': return nombre
    case 'za': return (a: Tarea, b: Tarea) => -nombre(a, b)
    case 'vence': return (a: Tarea, b: Tarea) => vence(a, b) || nombre(a, b)
    case 'vence_desc': return (a: Tarea, b: Tarea) => (b.vence_el ?? '0000').localeCompare(a.vence_el ?? '0000') || nombre(a, b)
    case 'empresa': return (a: Tarea, b: Tarea) => ordenEs(empresas.get(a.empresa_id ?? '')?.nombre ?? 'zzz', empresas.get(b.empresa_id ?? '')?.nombre ?? 'zzz') || nombre(a, b)
    case 'peso': return (a: Tarea, b: Tarea) => b.peso - a.peso || nombre(a, b)
    default: return (a: Tarea, b: Tarea) => Number(estadoVisible(b, hoy) === 'vencida') - Number(estadoVisible(a, hoy) === 'vencida')
      || Number(b.urgente) - Number(a.urgente) || vence(a, b) || nombre(a, b)
  }
}

/** Tarjetas que se dibujan de entrada por columna. Con todo el área (miles de tareas) dibujarlas todas trababa la página
 *  más de un segundo al entrar; el resto aparece con "Mostrar más" o al buscar y filtrar. */
const TOPE_COLUMNA = 60

function ColumnaKanban({ col, indice, tareas, hoy, avance, abierta, personas, plegada, orden, plegar, ordenar, soltar, eligiendo, elegidas, alternar }: {
  col: { estado: Columna; titulo: string }; indice: number; tareas: Tarea[]; hoy: string; avance: Map<string, Avance>; abierta: string | null
  personas?: Map<string, string>; plegada: boolean; orden: Orden; plegar: () => void; ordenar: (o: Orden) => void
  soltar: (t: Tarea, destino: Columna, rect: DOMRect) => void
  eligiendo: boolean; elegidas: Set<string>; alternar: (id: string) => void
}) {
  const [menu, setMenu] = useState(false)
  const [tope, setTope] = useState(TOPE_COLUMNA)
  const cerrarMenu = useCallback(() => setMenu(false), [])
  const ref = useCerrarAfuera<HTMLSpanElement>(menu, cerrarMenu)
  return (
    <section className={`kanban-columna ${plegada ? 'plegada' : ''}`} data-columna={col.estado} style={{ '--i': indice } as CSSProperties} aria-label={col.titulo}>
      <header onClick={plegada ? plegar : undefined}>
        <h2>{col.titulo}</h2><span className="cuenta">{tareas.length}</span>
        <span className="columna-acciones" ref={ref} onClick={e => e.stopPropagation()}>
          {!plegada && <button className={`btn btn-silencioso btn-icono-chico ${orden !== 'auto' ? 'marcado' : ''}`} onClick={() => setMenu(m => !m)} title="Ordenar" aria-label={`Ordenar ${col.titulo}`} aria-expanded={menu}><Icono n="ordenar" t={15} /></button>}
          <button className="btn btn-silencioso btn-icono-chico" onClick={plegar} title={plegada ? 'Desplegar columna' : 'Plegar columna'}
            aria-label={`${plegada ? 'Desplegar' : 'Plegar'} ${col.titulo}`} aria-expanded={!plegada}><Icono n="abajo" t={15} className={`giro-abajo ${plegada ? '' : 'abierto'}`} /></button>
          {menu && !plegada && (
            <div className="menu-flotante menu-orden entra-medio" role="menu">
              <span className="texto-3 menu-nota">Ordenar {col.titulo.toLowerCase()}</span>
              {ORDENES.map(o => <button key={o.id} role="menuitemradio" aria-checked={orden === o.id} className="menu-item" onClick={() => { ordenar(o.id); setMenu(false) }}>
                <span style={{ flex: 1 }}>{o.texto}</span>{orden === o.id && <Icono n="tilde" t={15} />}</button>)}
            </div>
          )}
        </span>
      </header>
      {/* Se pliega de arriba hacia abajo: queda el encabezado con la cantidad. */}
      <div className="kanban-cuerpo" aria-hidden={plegada} inert={plegada}>
        <div className="kanban-lista">
          {tareas.length === 0 && <span className="texto-3 kanban-vacio">Nada acá. Soltá una tarjeta para moverla.</span>}
          {tareas.slice(0, tope).map(t => <TarjetaTarea key={t.id} t={t} hoy={hoy} avance={avance.get(t.id)} abierta={abierta === t.id}
            responsable={personas?.get(t.responsable_id)} soltar={soltar} columna={col.estado}
            eligiendo={eligiendo} elegida={elegidas.has(t.id)} alternar={alternar} />)}
          {tareas.length > tope && <button className="btn btn-silencioso btn-chico kanban-mas" onClick={() => setTope(n => n + TOPE_COLUMNA)}>
            Mostrar {Math.min(TOPE_COLUMNA, tareas.length - tope)} más <span className="texto-3">(quedan {tareas.length - tope})</span></button>}
        </div>
      </div>
    </section>
  )
}

let ultimoArrastre = 0

/** Tarjeta que se arrastra con el mouse: se levanta, sigue al puntero inclinada y, al soltarla, vuela a su lugar. */
function TarjetaTarea({ t, hoy, avance, abierta, responsable, soltar, columna, eligiendo, elegida, alternar }: {
  t: Tarea; hoy: string; avance?: Avance; abierta: boolean; responsable?: string; soltar: (t: Tarea, destino: Columna, rect: DOMRect) => void; columna: Columna
  eligiendo: boolean; elegida: boolean; alternar: (id: string) => void
}) {
  // El menú ⋯ va fijo en la pantalla (la columna se desplaza por dentro y lo cortaría abajo).
  const [menu, setMenu] = useState<{ top: number; right: number } | null>(null)
  const cerrarMenu = useCallback(() => setMenu(null), [])
  const caja = useCerrarAfuera<HTMLDivElement>(!!menu, cerrarMenu)
  const { empresaPorId } = useSesion()
  const emp = t.empresa_id ? empresaPorId.get(t.empresa_id) : undefined
  const est = estadoVisible(t, hoy)
  const arrastre = useRef<{ x: number; y: number; dx: number; dy: number; fantasma: HTMLElement | null; sobre: HTMLElement | null } | null>(null)

  function abajo(e: PE<HTMLButtonElement>) {
    if (eligiendo || e.pointerType === 'touch' || e.button !== 0) return
    const r = e.currentTarget.getBoundingClientRect()
    arrastre.current = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, fantasma: null, sobre: null }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function mover(e: PE<HTMLButtonElement>) {
    const a = arrastre.current; if (!a) return
    if (!a.fantasma) {
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) < 6) return
      const el = e.currentTarget; const r = el.getBoundingClientRect()
      const f = el.cloneNode(true) as HTMLElement
      f.classList.add('tarjeta-fantasma'); f.removeAttribute('data-tarjeta')
      Object.assign(f.style, { width: `${r.width}px`, height: `${r.height}px`, left: '0px', top: '0px' })
      document.body.appendChild(f); a.fantasma = f
      el.classList.add('arrastrando'); document.body.classList.add('arrastrando-tarjeta')
    }
    a.fantasma.style.transform = `translate(${e.clientX - a.dx}px, ${e.clientY - a.dy}px) rotate(2.5deg) scale(1.04)`
    const destino = document.elementsFromPoint(e.clientX, e.clientY).map(x => (x as HTMLElement).closest?.('[data-columna]') as HTMLElement | null).find(Boolean) ?? null
    if (destino !== a.sobre) { a.sobre?.classList.remove('soltar-aca'); destino?.classList.add('soltar-aca'); a.sobre = destino }
  }
  function arriba(e: PE<HTMLButtonElement>) {
    const a = arrastre.current; arrastre.current = null
    if (!a?.fantasma) return
    ultimoArrastre = Date.now()
    const rect = a.fantasma.getBoundingClientRect()
    a.fantasma.remove(); a.sobre?.classList.remove('soltar-aca')
    e.currentTarget.classList.remove('arrastrando'); document.body.classList.remove('arrastrando-tarjeta')
    const destino = a.sobre?.dataset.columna as Columna | undefined
    if (destino && destino !== t.estado) soltar(t, destino, rect)
    else {
      // Vuelve a su lugar con el mismo rebote.
      const r = e.currentTarget.getBoundingClientRect(); const { easing, duration } = spring()
      e.currentTarget.animate([{ transform: `translate(${rect.left - r.left}px, ${rect.top - r.top}px) rotate(2.5deg)` }, { transform: 'none' }], { duration, easing })
    }
  }
  function cancelar(e: PE<HTMLButtonElement>) {
    const a = arrastre.current; arrastre.current = null
    a?.fantasma?.remove(); a?.sobre?.classList.remove('soltar-aca')
    e.currentTarget.classList.remove('arrastrando'); document.body.classList.remove('arrastrando-tarjeta')
  }

  /** Mover sin mouse (como Trello y Jira): Alt + flecha a la columna de al lado, o el botón ⋯ con la lista de columnas. */
  function moverA(destino: Columna, el: HTMLElement | null) {
    setMenu(null)
    if (destino === columna || !el) return
    soltar(t, destino, el.getBoundingClientRect())
    requestAnimationFrame(() => (document.querySelector(`[data-tarjeta="${t.id}"]`) as HTMLElement | null)?.focus())
  }
  function tecla(e: KE<HTMLButtonElement>) {
    if (e.key.toLowerCase() === 'x' && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); alternar(t.id); return }
    if (!e.altKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return
    e.preventDefault()
    const i = COLUMNAS.findIndex(c => c.estado === columna) + (e.key === 'ArrowRight' ? 1 : -1)
    if (i >= 0 && i < COLUMNAS.length) moverA(COLUMNAS[i]!.estado, e.currentTarget)
  }

  return (
    <div className="tarjeta-caja" ref={caja}>
    <button data-tarjeta={t.id} className={`tarjeta-tarea ${abierta ? 'seleccionada' : ''} ${elegida ? 'elegida' : ''}`}
      aria-pressed={eligiendo ? elegida : undefined}
      onPointerDown={abajo} onPointerMove={mover} onPointerUp={arriba} onPointerCancel={cancelar} onKeyDown={tecla}
      aria-keyshortcuts="Alt+ArrowRight Alt+ArrowLeft"
      onClick={() => { if (eligiendo) { alternar(t.id); return } if (Date.now() - ultimoArrastre < 300) return; ir('tablero', t.id) }}>
      {eligiendo && <span className={`tilde-eleccion ${elegida ? 'marcada' : ''}`} aria-hidden="true">{elegida && <Icono n="tilde" t={13} />}</span>}
      <span className="franja" style={{ background: ambiente(emp?.color).color }} aria-hidden="true" />
      <span className="tt-arriba"><EtiquetaEmpresa empresa={emp} />{(est === 'vencida' || est === 'por_vencer') && <ChipEstado estado={est} chico />}</span>
      <strong>{t.nombre}</strong>
      <span className="tt-meta">
        <InsigniaMesAnterior t={t} />
        {t.urgente && <span className="insignia insignia-urgente">Urgente</span>}
        {t.estado === 'esperando' && t.esperando_a && <span className="texto-3">Esperando a {t.esperando_a}</span>}
      </span>
      <span className="tt-abajo">
        {avance ? <Progreso hechos={avance.hechos} total={avance.total} /> : <span />}
        <span className={`texto-3 ${est === 'vencida' ? 'tarde' : ''}`}>{textoVence(t, hoy)}</span>
        <span className="peso-tarjeta" title={`Peso ${t.peso}`}>{t.peso}</span>
        {responsable && <span title={responsable}><Avatar nombre={responsable} t={22} /></span>}
      </span>
    </button>
    {!eligiendo && <button className="btn btn-silencioso btn-icono-chico tarjeta-mover" aria-label={`Mover «${t.nombre}»`} aria-haspopup="menu" aria-expanded={!!menu}
      title="Mover a otra columna" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu(m => m ? null : { top: Math.min(r.bottom + 4, innerHeight - 220), right: Math.max(8, innerWidth - r.right) }) }}><Icono n="puntos" t={16} /></button>}
    {menu && (
      <div className="menu-flotante menu-mover entra-medio" role="menu" aria-label={`Mover «${t.nombre}» a`} style={{ top: menu.top, right: menu.right }}>
        <span className="texto-3 menu-nota">Mover a</span>
        {COLUMNAS.filter(c => c.estado !== columna).map(c => (
          <button key={c.estado} role="menuitem" className="menu-item" onClick={e => moverA(c.estado, e.currentTarget.closest('.tarjeta-caja')?.querySelector('[data-tarjeta]') as HTMLElement | null)}>{c.titulo}</button>
        ))}
      </div>
    )}
    </div>
  )
}
