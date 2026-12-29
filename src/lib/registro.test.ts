// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { anotarFalla, esRuido, instalarRegistro, limpiar, navegador, reenviarPendientes, reiniciarRegistro, type Falla } from './registro'
import { fetchTablero } from './supabase'

const esperar = () => new Promise(r => setTimeout(r, 0))
afterEach(() => { reiniciarRegistro(); vi.unstubAllGlobals() })

function conEnvio(ok = true) {
  const enviadas: Falla[] = []
  instalarRegistro(async f => { enviadas.push(f); return ok })
  return enviadas
}

describe('registro de fallas de la pantalla', () => {
  it('no guarda correos, tokens ni claves', () => {
    const t = limpiar('de ana@parisautos.com.ar con eyJhbGciOi.eyJzdWIiOi.firma y sb_secret_ABC123 y ?code=xyz', 500)
    expect(t).not.toMatch(/@|eyJ|sb_secret|xyz/)
    expect(t).toContain('[correo]'); expect(t).toContain('[token]'); expect(t).toContain('[clave]')
  })
  it('la misma falla se manda una sola vez', async () => {
    const enviadas = conEnvio()
    anotarFalla('error', new Error('se rompió'))
    anotarFalla('error', new Error('se rompió'))
    anotarFalla('error', new Error('otra cosa'))
    await esperar()
    expect(enviadas.map(f => f.p_mensaje)).toEqual(['Error: se rompió', 'Error: otra cosa'])
    expect(enviadas[0]!.p_pantalla).toMatch(/^#\//)
  })
  it('ignora el ruido del navegador y de las extensiones', () => {
    expect(esRuido('ResizeObserver loop completed with undelivered notifications.', '')).toBe(true)
    expect(esRuido('TypeError: Failed to fetch', '')).toBe(true)
    expect(esRuido('x', 'at chrome-extension://abc/script.js')).toBe(true)
    expect(esRuido('TypeError: x is undefined', 'at /assets/index.js')).toBe(false)
  })
  it('sin sesión la guarda y la manda después de ingresar', async () => {
    const enviadas: Falla[] = []
    let conSesion = false
    instalarRegistro(async f => { if (!conSesion) return false; enviadas.push(f); return true })
    anotarFalla('promesa', 'falló antes de ingresar')
    await esperar()
    expect(enviadas).toHaveLength(0)
    conSesion = true
    reenviarPendientes()
    await esperar()
    expect(enviadas.map(f => f.p_mensaje)).toEqual(['falló antes de ingresar'])
  })
  it('nunca rompe la pantalla aunque el envío falle', async () => {
    instalarRegistro(() => Promise.reject(new Error('sin red')))
    expect(() => anotarFalla('error', new Error('a'))).not.toThrow()
    await esperar()
  })
  it('resume el navegador en pocas palabras', () => {
    expect(navegador('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0'))
      .toMatch(/^Edge 143 · Windows/)
  })
})

describe('respuestas de la base que quedan registradas', () => {
  it('un 5xx queda con la ruta, sin los datos de la consulta', async () => {
    const enviadas = conEnvio()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 503 })))
    await fetchTablero('https://x.supabase.co/rest/v1/rpc/terminar_tarea?algo=secreto', { method: 'POST', body: '{}' })
    await esperar()
    expect(enviadas).toHaveLength(1)
    expect(enviadas[0]!.p_tipo).toBe('servidor')
    expect(enviadas[0]!.p_mensaje).toBe('POST rpc/terminar_tarea respondió 503')
  })
  it('una función que la base no tiene (404) avisa que página y base no coinciden', async () => {
    const enviadas = conEnvio()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })))
    await fetchTablero('https://x.supabase.co/rest/v1/rpc/funcion_nueva', { method: 'POST', body: '{}' })
    await esperar()
    expect(enviadas[0]!.p_tipo).toBe('funcion_inexistente')
    expect(enviadas[0]!.p_mensaje).toBe('rpc/funcion_nueva')
  })
  it('si falla el propio registro no se registra (sin bucles)', async () => {
    const enviadas = conEnvio()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 500 })))
    await fetchTablero('https://x.supabase.co/rest/v1/rpc/registrar_error', { method: 'POST', body: '{}' })
    await esperar()
    expect(enviadas).toHaveLength(0)
  })
})
