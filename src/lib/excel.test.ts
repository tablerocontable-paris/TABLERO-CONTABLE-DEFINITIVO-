import { describe, expect, it } from 'vitest'
import { crearXlsx, hojaXml, zip } from './excel'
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
})
