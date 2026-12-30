// @vitest-environment jsdom
// Reglas de negocio que se ven en más de una pantalla: que los números de arriba coincidan con los grupos y las tablas.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'
import type { Tarea } from '../lib/tipos'

let falso: Falso = crearFalso()
vi.mock('../lib/supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: (e: unknown) => String(e) }))
vi.mock('../lib/sesion', () => ({
  useSesion: () => ({ persona: { id: 'yo', nombre: 'Yo', correo: 'yo@x', es_admin: false, ve_todas_las_areas: false }, rol: 'jefe', areaId: 'area',
    empresaPorId: new Map([['pa', { id: 'pa', nombre: 'Paris Autos', color: null, reporta_a_fabrica: true }]]), empresas: [],
    periodos: [{ id: 'ene', area_id: 'area', anio: 2027, mes: 1, estado: 'abierto' }] }),
}))
const { agrupar } = await import('./Hoy')
const { ComoQuedo } = await import('./Cierre')
afterEach(cleanup)

const t = (id: string, extra: Partial<Tarea>) => ({ id, nombre: id, estado: 'pendiente', vence_el: null, urgente: false, ...extra }) as Tarea

describe('Hoy: grupos', () => {
  it('una tarea esperando a otro y vencida va a Vencidas, igual que el número de arriba y su chip', () => {
    const hoy = '2027-01-10'
    const g = agrupar([
      t('esperando-vencida', { estado: 'esperando', esperando_a: 'el banco', vence_el: '2027-01-05' }),
      t('esperando-al-dia', { estado: 'esperando', esperando_a: 'el banco', vence_el: '2027-01-20' }),
      t('pendiente-vencida', { vence_el: '2027-01-09' }),
      t('en-revision-vencida', { estado: 'en_revision', vence_el: '2027-01-01' }),
    ], hoy)
    const ids = (id: string) => g.find(x => x.id === id)!.tareas.map(x => x.id)
    expect(ids('vencidas')).toEqual(['esperando-vencida', 'pendiente-vencida'])
    expect(ids('esperando')).toEqual(['esperando-al-dia'])
    expect(ids('revision')).toEqual(['en-revision-vencida'])
  })
})

describe('Cierre: cómo quedó el mes', () => {
  it('las anuladas no entran en "Tareas": la fila suma En el mes + Después + Sin terminar', async () => {
    falso = crearFalso({ periodos: [{ id: 'dic', area_id: 'area', anio: 2026, mes: 12, estado: 'cerrado' }] },
      { avance_del_mes: [{ empresa_id: 'pa', total: 10, terminadas_en_el_mes: 6, terminadas_despues: 1, en_cero: 2, sin_terminar: 1, anuladas: 2 }] })
    render(<ComoQuedo />)
    const fila = (await screen.findByText('Paris Autos')).closest('.fila') as HTMLElement
    const nums = within(fila).getAllByText(/^\d+$/).map(e => Number(e.textContent))
    expect(nums).toEqual([8, 6, 1, 1])
    const total = screen.getByText('Total').closest('.fila') as HTMLElement
    expect(within(total).getAllByText(/^\d+$/).map(e => Number(e.textContent))).toEqual([8, 6, 1, 1])
  })
})
