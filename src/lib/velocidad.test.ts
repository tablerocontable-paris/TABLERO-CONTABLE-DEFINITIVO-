// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { pantallaActual } from './velocidad'
import { METAS } from '../pantallas/VelocidadReal'

describe('velocidad real', () => {
  it('anota la pantalla sin el id de la tarea', () => {
    location.hash = '#/tablero/t/123'
    expect(pantallaActual()).toBe('tablero')
    location.hash = ''
    expect(pantallaActual()).toBe('hoy')
  })
  it('las metas son las de Google para una página rápida', () => {
    expect(METAS.LCP!.meta).toBe(2500); expect(METAS.INP!.meta).toBe(200); expect(METAS.CLS!.meta).toBe(0.1)
  })
})
