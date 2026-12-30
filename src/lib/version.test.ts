import { afterEach, describe, expect, it, vi } from 'vitest'
import { compararConBase, revisarVersionBase, reiniciarVersion } from './version'

describe('versión de la página frente a la base', () => {
  afterEach(() => reiniciarVersion())

  it('compara por número de migración', () => {
    expect(compararConBase('20261230161157', '20261230161157')).toBe('al_dia')
    expect(compararConBase('20261231090000', '20261230161157')).toBe('base_adelantada')
    expect(compararConBase('20261230142722', '20261230161157')).toBe('base_atrasada')
  })

  it('sin datos válidos no saca conclusiones', () => {
    expect(compararConBase(null, '20261230161157')).toBe('desconocida')
    expect(compararConBase('20261230161157', '')).toBe('desconocida')
    expect(compararConBase('abc', '20261230161157')).toBe('desconocida')
  })

  it('base atrasada: lo anota como función que falta (la revisión de salud avisa a los administradores)', async () => {
    const anotar = vi.fn()
    const rpc = vi.fn(async () => ({ data: '20261230142722', error: null }))
    expect(await revisarVersionBase(rpc, { pagina: '20261230161157', anotar })).toBe('base_atrasada')
    expect(rpc).toHaveBeenCalledWith('version_base')
    expect(anotar).toHaveBeenCalledWith('funcion_inexistente', expect.stringContaining('faltan migraciones en la base'), null)
  })

  it('base al día o adelantada: no anota nada', async () => {
    const anotar = vi.fn()
    expect(await revisarVersionBase(async () => ({ data: '20261230161157', error: null }), { pagina: '20261230161157', anotar })).toBe('al_dia')
    reiniciarVersion()
    expect(await revisarVersionBase(async () => ({ data: '20270105120000', error: null }), { pagina: '20261230161157', anotar })).toBe('base_adelantada')
    expect(anotar).not.toHaveBeenCalled()
  })

  it('en las pruebas de pantalla no hay migración de armado: no anota nada', async () => {
    const anotar = vi.fn()
    expect(await revisarVersionBase(async () => ({ data: '20200101000000', error: null }), { anotar })).toBe('desconocida')
    expect(anotar).not.toHaveBeenCalled()
  })

  it('pregunta una sola vez por página abierta y nunca tira error', async () => {
    const rpc = vi.fn(async () => { throw new Error('sin red') })
    expect(await revisarVersionBase(rpc)).toBe('desconocida')
    expect(await revisarVersionBase(rpc)).toBe('desconocida')
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('una base sin la función (anterior a esta versión) no se toma como falla', async () => {
    const anotar = vi.fn()
    const rpc = vi.fn(async () => ({ data: null, error: { code: 'PGRST202' } }))
    expect(await revisarVersionBase(rpc, { pagina: '20261230161157', anotar })).toBe('desconocida')
    expect(anotar).not.toHaveBeenCalled()
  })
})
