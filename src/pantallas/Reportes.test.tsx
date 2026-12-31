// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'
import { REPORTE } from '../pruebas/reporteDePrueba'
import type { Rol } from '../lib/tipos'

let falso: Falso
let rol: Rol = 'jefe'
let esAdmin = false
vi.mock('../lib/supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: (e: unknown) => String(e), esConflicto: () => false }))
vi.mock('../lib/sesion', () => ({
  useSesion: () => ({ persona: { id: 'jefa', nombre: 'Jefa', correo: 'j@x', es_admin: esAdmin, ve_todas_las_areas: false }, rol, areaId: 'area', areaNombre: 'Contabilidad',
    membresias: [], cambiarArea: () => {}, repasarTareas: () => {}, salir: async () => {},
    empresaPorId: new Map([['pa', { id: 'pa', nombre: 'PARIS AUTOS', color: '#1E5BD8' }], ['pm', { id: 'pm', nombre: 'PARIS MOTOR', color: '#D42A37' }]]),
    empresas: [{ id: 'pa', nombre: 'PARIS AUTOS', color: '#1E5BD8' }, { id: 'pm', nombre: 'PARIS MOTOR', color: '#D42A37' }],
    periodos: [{ id: 'dic', area_id: 'area', anio: 2026, mes: 12, estado: 'abierto' }] }),
}))
const bajadas: string[] = []
vi.mock('../lib/excel', async (original) => ({ ...(await original<typeof import('../lib/excel')>()), descargar: (_b: Blob, nombre: string) => { bajadas.push(nombre) } }))
const { Reportes } = await import('./Reportes')
afterEach(() => { cleanup(); bajadas.length = 0 })

describe('Reportes', () => {
  it('el jefe ve los ocho indicadores con sus gráficos y tablas', async () => {
    rol = 'jefe'; esAdmin = false
    falso = crearFalso({}, { reporte_de_gestion: REPORTE })
    render(<Reportes />)
    expect(await screen.findByText('Noviembre 2026 a Diciembre 2026')).toBeTruthy()
    for (const t of ['Cumplimiento a tiempo', 'Vencimientos impositivos', 'Atrasos', 'Cierre para fábrica', 'Conciliaciones', 'Calidad', 'Mejora continua (Kaizen)', 'Horas registradas'])
      expect(screen.getByRole('heading', { name: t })).toBeTruthy()
    expect(screen.getByText('73,7 %', { selector: '.reporte-dato strong' })).toBeTruthy()   // 14 de 19 a tiempo
    expect(screen.getByText('1 de 2')).toBeTruthy()                 // impuestos en término
    expect(screen.getByText('Sin presentar')).toBeTruthy()
    expect(screen.getByText('1 día hábil antes')).toBeTruthy()
    expect(screen.getByText('3 → 0')).toBeTruthy()                  // efecto de la mejora en hallazgos
    expect(screen.getAllByText('2 h 30 min', { selector: '.barra-valor' })).toHaveLength(2)
    // El detalle por persona se ve en pantalla pero no se imprime.
    expect(screen.getByText('Persona Uno').closest('.no-imprimir')).toBeTruthy()
    const llamada = falso.llamadas.find(l => l.fn === 'reporte_de_gestion')!.args as { p_area: string; p_desde: string; p_hasta: string }
    expect(llamada.p_area).toBe('area')
    expect(llamada.p_desde < llamada.p_hasta).toBe(true)
  })

  it('cambiar el período vuelve a pedir el reporte', async () => {
    rol = 'jefe'
    falso = crearFalso({}, { reporte_de_gestion: REPORTE })
    render(<Reportes />)
    await screen.findByText('Noviembre 2026 a Diciembre 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Últimos 12 meses' }))
    await waitFor(() => expect(falso.llamadas.filter(l => l.fn === 'reporte_de_gestion').length).toBe(2))
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-06' } })
    await waitFor(() => expect(falso.llamadas.some(l => l.fn === 'reporte_de_gestion' && (l.args as { p_desde: string }).p_desde === '2026-06-01')).toBe(true))
  })

  it('exporta a Excel y abre la impresión para el PDF', async () => {
    rol = 'jefe'
    falso = crearFalso({}, { reporte_de_gestion: REPORTE })
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {})
    render(<Reportes />)
    await screen.findByText('Noviembre 2026 a Diciembre 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Excel' }))
    expect(bajadas).toEqual(['Reporte de gestión - Contabilidad - Noviembre 2026 a Diciembre 2026.xlsx'])
    fireEvent.click(screen.getByRole('button', { name: 'PDF' }))
    expect(imprimir).toHaveBeenCalled()
    expect(document.title).toBe('Reporte de gestión - Contabilidad - Noviembre 2026 a Diciembre 2026')
    window.dispatchEvent(new Event('afterprint'))
    expect(document.title).not.toBe('Reporte de gestión - Contabilidad - Noviembre 2026 a Diciembre 2026')
  })

  it('sin datos en el período dice qué falta en cada sección, sin inventar números', async () => {
    rol = 'jefe'
    const vacio = { ...REPORTE, cumplimiento: [], equipos: [], personas: [], impuestos: [], impuestos_fuera: [], atrasos: [], mas_atrasadas: [], cierres: [],
      conciliaciones: [], partidas_abiertas: [], hallazgos: [], hallazgos_empresa: [], mejoras_mes: [], mejoras_efecto: [], horas: [] }
    falso = crearFalso({}, { reporte_de_gestion: vacio })
    render(<Reportes />)
    expect(await screen.findByText('En este período todavía no venció ninguna tarea.')).toBeTruthy()
    expect(screen.getByText('No hay tareas impositivas en este período.')).toBeTruthy()
    expect(screen.getByText('sin datos')).toBeTruthy()
  })

  it('un supervisor o un empleado no lo ven ni lo piden', async () => {
    for (const r of ['supervisor', 'empleado'] as Rol[]) {
      rol = r; esAdmin = false
      falso = crearFalso({}, { reporte_de_gestion: REPORTE })
      render(<Reportes />)
      expect(await screen.findByText('Los reportes son para el jefe del área.')).toBeTruthy()
      expect(falso.llamadas.some(l => l.fn === 'reporte_de_gestion')).toBe(false)
      cleanup()
    }
  })
})
