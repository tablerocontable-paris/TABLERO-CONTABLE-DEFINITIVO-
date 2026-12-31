// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cambiaDatos, esConflicto, fetchTablero, supabase, textoError, MOTIVO_SALIDA } from './supabase'
import { guardarCache, leerCache } from './cache'

const URL_DATOS = 'https://x.supabase.co/rest/v1/tareas_con_mes?select=id'
const resp = (status: number) => new Response('{}', { status })
afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear() })

describe('cómo habla el front con la base', () => {
  it('una lectura que se corta por la red se reintenta una vez', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(resp(200))
    vi.stubGlobal('fetch', f)
    const r = await fetchTablero(URL_DATOS, { method: 'GET' })
    expect(r.status).toBe(200); expect(f).toHaveBeenCalledTimes(2)
  })
  it('un cambio lleva su clave única; si se corta la red se repite una vez con la misma clave', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(resp(200))
    vi.stubGlobal('fetch', f)
    const r = await fetchTablero('https://x.supabase.co/rest/v1/rpc/terminar_tarea', { method: 'POST', body: '{}', headers: { 'X-Client-Info': 'tablero-paris' } })
    expect(r.status).toBe(200); expect(f).toHaveBeenCalledTimes(2)
    const info = (i: number) => new Headers(f.mock.calls[i]![1].headers).get('X-Client-Info')!
    expect(info(0)).toMatch(/^tablero-paris; accion=[0-9a-f-]{36}$/)
    expect(info(1)).toBe(info(0))
  })
  it('si la base contesta "ya aplicada" (el primero había llegado), se toma como hecho', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 'PT409', message: 'ya_aplicada' }), { status: 409 }))
    vi.stubGlobal('fetch', f)
    const r = await fetchTablero('https://x.supabase.co/rest/v1/rpc/terminar_tarea', { method: 'POST', body: '{}' })
    expect(r.status).toBe(200); expect(await r.json()).toBeNull()
  })
  it('cada cambio tiene su propia clave; las lecturas y las funciones que solo leen no llevan', async () => {
    const f = vi.fn().mockResolvedValue(resp(200))
    vi.stubGlobal('fetch', f)
    await fetchTablero('https://x.supabase.co/rest/v1/comentarios', { method: 'POST', body: '{}' })
    await fetchTablero('https://x.supabase.co/rest/v1/comentarios', { method: 'POST', body: '{}' })
    await fetchTablero(URL_DATOS, { method: 'GET' })
    await fetchTablero('https://x.supabase.co/rest/v1/rpc/calendario', { method: 'POST', body: '{}' })
    const info = (i: number) => new Headers(f.mock.calls[i]![1]?.headers).get('X-Client-Info')
    expect(info(0)).not.toBe(info(1))
    expect(info(2) ?? '').not.toMatch(/accion=/)
    expect(info(3) ?? '').not.toMatch(/accion=/)
  })
  it('una función que solo lee y se corta por la red no se repite', async () => {
    const f = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', f)
    await expect(fetchTablero('https://x.supabase.co/rest/v1/rpc/calendario', { method: 'POST', body: '{}' })).rejects.toThrow()
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('acceso vencido: renueva y repite una vez con el token nuevo', async () => {
    const f = vi.fn().mockResolvedValueOnce(resp(401)).mockResolvedValueOnce(resp(200))
    vi.stubGlobal('fetch', f)
    vi.spyOn(supabase.auth, 'refreshSession').mockResolvedValue({ data: { session: { access_token: 'nuevo' } }, error: null } as never)
    const r = await fetchTablero('https://x.supabase.co/rest/v1/rpc/iniciar_tarea', { method: 'POST', body: '{}', headers: { Authorization: 'Bearer viejo' } })
    expect(r.status).toBe(200)
    expect(new Headers(f.mock.calls[1]![1].headers).get('Authorization')).toBe('Bearer nuevo')
  })
  it('si no se puede renovar, cierra la sesión y deja el motivo para el ingreso', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(resp(401)))
    vi.spyOn(supabase.auth, 'refreshSession').mockResolvedValue({ data: { session: null }, error: new Error('x') } as never)
    const salir = vi.spyOn(supabase.auth, 'signOut').mockResolvedValue({ error: null })
    const r = await fetchTablero(URL_DATOS)
    expect(r.status).toBe(401); expect(salir).toHaveBeenCalled(); expect(sessionStorage.getItem(MOTIVO_SALIDA)).toBe('vencida')
  })
  it('después de cambiar algo en la base se olvida lo guardado en memoria (otra pantalla no muestra lo viejo)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(resp(200)))
    guardarCache('tareas|x', 1)
    await fetchTablero('https://x.supabase.co/rest/v1/rpc/estado_sistema', { method: 'POST', body: '{}' })
    expect(leerCache('tareas|x')).toBeTruthy() // una función que solo lee no lo borra
    await fetchTablero(URL_DATOS, { method: 'GET' })
    expect(leerCache('tareas|x')).toBeTruthy()
    await fetchTablero('https://x.supabase.co/rest/v1/rpc/terminar_tarea', { method: 'POST', body: '{}' })
    expect(leerCache('tareas|x')).toBeUndefined()
    guardarCache('tareas|x', 1)
    await fetchTablero('https://x.supabase.co/rest/v1/comentarios', { method: 'POST', body: '{}' })
    expect(leerCache('tareas|x')).toBeUndefined()
    expect(cambiaDatos('https://x.supabase.co/rest/v1/rpc/calendario', 'POST')).toBe(false)
    expect(cambiaDatos('https://x.supabase.co/rest/v1/rpc/guardar_conciliacion', 'POST')).toBe(true)
  })
  it('los choques entre dos personas a la vez se explican sin texto técnico', () => {
    expect(textoError({ message: 'duplicate key value violates unique constraint "membresias_una_vigente"' })).toMatch(/otra persona lo haya cargado recién/)
    expect(textoError({ message: 'conflicting key value violates exclusion constraint "ausencias_sin_superponer"' })).toMatch(/Se superpone/)
    expect(textoError({ message: 'deadlock detected' })).toMatch(/Probá de nuevo/)
    // Los avisos claros de la base (aunque usen el mismo código) quedan como están.
    expect(textoError({ code: '23P01', message: 'Esa persona ya está en el área desde el 01/12/2026 (empleado): no puede tener dos roles a la vez.' })).toMatch(/^Esa persona/)
    expect(esConflicto({ message: 'Otra persona guardó…', hint: 'conflicto' })).toBe(true)
    expect(esConflicto({ message: 'otra cosa' })).toBe(false)
  })
  it('los mensajes técnicos se traducen', () => {
    expect(textoError({ message: 'TypeError: Failed to fetch' })).toMatch(/conexión/)
    expect(textoError({ message: 'JWT expired' })).toMatch(/venció/)
    expect(textoError({ message: 'Esta tarea ya tiene revisor asignado' })).toBe('Esta tarea ya tiene revisor asignado')
  })
  it('las consultas llevan la clave publicable y, sin sesión, la misma clave como acceso (igual que supabase-js)', async () => {
    const f = vi.fn().mockResolvedValue(new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', f)
    await supabase.from('empresas').select('id').eq('activa', true)
    const [url, init] = f.mock.calls[0]!
    expect(String(url)).toMatch(/\/rest\/v1\/empresas\?select=id&activa=eq.true$/)
    const h = new Headers(init.headers)
    expect(h.get('apikey')).toMatch(/^sb_publishable_/)
    expect(h.get('Authorization')).toBe(`Bearer ${h.get('apikey')}`)
  })
  it('las funciones de la base van por POST a /rest/v1/rpc', async () => {
    const f = vi.fn().mockResolvedValue(new Response('null', { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', f)
    await supabase.rpc('iniciar_tarea', { p_tarea: 'x' })
    const [url, init] = f.mock.calls[0]!
    expect(String(url)).toMatch(/\/rest\/v1\/rpc\/iniciar_tarea$/)
    expect(init.method).toBe('POST')
  })
  it('la sesión guardada sigue en el mismo lugar que con el paquete completo (nadie tiene que volver a ingresar)', () => {
    expect((supabase.auth as unknown as { storageKey: string }).storageKey).toMatch(/^sb-[a-z0-9]+-auth-token$/)
  })
})
