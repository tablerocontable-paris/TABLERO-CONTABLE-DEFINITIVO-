import type { NombreIcono } from '../ui/Icono'
import type { Rol } from './tipos'

/** Menú del tablero: una sola lista para el lateral, la hoja "Más" del celular y el buscador (Ctrl K).
 *  Agregar una pantalla = sumarla acá y en `Pantallas` de App.tsx. */
export interface ItemNav { id: string; texto: string; icono: NombreIcono; contador?: number; solo?: Rol[]; soloAdmin?: boolean; tambienAdmin?: boolean; grupo?: string }

const MENU: readonly ItemNav[] = [
  { id: 'hoy', texto: 'Hoy', icono: 'hoy' },
  { id: 'tablero', texto: 'Tablero', icono: 'tablero' },
  { id: 'bandeja', texto: 'Bandeja', icono: 'bandeja' },
  { id: 'pedidos', texto: 'Pedidos', icono: 'pedidos' },
  { id: 'anotador', texto: 'Anotador', icono: 'anotador' },
  { id: 'equipo', texto: 'Mi equipo', icono: 'equipo', solo: ['jefe', 'supervisor'], grupo: 'Equipo' },
  { id: 'polivalencia', texto: 'Polivalencia', icono: 'persona', solo: ['jefe', 'supervisor'], grupo: 'Equipo' },
  { id: 'mapa', texto: 'Mapa del mes', icono: 'mapa', grupo: 'Equipo' },
  { id: 'calendario', texto: 'Calendario', icono: 'calendario', grupo: 'Equipo' },
  { id: 'ausencias', texto: 'Ausencias y traspasos', icono: 'historial', grupo: 'Equipo' },
  { id: 'resumen', texto: 'Resumen', icono: 'tablero', solo: ['jefe'], grupo: 'Jefe' },
  { id: 'reportes', texto: 'Reportes', icono: 'reporte', solo: ['jefe'], tambienAdmin: true, grupo: 'Jefe' },
  { id: 'carga', texto: 'Carga de trabajo', icono: 'historial', solo: ['jefe'], grupo: 'Jefe' },
  { id: 'bajas', texto: 'Bajas', icono: 'persona', solo: ['jefe'], tambienAdmin: true, grupo: 'Jefe' },
  { id: 'cierre', texto: 'Cierre', icono: 'cierre', grupo: 'Jefe' },
  { id: 'control', texto: 'Control', icono: 'revision', solo: ['jefe', 'supervisor'], grupo: 'Jefe' },
  { id: 'mejora', texto: 'Mejora continua', icono: 'ordenar', solo: ['jefe', 'supervisor'], grupo: 'Jefe' },
  { id: 'catalogo', texto: 'Catálogo e instructivos', icono: 'ayuda', grupo: 'Área' },
  { id: 'accesos', texto: 'Accesos', icono: 'copiar', grupo: 'Área' },
  { id: 'mejoras', texto: 'Mejoras', icono: 'tilde', grupo: 'Área' },
  { id: 'admin', texto: 'Administración', icono: 'equipo', solo: ['jefe'], tambienAdmin: true, grupo: 'Área' },
  { id: 'historial', texto: 'Historial de cambios', icono: 'historial', solo: ['jefe'], tambienAdmin: true, grupo: 'Área' },
  { id: 'estado', texto: 'Estado del sistema', icono: 'historial', soloAdmin: true, grupo: 'Área' },
]

/** Lo que cada persona ve del menú según su rol (y si es administrador). Lo usan el menú y el buscador,
 *  así una pantalla que no está en el menú tampoco aparece al buscar. Quien no es jefe ve el grupo "Jefe" como "Mes".
 *  `tambienAdmin`: la ve además un administrador que no es jefe del área (altas y bajas; la base lo permite igual). */
export function menuPara(rol: Rol, esAdmin: boolean, contadores: Partial<Record<string, number>> = {}): ItemNav[] {
  return MENU.filter(i => (!i.solo || i.solo.includes(rol) || (i.tambienAdmin && esAdmin)) && (!i.soloAdmin || esAdmin))
    .map(i => ({ ...i, grupo: i.grupo === 'Jefe' && rol !== 'jefe' ? 'Mes' : i.grupo, contador: contadores[i.id] }))
}

/** Cómo se nombra cada rol en pantalla. */
export const ROL_TEXTO: Record<Rol, string> = { jefe: 'Jefe', supervisor: 'Supervisor', empleado: 'Empleado' }
