// @vitest-environment jsdom
// Peso propuesto (decisión de vale, 30/12/2026): el peso que elige un empleado en una tarea mensual se ve como
// propuesta en el catálogo hasta que el jefe o el supervisor lo confirma.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'
import type { Rol } from '../lib/tipos'

let falso: Falso
let rol: Rol = 'jefe'
vi.mock('../lib/supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: (e: unknown) => String(e), esConflicto: (e: unknown) => (e as { hint?: string } | null)?.hint === 'conflicto' }))
vi.mock('../lib/sesion', () => ({
  useSesion: () => ({ persona: { id: 'jefa', nombre: 'Jefa Prueba', correo: 'j@x', es_admin: false, ve_todas_las_areas: false }, rol, areaId: 'area', areaNombre: 'Contabilidad',
    membresias: [], cambiarArea: () => {}, repasarTareas: () => {}, salir: async () => {},
    empresaPorId: new Map(), empresas: [], periodos: [{ id: 'dic', area_id: 'area', anio: 2026, mes: 12, estado: 'abierto' }] }),
}))
const { Catalogo } = await import('./Catalogo')

const definicion = () => ({ id: 'tt1', area_id: 'area', activa: true, nombre: 'Control de anticipos', tipo: 'comun', instructivo: null, peso: 1, version: 7, minutos_estandar: null,
  doble_firma: false, permite_en_cero: true, ruta_papel: null, tareas_tipo_pasos: [],
  programaciones: [{ id: 'pr1', empresa_id: null, referencia: 'Banco A', peso: null, minutos_estandar: null, activa: true, peso_propuesto: 5 }] })

beforeEach(() => { rol = 'jefe' })
afterEach(cleanup)

describe('Catálogo: peso propuesto', () => {
  it('el jefe ve el peso que propone el empleado y lo confirma', async () => {
    falso = crearFalso({ tareas_tipo: [definicion()] })
    render(<Catalogo />)
    fireEvent.click(await screen.findByRole('button', { name: /Control de anticipos.*1 peso para confirmar/ }))
    expect(screen.getByText(/Propone 5/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(falso.llamadas.find(l => l.fn === 'fijar_peso')?.args).toMatchObject({ p_programacion: 'pr1', p_peso: 5 }))
    await waitFor(() => expect(screen.queryByText(/Propone 5/)).toBeNull())
  })

  it('guardar la definición: una sola función con el checklist y la versión que se abrió (nada a medias, no pisa a otro)', async () => {
    falso = crearFalso({ tareas_tipo: [definicion()] })
    render(<Catalogo />)
    fireEvent.click(await screen.findByRole('button', { name: /Control de anticipos/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar definición' }))
    await waitFor(() => expect(falso.llamadas.find(l => l.fn === 'guardar_tarea_tipo')?.args).toMatchObject({ p_tarea_tipo: 'tt1', p_peso: 1, p_version: 7, p_pasos: [] }))
    expect(falso.llamadas.some(l => l.fn === 'guardar_checklist')).toBe(false)
  })

  it('un empleado ve la propuesta pero no la confirma', async () => {
    rol = 'empleado'
    falso = crearFalso({ tareas_tipo: [definicion()] })
    render(<Catalogo />)
    fireEvent.click(await screen.findByRole('button', { name: /Control de anticipos/ }))
    expect(screen.getByText(/Propone 5/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
  })
})
