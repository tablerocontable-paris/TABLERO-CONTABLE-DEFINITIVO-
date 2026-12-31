// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'
import type { Rol } from '../lib/tipos'

let falso: Falso
let rol: Rol = 'jefe'
vi.mock('../lib/supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: (e: unknown) => String(e), esConflicto: () => false }))
vi.mock('../lib/sesion', () => ({
  useSesion: () => ({ persona: { id: 'jefa', nombre: 'Jefa', correo: 'j@x', es_admin: false, ve_todas_las_areas: false }, rol, areaId: 'area', areaNombre: 'Contabilidad',
    membresias: [], cambiarArea: () => {}, repasarTareas: () => {}, salir: async () => {},
    empresaPorId: new Map([['pa', { id: 'pa', nombre: 'PARIS AUTOS', color: '#1E5BD8', reporta_a_fabrica: true }]]),
    empresas: [{ id: 'pa', nombre: 'PARIS AUTOS', color: '#1E5BD8', reporta_a_fabrica: true }],
    periodos: [{ id: 'dic', area_id: 'area', anio: 2026, mes: 12, estado: 'abierto' }] }),
}))
const { MejoraContinua } = await import('./MejoraContinua')
afterEach(cleanup)

describe('Mejora continua', () => {
  it('objetivos, cierre, estándar contra real y Ordenar la semana para el jefe', async () => {
    rol = 'jefe'
    falso = crearFalso({ tareas_tipo: [] }, {
      avance_objetivos: [{ id: 'o1', indicador: 'dia_habil_cierre', empresa_id: 'pa', meta: 5, descripcion: null, actual: 7, anterior: 8, cumple: false }],
      duracion_cierres: [{ anio: 2026, mes: 11, empresa_id: 'pa', fecha_estimada: '2026-11-20', tareas: 4, abiertas: 0, ultima_terminada: '2026-11-24', dia_habil_cierre: 16, dias_contra_estimada: 2, estado: 'cerrado' }],
      estandar_contra_real: [{ tarea_tipo_id: 'tt', programacion_id: 'pr', nombre: 'Conciliación Banco 1', empresa_id: 'pa', minutos_estandar: 60, promedio_real: 95, tareas: 3, desvio_pct: 58, fuera: true }],
      ordenar_la_semana: [{ tipo: 'siempre_en_cero', objeto_id: 'pr2', nombre: 'Retenciones SUSS', empresa_id: 'pa', detalle: 'Terminada en cero los últimos 3 meses' }],
    })
    render(<MejoraContinua />)
    expect(await screen.findByText('No se cumple')).toBeTruthy()
    expect(screen.getByText(/Meta 5 · hoy 7 · trimestre anterior 8/)).toBeTruthy()
    expect(screen.getByText('2 hábiles después')).toBeTruthy()
    expect(screen.getByText('+58 %')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mantener' }))
    await waitFor(() => expect(falso.llamadas.some(l => l.fn === 'decidir_seiri' && (l.args as { p_decision: string }).p_decision === 'mantener')).toBe(true))
    fireEvent.change(screen.getByLabelText(/Meta \(día hábil/), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar objetivo' }))
    await waitFor(() => expect(falso.llamadas.some(l => l.fn === 'guardar_objetivo' && (l.args as { p_meta: number }).p_meta === 4)).toBe(true))
  })

  it('el supervisor no ve la duración del cierre ni carga objetivos', async () => {
    rol = 'supervisor'
    falso = crearFalso({ tareas_tipo: [] }, { avance_objetivos: [], estandar_contra_real: [], ordenar_la_semana: [] })
    render(<MejoraContinua />)
    expect(await screen.findByText(/Todavía no hay objetivos/)).toBeTruthy()
    expect(screen.queryByText('Duración del cierre por empresa')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Guardar objetivo' })).toBeNull()
    expect(falso.llamadas.some(l => l.fn === 'duracion_cierres')).toBe(false)
  })

  it('un empleado no la ve', async () => {
    rol = 'empleado'
    falso = crearFalso({})
    render(<MejoraContinua />)
    expect(await screen.findByText(/Mejora continua es para el jefe/)).toBeTruthy()
  })
})
