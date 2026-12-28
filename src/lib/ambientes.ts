import type { CSSProperties } from 'react'
import type { EstadoTarea, Tarea } from './tipos'
import { diasEntre, hoyISO } from './fechas'

/** Ambiente de cada empresa (aprobado por vale el 24/12): color, tinte de fondo, oscuro para texto y texto sobre el color. */
export interface Ambiente { color: string; tinte: string; oscuro: string; sobre: string }
const AMBIENTES: Record<string, Ambiente> = {
  '#D42A37': { color: '#D42A37', tinte: '#FDECEE', oscuro: '#7A1219', sobre: '#FFFFFF' }, // Paris Motor
  '#1E5BD8': { color: '#1E5BD8', tinte: '#EAF1FE', oscuro: '#0C2A6B', sobre: '#FFFFFF' }, // Paris Autos
  '#F5B800': { color: '#F5B800', tinte: '#FFF7DB', oscuro: '#6B5000', sobre: '#111214' }, // Paris Cars
  '#5B6B7A': { color: '#5B6B7A', tinte: '#F1F3F5', oscuro: '#232A31', sobre: '#FFFFFF' }, // Paris Trac
  '#12855A': { color: '#12855A', tinte: '#E6F5EE', oscuro: '#0A3F2B', sobre: '#FFFFFF' }, // Doral
  '#E8641C': { color: '#E8641C', tinte: '#FFF0E6', oscuro: '#8A3509', sobre: '#111214' }, // Fideicomiso
}
export const NEUTRO: Ambiente = { color: '#111214', tinte: '#F3F3F1', oscuro: '#111214', sobre: '#FFFFFF' }
export function ambiente(color: string | null | undefined): Ambiente {
  return (color && AMBIENTES[color.toUpperCase()]) || { ...NEUTRO, color: '#C9CBCF', oscuro: '#5B5F66' }
}
/** Variables CSS para que una pantalla tome el ambiente de una empresa. */
export function varsAmbiente(a: Ambiente | null): CSSProperties {
  const x = a ?? NEUTRO
  return { '--acento': x.color, '--acento-tinte': x.tinte, '--acento-oscuro': x.oscuro, '--acento-sobre': x.sobre } as CSSProperties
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
