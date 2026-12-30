import { describe, expect, it } from 'vitest'
import { areasDisponibles } from './areas'
import type { Membresia } from './tipos'

const A = { id: 'a', nombre: 'Contabilidad' }
const B = { id: 'b', nombre: 'Tesorería' }
const C = { id: 'c', nombre: 'Gestoría' }
const propia = (area: typeof A, rol: Membresia['rol']): Membresia => ({ area_id: area.id, rol, jefe_directo_id: null, areas: area })
const persona = (es_admin = false, ve_todas_las_areas = false) => ({ es_admin, ve_todas_las_areas })

describe('áreas que puede elegir cada persona', () => {
  it('cada uno elige solo sus áreas, con su rol en cada una', () => {
    const r = areasDisponibles(persona(), [propia(A, 'empleado'), propia(B, 'supervisor')], [A, B, C])
    expect(r.map(m => [m.area_id, m.rol])).toEqual([['a', 'empleado'], ['b', 'supervisor']])
  })
  it('gerencia elige todas las áreas activas como jefe, sin perder las suyas', () => {
    const r = areasDisponibles(persona(false, true), [propia(A, 'jefe')], [A, B, C])
    expect(r.map(m => [m.area_id, m.rol])).toEqual([['a', 'jefe'], ['b', 'jefe'], ['c', 'jefe']])
  })
  it('un administrador sin área propia elige todas (para altas y bajas), sin rol de jefe', () => {
    const r = areasDisponibles(persona(true), [], [A, B])
    expect(r.map(m => [m.area_id, m.rol])).toEqual([['a', 'empleado'], ['b', 'empleado']])
  })
  it('un administrador que está en un área se queda con las suyas', () => {
    expect(areasDisponibles(persona(true), [propia(A, 'jefe')], [A, B, C]).map(m => m.area_id)).toEqual(['a'])
  })
})
