// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'

let falso: Falso
vi.mock('../lib/supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: (e: unknown) => String(e), esConflicto: () => false }))
vi.mock('../lib/sesion', () => ({
  useSesion: () => ({ persona: { id: 'yo', nombre: 'Yo', correo: 'y@x', es_admin: false, ve_todas_las_areas: false }, rol: 'empleado', areaId: 'area', areaNombre: 'Contabilidad',
    membresias: [], cambiarArea: () => {}, repasarTareas: () => {}, salir: async () => {}, empresaPorId: new Map(), empresas: [], periodos: [] }),
}))
const { Bandeja } = await import('./Bandeja')
afterEach(cleanup)

describe('Bandeja', () => {
  it('separa los pospuestos y pospone hasta una novedad', async () => {
    falso = crearFalso({ avisos: [
      { id: 'a1', persona_id: 'yo', motivo: 'Hallazgo en tu conciliación', tarea_id: 't1', baja_id: null, creado_el: '2026-12-31T10:00:00Z', leido_el: null, pospuesto_hasta: null, pospuesto_por_novedad: false },
      { id: 'a2', persona_id: 'yo', motivo: 'Aviso para más adelante', tarea_id: null, baja_id: null, creado_el: '2026-12-30T10:00:00Z', leido_el: null, pospuesto_hasta: '2099-01-01', pospuesto_por_novedad: false },
    ] })
    render(<Bandeja />)
    expect(await screen.findByText('Hallazgo en tu conciliación')).toBeTruthy()
    expect(screen.getByText('Hasta el 01/01/2099')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Posponer el aviso'), { target: { value: 'novedad' } })
    await waitFor(() => expect(falso.llamadas.some(l => l.fn === 'posponer_aviso' && (l.args as { p_por_novedad: boolean }).p_por_novedad)).toBe(true))
  })
})
