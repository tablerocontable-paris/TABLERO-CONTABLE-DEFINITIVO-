// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'

let falso: Falso
// Sin globals de vitest, Testing Library no desmonta solo: una carga que termina después de la prueba
// tocaba un window que ya no existía ("window is not defined" en CI, de vez en cuando).
afterEach(cleanup)
vi.mock('./supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: String }))
vi.mock('./sesion', () => ({ useSesion: () => ({ persona: { id: 'yo' }, periodos: [{ id: 'dic' }] }) }))
const { useTareas, useMinutos } = await import('./datos')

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

describe('El avance del checklist y los minutos vienen con las tareas', () => {
  it('no hace falta pedir los pasos aparte (antes eran cientos de consultas con todo el sector)', async () => {
    const muchas = Array.from({ length: 2500 }, (_, i) => ({ id: `t${i}`, periodo_id: 'dic', estado: 'pendiente', pasos_total: 4, pasos_hechos: i % 2 ? 4 : 1, minutos: '12.5' }))
    falso = crearFalso({ tareas_con_mes: muchas, tareas_pasos: [], tiempos: [], ausencias: [], traspasos: [] })
    let visto = { n: 0, avance: 0, hechos: 0 }
    function Todas() {
      const { tareas, avance } = useTareas({ soloMias: false })
      visto = { n: tareas?.length ?? 0, avance: avance.size, hechos: avance.get('t1')?.hechos ?? 0 }
      return null
    }
    render(<Todas />)
    await waitFor(() => expect(visto).toEqual({ n: 2500, avance: 2500, hechos: 4 }))
  })
  it('con más de 1000 tareas lee por páginas siguiendo desde el último id, y quedan ordenadas por nombre', async () => {
    const muchas = Array.from({ length: 2300 }, (_, i) => ({ id: `t${String(i).padStart(4, '0')}`, nombre: `Tarea ${String(2300 - i).padStart(4, '0')}`, periodo_id: 'dic', estado: 'pendiente' }))
    falso = crearFalso({ tareas_con_mes: muchas, tiempos: [], ausencias: [], traspasos: [] })
    let nombres: string[] = []
    function Todas() { const { tareas } = useTareas({ soloMias: false }); nombres = (tareas ?? []).map(t => t.nombre); return null }
    render(<Todas />)
    await waitFor(() => expect(nombres.length).toBe(2300))
    expect(falso.lecturas.tareas_con_mes).toBe(3)
    expect(nombres.slice(0, 3)).toEqual(['Tarea 0001', 'Tarea 0002', 'Tarea 0003'])
    expect(new Set(nombres).size).toBe(2300)
  })
  it('al volver a la pantalla muestra al instante lo ya leído y no vuelve a pedirlo enseguida', async () => {
    falso = crearFalso({ tareas_con_mes: [{ id: 'a', nombre: 'A', periodo_id: 'dic', estado: 'pendiente' }], tiempos: [], ausencias: [], traspasos: [] })
    const vistos: number[] = []
    function Todas() { const { tareas } = useTareas({ soloMias: false }); vistos.push(tareas?.length ?? -1); return null }
    const primera = render(<Todas />)
    await waitFor(() => expect(vistos.at(-1)).toBe(1))
    primera.unmount(); vistos.length = 0
    render(<Todas />)
    expect(vistos[0]).toBe(1)
    await new Promise(r => setTimeout(r, 20))
    expect(falso.lecturas.tareas_con_mes).toBe(1)
  })
  it('los minutos del cronómetro salen de la misma tarea', () => {
    function Min() { const m = useMinutos([{ id: 'a', minutos: '90.5' }, { id: 'b', minutos: 0 }]); return <span>{m.get('a')}|{m.get('b')}</span> }
    const { container } = render(<Min />)
    expect(container.textContent).toBe('90.5|0')
  })
})
