// Seguridad de punta a punta, por la misma API pública que usa la página: sin sesión, permisos por rol,
// accesos falsificados, inyección y límite de frecuencia.
import { test, expect } from '../../fixture'
import { CLAVE, CLAVE_PUBLICABLE, correoDe, DATOS, entrar, firmarJwt, leer, SERVICIO } from '../../ayudas'
import type { APIRequestContext } from '@playwright/test'

// Lo que se prueba por la API es igual en los tres navegadores: corre una vez (en Chromium).
test.beforeEach(({ browserName }, info) => { if (info.title.startsWith('API') && browserName !== 'chromium') test.skip() })

async function accesoDe(request: APIRequestContext, correo: string): Promise<string> {
  const r = await request.post('/auth/v1/token?grant_type=password', { headers: { apikey: CLAVE_PUBLICABLE }, data: { email: correo, password: CLAVE } })
  expect(r.ok(), `ingreso de ${correo}`).toBe(true)
  return (await r.json()).access_token
}
const con = (token?: string) => ({ apikey: CLAVE_PUBLICABLE, ...(token ? { Authorization: `Bearer ${token}` } : {}) })

async function tablasYFunciones(): Promise<{ tablas: string[]; funciones: string[] }> {
  const r = await fetch(`${DATOS}/`, { headers: { Authorization: `Bearer ${SERVICIO}` } })
  const api = await r.json() as { paths: Record<string, unknown> }
  const rutas = Object.keys(api.paths).filter(p => p !== '/')
  return { tablas: rutas.filter(p => !p.startsWith('/rpc/')).map(p => p.slice(1)), funciones: rutas.filter(p => p.startsWith('/rpc/')).map(p => p.slice(5)) }
}

test('API: sin sesión no se lee ninguna tabla ni se llama ninguna función', async ({ request }) => {
  const { tablas, funciones } = await tablasYFunciones()
  expect(tablas.length).toBeGreaterThan(20)
  for (const t of tablas) {
    const r = await request.get(`/rest/v1/${t}?select=*&limit=1`, { headers: con() })
    const filas = r.ok() ? await r.json() : []
    expect(filas, `sin sesión: ${t}`).toEqual([])
  }
  for (const f of funciones) {
    const r = await request.post(`/rest/v1/rpc/${f}`, { headers: con(), data: {} })
    expect(r.ok(), `sin sesión: función ${f}`).toBe(false)
  }
  // Sin la clave publicable, la puerta no deja pasar nada
  expect((await request.get('/rest/v1/tareas', { headers: {} })).status()).toBe(401)
})

test('API: cada rol ve exactamente lo suyo (empleado, supervisor, jefe, otra área)', async ({ request, area }) => {
  const [a] = await leer<{ id: string }>(`areas?nombre=eq.Contabilidad%20${area}&select=id`)
  const personas = await leer<{ id: string; correo: string }>(`personas?correo=like.*.${area.toLowerCase()}@prueba.invalid&select=id,correo`)
  const id = (rol: string) => personas.find(p => p.correo === correoDe(rol, area))!.id
  const contar = async (token: string, consulta: string) => (await (await request.get(`/rest/v1/${consulta}`, { headers: con(token) })).json() as unknown[]).length
  const todas = await leer<{ responsable_id: string; revisor_id: string | null }>(`tareas?area_id=eq.${a.id}&select=responsable_id,revisor_id`)

  const tUno = await accesoDe(request, correoDe('uno', area))
  const propiasUno = todas.filter(t => t.responsable_id === id('uno')).length
  expect(await contar(tUno, `tareas?area_id=eq.${a.id}&select=id`)).toBe(propiasUno)
  // Aunque pida explícitamente las de otro, no las ve
  expect(await contar(tUno, `tareas?responsable_id=eq.${id('dos')}&select=id`)).toBe(0)
  expect(await contar(tUno, `tareas?or=(responsable_id.neq.${id('uno')},responsable_id.is.null)&select=id`)).toBe(0)

  const tSup = await accesoDe(request, correoDe('supervisor', area))
  const equipo = [id('supervisor'), id('uno'), id('baja')]
  const deEquipo = todas.filter(t => equipo.includes(t.responsable_id) || t.revisor_id === id('supervisor')).length
  expect(await contar(tSup, `tareas?area_id=eq.${a.id}&select=id`)).toBe(deEquipo)

  const tJefe = await accesoDe(request, correoDe('jefe', area))
  expect(await contar(tJefe, `tareas?area_id=eq.${a.id}&select=id`)).toBe(todas.length)

  const tExt = await accesoDe(request, correoDe('externo', area))
  expect(await contar(tExt, `tareas?area_id=eq.${a.id}&select=id`)).toBe(0)
  expect(await contar(tExt, `personas?select=id&correo=eq.${correoDe('uno', area)}`)).toBe(0)
  expect(await contar(tExt, `tareas_tipo?area_id=eq.${a.id}&select=id`)).toBe(0)
  // Embeber tablas relacionadas no abre la puerta a filas ajenas
  const emb = await (await request.get(`/rest/v1/personas?select=id,membresias!membresias_persona_id_fkey(area_id)&membresias.area_id=eq.${a.id}`, { headers: con(tExt) })).json() as { membresias: unknown[] }[]
  expect(emb.flatMap(p => p.membresias)).toEqual([])
})

test('API: un empleado no puede usar las funciones de jefe', async ({ request, area }) => {
  const t = await accesoDe(request, correoDe('uno', area))
  const [a] = await leer<{ id: string }>(`areas?nombre=eq.Contabilidad%20${area}&select=id`)
  const [p] = await leer<{ id: string }>(`personas?correo=eq.${correoDe('dos', area)}&select=id`)
  const [per] = await leer<{ id: string }>(`periodos?area_id=eq.${a.id}&estado=eq.abierto&select=id&limit=1`)
  const intentos: [string, Record<string, unknown>][] = [
    ['dar_de_alta', { p_nombre: 'X', p_correo: `x.${area.toLowerCase()}@prueba.invalid`, p_area: a.id, p_rol: 'jefe' }],
    ['dar_de_baja', { p_persona: p.id, p_area: a.id }],
    ['cerrar_periodo', { p_periodo: per.id }],
    ['generar_periodo', { p_area: a.id, p_anio: 2030, p_mes: 1 }],
    ['cambiar_membresia', { p_persona: p.id, p_area: a.id, p_rol: 'jefe', p_jefe_directo: null }],
    ['copia_de_respaldo', {}],
    ['correos_por_enviar', {}],
  ]
  for (const [fn, args] of intentos) {
    const r = await request.post(`/rest/v1/rpc/${fn}`, { headers: con(t), data: args })
    expect(r.ok(), `empleado llamando ${fn}`).toBe(false)
  }
  // Tampoco se asciende escribiendo directo en las tablas
  const r = await request.patch(`/rest/v1/membresias?persona_id=eq.${p.id}`, { headers: { ...con(t), Prefer: 'return=representation' }, data: { rol: 'jefe' } })
  expect(r.ok() ? await r.json() : []).toEqual([])
  const r2 = await request.patch(`/rest/v1/personas?correo=eq.${correoDe('uno', area)}`, { headers: { ...con(t), Prefer: 'return=representation' }, data: { es_admin: true, ve_todas_las_areas: true } })
  expect(r2.ok() ? await r2.json() : []).toEqual([])
  expect((await leer<{ es_admin: boolean }>(`personas?correo=eq.${correoDe('uno', area)}&select=es_admin`))[0].es_admin).toBe(false)
})

test('API: un acceso falsificado, vencido o con rol cambiado no entra', async ({ request, area }) => {
  const [uno] = await leer<{ auth_user_id: string }>(`personas?correo=eq.${correoDe('uno', area)}&select=auth_user_id`)
  const ahora = Math.floor(Date.now() / 1000)
  // Firmado con otro secreto (como lo haría un atacante)
  const falso = (() => { const [h, c] = firmarJwt({ sub: uno.auth_user_id, role: 'service_role', exp: ahora + 3600 }).split('.'); return `${h}.${c}.firma-inventada` })()
  expect((await request.get('/rest/v1/tareas?select=id', { headers: con(falso) })).status()).toBe(401)
  // Vencido
  const vencido = firmarJwt({ sub: uno.auth_user_id, role: 'authenticated', aud: 'authenticated', exp: ahora - 60 })
  expect((await request.get('/rest/v1/tareas?select=id', { headers: con(vencido) })).status()).toBe(401)
  // Sin firma ("alg: none")
  const sinFirma = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: uno.auth_user_id, role: 'service_role' })).toString('base64url')}.`
  expect((await request.get('/rest/v1/tareas?select=id', { headers: con(sinFirma) })).status()).toBe(401)
})

test('API: los textos raros se guardan tal cual (sin inyección SQL) y las búsquedas no rompen nada', async ({ request, area }) => {
  const t = await accesoDe(request, correoDe('uno', area))
  const [a] = await leer<{ id: string }>(`areas?nombre=eq.Contabilidad%20${area}&select=id`)
  const nombre = `Tarea'); drop table public.tareas; -- %_\\ "${area}"`
  const r = await request.post('/rest/v1/rpc/crear_tarea_suelta', { headers: con(t), data: { p_area: a.id, p_nombre: nombre } })
  expect(r.ok(), await r.text()).toBe(true)
  expect(await leer(`tareas?nombre=eq.${encodeURIComponent(nombre)}&select=id`)).toHaveLength(1)
  expect((await leer('tareas?select=id&limit=1')).length).toBe(1) // la tabla sigue ahí
  // Filtros con comodines y comillas no dan error de servidor ni devuelven ajenas
  for (const q of [`nombre=ilike.*'%25*`, `nombre=like.*%5C*`, `nombre=eq.%27%20or%201%3D1--`]) {
    const rr = await request.get(`/rest/v1/tareas?select=id,responsable_id&${q}`, { headers: con(t) })
    expect(rr.status(), q).toBeLessThan(500)
  }
})

test('API: el mismo cambio repetido con la misma clave se hace una sola vez (idempotencia)', async ({ request, area }) => {
  const t = await accesoDe(request, correoDe('uno', area))
  const [a] = await leer<{ id: string }>(`areas?nombre=eq.Contabilidad%20${area}&select=id`)
  const nombre = `Una sola vez ${area} ${Date.now()}`
  const clave = crypto.randomUUID()
  const pedir = () => request.post('/rest/v1/rpc/crear_tarea_suelta', {
    headers: { ...con(t), 'X-Client-Info': `tablero-paris; accion=${clave}` }, data: { p_area: a.id, p_nombre: nombre } })
  const r1 = await pedir()
  expect(r1.ok(), await r1.text()).toBe(true)
  const r2 = await pedir()
  expect(r2.status()).toBe(409)
  expect((await r2.json()).message).toBe('ya_aplicada')
  expect(await leer(`tareas?nombre=eq.${encodeURIComponent(nombre)}&select=id`)).toHaveLength(1)
  // Con otra clave es otro cambio
  const r3 = await request.post('/rest/v1/rpc/crear_tarea_suelta', {
    headers: { ...con(t), 'X-Client-Info': `tablero-paris; accion=${crypto.randomUUID()}` }, data: { p_area: a.id, p_nombre: nombre } })
  expect(r3.ok(), await r3.text()).toBe(true)
  expect(await leer(`tareas?nombre=eq.${encodeURIComponent(nombre)}&select=id`)).toHaveLength(2)
})

test('API: más de 30 comentarios por minuto se frenan', async ({ request, area }) => {
  const t = await accesoDe(request, correoDe('dos', area))
  const [dos] = await leer<{ id: string }>(`personas?correo=eq.${correoDe('dos', area)}&select=id`)
  const [tarea] = await leer<{ id: string }>(`tareas?responsable_id=eq.${dos.id}&select=id&limit=1`)
  let rechazado = -1
  for (let i = 1; i <= 32; i++) {
    const r = await request.post('/rest/v1/comentarios', { headers: con(t), data: { tarea_id: tarea.id, autor_id: dos.id, texto: `comentario ${i}` } })
    if (!r.ok()) { rechazado = i; break }
  }
  expect(rechazado).toBe(31)
})

test('la página carga con la política de contenido estricta y sin errores de seguridad en la consola', async ({ page, area }) => {
  const avisos: string[] = []
  page.on('console', m => { if (/Content Security Policy|Refused to|TrustedHTML|Trusted Type/i.test(m.text())) avisos.push(m.text()) })
  page.on('pageerror', e => avisos.push(String(e)))
  const r = await page.goto('/')
  const h = r!.headers()
  expect(h['content-security-policy']).toContain("script-src 'self'")
  expect(h['content-security-policy']).toContain("require-trusted-types-for 'script'")
  expect(h['x-robots-tag']).toBe('noindex, nofollow, noarchive')
  expect(h['x-frame-options']).toBe('DENY')
  expect(h['x-content-type-options']).toBe('nosniff')
  await entrar(page, correoDe('jefe', area))
  for (const p of ['tablero', 'cierre', 'equipo', 'admin', 'catalogo']) { await page.evaluate(x => { location.hash = `#/${x}` }, p); await page.waitForTimeout(600) }
  expect(avisos).toEqual([])
  // Donde el navegador tiene Trusted Types, escribir HTML a mano en la página se rechaza (un script inyectado no puede).
  const rechazado = await page.evaluate(() => {
    if (!('trustedTypes' in window)) return 'sin trusted types'
    try { document.createElement('div').innerHTML = '<img src=x onerror=alert(1)>'; return 'aceptado' } catch { return 'rechazado' }
  })
  expect(['rechazado', 'sin trusted types']).toContain(rechazado)
  avisos.length = 0
})

test('un empleado que entra a una pantalla de jefe por la dirección no ve datos de jefe', async ({ page, area }) => {
  await entrar(page, correoDe('uno', area))
  for (const p of ['admin', 'bajas', 'carga', 'resumen']) {
    await page.evaluate(x => { location.hash = `#/${x}` }, p)
    await page.waitForTimeout(800)
    await expect(page.getByRole('button', { name: 'Dar de alta' })).toHaveCount(0)
    await expect(page.getByText(correoDe('dos', area))).toHaveCount(0)
  }
})
