// Puerta de entrada local para las pruebas E2E: hace lo que en la nube hacen Cloudflare (servir la página con
// public/_headers) y la puerta de Supabase (/auth/v1 -> ingreso, /rest/v1 -> datos, la clave publicable pasa a ser
// el acceso "anon"). Página y API quedan en el mismo origen (http://localhost:8000), como un sitio seguro para el navegador.
// Solo para pruebas: sin dependencias, sin claves reales.
import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { createHmac } from 'node:crypto'
import path from 'node:path'

const PUERTO = Number(process.env.E2E_PUERTO ?? 8000)
const DIST = path.resolve(process.env.E2E_DIST ?? 'dist-e2e')
const INGRESO = process.env.E2E_INGRESO ?? 'http://localhost:9999'
const DATOS = process.env.E2E_DATOS ?? 'http://localhost:3000'
const SECRETO = process.env.E2E_JWT_SECRETO ?? 'e2e-secreto-solo-para-pruebas-locales-0123456789'
export const CLAVE_PUBLICABLE = 'sb_publishable_e2e'

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
export function firmarJwt(datos) {
  const cuerpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(datos)}`
  return `${cuerpo}.${createHmac('sha256', SECRETO).update(cuerpo).digest('base64url')}`
}
const ANON = firmarJwt({ role: 'anon', iss: 'supabase', iat: 1700000000, exp: 4100000000 })

// public/_headers -> reglas por ruta. En http://localhost no aplica HSTS ni upgrade-insecure-requests.
async function leerEncabezados() {
  const reglas = []
  let actual = null
  for (const linea of (await readFile(path.join(DIST, '_headers'), 'utf8')).split('\n')) {
    if (!linea.trim() || linea.trim().startsWith('#')) continue
    if (!/^\s/.test(linea)) { actual = { ruta: linea.trim(), h: [] }; reglas.push(actual); continue }
    const i = linea.indexOf(':'); if (i < 0 || !actual) continue
    let nombre = linea.slice(0, i).trim(), valor = linea.slice(i + 1).trim()
    if (/^strict-transport-security$/i.test(nombre)) continue
    if (/^content-security-policy$/i.test(nombre)) valor = valor.replace(/;\s*upgrade-insecure-requests/, '')
    actual.h.push([nombre, valor])
  }
  return reglas
}
const coincide = (ruta, patron) => patron === ruta || (patron.endsWith('/*') && ruta.startsWith(patron.slice(0, -1))) || patron === '/*'
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' }

const PLANTILLA = '<p>Tu código para entrar al tablero: <strong id="codigo">{{ .Token }}</strong></p><p><a href="{{ .ConfirmationURL }}">Entrar</a></p>'

async function reenviar(req, res, destino, sacar) {
  const url = new URL(req.url.slice(sacar.length) || '/', destino)
  const headers = { ...req.headers }
  delete headers.host; delete headers.connection
  // La puerta de Supabase exige la clave publicable en cada pedido.
  // Igual que la puerta de Supabase: el enlace del correo (/verify) y los regresos de ingreso se abren sin clave.
  const abierta = destino === INGRESO && req.method === 'GET' && /^\/auth\/v1\/(verify|callback|authorize)(\?|$)/.test(req.url)
  if (!abierta && headers.apikey !== CLAVE_PUBLICABLE) { res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"message":"Invalid API key"}'); return }
  const auth = headers.authorization ?? ''
  if (!auth || auth === `Bearer ${CLAVE_PUBLICABLE}`) headers.authorization = `Bearer ${ANON}`
  delete headers.apikey
  const cuerpo = await new Promise((ok) => { const p = []; req.on('data', (c) => p.push(c)); req.on('end', () => ok(Buffer.concat(p))) })
  try {
    const r = await fetch(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : cuerpo, redirect: 'manual' })
    const h = {}; r.headers.forEach((v, k) => { if (!['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(k)) h[k] = v })
    res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()))
  } catch (e) { res.writeHead(502); res.end(String(e)) }
}

export async function arrancar() {
  const reglas = await leerEncabezados()
  const servidor = http.createServer(async (req, res) => {
    const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (ruta.startsWith('/auth/v1/')) return reenviar(req, res, INGRESO, '/auth/v1')
    if (ruta.startsWith('/rest/v1/')) return reenviar(req, res, DATOS, '/rest/v1')
    if (ruta === '/__plantillas/codigo.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PLANTILLA); return }
    let archivo = path.join(DIST, path.normalize(ruta).replace(/^(\.\.[/\\])+/, ''))
    let st = await stat(archivo).catch(() => null)
    if (st?.isDirectory()) { archivo = path.join(archivo, 'index.html'); st = await stat(archivo).catch(() => null) }
    // Igual que el Worker: una ruta de la aplicación devuelve index.html; un archivo de /assets que no existe, 404.
    if (!st) { if (ruta.startsWith('/assets/')) { res.writeHead(404); res.end(); return } archivo = path.join(DIST, 'index.html') }
    const h = { 'content-type': TIPOS[path.extname(archivo)] ?? 'application/octet-stream' }
    const rutaEnc = archivo.endsWith('index.html') ? (ruta === '/index.html' ? '/index.html' : '/') : ruta
    for (const r of reglas) if (coincide(rutaEnc, r.ruta)) for (const [k, v] of r.h) h[k] = v
    res.writeHead(200, h); res.end(await readFile(archivo))
  })
  await new Promise((ok) => servidor.listen(PUERTO, '0.0.0.0', ok))
  console.log(`Tablero E2E en http://localhost:${PUERTO}`)
  return servidor
}

if (import.meta.url === `file://${process.argv[1]}`) arrancar()
