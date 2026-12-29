// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchTablero, supabase, textoError, MOTIVO_SALIDA } from './supabase'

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
  it('una función (POST) que se corta no se repite: pudo haber llegado', async () => {
    const f = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', f)
    await expect(fetchTablero('https://x.supabase.co/rest/v1/rpc/terminar_tarea', { method: 'POST', body: '{}' })).rejects.toThrow()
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
  it('los mensajes técnicos se traducen', () => {
    expect(textoError({ message: 'TypeError: Failed to fetch' })).toMatch(/conexión/)
    expect(textoError({ message: 'JWT expired' })).toMatch(/venció/)
    expect(textoError({ message: 'Esta tarea ya tiene revisor asignado' })).toBe('Esta tarea ya tiene revisor asignado')
  })
})
