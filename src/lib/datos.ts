import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useSesion } from './sesion'
import type { Paso, Tarea, Tiempo } from './tipos'
import { hoyISO } from './fechas'

const CAMPOS_TAREA = 'id, periodo_id, area_id, tarea_tipo_id, programacion_id, nombre, detalle, tipo, empresa_id, responsable_id, revisor_id, peso, urgente, doble_firma, permite_en_cero, ruta_papel, estado, resultado, motivo_en_cero, vence_el, origen, esperando_a, esperando_desde, iniciada_el, terminada_el, creada_el, mes_nombre, de_otro_mes, mes_origen_nombre, mes_trabajo_id, mes_trabajo_nombre'

export interface Avance { hechos: number; total: number }

/** A quién cubro hoy: por ausencia (toda su cartera) o por traspaso (toda o una tarea).
 *  Es lo mismo que la base usa para dejarme ver y trabajar esas tareas. */
export interface Cubiertos { personas: string[]; programaciones: string[] }
export async function leerCubiertos(yo: string, hoy = hoyISO()): Promise<Cubiertos> {
  const [{ data: a }, { data: t }] = await Promise.all([
    supabase.from('ausencias').select('persona_id').eq('reemplazo_id', yo).lte('desde', hoy).gte('hasta', hoy),
    supabase.from('traspasos').select('de_id, programacion_id, hasta').eq('a_id', yo).lte('desde', hoy),
  ])
  const personas = new Set<string>((a ?? []).map((x: { persona_id: string }) => x.persona_id))
  const programaciones = new Set<string>()
  for (const x of (t ?? []) as { de_id: string; programacion_id: string | null; hasta: string | null }[]) {
    if (x.hasta && x.hasta < hoy) continue
    if (x.programacion_id) programaciones.add(x.programacion_id); else personas.add(x.de_id)
  }
  personas.delete(yo)
  return { personas: [...personas], programaciones: [...programaciones] }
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
export function useTareas({ soloMias }: { soloMias: boolean }) {
  const { persona, periodos } = useSesion()
  const [tareas, setTareas] = useState<Tarea[] | null>(null)
  const [avance, setAvance] = useState<Map<string, Avance>>(new Map())
  const [cronometro, setCronometro] = useState<(Tiempo & { tarea_nombre: string }) | null>(null)
  const [error, setError] = useState<unknown>(null)

  const cargar = useCallback(async () => {
    const ids = periodos.map(p => p.id)
    if (ids.length === 0) { setTareas([]); return }
    let q = supabase.from('tareas_con_mes').select(CAMPOS_TAREA).in('periodo_id', ids).neq('estado', 'anulada')
    if (soloMias) {
      const c = await leerCubiertos(persona.id).catch(() => ({ personas: [], programaciones: [] } as Cubiertos))
      const partes = [`responsable_id.in.(${[persona.id, ...c.personas].join(',')})`]
      if (c.programaciones.length) partes.push(`programacion_id.in.(${c.programaciones.join(',')})`)
      q = q.or(partes.join(','))
    }
    const [{ data, error }, { data: t }] = await Promise.all([
      q.order('nombre'),
      supabase.from('tiempos').select('id, tarea_id, persona_id, inicio, fin, tareas(nombre)').eq('persona_id', persona.id).is('fin', null).maybeSingle(),
    ])
    if (error) { setError(error); return }
    const lista = (data ?? []) as Tarea[]
    const mapa = new Map<string, Avance>()
    if (lista.length) {
      const { data: pasos } = await supabase.from('tareas_pasos').select('tarea_id, hecho').in('tarea_id', lista.map(x => x.id))
      for (const p of (pasos ?? []) as Pick<Paso, 'tarea_id' | 'hecho'>[]) {
        const a = mapa.get(p.tarea_id) ?? { hechos: 0, total: 0 }
        a.total++; if (p.hecho) a.hechos++; mapa.set(p.tarea_id, a)
      }
    }
    setTareas(lista); setAvance(mapa); setError(null)
    const tt = t as unknown as (Tiempo & { tareas: { nombre: string } | null }) | null
    setCronometro(tt ? { ...tt, tarea_nombre: tt.tareas?.nombre ?? '' } : null)
  }, [periodos, persona.id, soloMias])

  useEffect(() => { cargar() }, [cargar])
  // Vuelve a leer cuando la pestaña recupera el foco (otro puede haber cambiado algo).
  useEffect(() => { const f = () => { if (!document.hidden) cargar() }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [cargar])

  return { tareas, avance, cronometro, error, recargar: cargar }
}

/** Acciones: todas pasan por las funciones de la base, que validan permisos. */
export const acciones = {
  iniciar: (id: string) => supabase.rpc('iniciar_tarea', { p_tarea: id }),
  marcarPaso: (id: string, hecho: boolean, ruta?: string | null) => supabase.rpc('marcar_paso', { p_paso: id, p_hecho: hecho, p_ruta_respaldo: ruta ?? null }),
  esperar: (id: string, aQuien: string) => supabase.rpc('poner_esperando', { p_tarea: id, p_a_quien: aQuien }),
  conciliacion: (id: string, libros: number | null, otra: number | null, explicacion: string | null) =>
    supabase.rpc('guardar_conciliacion', { p_tarea: id, p_saldo_libros: libros, p_saldo_otra_fuente: otra, p_explicacion: explicacion }),
  terminar: (id: string) => supabase.rpc('terminar_tarea', { p_tarea: id }),
  terminarEnCero: (id: string, motivo: string) => supabase.rpc('terminar_en_cero', { p_tarea: id, p_motivo: motivo }),
  iniciarCronometro: (id: string) => supabase.rpc('iniciar_cronometro', { p_tarea: id }),
  detenerCronometro: () => supabase.rpc('detener_cronometro'),
  revisar: (id: string, aprobada: boolean, comentario: string | null) => supabase.rpc('revisar_tarea', { p_tarea: id, p_aprobada: aprobada, p_comentario: comentario }),
  reabrir: (id: string, motivo: string, aPendiente = false) => supabase.rpc('reabrir_tarea', { p_tarea: id, p_motivo: motivo, p_a_pendiente: aPendiente }),
  pedirRevision: (id: string, revisor?: string | null) => supabase.rpc('pedir_revision', { p_tarea: id, p_revisor: revisor ?? null }),
  volverAPendiente: (id: string) => supabase.rpc('volver_a_pendiente', { p_tarea: id }),
  crearSuelta: (p: { area: string; nombre: string; empresa: string | null; vence: string | null; detalle: string | null; responsable?: string | null }) =>
    supabase.rpc('crear_tarea_suelta', { p_area: p.area, p_nombre: p.nombre, p_responsable: p.responsable ?? null, p_vence_el: p.vence,
      p_detalle: p.detalle, p_empresa: p.empresa }),
}

export interface MiembroArea { persona_id: string; rol: 'empleado' | 'supervisor' | 'jefe'; jefe_directo_id: string | null; personas: { nombre: string; correo: string } | null }
/** Personas del área (vigentes). */
export function useMiembros() {
  const { areaId } = useSesion()
  const [m, setM] = useState<MiembroArea[]>([])
  useEffect(() => {
    supabase.from('membresias').select('persona_id, rol, jefe_directo_id, personas!membresias_persona_id_fkey(nombre, correo)').eq('area_id', areaId).is('hasta', null)
      .then(({ data }) => setM(((data ?? []) as unknown as MiembroArea[]).sort((a, b) => (a.personas?.nombre ?? '').localeCompare(b.personas?.nombre ?? '', 'es'))))
  }, [areaId])
  return m
}
/** Minutos registrados con el cronómetro por tarea. */
export function useMinutos(ids: string[]) {
  const [min, setMin] = useState<Map<string, number>>(new Map())
  const clave = ids.join(',')
  useEffect(() => {
    if (!ids.length) { setMin(new Map()); return }
    supabase.from('tiempos').select('tarea_id, inicio, fin').in('tarea_id', ids).then(({ data }) => {
      const m = new Map<string, number>()
      for (const t of (data ?? []) as { tarea_id: string; inicio: string; fin: string | null }[]) {
        const ms = (t.fin ? new Date(t.fin).getTime() : Date.now()) - new Date(t.inicio).getTime()
        m.set(t.tarea_id, (m.get(t.tarea_id) ?? 0) + ms / 60000)
      }
      setMin(m)
    })
  }, [clave]) // eslint-disable-line react-hooks/exhaustive-deps
  return min
}
export function horas(min: number) { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h} h ${m} min` : `${m} min` }
