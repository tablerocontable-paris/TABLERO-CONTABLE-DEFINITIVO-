import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useSesion } from './sesion'
import type { Tarea, Tiempo } from './tipos'
import { FRESCO_MS, guardarCache, leerCache } from './cache'
import { leerCubiertos, type Cubiertos } from './cubiertos'
export { leerCubiertos, type Cubiertos } from './cubiertos'
import { ordenEs } from './texto'

/** Columnas de una tarea (vista tareas_con_mes) que usan las pantallas: un solo lugar para Hoy, Tablero y la ficha. */
export const CAMPOS_TAREA = 'id, periodo_id, area_id, tarea_tipo_id, programacion_id, nombre, detalle, tipo, empresa_id, responsable_id, revisor_id, peso, urgente, doble_firma, permite_en_cero, ruta_papel, estado, resultado, motivo_en_cero, vence_el, origen, esperando_a, esperando_desde, iniciada_el, terminada_el, creada_el, mes_nombre, de_otro_mes, mes_origen_nombre, mes_trabajo_id, mes_trabajo_nombre, pasos_total, pasos_hechos, minutos'

export interface Avance { hechos: number; total: number }

/** La API devuelve como mucho 1000 filas por consulta (y corta sin avisar). Con todo el sector cargado,
 *  el jefe ve más de 1000 tareas y muchos más pasos: se leen en páginas hasta traer todo. */
export const PAGINA = 1000
type Resp = PromiseLike<{ data: unknown[] | null; error: unknown }>
export async function todasLasFilas<T>(armar: (desde: number, hasta: number) => Resp): Promise<{ data: T[]; error: unknown }> {
  const filas: T[] = []
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await armar(desde, desde + PAGINA - 1)
    if (error) return { data: filas, error }
    const d = (data ?? []) as T[]
    filas.push(...d)
    if (d.length < PAGINA) return { data: filas, error: null }
  }
}
/** Consultas por lista de ids: una dirección con miles de ids es demasiado larga para la API. Se parte en lotes. */
export const LOTE_IDS = 150
export async function porLotes<T>(ids: string[], armar: (lote: string[], desde: number, hasta: number) => Resp): Promise<{ data: T[]; error: unknown }> {
  const lotes: string[][] = []
  for (let i = 0; i < ids.length; i += LOTE_IDS) lotes.push(ids.slice(i, i + LOTE_IDS))
  const res = await Promise.all(lotes.map(l => todasLasFilas<T>((d, h) => armar(l, d, h))))
  return { data: res.flatMap(r => r.data), error: res.find(r => r.error)?.error ?? null }
}

export function cubre(c: Cubiertos, responsable: string, programacion: string | null): boolean {
  return c.personas.includes(responsable) || (!!programacion && c.programaciones.includes(programacion))
}
/** ¿Cubro hoy a esta persona o esta tarea? */
export function useCubro() {
  const { persona } = useSesion()
  const [c, setC] = useState<Cubiertos>({ personas: [], programaciones: [] })
  useEffect(() => { leerCubiertos(persona.id).then(setC).catch(() => {}) }, [persona.id])
  return useCallback((responsable: string, programacion: string | null) => cubre(c, responsable, programacion), [c])
}

/** Tareas de los meses abiertos del área. `soloMias` = las que tengo a cargo y las que cubro hoy por una ausencia o un traspaso. */
interface DatosTareas { tareas: Tarea[]; avance: Map<string, Avance>; cronometro: (Tiempo & { tarea_nombre: string }) | null }
/** Tareas de los meses abiertos del área. `soloMias` = las que tengo a cargo y las que cubro hoy por una ausencia o un traspaso.
 *  Al volver a una pantalla se muestra al instante lo último leído y se actualiza por detrás si pasaron más de 30 s. */
export function useTareas({ soloMias }: { soloMias: boolean }) {
  const { persona, periodos } = useSesion()
  const clave = `tareas|${persona.id}|${periodos.map(p => p.id).join(',')}|${soloMias ? 'mias' : 'todo'}`
  const inicial = leerCache<DatosTareas>(clave)?.valor
  const [tareas, setTareas] = useState<Tarea[] | null>(inicial?.tareas ?? null)
  const [avance, setAvance] = useState<Map<string, Avance>>(inicial?.avance ?? new Map())
  const [cronometro, setCronometro] = useState<(Tiempo & { tarea_nombre: string }) | null>(inicial?.cronometro ?? null)
  const [error, setError] = useState<unknown>(null)
  const vuelta = useRef(0)

  const cargar = useCallback(async () => {
    // Si llega una respuesta vieja (por ejemplo, al pasar de "Mías" a "Todo el área"), no pisa a la nueva.
    const esta = ++vuelta.current
    const ids = periodos.map(p => p.id)
    if (ids.length === 0) { setTareas([]); return }
    let filtroMias: string | null = null
    if (soloMias) {
      const c = await leerCubiertos(persona.id).catch(() => ({ personas: [], programaciones: [] } as Cubiertos))
      const partes = [`responsable_id.in.(${[persona.id, ...c.personas].join(',')})`]
      if (c.programaciones.length) partes.push(`programacion_id.in.(${c.programaciones.join(',')})`)
      filtroMias = partes.join(',')
    }
    const [{ data, error }, { data: t }] = await Promise.all([
      todasLasTareas(q => {
        let x = q.in('periodo_id', ids).neq('estado', 'anulada')
        if (filtroMias) x = x.or(filtroMias)
        return x
      }),
      supabase.from('tiempos').select('id, tarea_id, persona_id, inicio, fin, tareas(nombre)').eq('persona_id', persona.id).is('fin', null).maybeSingle(),
    ])
    if (esta !== vuelta.current) return
    if (error) { setError(error); return }
    const lista = data
    // El avance del checklist viene en la vista: antes eran cientos de consultas de pasos por lotes.
    const mapa = new Map<string, Avance>()
    for (const x of lista) if (x.pasos_total) mapa.set(x.id, { hechos: x.pasos_hechos ?? 0, total: x.pasos_total })
    const tt = t as unknown as (Tiempo & { tareas: { nombre: string } | null }) | null
    const crono = tt ? { ...tt, tarea_nombre: tt.tareas?.nombre ?? '' } : null
    guardarCache<DatosTareas>(clave, { tareas: lista, avance: mapa, cronometro: crono })
    setTareas(lista); setAvance(mapa); setError(null); setCronometro(crono)
  }, [periodos, persona.id, soloMias, clave])

  useEffect(() => {
    // Al cambiar de "Mías" a "Todo el área" se muestra lo guardado de la otra vista (o "Cargando" si no hay).
    const g = leerCache<DatosTareas>(clave)
    if (g) { setTareas(g.valor.tareas); setAvance(g.valor.avance); setCronometro(g.valor.cronometro) } else setTareas(null)
    if (!g || Date.now() - g.cuando > FRESCO_MS) cargar()
  }, [cargar, clave])
  // Vuelve a leer cuando la pestaña recupera el foco (otro puede haber cambiado algo), si lo último tiene más de 30 s.
  useEffect(() => {
    const f = () => {
      if (document.hidden) return
      const g = leerCache<DatosTareas>(clave)
      if (!g || Date.now() - g.cuando > FRESCO_MS) cargar()
    }
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f)
  }, [cargar, clave])

  return { tareas, avance, cronometro, error, recargar: cargar }
}

/** Lee todas las tareas que cumplen el filtro, en páginas de 1000 ordenadas por id: cada página sigue desde el último id
 *  de la anterior (en vez de saltear filas con "offset"), así la base no vuelve a recorrer y ordenar todo en cada página.
 *  Con todo el área (miles de tareas) el "offset" hacía cada página más lenta que la anterior. */
type ConsultaTareas = ReturnType<ReturnType<typeof supabase.from>['select']>
export async function todasLasTareas(filtrar: (q: ConsultaTareas) => ConsultaTareas): Promise<{ data: Tarea[]; error: unknown }> {
  const filas: Tarea[] = []
  let desde: string | null = null
  for (;;) {
    let q = filtrar(supabase.from('tareas_con_mes').select(CAMPOS_TAREA))
    if (desde) q = q.gt('id', desde)
    const { data, error } = await q.order('id').limit(PAGINA)
    if (error) return { data: filas, error }
    const d = (data ?? []) as unknown as Tarea[]
    filas.push(...d)
    if (d.length < PAGINA) break
    desde = d[d.length - 1]!.id
  }
  // Mismo orden que antes (por nombre); el orden de cada pantalla se aplica después.
  filas.sort((a, b) => ordenEs(a.nombre, b.nombre) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return { data: filas, error: null }
}

/** Acciones: todas pasan por las funciones de la base, que validan permisos. */
export const acciones = {
  iniciar: (id: string) => supabase.rpc('iniciar_tarea', { p_tarea: id }),
  marcarPaso: (id: string, hecho: boolean, ruta?: string | null) => supabase.rpc('marcar_paso', { p_paso: id, p_hecho: hecho, p_ruta_respaldo: ruta ?? null }),
  /** Cobro de una facturación: se tilda aunque la tarea esté terminada o su mes cerrado. */
  marcarCobro: (tarea: string, cobrado: boolean) => supabase.rpc('marcar_cobro', { p_tarea: tarea, p_cobrado: cobrado }),
  cobrosPorSeguir: () => supabase.rpc('cobros_por_seguir'),
  esperar: (id: string, aQuien: string) => supabase.rpc('poner_esperando', { p_tarea: id, p_a_quien: aQuien }),
  /** `leidaEl`: la hora del último guardado que tenía la pantalla ('-infinity' si no había saldos). Si otra persona guardó
   *  después, la base no pisa y avisa con sus saldos (error con hint 'conflicto'). */
  conciliacion: (id: string, libros: number | null, otra: number | null, explicacion: string | null, leidaEl: string) =>
    supabase.rpc('guardar_conciliacion', { p_tarea: id, p_saldo_libros: libros, p_saldo_otra_fuente: otra, p_explicacion: explicacion, p_leida_el: leidaEl }),
  terminar: (id: string) => supabase.rpc('terminar_tarea', { p_tarea: id }),
  terminarEnCero: (id: string, motivo: string) => supabase.rpc('terminar_en_cero', { p_tarea: id, p_motivo: motivo }),
  iniciarCronometro: (id: string) => supabase.rpc('iniciar_cronometro', { p_tarea: id }),
  detenerCronometro: () => supabase.rpc('detener_cronometro'),
  revisar: (id: string, aprobada: boolean, comentario: string | null) => supabase.rpc('revisar_tarea', { p_tarea: id, p_aprobada: aprobada, p_comentario: comentario }),
  reabrir: (id: string, motivo: string, aPendiente = false) => supabase.rpc('reabrir_tarea', { p_tarea: id, p_motivo: motivo, p_a_pendiente: aPendiente }),
  pedirRevision: (id: string, revisor?: string | null) => supabase.rpc('pedir_revision', { p_tarea: id, p_revisor: revisor ?? null }),
  volverAPendiente: (id: string) => supabase.rpc('volver_a_pendiente', { p_tarea: id }),
  // Gestión (jefe o supervisor de la persona; la base lo vuelve a validar)
  marcarUrgente: (id: string, urgente: boolean) => supabase.rpc('marcar_urgente', { p_tarea: id, p_urgente: urgente }),
  reasignar: (id: string, responsable: string) => supabase.rpc('reasignar_tarea', { p_tarea: id, p_responsable: responsable }),
  anular: (id: string, motivo: string) => supabase.rpc('anular_tarea', { p_tarea: id, p_motivo: motivo }),
  /** Corrección de una tarea de un mes cerrado: nace en el mes abierto, atada a la original. */
  crearAnexa: (id: string, detalle: string) => supabase.rpc('crear_tarea_anexa', { p_tarea_original: id, p_nombre: null, p_detalle: detalle }),
  crearSuelta: (p: { area: string; nombre: string; empresa: string | null; vence: string | null; detalle: string | null; responsable?: string | null }) =>
    supabase.rpc('crear_tarea_suelta', { p_area: p.area, p_nombre: p.nombre, p_responsable: p.responsable ?? null, p_vence_el: p.vence,
      p_detalle: p.detalle, p_empresa: p.empresa }),
}

/** A quién le avisa la base cuando alguien reabre una tarea (reabrir_tarea): a los superiores de quien reabre y, si no
 *  es suya, a quien la tiene a cargo. El jefe no tiene superior en el área: no se le dice "le avisamos a tu superior". */
export function avisoAlReabrir(rol: 'empleado' | 'supervisor' | 'jefe', esMia: boolean): { ayuda: string; listo: string } {
  if (rol !== 'jefe') return { ayuda: 'Le avisamos a tu superior para que esté al tanto, y el motivo queda en los comentarios.', listo: 'Tarea reabierta; le avisamos a tu superior' }
  if (esMia) return { ayuda: 'El motivo queda en los comentarios.', listo: 'Tarea reabierta' }
  return { ayuda: 'Le avisamos a quien la tiene a cargo, y el motivo queda en los comentarios.', listo: 'Tarea reabierta; le avisamos a quien la tiene a cargo' }
}

export interface MiembroArea { persona_id: string; rol: 'empleado' | 'supervisor' | 'jefe'; jefe_directo_id: string | null; personas: { nombre: string; correo: string } | null }
/** Personas del área (vigentes). */
export function useMiembros() {
  const { areaId } = useSesion()
  const clave = `miembros|${areaId}`
  const [m, setM] = useState<MiembroArea[]>(() => leerCache<MiembroArea[]>(clave)?.valor ?? [])
  useEffect(() => {
    let vigente = true
    const g = leerCache<MiembroArea[]>(clave)
    if (g) setM(g.valor)
    if (g && Date.now() - g.cuando < 5 * 60_000) return
    supabase.from('membresias').select('persona_id, rol, jefe_directo_id, personas!membresias_persona_id_fkey(nombre, correo)').eq('area_id', areaId).is('hasta', null)
      .then(({ data, error }) => {
        if (!vigente || error) return
        const lista = ((data ?? []) as unknown as MiembroArea[]).sort((a, b) => ordenEs(a.personas?.nombre ?? '', b.personas?.nombre ?? ''))
        guardarCache(clave, lista); setM(lista)
      })
    return () => { vigente = false }
  }, [areaId, clave])
  return m
}
/** Fechas de cierre de cada empresa en un mes (las ven Hoy y Cierre). */
export const consultaCierres = (periodoId: string) =>
  supabase.from('cierres_empresa').select('empresa_id, fecha_estimada, fecha_real').eq('periodo_id', periodoId)

/** Minutos registrados con el cronómetro por tarea (vienen en la vista de tareas, sin otra consulta). */
export function useMinutos(tareas: Pick<Tarea, 'id' | 'minutos'>[]) {
  return useMemo(() => new Map(tareas.map(t => [t.id, Number(t.minutos ?? 0)])), [tareas])
}
export function horas(min: number) { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h} h ${m} min` : `${m} min` }

/** Bajas con tareas sin repartir (contador del menú, solo jefe o administrador). Se guarda un minuto y se vuelve a leer
 *  cuando cambia algo de una baja (`avisarCambioBajas`). */
let memoBajas: { area: string; n: number; cuando: number } | null = null
export function avisarCambioBajas() { memoBajas = null; dispatchEvent(new Event('tablero:bajas')) }
export function useBajasPendientes(areaId: string | null) {
  const [n, setN] = useState(() => (memoBajas && memoBajas.area === areaId ? memoBajas.n : 0))
  useEffect(() => {
    if (!areaId) { setN(0); return }
    let vivo = true
    const leer = () => {
      if (memoBajas && memoBajas.area === areaId && Date.now() - memoBajas.cuando < 60000) { setN(memoBajas.n); return }
      supabase.rpc('bajas_del_area', { p_area: areaId }).then(({ data, error }) => {
        if (error || !vivo) return
        const cuenta = ((data ?? []) as { pendientes: number }[]).filter(b => b.pendientes > 0).length
        memoBajas = { area: areaId, n: cuenta, cuando: Date.now() }; setN(cuenta)
      })
    }
    leer(); addEventListener('tablero:bajas', leer)
    return () => { vivo = false; removeEventListener('tablero:bajas', leer) }
  }, [areaId])
  return n
}
