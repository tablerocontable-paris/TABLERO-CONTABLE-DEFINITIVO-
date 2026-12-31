import { describe, expect, it } from 'vitest'
import { crearLibro, crearXlsx, hojaXml, nombreHoja, zip } from './excel'
import { writeFileSync } from 'node:fs'

describe('planilla de Excel', () => {
  it('encabezado en negrita, fechas como fecha y textos escapados', () => {
    const x = hojaXml([{ titulo: 'Tarea' }, { titulo: 'Vence', tipo: 'fecha' }, { titulo: 'Peso' }], [['IVA <PA> & "PC"', '2027-01-20', 3]])
    expect(x).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Tarea</t></is></c>')
    expect(x).toContain('IVA &lt;PA&gt; &amp; &quot;PC&quot;')
    expect(x).toContain('<c r="B2" s="2"><v>46407</v></c>') // 20/01/2027
    expect(x).toContain('<c r="C2"><v>3</v></c>')
    expect(x).toContain('<autoFilter ref="A1:C2"/>')
  })
  it('un texto que empieza con = no se vuelve fórmula al abrirlo', () => {
    expect(hojaXml([{ titulo: 'A' }], [['=HYPERLINK("http://x")']])).toContain(`<t xml:space="preserve">'=HYPERLINK(&quot;http://x&quot;)</t>`)
  })
  it('arma un zip válido (firma, entradas y cierre)', async () => {
    const z = zip([['a.txt', 'hola'], ['b/c.xml', '<x/>']])
    const v = new DataView(z.buffer)
    expect(v.getUint32(0, true)).toBe(0x04034b50)
    expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50)
    expect(v.getUint16(z.length - 22 + 10, true)).toBe(2)
    const b = crearXlsx('Tablero', [{ titulo: 'Tarea' }], [['Una']])
    expect(b.type).toContain('spreadsheetml')
    if (process.env.GUARDAR_XLSX) writeFileSync(process.env.GUARDAR_XLSX, new Uint8Array(await b.arrayBuffer()))
  })
  it('un libro con varias hojas: nombres válidos y sin repetir, una hoja por tabla', async () => {
    const usados = new Set<string>()
    expect(nombreHoja('Cierre/fábrica?', usados)).toBe('Cierre fábrica')
    expect(nombreHoja('Cierre fábrica', usados)).toBe('Cierre fábrica (2)')
    expect(nombreHoja('x'.repeat(40), usados)).toHaveLength(31)
    const b = crearLibro([{ nombre: 'Resumen', columnas: [{ titulo: 'A' }], filas: [[1]] }, { nombre: 'Resumen', columnas: [{ titulo: 'B' }], filas: [['dos']] }])
    const texto = new TextDecoder().decode(new Uint8Array(await b.arrayBuffer()))
    expect(texto).toContain('<sheet name="Resumen" sheetId="1" r:id="rId1"/><sheet name="Resumen (2)" sheetId="2" r:id="rId2"/>')
    expect(texto).toContain('xl/worksheets/sheet2.xml')
    expect(texto).toContain('localSheetId="1"')
    if (process.env.GUARDAR_LIBRO) writeFileSync(process.env.GUARDAR_LIBRO, new Uint8Array(await b.arrayBuffer()))
  })
})
