import { describe, expect, it } from 'vitest'
import { aImporte, claveNombre, coincide, errorRango, fechaParaGuardar, normalizar, patronSinTildes } from './texto'
import { cubre } from './datos'

describe('búsqueda sin tildes', () => {
  it('normaliza mayúsculas y tildes', () => {
    expect(normalizar('  Conciliación BANCARIA ')).toBe('conciliacion bancaria')
  })
  it('encuentra con o sin tildes', () => {
    expect(coincide('Conciliación bancaria', 'conciliacion')).toBe(true)
    expect(coincide('Liquidación IIBB', 'LIQUIDACIÓN')).toBe(true)
    expect(coincide('IVA', 'iibb')).toBe(false)
    expect(coincide('Cualquiera', '   ')).toBe(true)
  })
  it('arma un patrón para la base que acepta las dos formas y escapa lo demás', () => {
    const p = patronSinTildes('conciliación')
    const r = new RegExp(p, 'i')
    expect(r.test('Conciliación bancaria')).toBe(true)
    expect(r.test('CONCILIACION')).toBe(true)
    expect(patronSinTildes('a.b(c)')).toBe('[aáàä]\\.b\\(c\\)')
    expect(new RegExp(patronSinTildes('iva  ret'), 'i').test('IVA ret')).toBe(true)
  })
})

describe('importes de la conciliación', () => {
  it.each([
    ['1.234,56', 1234.56], ['1234,56', 1234.56], ['1234.56', 1234.56], ['1234.5', 1234.5],
    ['1.234', 1234], ['1.234.567', 1234567], ['$ 1.500,00', 1500], ['-500', -500], ['(1.000,00)', -1000], ['0', 0],
  ])('%s → %s', (texto, n) => { expect(aImporte(texto)).toBe(n) })
  it('vacío es null y lo que no es número es NaN', () => {
    expect(aImporte('  ')).toBeNull()
    expect(aImporte('abc')).toBeNaN()
    expect(aImporte('1,2,3')).toBeNaN()
    expect(aImporte('12.34.5')).toBeNaN()
  })
})

describe('fechas a medio escribir', () => {
  it('no guarda años de tipeo parcial', () => {
    expect(fechaParaGuardar('0002-12-20')).toBeUndefined()
    expect(fechaParaGuardar('0202-12-20')).toBeUndefined()
    expect(fechaParaGuardar('2026-12-20')).toBe('2026-12-20')
    expect(fechaParaGuardar('')).toBeNull()
  })
  it('hasta no puede ser antes de desde', () => {
    expect(errorRango('2026-12-10', '2026-12-01')).toMatch(/anterior/)
    expect(errorRango('2026-12-10', '2026-12-10')).toBeNull()
    expect(errorRango('2026-12-10', null)).toBeNull()
  })
})

describe('reemplazos', () => {
  const c = { personas: ['ana'], programaciones: ['prog-1'] }
  it('cubre toda la cartera de quien está ausente', () => { expect(cubre(c, 'ana', null)).toBe(true) })
  it('cubre una sola tarea traspasada', () => { expect(cubre(c, 'beto', 'prog-1')).toBe(true); expect(cubre(c, 'beto', 'prog-2')).toBe(false) })
})

describe('clave del catálogo (igual que privado.clave_nombre)', () => {
  it('ignora tildes, mayúsculas y espacios repetidos, y respeta la ñ', () => {
    expect(claveNombre('  Conciliación   BANCARIA ')).toBe('conciliacion bancaria')
    expect(claveNombre('CONCILIACION BANCARIA')).toBe(claveNombre('conciliación bancaria'))
    expect(claveNombre('Señas')).toBe('señas')
    expect(claveNombre('Pingüino')).toBe('pinguino')
  })
})
