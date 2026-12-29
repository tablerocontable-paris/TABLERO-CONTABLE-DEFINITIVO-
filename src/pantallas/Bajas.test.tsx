// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'
import type { Rol } from '../lib/tipos'

let falso: Falso
let rol: Rol = 'jefe'
vi.mock('../lib/supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: (e: unknown) => String(e) }))
vi.mock('../lib/sesion', () => ({
  useSesion: () => ({ persona: { id: 'jefa', nombre: 'Jefa Prueba', correo: 'j@x', es_admin: false, ve_todas_las_areas: false }, rol, areaId: 'area', areaNombre: 'Contabilidad',
    membresias: [], cambiarArea: () => {}, repasarTareas: () => {}, salir: async () => {},
    empresaPorId: new Map(), empresas: [], periodos: [{ id: 'dic', area_id: 'area', anio: 2026, mes: 12, estado: 'abierto' }] }),
}))
const { Bajas } = await import('./Bajas')
const items = () => [{ id: 'bajas', texto: 'Bajas', icono: 'persona' as const, solo: ['jefe' as const] }]

function panel() {
  return {
    baja: { id: 'b1', persona_id: 'uno', nombre: 'Persona Uno', rol: 'empleado', dada_el: '2026-12-29T15:00:00Z', efectiva_el: '2026-12-29', dada_por: 'Jefa Prueba',
      jefe_directo: 'Super', notas: ['Ya no reemplaza a Tres en su ausencia del 05/01 al 07/01/2027. Cargá otro reemplazo en Ausencias y traspasos.'], repartida_el: null, pendientes: 3, volvio: false },
    mensuales: [{ id: 'pr1', nombre: 'Conciliación · Banco 1', empresa_id: null, peso: 3, revisor_id: 'dos', regla: 'dia_fijo', dia: 10, meses: null,
      abiertas: [{ id: 't1', estado: 'pendiente', vence_el: '2027-01-10', mes: 'diciembre 2026', revisor_id: 'dos' }] }],
    tareas: [{ id: 't2', nombre: 'Suelta de Uno', estado: 'en_curso', vence_el: null, empresa_id: null, peso: 2, revisor_id: null, urgente: false, mes: 'diciembre 2026', de_otro_mes: false, mes_origen: null },
             { id: 't3', nombre: 'Otra suelta', estado: 'pendiente', vence_el: null, empresa_id: null, peso: 1, revisor_id: 'tres', urgente: false, mes: 'diciembre 2026', de_otro_mes: false, mes_origen: null }],
    revisiones: [], revisiones_mensuales: [], a_cargo: [],
    candidatos: [
      { persona_id: 'dos', nombre: 'Dos', rol: 'empleado', jefe_directo_id: 'jefa', puntos: 2, tareas: 1, ausente_hasta: null },
      { persona_id: 'tres', nombre: 'Tres', rol: 'empleado', jefe_directo_id: 'jefa', puntos: 9, tareas: 4, ausente_hasta: null },
      { persona_id: 'cuatro', nombre: 'Cuatro', rol: 'empleado', jefe_directo_id: 'jefa', puntos: 0, tareas: 0, ausente_hasta: '2027-01-15' },
    ],
    hecho: [],
  }
}
const abrir = () => render(<Bajas items={items} bajaAbierta="b1" />)
const fila = (texto: string) => screen.getByText(texto).closest('.fila-reparto') as HTMLElement
const destino = (texto: string) => within(fila(texto)).getByRole('combobox') as HTMLSelectElement

beforeEach(() => { rol = 'jefe'; falso = crearFalso({}, { panel_baja: panel(), bajas_del_area: [], repartir_baja: 0 }) })
afterEach(cleanup)

describe('Bajas: reparto de lo que tenía a cargo', () => {
  it('muestra cada grupo, lo que cambió solo y no deja asignar una tarea a quien la revisa', async () => {
    abrir()
    expect(await screen.findByText('Conciliación · Banco 1')).toBeTruthy()
    expect(screen.getByText('Tareas mensuales')).toBeTruthy()
    expect(screen.getByText('Tareas del mes')).toBeTruthy()
    expect(screen.getByText(/Ya no reemplaza a Tres/)).toBeTruthy()
    const op = within(fila('Conciliación · Banco 1')).getByRole('option', { name: /Dos \(la revisa\)/ }) as HTMLOptionElement
    expect(op.disabled).toBe(true)
  })

  it('elegir una persona por fila y guardar manda el reparto a la base', async () => {
    abrir()
    await screen.findByText('Conciliación · Banco 1')
    fireEvent.change(destino('Conciliación · Banco 1'), { target: { value: 'tres' } })
    expect(screen.getByText(/cambio sin guardar/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reparto' }))
    await waitFor(() => expect(falso.llamadas.find(l => l.fn === 'repartir_baja')?.args)
      .toEqual({ p_baja: 'b1', p_cambios: [{ que: 'programacion', id: 'pr1', a: 'tres' }] }))
  })

  it('en bloque: se eligen varias y se tocan a una persona; la que esa persona revisa queda sin asignar', async () => {
    abrir()
    await screen.findByText('Suelta de Uno')
    fireEvent.click(screen.getAllByRole('button', { name: 'Elegir todas' })[1]!)
    fireEvent.click(screen.getByRole('button', { name: /^Tres/ }))
    expect(destino('Suelta de Uno').value).toBe('tres')
    expect(destino('Otra suelta').value).toBe('')
  })

  it('repartir parejo propone según la carga y no le da nada a quien está ausente', async () => {
    abrir()
    await screen.findByText('Suelta de Uno')
    screen.getAllByRole('button', { name: 'Elegir todas' }).forEach(b => fireEvent.click(b))
    fireEvent.click(screen.getByRole('button', { name: 'Repartir parejo' }))
    // La mensual (3 puntos) la revisa Dos: va a Tres. Cuatro está ausente. Las sueltas van a quien tiene menos carga.
    expect(destino('Conciliación · Banco 1').value).toBe('tres')
    expect(destino('Suelta de Uno').value).toBe('dos')
    expect(destino('Otra suelta').value).toBe('dos')
    expect(screen.getByRole('region', { name: 'Reparto' }).textContent).toContain('3 cambios sin guardar')
    expect(falso.llamadas.some(l => l.fn === 'repartir_baja')).toBe(false)
  })

  it('quien no es jefe no ve el panel', async () => {
    rol = 'supervisor'
    abrir()
    expect(await screen.findByText(/los maneja el jefe del área/)).toBeTruthy()
    expect(falso.llamadas.some(l => l.fn === 'panel_baja')).toBe(false)
  })
})
