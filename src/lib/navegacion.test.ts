import { describe, expect, it } from 'vitest'
import { menuPara } from './navegacion'
import { estaAbierta, textoVence } from './estados'

describe('menú (lateral, celular y buscador)', () => {
  const ids = (rol: 'jefe' | 'supervisor' | 'empleado', admin = false) => menuPara(rol, admin).map(i => i.id)
  it('un empleado no ve las pantallas del jefe ni la de administradores', () => {
    expect(ids('empleado')).not.toContain('resumen')
    expect(ids('empleado')).not.toContain('equipo')
    expect(ids('empleado')).not.toContain('estado')
  })
  it('"Estado del sistema" es solo para administradores, también para el jefe', () => {
    expect(ids('jefe')).not.toContain('estado')
    expect(ids('jefe', true)).toContain('estado')
  })
  it('quien no es jefe ve el grupo "Jefe" como "Mes"', () => {
    expect(menuPara('empleado', false).find(i => i.id === 'cierre')?.grupo).toBe('Mes')
    expect(menuPara('jefe', false).find(i => i.id === 'cierre')?.grupo).toBe('Jefe')
  })
  it('los contadores van a su pantalla', () => {
    const m = menuPara('jefe', false, { hoy: 4, bajas: 1 })
    expect(m.find(i => i.id === 'hoy')?.contador).toBe(4)
    expect(m.find(i => i.id === 'bajas')?.contador).toBe(1)
    expect(m.find(i => i.id === 'tablero')?.contador).toBeUndefined()
  })
})

describe('estados de una tarea', () => {
  it('abiertas: pendiente, en curso, esperando y en revisión', () => {
    expect(['pendiente', 'en_curso', 'esperando', 'en_revision', 'terminada', 'anulada'].map(estado => estaAbierta({ estado: estado as never })))
      .toEqual([true, true, true, true, false, false])
  })
  it('texto de vencimiento', () => {
    expect(textoVence({ estado: 'terminada', resultado: 'en_cero', vence_el: '2027-01-10' }, '2027-01-05')).toBe('En cero')
    expect(textoVence({ estado: 'terminada', resultado: 'con_movimiento', vence_el: null }, '2027-01-05')).toBe('Hecha')
    expect(textoVence({ estado: 'pendiente', resultado: null, vence_el: null }, '2027-01-05')).toBe('Sin fecha')
    expect(textoVence({ estado: 'pendiente', resultado: null, vence_el: '2027-01-06' }, '2027-01-05')).toBe('Vence mañana')
  })
})
