import type { CSSProperties } from 'react'
import type { EstadoTarea, Tarea } from './tipos'
import { diasEntre, hoyISO } from './fechas'

/** Ambiente de cada empresa (aprobado por vale el 24/12): color, tinte de fondo, oscuro para texto y texto sobre el color.
 *  El color de la empresa es el mismo en los dos temas; el tinte y el texto usan light-dark() para que en modo
 *  oscuro sigan siendo de la empresa sin encandilar. */
export interface Ambiente { color: string; tinte: string; oscuro: string; sobre: string }
const ld = (claro: string, oscuro: string) => `light-dark(${claro}, ${oscuro})`
const AMBIENTES: Record<string, Ambiente> = {
  '#D42A37': { color: '#D42A37', tinte: ld('#FDECEE', '#3A1519'), oscuro: ld('#7A1219', '#FF8F98'), sobre: '#FFFFFF' }, // Paris Motor
  '#1E5BD8': { color: '#1E5BD8', tinte: ld('#EAF1FE', '#142443'), oscuro: ld('#0C2A6B', '#93B4FF'), sobre: '#FFFFFF' }, // Paris Autos
  '#F5B800': { color: '#F5B800', tinte: ld('#FFF7DB', '#382D08'), oscuro: ld('#6B5000', '#FFD45C'), sobre: '#111214' }, // Paris Cars
  '#5B6B7A': { color: '#5B6B7A', tinte: ld('#F1F3F5', '#22272D'), oscuro: ld('#232A31', '#B8C4D0'), sobre: '#FFFFFF' }, // Paris Trac
  '#12855A': { color: '#12855A', tinte: ld('#E6F5EE', '#0E2C21'), oscuro: ld('#0A3F2B', '#63D6A6'), sobre: '#FFFFFF' }, // Doral
  '#E8641C': { color: '#E8641C', tinte: ld('#FFF0E6', '#3D2113'), oscuro: ld('#8A3509', '#FFA672'), sobre: '#111214' }, // Fideicomiso
}
export const NEUTRO: Ambiente = { color: 'var(--tinta)', tinte: 'var(--hover)', oscuro: 'var(--tinta)', sobre: 'var(--blanco)' }
const SIN_EMPRESA: Ambiente = { color: ld('#C9CBCF', '#4A4E55'), tinte: 'var(--hover)', oscuro: 'var(--grafito)', sobre: 'var(--blanco)' }
export function ambiente(color: string | null | undefined): Ambiente {
  return (color && AMBIENTES[color.toUpperCase()]) || SIN_EMPRESA
}
/** Variables CSS para que una pantalla tome el ambiente de una empresa. */
export function varsAmbiente(a: Ambiente | null): CSSProperties {
  if (!a) return {}
  return { '--acento': a.color, '--acento-tinte': a.tinte, '--acento-oscuro': a.oscuro, '--acento-sobre': a.sobre } as CSSProperties
}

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
