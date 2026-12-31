import { describe, expect, it } from 'vitest'
import { armarXlsx, crc32, nombreHoja, zip } from './xlsx'

const texto = (b: Uint8Array) => new TextDecoder().decode(b)

describe('Excel sin librerías', () => {
  it('el CRC-32 da el valor de referencia', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xCBF43926)
  })
  it('arma un ZIP válido: firma al principio y directorio central al final', () => {
    const z = zip([{ nombre: 'a.txt', datos: new TextEncoder().encode('hola') }])
    const v = new DataView(z.buffer)
    expect(v.getUint32(0, true)).toBe(0x04034B50)
    expect(v.getUint32(z.length - 22, true)).toBe(0x06054B50)
    expect(v.getUint16(z.length - 22 + 10, true)).toBe(1)
  })
  it('los nombres de hoja no llevan caracteres prohibidos, no pasan de 31 y no se repiten', () => {
    const usados = new Set<string>()
    expect(nombreHoja('Cierre/fábrica?', usados)).toBe('Cierre fábrica')
    expect(nombreHoja('Cierre fábrica', usados)).toBe('Cierre fábrica (2)')
    expect(nombreHoja('x'.repeat(40), usados)).toHaveLength(31)
  })
  it('un texto que empieza con = queda como texto (nunca fórmula) y los números como números', () => {
    const t = texto(armarXlsx([{ nombre: 'H', filas: [['Título'], [], ['A', 'B'], ['=HYPERLINK("x")', 12.5]] }]))
    expect(t).toContain('t="inlineStr"')
    expect(t).toContain('=HYPERLINK(&quot;x&quot;)')
    expect(t).not.toContain('<f>')
    expect(t).toContain('<v>12.5</v>')
  })
})
