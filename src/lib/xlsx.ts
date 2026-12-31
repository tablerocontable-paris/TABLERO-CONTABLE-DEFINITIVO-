/** Planilla de Excel (.xlsx) armada en el navegador, sin librerías: un .xlsx es un ZIP con unos XML adentro.
 *  Se guarda sin comprimir (método "stored"), que Excel, LibreOffice y Google Sheets abren igual.
 *  Alcanza para tablas de datos con títulos en negrita, números de verdad y columnas con ancho. */

export type Celda = string | number | null | undefined
export interface Hoja { nombre: string; filas: Celda[][]; anchos?: number[] }

const enc = new TextEncoder()

const TABLA_CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
export function crc32(b: Uint8Array): number {
  let c = 0xFFFFFFFF
  for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]!) & 0xFF]! ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}

/** ZIP sin compresión con los archivos en el orden dado. */
export function zip(archivos: { nombre: string; datos: Uint8Array }[]): Uint8Array {
  const partes: Uint8Array[] = []; const central: Uint8Array[] = []; let pos = 0
  for (const a of archivos) {
    const nom = enc.encode(a.nombre); const crc = crc32(a.datos); const n = a.datos.length
    const loc = new DataView(new ArrayBuffer(30))
    loc.setUint32(0, 0x04034B50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true) // nombre en UTF-8
    loc.setUint16(8, 0, true); loc.setUint16(10, 0, true); loc.setUint16(12, 0x21, true)
    loc.setUint32(14, crc, true); loc.setUint32(18, n, true); loc.setUint32(22, n, true)
    loc.setUint16(26, nom.length, true); loc.setUint16(28, 0, true)
    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014B50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true)
    cen.setUint16(10, 0, true); cen.setUint16(12, 0, true); cen.setUint16(14, 0x21, true)
    cen.setUint32(16, crc, true); cen.setUint32(20, n, true); cen.setUint32(24, n, true)
    cen.setUint16(28, nom.length, true); cen.setUint32(42, pos, true)
    partes.push(new Uint8Array(loc.buffer), nom, a.datos)
    central.push(new Uint8Array(cen.buffer), nom)
    pos += 30 + nom.length + n
  }
  const tamCentral = central.reduce((s, b) => s + b.length, 0)
  const fin = new DataView(new ArrayBuffer(22))
  fin.setUint32(0, 0x06054B50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true)
  fin.setUint32(12, tamCentral, true); fin.setUint32(16, pos, true)
  const todo = [...partes, ...central, new Uint8Array(fin.buffer)]
  const salida = new Uint8Array(todo.reduce((s, b) => s + b.length, 0)); let i = 0
  for (const b of todo) { salida.set(b, i); i += b.length }
  return salida
}

const xml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  // Caracteres de control que el XML no admite.
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
function columna(i: number): string { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26) } return s }
/** Excel no admite en el nombre de una hoja : \ / ? * [ ] y lo corta en 31 caracteres. */
export function nombreHoja(n: string, usados: Set<string>): string {
  const base = (n.replace(/[:\\/?*[\]]/g, ' ').trim() || 'Hoja').slice(0, 31); let s = base; let k = 2
  while (usados.has(s.toLowerCase())) { const suf = ` (${k++})`; s = base.slice(0, 31 - suf.length) + suf }
  usados.add(s.toLowerCase()); return s
}
/** Una celda de texto que empieza con = + - @ se guarda como texto (nunca como fórmula). */
function celda(ref: string, v: Celda, negrita: boolean): string {
  const s = negrita ? ' s="1"' : ''
  if (v === null || v === undefined || v === '') return ''
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`
  return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xml(String(v))}</t></is></c>`
}

function hojaXml(h: Hoja): string {
  const cols = h.anchos?.length ? `<cols>${h.anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''
  // La fila 1 es el título de la hoja y la primera fila con datos después de una vacía o la 3 lleva los encabezados: en negrita.
  const filas = h.filas.map((f, r) => {
    const negrita = r === 0 || (r > 0 && (h.filas[r - 1] ?? []).every(c => c === null || c === undefined || c === ''))
    return `<row r="${r + 1}">${f.map((v, c) => celda(columna(c) + (r + 1), v, negrita)).join('')}</row>`
  }).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${filas}</sheetData></worksheet>`
}

/** Arma el .xlsx con una hoja por tabla. */
export function armarXlsx(hojas: Hoja[]): Uint8Array {
  const usados = new Set<string>(); const nombres = hojas.map(h => nombreHoja(h.nombre, usados))
  const archivos = [
    { nombre: '[Content_Types].xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { nombre: '_rels/.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { nombre: 'xl/workbook.xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { nombre: 'xl/_rels/workbook.xml.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { nombre: 'xl/styles.xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
    ...hojas.map((h, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, texto: hojaXml(h) })),
  ]
  return zip(archivos.map(a => ({ nombre: a.nombre, datos: enc.encode(a.texto) })))
}

/** Baja un archivo desde el navegador (sin servidor). */
export function bajarArchivo(nombre: string, datos: Uint8Array | string, tipo: string) {
  const blob = new Blob([datos as BlobPart], { type: tipo })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = nombre
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
