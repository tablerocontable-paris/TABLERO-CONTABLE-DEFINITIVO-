// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useEnvio } from './envio'
import { porLotes, todasLasFilas, PAGINA, LOTE_IDS } from './datos'

vi.mock('./supabase', () => ({ supabase: {}, textoError: String }))
vi.mock('./sesion', () => ({ useSesion: () => ({}) }))

describe('doble envío', () => {
  it('el segundo clic mientras guarda no manda otra vez', async () => {
    const { result } = renderHook(() => useEnvio())
    let fin!: () => void
    const f = vi.fn(() => new Promise<void>(r => { fin = r }))
    let p1!: Promise<unknown>
    act(() => { p1 = result.current[1](f); void result.current[1](f) })
    expect(f).toHaveBeenCalledTimes(1)
    await act(async () => { fin(); await p1 })
    expect(result.current[0]).toBe(false)
  })
})

describe('más de 1000 filas', () => {
  it('trae todas las páginas', async () => {
    const total = PAGINA * 2 + 5
    const r = await todasLasFilas<number>(async (d, h) => ({ data: Array.from({ length: Math.max(0, Math.min(h, total - 1) - d + 1) }, (_, i) => d + i), error: null }))
    expect(r.data.length).toBe(total)
  })
  it('parte las listas largas de ids en lotes', async () => {
    const ids = Array.from({ length: LOTE_IDS * 3 + 1 }, (_, i) => `id${i}`)
    const lotes: number[] = []
    const r = await porLotes<string>(ids, async l => { lotes.push(l.length); return { data: l, error: null } })
    expect(lotes).toEqual([LOTE_IDS, LOTE_IDS, LOTE_IDS, 1]); expect(r.data.length).toBe(ids.length)
  })
})
