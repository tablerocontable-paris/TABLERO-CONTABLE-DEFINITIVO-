export type Rol = 'empleado' | 'supervisor' | 'jefe'
export type EstadoTarea = 'pendiente' | 'en_curso' | 'esperando' | 'en_revision' | 'terminada' | 'anulada'
export type TipoTarea = 'comun' | 'conciliacion' | 'vencimiento' | 'cierre'

export interface Empresa { id: string; nombre: string; color: string | null; reporta_a_fabrica: boolean }
export interface Persona { id: string; nombre: string; correo: string; es_admin: boolean; ve_todas_las_areas: boolean }
export interface Membresia { area_id: string; rol: Rol; jefe_directo_id: string | null; areas: { id: string; nombre: string } | null }
export interface Periodo { id: string; area_id: string; anio: number; mes: number; estado: 'abierto' | 'cerrado' }
export interface CierreEmpresa { empresa_id: string; fecha_estimada: string | null; fecha_real: string | null }

export interface Tarea {
  id: string
  periodo_id: string
  area_id: string
  tarea_tipo_id: string | null
  programacion_id: string | null
  nombre: string
  detalle: string | null
  tipo: TipoTarea
  empresa_id: string | null
  responsable_id: string
  revisor_id: string | null
  peso: number
  urgente: boolean
  doble_firma: boolean
  permite_en_cero: boolean
  ruta_papel: string | null
  estado: EstadoTarea
  resultado: 'con_movimiento' | 'en_cero' | null
  motivo_en_cero: string | null
  vence_el: string | null
  origen: string
  esperando_a: string | null
  esperando_desde: string | null
  iniciada_el: string | null
  terminada_el: string | null
  creada_el: string
  mes_nombre: string
  de_otro_mes: boolean
  mes_origen_nombre: string | null
  /** Mes al que pertenece la tarea (si pasó sin terminar, el de origen). Cuando se termina, cuenta para ese mes. */
  mes_trabajo_id: string
  mes_trabajo_nombre: string
  /** Pasos del checklist y cuántos están hechos (los calcula la base). */
  pasos_total?: number
  pasos_hechos?: number
  /** Minutos registrados con el cronómetro. */
  minutos?: number | string
}

export interface Paso {
  id: string; tarea_id: string; orden: number; texto: string; es_control: boolean
  pide_respaldo: boolean; hecho: boolean; hecho_el: string | null; ruta_respaldo: string | null
  /** Paso de cobro de una facturación: opcional, se tilda aunque la tarea esté terminada. */
  es_cobro?: boolean; vence_el?: string | null
}
/** Facturación terminada con el cobro sin tildar (pantalla Hoy). */
export interface CobroPendiente { tarea_id: string; nombre: string; empresa_id: string | null; responsable_id: string; terminada_el: string | null; vence_el: string | null; mes_nombre: string }
export interface Comentario { id: string; tarea_id: string; autor_id: string; texto: string; creado_el: string; personas: { nombre: string } | null }
export interface Conciliacion { tarea_id: string; saldo_libros: number | null; saldo_otra_fuente: number | null; diferencia: number; explicacion: string | null; actualizada_el?: string }
export interface Tiempo { id: string; tarea_id: string; persona_id: string; inicio: string; fin: string | null }
