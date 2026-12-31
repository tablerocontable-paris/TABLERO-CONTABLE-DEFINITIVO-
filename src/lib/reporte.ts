/** Reporte de gestión para dirección: tipos de lo que devuelve `reporte_de_gestion`, rangos de meses, indicadores
 *  principales y las hojas del Excel. Sin pantallas: lo usan la pantalla Reportes y sus pruebas.
 *  Lo que se exporta va por empresa y por equipo; el detalle por persona es solo para la pantalla. */
import type { Columna, HojaXlsx } from './excel'
import { MESES } from './fechas'

export interface Cumplimiento { anio: number; mes: number; empresa_id: string | null; total: number; terminadas: number; a_tiempo: number; tarde: number; vencidas: number; sin_fecha: number }
export interface PorEquipo { equipo: string; total: number; terminadas: number; a_tiempo: number; tarde: number; vencidas: number }
export interface PorPersona extends PorEquipo { persona: string }
export interface Impuesto { empresa_id: string | null; organismo: string; impuesto: string; total: number; en_termino: number; fuera: number; vencidas: number; pendientes: number }
export interface ImpuestoFuera { empresa_id: string | null; organismo: string; impuesto: string; periodo_fiscal: string | null; vencimiento: string | null; terminada: string | null; situacion: 'fuera_de_termino' | 'vencida' }
export interface Atraso { empresa_id: string | null; hasta_7: number; de_8_a_30: number; mas_de_30: number; pasaron_de_mes: number; pasaron_y_siguen: number }
export interface Atrasada { nombre: string; empresa_id: string | null; equipo: string; vence_el: string; dias: number }
export interface Cierre { anio: number; mes: number; empresa_id: string; fecha_estimada: string | null; tareas: number; abiertas: number; ultima_terminada: string | null; dia_habil_cierre: number | null; dias_contra_estimada: number | null; estado: 'cerrado' | 'atrasado' | 'en_riesgo' | 'a_tiempo' }
export interface Conciliacion { anio: number; mes: number; empresa_id: string | null; total: number; sin_diferencia: number; explicadas: number; abiertas: number; vencidas: number }
export interface Partidas { empresa_id: string | null; cantidad: number; importe: number; hasta_30: number; de_31_a_90: number; mas_de_90: number }
export interface Hallazgo { anio: number; mes: number; tipo: string; cantidad: number; corregidos: number }
export interface HallazgoEmpresa { empresa_id: string | null; cantidad: number; corregidos: number }
export interface MejorasMes { anio: number; mes: number; propuestas: number; adoptadas: number }
export interface MejoraEfecto { titulo: string; adoptada_el: string; antes_tareas: number; despues_tareas: number; antes_hallazgos: number; despues_hallazgos: number; antes_minutos: number | null; despues_minutos: number | null }
export interface Horas { equipo: string; empresa_id: string | null; minutos: number }

export interface Reporte {
  area_id: string; area: string; desde: string; hasta: string; hoy: string; generado_el: string
  meses: { anio: number; mes: number }[]
  cumplimiento: Cumplimiento[]; equipos: PorEquipo[]; personas: PorPersona[]
  impuestos: Impuesto[]; impuestos_fuera: ImpuestoFuera[]
  atrasos: Atraso[]; mas_atrasadas: Atrasada[]
  cierres: Cierre[]
  conciliaciones: Conciliacion[]; partidas_abiertas: Partidas[]
  hallazgos: Hallazgo[]; hallazgos_empresa: HallazgoEmpresa[]
  mejoras_mes: MejorasMes[]; mejoras_efecto: MejoraEfecto[]
  horas: Horas[]
}

/** Nombres de los tipos de hallazgo como los dice un contador. */
export const TIPO_HALLAZGO: Record<string, string> = {
  registracion: 'Registración', imputacion: 'Imputación', clasificacion: 'Clasificación',
  periodo: 'Período', duplicacion: 'Duplicación', omision: 'Omisión',
}
export const ESTADO_CIERRE: Record<Cierre['estado'], string> = { cerrado: 'Cerrado', atrasado: 'Atrasado', en_riesgo: 'En riesgo', a_tiempo: 'A tiempo' }

// --- Rangos de meses ---------------------------------------------------------------------------------------------
export type Rango = { desde: string; hasta: string }   // primer día de cada mes, AAAA-MM-01
export type Atajo = 'mes' | 'anterior' | 'tres' | 'trimestre' | 'anio' | 'doce'
export const ATAJOS: { id: Atajo; texto: string }[] = [
  { id: 'mes', texto: 'Este mes' }, { id: 'anterior', texto: 'Mes anterior' }, { id: 'tres', texto: 'Últimos 3 meses' },
  { id: 'trimestre', texto: 'Este trimestre' }, { id: 'anio', texto: 'Este año' }, { id: 'doce', texto: 'Últimos 12 meses' },
]
const iso = (a: number, m: number) => { const d = new Date(Date.UTC(a, m - 1, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01` }
/** Rango de un atajo, contado desde hoy (AAAA-MM-DD, hora argentina). */
export function rangoDe(atajo: Atajo, hoy: string): Rango {
  const a = Number(hoy.slice(0, 4)); const m = Number(hoy.slice(5, 7))
  switch (atajo) {
    case 'mes': return { desde: iso(a, m), hasta: iso(a, m) }
    case 'anterior': return { desde: iso(a, m - 1), hasta: iso(a, m - 1) }
    case 'tres': return { desde: iso(a, m - 2), hasta: iso(a, m) }
    case 'trimestre': { const t = Math.floor((m - 1) / 3) * 3 + 1; return { desde: iso(a, t), hasta: iso(a, m) } }
    case 'anio': return { desde: iso(a, 1), hasta: iso(a, m) }
    case 'doce': return { desde: iso(a, m - 11), hasta: iso(a, m) }
  }
}
const may = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
export const nombreMes = (anio: number, mes: number, corto = false) => corto ? `${may((MESES[mes - 1] ?? '').slice(0, 3))} ${String(anio).slice(2)}` : `${may(MESES[mes - 1] ?? '')} ${anio}`
export function textoRango(r: { desde: string; hasta: string }): string {
  const d = nombreMes(Number(r.desde.slice(0, 4)), Number(r.desde.slice(5, 7)))
  const h = nombreMes(Number(r.hasta.slice(0, 4)), Number(r.hasta.slice(5, 7)))
  return d === h ? d : `${d} a ${h}`
}

// --- Cuentas -----------------------------------------------------------------------------------------------------
/** Cumplimiento a tiempo: de lo que ya tenía que estar hecho (terminado o vencido), qué parte se hizo antes de vencer.
 *  Lo que todavía no vence y lo que no tiene fecha no entra en la cuenta. Null si no hay nada que medir. */
export function pctATiempo(x: { a_tiempo: number; tarde: number; vencidas: number }): number | null {
  const base = x.a_tiempo + x.tarde + x.vencidas
  return base ? Math.round(1000 * x.a_tiempo / base) / 10 : null
}
const suma = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + (f(x) || 0), 0)

/** Los números grandes de la primera página. */
export function indicadores(r: Reporte) {
  const c = { a_tiempo: suma(r.cumplimiento, x => x.a_tiempo), tarde: suma(r.cumplimiento, x => x.tarde), vencidas: suma(r.cumplimiento, x => x.vencidas) }
  const imp = { total: suma(r.impuestos, x => x.en_termino + x.fuera + x.vencidas), en_termino: suma(r.impuestos, x => x.en_termino) }
  const cierres = r.cierres.filter(x => x.estado === 'cerrado' && x.dias_contra_estimada !== null)
  const conc = { total: suma(r.conciliaciones, x => x.total), cerradas: suma(r.conciliaciones, x => x.sin_diferencia + x.explicadas) }
  return {
    aTiempo: pctATiempo(c), medidas: c.a_tiempo + c.tarde + c.vencidas,
    impuestosEnTermino: imp.en_termino, impuestosMedidos: imp.total,
    vencidasSinTerminar: c.vencidas, pasaronDeMes: suma(r.atrasos, x => x.pasaron_y_siguen),
    cierresATiempo: cierres.filter(x => (x.dias_contra_estimada ?? 0) <= 0).length, cierresMedidos: cierres.length,
    conciliacionesCerradas: conc.cerradas, conciliaciones: conc.total,
    partidasAbiertas: suma(r.partidas_abiertas, x => x.cantidad),
    hallazgos: suma(r.hallazgos, x => x.cantidad), hallazgosCorregidos: suma(r.hallazgos, x => x.corregidos),
    mejorasAdoptadas: suma(r.mejoras_mes, x => x.adoptadas), mejorasPropuestas: suma(r.mejoras_mes, x => x.propuestas),
    minutos: suma(r.horas, x => x.minutos),
  }
}

/** Cumplimiento a tiempo de toda el área, mes por mes (para la línea de tendencia). */
export function cumplimientoPorMes(r: Reporte) {
  return r.meses.map(m => {
    const xs = r.cumplimiento.filter(c => c.anio === m.anio && c.mes === m.mes)
    return { ...m, pct: pctATiempo({ a_tiempo: suma(xs, x => x.a_tiempo), tarde: suma(xs, x => x.tarde), vencidas: suma(xs, x => x.vencidas) }), total: suma(xs, x => x.total) }
  })
}
/** Cumplimiento a tiempo de cada empresa en todo el rango, con su serie mes a mes. */
export function cumplimientoPorEmpresa(r: Reporte) {
  const ids = [...new Set(r.cumplimiento.map(c => c.empresa_id))]
  return ids.map(id => {
    const xs = r.cumplimiento.filter(c => c.empresa_id === id)
    const tot = { a_tiempo: suma(xs, x => x.a_tiempo), tarde: suma(xs, x => x.tarde), vencidas: suma(xs, x => x.vencidas) }
    return { empresa_id: id, ...tot, total: suma(xs, x => x.total), terminadas: suma(xs, x => x.terminadas), pct: pctATiempo(tot),
      serie: r.meses.map(m => { const y = xs.filter(c => c.anio === m.anio && c.mes === m.mes); return pctATiempo({ a_tiempo: suma(y, x => x.a_tiempo), tarde: suma(y, x => x.tarde), vencidas: suma(y, x => x.vencidas) }) }) }
  })
}
/** Hallazgos por mes (total) y por tipo (en todo el rango). */
export function hallazgosPorMes(r: Reporte) {
  return r.meses.map(m => ({ ...m, cantidad: suma(r.hallazgos.filter(h => h.anio === m.anio && h.mes === m.mes), h => h.cantidad) }))
}
export function hallazgosPorTipo(r: Reporte) {
  return Object.keys(TIPO_HALLAZGO).map(t => ({ tipo: t, cantidad: suma(r.hallazgos.filter(h => h.tipo === t), h => h.cantidad), corregidos: suma(r.hallazgos.filter(h => h.tipo === t), h => h.corregidos) }))
    .filter(x => x.cantidad > 0).sort((a, b) => b.cantidad - a.cantidad)
}
/** Horas por equipo (todas las empresas juntas). */
export function horasPorEquipo(r: Reporte) {
  const m = new Map<string, number>(); for (const h of r.horas) m.set(h.equipo, (m.get(h.equipo) ?? 0) + h.minutos)
  return [...m].map(([equipo, minutos]) => ({ equipo, minutos })).sort((a, b) => b.minutos - a.minutos)
}
export function horasPorEmpresa(r: Reporte) {
  const m = new Map<string | null, number>(); for (const h of r.horas) m.set(h.empresa_id, (m.get(h.empresa_id) ?? 0) + h.minutos)
  return [...m].map(([empresa_id, minutos]) => ({ empresa_id, minutos })).sort((a, b) => b.minutos - a.minutos)
}
/** Conciliaciones de cada empresa en todo el rango. */
export function conciliacionesPorEmpresa(r: Reporte) {
  const ids = [...new Set(r.conciliaciones.map(c => c.empresa_id))]
  return ids.map(id => { const xs = r.conciliaciones.filter(c => c.empresa_id === id)
    return { empresa_id: id, total: suma(xs, x => x.total), sin_diferencia: suma(xs, x => x.sin_diferencia), explicadas: suma(xs, x => x.explicadas), abiertas: suma(xs, x => x.abiertas), vencidas: suma(xs, x => x.vencidas) } })
}
/** Impuestos de cada empresa (todos sus impuestos juntos). */
export function impuestosPorEmpresa(r: Reporte) {
  const ids = [...new Set(r.impuestos.map(c => c.empresa_id))]
  return ids.map(id => { const xs = r.impuestos.filter(c => c.empresa_id === id)
    return { empresa_id: id, en_termino: suma(xs, x => x.en_termino), fuera: suma(xs, x => x.fuera), vencidas: suma(xs, x => x.vencidas), pendientes: suma(xs, x => x.pendientes) } })
}

export const horasTexto = (min: number) => { const h = Math.floor(min / 60); const m = Math.round(min % 60); return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min` }
export const pctTexto = (p: number | null) => p === null ? 'sin datos' : `${p.toLocaleString('es-AR')} %`
export const fechaCorta = (iso: string | null) => { if (!iso) return ''; const [a, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${a}` }
export const pesos = (n: number) => n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 })

// --- Excel ---------------------------------------------------------------------------------------------------------
/** Hojas del Excel: una tabla por hoja (encabezado, filtro y primera fila fija), con los mismos números que la pantalla.
 *  Sin detalle por persona. La primera hoja dice de qué área y período es. */
export function hojasExcel(r: Reporte, empresa: (id: string | null) => string): HojaXlsx[] {
  const mes = (x: { anio: number; mes: number }) => nombreMes(x.anio, x.mes)
  const c = (titulo: string, ancho = 14, tipo?: Columna['tipo']): Columna => ({ titulo, ancho, tipo })
  const horas = (min: number) => Math.round(min / 6) / 10
  const k = indicadores(r)
  return [
    { nombre: 'Resumen', columnas: [c('Indicador', 46), c('Valor', 22), c('Sobre', 12)], filas: [
      ['Área', r.area, null], ['Período', textoRango(r), null], ['Generado el', fechaCorta(r.generado_el), null],
      ['Tareas hechas a tiempo (%)', k.aTiempo, k.medidas],
      ['Vencimientos impositivos en término', k.impuestosEnTermino, k.impuestosMedidos],
      ['Tareas vencidas sin terminar', k.vencidasSinTerminar, null],
      ['Tareas que pasaron de mes y siguen abiertas', k.pasaronDeMes, null],
      ['Cierres para fábrica a tiempo', k.cierresATiempo, k.cierresMedidos],
      ['Conciliaciones cerradas', k.conciliacionesCerradas, k.conciliaciones],
      ['Partidas de conciliación abiertas', k.partidasAbiertas, null],
      ['Hallazgos (sobre: corregidos)', k.hallazgos, k.hallazgosCorregidos],
      ['Mejoras adoptadas (sobre: propuestas)', k.mejorasAdoptadas, k.mejorasPropuestas],
      ['Horas registradas', horas(k.minutos), null]] },
    { nombre: 'Cumplimiento', columnas: [c('Mes', 16), c('Empresa', 26), c('Tareas', 10), c('Terminadas', 12), c('A tiempo', 10), c('Tarde', 10), c('Vencidas', 10), c('% a tiempo', 12)],
      filas: r.cumplimiento.map(x => [mes(x), empresa(x.empresa_id), x.total, x.terminadas, x.a_tiempo, x.tarde, x.vencidas, pctATiempo(x)]) },
    { nombre: 'Por equipo', columnas: [c('Equipo', 30), c('Tareas', 10), c('Terminadas', 12), c('A tiempo', 10), c('Tarde', 10), c('Vencidas', 10), c('% a tiempo', 12)],
      filas: r.equipos.map(e => [e.equipo, e.total, e.terminadas, e.a_tiempo, e.tarde, e.vencidas, pctATiempo(e)]) },
    { nombre: 'Impuestos', columnas: [c('Empresa', 26), c('Organismo', 16), c('Impuesto', 30), c('En término', 12), c('Fuera', 10), c('Vencidas', 10), c('Por vencer', 12)],
      filas: r.impuestos.map(i => [empresa(i.empresa_id), i.organismo, i.impuesto, i.en_termino, i.fuera, i.vencidas, i.pendientes]) },
    { nombre: 'Impuestos fuera de término', columnas: [c('Empresa', 26), c('Organismo', 16), c('Impuesto', 30), c('Período', 12), c('Vencía', 12, 'fecha'), c('Presentado', 12, 'fecha'), c('Situación', 18)],
      filas: r.impuestos_fuera.map(i => [empresa(i.empresa_id), i.organismo, i.impuesto, i.periodo_fiscal, i.vencimiento, i.terminada, i.situacion === 'vencida' ? 'Sin presentar' : 'Fuera de término']) },
    { nombre: 'Atrasos', columnas: [c('Empresa', 26), c('Vencidas hasta 7 días', 20), c('De 8 a 30 días', 16), c('Más de 30 días', 16), c('Pasaron de mes', 16), c('Siguen abiertas', 16)],
      filas: r.atrasos.map(a => [empresa(a.empresa_id), a.hasta_7, a.de_8_a_30, a.mas_de_30, a.pasaron_de_mes, a.pasaron_y_siguen]) },
    { nombre: 'Más atrasadas', columnas: [c('Tarea', 40), c('Empresa', 26), c('Equipo', 26), c('Vencía', 12, 'fecha'), c('Días', 8)],
      filas: r.mas_atrasadas.map(a => [a.nombre, empresa(a.empresa_id), a.equipo, a.vence_el, a.dias]) },
    { nombre: 'Cierre para fábrica', columnas: [c('Mes', 16), c('Empresa', 26), c('Fecha estimada', 14, 'fecha'), c('Terminado', 14, 'fecha'), c('Día hábil', 10), c('Días contra estimada', 18), c('Estado', 12)],
      filas: r.cierres.map(x => [mes(x), empresa(x.empresa_id), x.fecha_estimada, x.ultima_terminada, x.dia_habil_cierre, x.dias_contra_estimada, ESTADO_CIERRE[x.estado]]) },
    { nombre: 'Conciliaciones', columnas: [c('Mes', 16), c('Empresa', 26), c('Total', 10), c('Sin diferencia', 14), c('Explicadas', 12), c('Sin cerrar', 12), c('Vencidas', 10)],
      filas: r.conciliaciones.map(x => [mes(x), empresa(x.empresa_id), x.total, x.sin_diferencia, x.explicadas, x.abiertas, x.vencidas]) },
    { nombre: 'Partidas abiertas', columnas: [c('Empresa', 26), c('Partidas', 10), c('Importe', 16), c('Hasta 30 días', 14), c('De 31 a 90', 12), c('Más de 90', 12)],
      filas: r.partidas_abiertas.map(p => [empresa(p.empresa_id), p.cantidad, Number(p.importe), p.hasta_30, p.de_31_a_90, p.mas_de_90]) },
    { nombre: 'Calidad', columnas: [c('Mes', 16), c('Tipo', 18), c('Hallazgos', 12), c('Corregidos', 12)],
      filas: r.hallazgos.map(h => [mes(h), TIPO_HALLAZGO[h.tipo] ?? h.tipo, h.cantidad, h.corregidos]) },
    { nombre: 'Calidad por empresa', columnas: [c('Empresa', 26), c('Hallazgos', 12), c('Corregidos', 12)],
      filas: r.hallazgos_empresa.map(h => [empresa(h.empresa_id), h.cantidad, h.corregidos]) },
    { nombre: 'Kaizen', columnas: [c('Mes', 16), c('Propuestas', 12), c('Adoptadas', 12)],
      filas: r.mejoras_mes.map(m => [mes(m), m.propuestas, m.adoptadas]) },
    { nombre: 'Efecto de las mejoras', columnas: [c('Mejora', 36), c('Adoptada', 12, 'fecha'), c('Tareas antes', 12), c('Tareas después', 14), c('Hallazgos antes', 14), c('Hallazgos después', 16), c('Minutos antes (prom.)', 18), c('Minutos después (prom.)', 20)],
      filas: r.mejoras_efecto.map(m => [m.titulo, m.adoptada_el, m.antes_tareas, m.despues_tareas, m.antes_hallazgos, m.despues_hallazgos, m.antes_minutos, m.despues_minutos]) },
    { nombre: 'Horas', columnas: [c('Equipo', 30), c('Empresa', 26), c('Horas', 10)],
      filas: r.horas.map(h => [h.equipo, empresa(h.empresa_id), horas(h.minutos)]) },
  ]
}
