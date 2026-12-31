/** Reporte armado a mano para las pruebas de la pantalla Reportes y de sus cuentas (no son datos reales). */
import type { Reporte } from '../lib/reporte'

export const REPORTE: Reporte = {
  area_id: 'area', area: 'Contabilidad', desde: '2026-11-01', hasta: '2026-12-01', hoy: '2026-12-31', generado_el: '2026-12-31T19:00:00Z',
  meses: [{ anio: 2026, mes: 11 }, { anio: 2026, mes: 12 }],
  cumplimiento: [
    { anio: 2026, mes: 11, empresa_id: 'pa', total: 10, terminadas: 9, a_tiempo: 8, tarde: 1, vencidas: 1, sin_fecha: 0 },
    { anio: 2026, mes: 12, empresa_id: 'pa', total: 10, terminadas: 5, a_tiempo: 5, tarde: 0, vencidas: 0, sin_fecha: 2 },
    { anio: 2026, mes: 12, empresa_id: 'pm', total: 4, terminadas: 2, a_tiempo: 1, tarde: 1, vencidas: 2, sin_fecha: 0 },
  ],
  equipos: [{ equipo: 'Equipo de Ana', total: 24, terminadas: 16, a_tiempo: 14, tarde: 2, vencidas: 3 }],
  personas: [{ persona: 'Persona Uno', equipo: 'Equipo de Ana', total: 5, terminadas: 4, a_tiempo: 4, tarde: 0, vencidas: 1 }],
  impuestos: [{ empresa_id: 'pa', organismo: 'ARCA', impuesto: 'IVA', total: 2, en_termino: 1, fuera: 0, vencidas: 1, pendientes: 0 }],
  impuestos_fuera: [{ empresa_id: 'pa', organismo: 'ARCA', impuesto: 'IVA', periodo_fiscal: '2026-11', vencimiento: '2026-12-18', terminada: null, situacion: 'vencida' }],
  atrasos: [{ empresa_id: 'pa', hasta_7: 1, de_8_a_30: 0, mas_de_30: 0, pasaron_de_mes: 2, pasaron_y_siguen: 1 }],
  mas_atrasadas: [{ nombre: 'DDJJ IVA', empresa_id: 'pa', equipo: 'Equipo de Ana', vence_el: '2026-12-18', dias: 13 }],
  cierres: [{ anio: 2026, mes: 11, empresa_id: 'pa', fecha_estimada: '2026-11-20', tareas: 4, abiertas: 0, ultima_terminada: '2026-11-19', dia_habil_cierre: 13, dias_contra_estimada: -1, estado: 'cerrado' }],
  conciliaciones: [{ anio: 2026, mes: 11, empresa_id: 'pa', total: 3, sin_diferencia: 2, explicadas: 1, abiertas: 0, vencidas: 0 }],
  partidas_abiertas: [{ empresa_id: 'pa', cantidad: 2, importe: 1500.5, hasta_30: 1, de_31_a_90: 1, mas_de_90: 0 }],
  hallazgos: [{ anio: 2026, mes: 11, tipo: 'omision', cantidad: 3, corregidos: 2 }],
  hallazgos_empresa: [{ empresa_id: 'pa', cantidad: 3, corregidos: 2 }],
  mejoras_mes: [{ anio: 2026, mes: 11, propuestas: 2, adoptadas: 1 }, { anio: 2026, mes: 12, propuestas: 0, adoptadas: 0 }],
  mejoras_efecto: [{ titulo: 'Plantilla de compras', adoptada_el: '2026-11-15', antes_tareas: 3, despues_tareas: 2, antes_hallazgos: 3, despues_hallazgos: 0, antes_minutos: 120, despues_minutos: 45 }],
  horas: [{ equipo: 'Equipo de Ana', empresa_id: 'pa', minutos: 150 }],
}
