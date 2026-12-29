// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'

let falso: Falso
vi.mock('./supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: String }))
vi.mock('./sesion', () => ({ useSesion: () => ({ persona: { id: 'yo' }, periodos: [{ id: 'dic' }] }) }))
const { useTareas } = await import('./datos')

function Mias() { useTareas({ soloMias: true }); return null }

describe('Hoy trae lo que cubro', () => {
  it('pide mis tareas, las de quien está ausente y la tarea traspasada', async () => {
    falso = crearFalso({
      tareas_con_mes: [], tiempos: [],
      ausencias: [{ persona_id: 'ana', reemplazo_id: 'yo', desde: '2000-01-01', hasta: '2100-01-01' }],
      traspasos: [{ de_id: 'beto', a_id: 'yo', desde: '2000-01-01', hasta: null, programacion_id: 'prog-9' },
                  { de_id: 'caro', a_id: 'yo', desde: '2000-01-01', hasta: '2001-01-01', programacion_id: null }],
    })
    render(<Mias />)
    await waitFor(() => expect(falso.llamadas.find(l => l.fn === 'or:tareas_con_mes')?.args)
      .toBe('responsable_id.in.(yo,ana),programacion_id.in.(prog-9)'))
  })
})
