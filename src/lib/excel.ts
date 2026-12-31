/** Planilla de Excel (.xlsx) armada en el navegador, sin paquetes: una hoja con encabezado en negrita, filtro,
 *  primera fila fija y anchos de columna. Un .xlsx es un .zip con archivos XML; acá va guardado sin comprimir. */

export type Celda = string | number | boolean | null | undefined
export interface Columna { titulo: string; ancho?: number; tipo?: 'texto' | 'numero' | 'fecha' }

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
  // Caracteres de control que XML no admite (salvo tab y saltos de línea)
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')

function letra(i: number): string { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26) } return s }

/** Fecha ISO (AAAA-MM-DD) a número de serie de Excel. */
function serieFecha(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); if (!m) return null
  return Math.round((Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) - Date.UTC(1899, 11, 30)) / 86400000)
}

function celda(ref: string, v: Celda, tipo: Columna['tipo'], estilo = 0): string {
  if (v === null || v === undefined || v === '') return ''
  if (tipo === 'fecha' && typeof v === 'string') { const n = serieFecha(v); if (n !== null) return `<c r="${ref}" s="2"><v>${n}</v></c>` }
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${estilo ? ` s="${estilo}"` : ''}><v>${v}</v></c>`
  if (typeof v === 'boolean') return `<c r="${ref}" t="inlineStr"${estilo ? ` s="${estilo}"` : ''}><is><t>${v ? 'Sí' : 'No'}</t></is></c>`
  let t = String(v)
  // Una celda que empieza con = + - @ se toma como fórmula al abrirla: se le antepone un apóstrofo (inyección CSV/Excel).
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`
  return `<c r="${ref}" t="inlineStr"${estilo ? ` s="${estilo}"` : ''}><is><t xml:space="preserve">${esc(t)}</t></is></c>`
}

export function hojaXml(columnas: Columna[], filas: Celda[][]): string {
  const ult = letra(columnas.length - 1)
  const cols = columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho ?? 16}" customWidth="1"/>`).join('')
  const enc = `<row r="1">${columnas.map((c, i) => celda(`${letra(i)}1`, c.titulo, 'texto', 1)).join('')}</row>`
  const cuerpo = filas.map((f, r) => `<row r="${r + 2}">${columnas.map((c, i) => celda(`${letra(i)}${r + 2}`, f[i], c.tipo)).join('')}</row>`).join('')
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${cols}</cols><sheetData>${enc}${cuerpo}</sheetData>`
    + `<autoFilter ref="A1:${ult}${filas.length + 1}"/></worksheet>`
}

const ESTILOS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  + '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>'
  + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
  + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
  + '</styleSheet>'

/** Nombre de hoja válido para Excel: sin \\ / ? * [ ] :, hasta 31 caracteres y sin repetir dentro del libro. */
export function nombreHoja(nombre: string, usados: Set<string>): string {
  const base = nombre.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Hoja'
  let n = base, k = 2
  while (usados.has(n.toLowerCase())) { const suf = ` (${k++})`; n = base.slice(0, 31 - suf.length) + suf }
  usados.add(n.toLowerCase()); return n
}

function archivos(hojas: { nombre: string; xml: string }[]): [string, string][] {
  const usados = new Set<string>(); const nombres = hojas.map(h => esc(nombreHoja(h.nombre, usados)))
  const tipos = hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
  return [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${tipos}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${nombres.map((n, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${n}'!$A$1</definedName>`).join('')}</definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', ESTILOS],
    ...hojas.map((h, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, h.xml]),
  ]
}

let tablaCrc: Uint32Array | null = null
function crc32(d: Uint8Array): number {
  if (!tablaCrc) { tablaCrc = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tablaCrc[n] = c >>> 0 } }
  let c = 0xffffffff
  for (let i = 0; i < d.length; i++) c = tablaCrc[(c ^ d[i]!) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Zip sin compresión (método "store"). */
export function zip(entradas: [string, string][]): Uint8Array {
  const te = new TextEncoder()
  const partes: Uint8Array[] = []; const central: Uint8Array[] = []; let pos = 0
  for (const [nombre, texto] of entradas) {
    const n = te.encode(nombre), d = te.encode(texto), crc = crc32(d)
    const loc = new DataView(new ArrayBuffer(30))
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true); loc.setUint16(8, 0, true)
    loc.setUint32(14, crc, true); loc.setUint32(18, d.length, true); loc.setUint32(22, d.length, true); loc.setUint16(26, n.length, true)
    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true)
    cen.setUint32(16, crc, true); cen.setUint32(20, d.length, true); cen.setUint32(24, d.length, true); cen.setUint16(28, n.length, true); cen.setUint32(42, pos, true)
    partes.push(new Uint8Array(loc.buffer), n, d); central.push(new Uint8Array(cen.buffer), n)
    pos += 30 + n.length + d.length
  }
  const tamCentral = central.reduce((s, x) => s + x.length, 0)
  const fin = new DataView(new ArrayBuffer(22))
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, entradas.length, true); fin.setUint16(10, entradas.length, true)
  fin.setUint32(12, tamCentral, true); fin.setUint32(16, pos, true)
  const todo = [...partes, ...central, new Uint8Array(fin.buffer)]
  const out = new Uint8Array(todo.reduce((s, x) => s + x.length, 0)); let o = 0
  for (const x of todo) { out.set(x, o); o += x.length }
  return out
}

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export function crearXlsx(nombre: string, columnas: Columna[], filas: Celda[][]): Blob {
  return crearLibro([{ nombre, columnas, filas }])
}

/** Una hoja de un libro con varias (por ejemplo, el reporte de gestión: una hoja por indicador). */
export interface HojaXlsx { nombre: string; columnas: Columna[]; filas: Celda[][] }
export function crearLibro(hojas: HojaXlsx[]): Blob {
  return new Blob([zip(archivos(hojas.map(h => ({ nombre: h.nombre, xml: hojaXml(h.columnas, h.filas) })))) as BlobPart], { type: TIPO_XLSX })
}

/** Baja el archivo en el navegador. */
export function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = nombre
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
