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
    empresaPorId: new Map(), empresas: [], periodos: [{ id: 'dic', area_id: 'area', anio: 2026, mes: 12, estado: 'abierto' }] }),
}))
const { Control } = await import('./Control')
afterEach(cleanup)

describe('Control', () => {
  it('muestras para revisar, hallazgos que se repiten y cinco porqués abiertos', async () => {
    rol = 'jefe'
    falso = crearFalso({
      muestreos: [{ id: 'm1', area_id: 'area', tarea_id: 't1', elegida_el: '2026-12-30T02:30:00Z', resultado: null, nota: null, revisada_el: null, revisor_id: 'jefa',
        tareas: { nombre: 'Conciliación Banco 1', responsable_id: 'e', evidencia_ruta: null, asiento_quiter: 'AS-1' } }],
      analisis_causa: [{ id: 'a1', area_id: 'area', tarea_tipo_id: 'tt', tipo: 'imputacion', abierto_el: '2026-12-30T10:00:00Z', porques: null, causa: null, mejora_id: null, hecho_el: null, tareas_tipo: { nombre: 'Asiento de IVA' } }],
    }, {
      hallazgos_repetidos: [{ tipo: 'periodo', empresa_id: null, definicion: 'Asiento de IVA', meses_seguidos: 3, desde_anio: 2026, desde_mes: 10, hasta_anio: 2026, hasta_mes: 12 }],
      tendencia_hallazgos: [{ anio: 2026, mes: 12, tipo: 'periodo', empresa_id: null, tarea_tipo_id: 'tt', definicion: 'Asiento de IVA', cantidad: 2, sin_corregir: 1 }],
    })
    render(<Control tareaAbierta={null} />)
    expect(await screen.findByText('Conciliación Banco 1')).toBeTruthy()
    expect(screen.getByText(/3 meses seguidos, de oct 26 a dic 26/)).toBeTruthy()
    expect(screen.getByText(/Imputación en «Asiento de IVA»/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Sin observaciones/ }))
    await waitFor(() => expect(falso.llamadas.some(l => l.fn === 'registrar_muestreo' && (l.args as { p_resultado: string }).p_resultado === 'sin_observaciones')).toBe(true))
  })

  it('un empleado no la ve', async () => {
    rol = 'empleado'
    falso = crearFalso({})
    render(<Control tareaAbierta={null} />)
    expect(await screen.findByText(/Control es para el jefe/)).toBeTruthy()
  })
})
