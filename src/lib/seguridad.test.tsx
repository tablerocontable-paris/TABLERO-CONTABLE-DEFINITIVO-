// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from './supabase'
import { CLAVE_ACTIVIDAD, Inactividad, MINUTOS_INACTIVIDAD } from './sesion'
import { CrearClave, Ingreso } from '../pantallas/Ingreso'

const raiz = resolve(__dirname, '../..')

beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
  sessionStorage.setItem('tablero.introVista', '1')
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear() })

describe('ingreso', () => {
  it('un correo que no está dado de alta recibe la misma respuesta que uno que sí (no se puede averiguar quién tiene usuario)', async () => {
    vi.spyOn(supabase.auth, 'signInWithOtp').mockResolvedValue({ data: {}, error: { message: 'Database error saving new user' } } as never)
    render(<Ingreso />)
    fireEvent.click(screen.getByText('Es mi primera vez'))
    fireEvent.change(screen.getByPlaceholderText('nombre@parisautos.com.ar'), { target: { value: 'intruso@parisautos.com.ar' } })
    await act(async () => { fireEvent.click(screen.getByText('Recibir enlace')) })
    expect(screen.getByText('Revisá tu correo')).toBeTruthy()
    expect(screen.queryByText(/no está dado de alta en el tablero/)).toBeNull()
  })
  it('otros errores (por ejemplo, muchos pedidos seguidos) se siguen mostrando', async () => {
    vi.spyOn(supabase.auth, 'signInWithOtp').mockResolvedValue({ data: {}, error: { message: 'email rate limit exceeded' } } as never)
    render(<Ingreso />)
    fireEvent.click(screen.getByText('Es mi primera vez'))
    fireEvent.change(screen.getByPlaceholderText('nombre@parisautos.com.ar'), { target: { value: 'ana@parisautos.com.ar' } })
    await act(async () => { fireEvent.click(screen.getByText('Recibir enlace')) })
    expect(screen.getByRole('alert').textContent).toMatch(/varios enlaces seguidos/)
  })
  it('al crear o cambiar la contraseña se cierran las sesiones de las otras computadoras', async () => {
    vi.spyOn(supabase.auth, 'updateUser').mockResolvedValue({ data: {}, error: null } as never)
    const salir = vi.spyOn(supabase.auth, 'signOut').mockResolvedValue({ error: null })
    const listo = vi.fn()
    render(<CrearClave nombre="Ana Pérez" listo={listo} salir={() => {}} />)
    const [a, b] = screen.getAllByLabelText(/Contraseña nueva|Repetila/)
    fireEvent.change(a!, { target: { value: 'clavesegura123' } })
    fireEvent.change(b!, { target: { value: 'clavesegura123' } })
    await act(async () => { fireEvent.click(screen.getByText('Guardar y entrar')) })
    expect(salir).toHaveBeenCalledWith({ scope: 'others' })
    expect(listo).toHaveBeenCalled()
  })
})

describe('cierre por inactividad', () => {
  it('una pestaña olvidada no cierra la sesión mientras se usa el tablero en otra pestaña', () => {
    vi.useFakeTimers()
    const salir = vi.fn().mockResolvedValue(undefined)
    render(<Inactividad salir={salir} />)
    for (let m = 0; m < MINUTOS_INACTIVIDAD + 10; m++) {
      localStorage.setItem(CLAVE_ACTIVIDAD, String(Date.now())) // la otra pestaña se está usando
      act(() => { vi.advanceTimersByTime(60_000) })
    }
    expect(salir).not.toHaveBeenCalled()
  })
  it('sin uso en ninguna pestaña, cierra a los 30 minutos', () => {
    vi.useFakeTimers()
    const salir = vi.fn().mockResolvedValue(undefined)
    render(<Inactividad salir={salir} />)
    act(() => { vi.advanceTimersByTime(MINUTOS_INACTIVIDAD * 60_000 + 2000) })
    expect(salir).toHaveBeenCalledTimes(1)
  })
})

describe('encabezados de seguridad de la página', () => {
  const encabezados = readFileSync(resolve(raiz, 'public/_headers'), 'utf8')
  const politica = encabezados.match(/Content-Security-Policy: (.*)/)?.[1] ?? ''
  it('la política de contenido solo deja correr scripts propios y conectar con Supabase', () => {
    expect(politica).toMatch(/script-src 'self';/)
    expect(politica).not.toMatch(/script-src[^;]*unsafe/)
    expect(politica).toMatch(/connect-src 'self' https:\/\/\*\.supabase\.co/)
    expect(politica).toMatch(/frame-ancestors 'none'/)
    expect(politica).toMatch(/object-src 'none'/)
    expect(encabezados).toMatch(/Strict-Transport-Security: max-age=\d+/)
  })
  it('Trusted Types: no se escribe HTML en la página salvo por la política del logo', () => {
    expect(politica).toMatch(/require-trusted-types-for 'script'/)
    expect(politica).toMatch(/trusted-types tablero-logo;/)
  })
  it('los buscadores no la muestran ni la guardan (X-Robots-Tag, además del meta noindex)', () => {
    expect(encabezados).toMatch(/X-Robots-Tag: noindex, nofollow, noarchive/)
  })
  it('la página no tiene scripts escritos adentro (la política los bloquearía)', () => {
    const html = readFileSync(resolve(raiz, 'index.html'), 'utf8')
    const scripts = html.match(/<script\b[^>]*>/g) ?? []
    expect(scripts.length).toBeGreaterThan(0)
    for (const s of scripts) expect(s).toMatch(/\ssrc=/)
  })
})

describe('logo con Trusted Types', () => {
  it('solo acepta los dos dibujos del logo; cualquier otro texto se rechaza', async () => {
    const { htmlDelLogo } = await import('../ui/Logo')
    expect(() => htmlDelLogo('<img src=x onerror=alert(1)>')).toThrow('Solo se puede dibujar el logo')
  })
})
