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
const { Polivalencia } = await import('./Polivalencia')
const { Pedidos } = await import('./Pedidos')
afterEach(cleanup)

const miembros = [
  { area_id: 'area', persona_id: 'p1', rol: 'empleado', jefe_directo_id: 'jefa', hasta: null, personas: { nombre: 'Persona Uno', correo: 'u@x' } },
  { area_id: 'area', persona_id: 'p2', rol: 'empleado', jefe_directo_id: 'jefa', hasta: null, personas: { nombre: 'Persona Dos', correo: 'd@x' } },
]

describe('Polivalencia', () => {
  it('muestra la tarea que depende de una sola persona y carga el nivel', async () => {
    rol = 'jefe'
    falso = crearFalso({ membresias: miembros }, {
      matriz_polivalencia: [
        { tarea_tipo_id: 'tt', nombre: 'Liquidación de IVA', persona_id: 'p1', nivel: 'ensena', terminadas: 4, sabe: true },
        { tarea_tipo_id: 'tt', nombre: 'Liquidación de IVA', persona_id: 'p2', nivel: null, terminadas: 0, sabe: false },
      ],
      riesgos_polivalencia: [{ tarea_tipo_id: 'tt', nombre: 'Liquidación de IVA', saben: 1, unica_persona_id: 'p1', ausente_desde: '2027-01-05', ausente_hasta: '2027-01-09' }],
    })
    render(<Polivalencia />)
    expect(await screen.findByText('Falta del 05/01 al 09/01')).toBeTruthy()
    fireEvent.change(await screen.findByLabelText('Liquidación de IVA: Persona Dos'), { target: { value: 'aprendiendo' } })
    await waitFor(() => expect(falso.llamadas.some(l => l.fn === 'fijar_habilidad' && (l.args as { p_nivel: string }).p_nivel === 'aprendiendo')).toBe(true))
  })
})

describe('Pedidos', () => {
  it('ordena por plazo, muestra el responsable y rechaza con motivo', async () => {
    rol = 'jefe'
    falso = crearFalso({ membresias: miembros, tipos_pedido: [], pedidos: [
      { id: 'a', area_destino_id: 'area', canal: 'mail', pedido_por_texto: 'Ventas', detalle: 'Copia de factura', estado: 'recibido', creado_el: '2026-12-30T10:00:00Z', externo: null,
        tipo_id: null, responsable_id: 'p1', vence_el: '2027-01-08', motivo: null, duplicado_de: null, pospuesto_hasta: null, plazo: 'a_tiempo' },
      { id: 'b', area_destino_id: 'area', canal: 'llamada', pedido_por_texto: 'Gerencia', detalle: 'Informe de ventas', estado: 'en_curso', creado_el: '2026-12-29T10:00:00Z', externo: null,
        tipo_id: null, responsable_id: 'p2', vence_el: '2026-12-30', motivo: null, duplicado_de: null, pospuesto_hasta: null, plazo: 'vencido' },
    ] })
    render(<Pedidos />)
    const notas = await screen.findAllByText(/Copia de factura|Informe de ventas/)
    expect(notas[0]!.textContent).toBe('Informe de ventas')
    expect(screen.getByText('Vencido')).toBeTruthy()
    expect(screen.getAllByText(/A cargo de Persona Uno/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getAllByRole('button', { name: 'Rechazar' })[0]!)
    fireEvent.change(await screen.findByLabelText('Motivo'), { target: { value: 'No corresponde al sector' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Rechazar' }).at(-1)!)
    await waitFor(() => expect(falso.llamadas.some(l => l.fn === 'clasificar_pedido' && (l.args as { p_accion: string; p_motivo: string }).p_accion === 'rechazar'
      && (l.args as { p_motivo: string }).p_motivo === 'No corresponde al sector')).toBe(true))
  })
})
