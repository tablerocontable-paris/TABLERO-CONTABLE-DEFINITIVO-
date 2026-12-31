import { describe, expect, it } from 'vitest'
import { hojasExcel, indicadores, pctATiempo, rangoDe, textoRango, cumplimientoPorEmpresa } from './reporte'
import { REPORTE } from '../pruebas/reporteDePrueba'

describe('Reporte de gestión: cuentas', () => {
  it('a tiempo = lo terminado antes de vencer sobre lo que ya vencía; sin nada que medir da null', () => {
    expect(pctATiempo({ a_tiempo: 8, tarde: 1, vencidas: 1 })).toBe(80)
    expect(pctATiempo({ a_tiempo: 0, tarde: 0, vencidas: 0 })).toBeNull()
  })
  it('los atajos de período cuentan desde hoy, cruzando el año', () => {
    expect(rangoDe('mes', '2027-01-15')).toEqual({ desde: '2027-01-01', hasta: '2027-01-01' })
    expect(rangoDe('anterior', '2027-01-15')).toEqual({ desde: '2026-12-01', hasta: '2026-12-01' })
    expect(rangoDe('tres', '2027-01-15')).toEqual({ desde: '2026-11-01', hasta: '2027-01-01' })
    expect(rangoDe('trimestre', '2027-05-02')).toEqual({ desde: '2027-04-01', hasta: '2027-05-01' })
    expect(rangoDe('doce', '2027-01-15')).toEqual({ desde: '2026-02-01', hasta: '2027-01-01' })
    expect(textoRango({ desde: '2026-11-01', hasta: '2026-12-01' })).toBe('Noviembre 2026 a Diciembre 2026')
  })
  it('los números grandes suman todas las empresas y meses', () => {
    const k = indicadores(REPORTE)
    expect(k.aTiempo).toBe(Math.round(1000 * 14 / 19) / 10)
    expect(k.vencidasSinTerminar).toBe(3)
    expect([k.impuestosEnTermino, k.impuestosMedidos]).toEqual([1, 2])
    expect([k.cierresATiempo, k.cierresMedidos]).toEqual([1, 1])
    expect([k.conciliacionesCerradas, k.conciliaciones]).toEqual([3, 3])
    expect(k.minutos).toBe(150)
  })
  it('cada empresa trae su serie mes a mes', () => {
    const pa = cumplimientoPorEmpresa(REPORTE).find(e => e.empresa_id === 'pa')!
    expect(pa.serie).toEqual([80, 100])
  })
  it('el Excel tiene una hoja por indicador y no lleva el detalle por persona', () => {
    const hojas = hojasExcel(REPORTE, id => id === 'pa' ? 'PARIS AUTOS' : 'PARIS MOTOR')
    expect(hojas.map(h => h.nombre)).toEqual(['Resumen', 'Cumplimiento', 'Por equipo', 'Impuestos', 'Impuestos fuera de término', 'Atrasos', 'Más atrasadas', 'Cierre para fábrica', 'Conciliaciones', 'Partidas abiertas', 'Calidad', 'Calidad por empresa', 'Kaizen', 'Efecto de las mejoras', 'Horas'])
    expect(hojas.every(h => h.filas.every(f => f.length === h.columnas.length))).toBe(true)
    expect(JSON.stringify(hojas)).not.toContain('Persona Uno')
    expect(hojas[1]!.filas.some(f => f[1] === 'PARIS MOTOR' && f[7] === 25)).toBe(true)
  })
})
