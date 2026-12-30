// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'
import type { Rol } from '../lib/tipos'
import type { Cambio } from './Historial'

let falso: Falso
let rol: Rol = 'jefe'
let esAdmin = false
vi.mock('../lib/supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: (e: unknown) => String(e) }))
vi.mock('../lib/sesion', () => ({
  useSesion: () => ({ persona: { id: 'jefa', nombre: 'Jefa Prueba', correo: 'j@x', es_admin: esAdmin, ve_todas_las_areas: false }, rol, areaId: 'area', areaNombre: 'Contabilidad',
    membresias: [], cambiarArea: () => {}, repasarTareas: () => {}, salir: async () => {}, empresaPorId: new Map(), empresas: [], periodos: [] }),
}))
const { Historial } = await import('./Historial')

const cambio = (id: number, c: Partial<Cambio> = {}): Cambio => ({
  id, cuando: '2026-12-30T15:00:00Z', quien: 'Ana', automatico: false, tipo: 'tareas', objeto: 'Tarea', accion: 'cambio',
  nombre: 'Conciliación Banco 1', detalle: 'estado: pendiente → en curso', tarea_id: 't1', area: 'Contabilidad', ...c,
})

beforeEach(() => {
  rol = 'jefe'; esAdmin = false
  falso = crearFalso({ membresias: [{ persona_id: 'ana', rol: 'empleado', jefe_directo_id: 'jefa', area_id: 'area', hasta: null, personas: { nombre: 'Ana', correo: 'a@x' } }] },
    { historial_de_cambios: [cambio(3), cambio(2, { accion: 'alta', objeto: 'Comentario', tarea_id: null, nombre: '' }), cambio(1, { automatico: true, quien: 'Automático' })] })
})
afterEach(cleanup)

describe('Historial de cambios', () => {
  it('muestra quién hizo qué y cuándo, con el cambio en palabras', async () => {
    render(<Historial />)
    expect((await screen.findAllByText('estado: pendiente → en curso')).length).toBe(2)
    expect(screen.getAllByText(/Ana ·/).length).toBeGreaterThan(0)
    expect(screen.getByText(/^Automático ·/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Ver tarea' }).length).toBe(2)
  })

  it('los filtros van a la base', async () => {
    render(<Historial />)
    await screen.findAllByText(/Ana ·/)
    fireEvent.change(screen.getByLabelText('Quién'), { target: { value: 'ana' } })
    fireEvent.change(screen.getByLabelText('Qué'), { target: { value: 'personas' } })
    await waitFor(() => expect(falso.llamadas.filter(l => l.fn === 'historial_de_cambios').at(-1)?.args)
      .toMatchObject({ p_persona: 'ana', p_tipo: 'personas', p_antes_de: null }))
  })

  it('un rango de fechas al revés se explica sin ir a la base', async () => {
    render(<Historial />)
    await screen.findAllByText(/Ana ·/)
    const antes = falso.llamadas.length
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-10' } })
    expect(await screen.findByText(/no puede ser anterior/)).toBeTruthy()
    expect(falso.llamadas.slice(antes).some(l => l.fn === 'historial_de_cambios' && (l.args as { p_desde: string }).p_desde === '2026-12-10')).toBe(false)
  })

  it('un empleado no la usa', () => {
    rol = 'empleado'
    render(<Historial />)
    expect(screen.getByText(/es para el jefe del área y el administrador/)).toBeTruthy()
    expect(falso.llamadas.some(l => l.fn === 'historial_de_cambios')).toBe(false)
  })

  it('el administrador ve si el historial fue verificado', async () => {
    esAdmin = true
    falso.rpcs.auditoria_del_historial = { filas: 2300, sellos: 4, sin_sellar: 10, sin_cobertura: null, revisado_el: '2026-12-30T16:00:00Z',
      ultimo_sello: { sellado_el: '2026-12-30T15:07:00Z', hasta_id: 2290 }, problemas: [] }
    render(<Historial />)
    expect(await screen.findByText(/Historial verificado/)).toBeTruthy()
  })
})
