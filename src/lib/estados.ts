import type { EstadoTarea, Tarea } from './tipos'
import { cuandoVence, diasEntre, hoyISO } from './fechas'

/** Estados de una tarea tal como se muestran y se agrupan en pantalla. La base tiene la última palabra:
 *  acá solo se calcula lo que se ve (vencida, por vencer, de un mes anterior). */

/** Las que todavía no se terminaron (cuentan como "abiertas" en Hoy, Tablero y Mi equipo). */
export const ESTADOS_ABIERTOS: ReadonlySet<EstadoTarea> = new Set(['pendiente', 'en_curso', 'esperando', 'en_revision'])
export const estaAbierta = (t: Pick<Tarea, 'estado'>) => ESTADOS_ABIERTOS.has(t.estado)

/** Estado que se muestra: suma "por vencer" y "vencida" a los estados de la base. */
export type EstadoVisible = EstadoTarea | 'vencida' | 'por_vencer'
export function estadoVisible(t: Pick<Tarea, 'estado' | 'vence_el'>, hoy = hoyISO()): EstadoVisible {
  if ((t.estado === 'pendiente' || t.estado === 'en_curso' || t.estado === 'esperando') && t.vence_el) {
    const d = diasEntre(hoy, t.vence_el)
    if (d < 0) return 'vencida'
    if (d <= 2 && t.estado === 'pendiente') return 'por_vencer'
  }
  return t.estado
}
export const ESTADOS: Record<EstadoVisible, { texto: string; icono: string; clase: string }> = {
  pendiente: { texto: 'Pendiente', icono: '○', clase: 'pendiente' },
  en_curso: { texto: 'En curso', icono: '●', clase: 'en-curso' },
  esperando: { texto: 'Esperando', icono: '⋯', clase: 'esperando' },
  por_vencer: { texto: 'Por vencer', icono: '△', clase: 'por-vencer' },
  vencida: { texto: 'Vencida', icono: '!', clase: 'vencida' },
  en_revision: { texto: 'En revisión', icono: '◐', clase: 'en-revision' },
  terminada: { texto: 'Terminada', icono: '✓', clase: 'terminada' },
  anulada: { texto: 'Anulada', icono: '–', clase: 'anulada' },
}

/** Si la tarea es de un mes anterior al mes en curso (pasó sin terminar, o el mes viejo sigue abierto),
 *  devuelve el nombre de ese mes para marcarla "De diciembre 2026". Si es del mes en curso, null. */
export function mesAnterior(t: Pick<Tarea, 'mes_trabajo_id' | 'mes_trabajo_nombre'>, periodos: { id: string }[]): string | null {
  const actual = periodos[0]?.id
  return actual && t.mes_trabajo_id && t.mes_trabajo_id !== actual ? t.mes_trabajo_nombre : null
}

/** Lo que se ve en la columna de vencimiento: "Hecha", "En cero", "Vence mañana" o "Sin fecha". */
export function textoVence(t: Pick<Tarea, 'estado' | 'resultado' | 'vence_el'>, hoy = hoyISO()): string {
  if (t.estado === 'terminada') return t.resultado === 'en_cero' ? 'En cero' : 'Hecha'
  return t.vence_el ? cuandoVence(t.vence_el, hoy) : 'Sin fecha'
}
