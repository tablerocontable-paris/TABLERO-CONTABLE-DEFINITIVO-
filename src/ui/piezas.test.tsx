// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Ventana } from './Ventana'

vi.mock('../lib/supabase', () => ({ supabase: {}, textoError: String }))
vi.mock('../lib/sesion', () => ({ useSesion: () => ({}) }))
const { CampoFecha } = await import('../pantallas/Cierre')

afterEach(cleanup)

describe('Fecha de cierre', () => {
  it('no guarda mientras se tipea el año; guarda una sola vez la fecha entera', () => {
    const guardar = vi.fn()
    render(<CampoFecha etiqueta="Cierre estimado" valor="" deshabilitado={false} guardar={guardar} />)
    const campo = screen.getByLabelText('Cierre estimado')
    for (const v of ['0002-12-20', '0020-12-20', '0202-12-20', '2026-12-20']) fireEvent.change(campo, { target: { value: v } })
    expect(guardar).toHaveBeenCalledTimes(1)
    expect(guardar).toHaveBeenCalledWith('2026-12-20')
  })
  it('borrar la fecha la guarda vacía', () => {
    const guardar = vi.fn()
    render(<CampoFecha etiqueta="Cerró el" valor="2026-12-20" deshabilitado={false} guardar={guardar} />)
    fireEvent.change(screen.getByLabelText('Cerró el'), { target: { value: '' } })
    expect(guardar).toHaveBeenCalledWith(null)
  })
})

describe('Ventana', () => {
  it('el foco entra, Tab no se escapa y al cerrar vuelve al botón que la abrió', async () => {
    const afuera = document.createElement('button'); afuera.textContent = 'Abrir'; document.body.appendChild(afuera); afuera.focus()
    const { unmount } = render(<Ventana titulo="Prueba" cerrar={() => {}}><button>Uno</button><button>Dos</button></Ventana>)
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Uno'))
    screen.getByText('Dos').focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement?.textContent).toBe('Uno')
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement?.textContent).toBe('Dos')
    unmount()
    expect(document.activeElement).toBe(afuera)
    afuera.remove()
  })
})
