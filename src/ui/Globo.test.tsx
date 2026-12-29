// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useGlobo } from './Globo'

afterEach(cleanup)

function Prueba({ vacio = false }: { vacio?: boolean }) {
  const { disparador, globo } = useGlobo()
  return (
    <div>
      <span tabIndex={0} data-testid="celda" {...disparador('c1', () => (vacio ? null : <p>Asiento IVA · Paris Autos</p>))}>3</span>
      {globo}
    </div>
  )
}

describe('Globo del mapa y del calendario', () => {
  it('aparece al llegar con el teclado, sin clic, y se va con Escape', () => {
    render(<Prueba />)
    const celda = screen.getByTestId('celda')
    fireEvent.focus(celda)
    expect(screen.getByRole('tooltip').textContent).toContain('Asiento IVA')
    expect(celda.getAttribute('aria-describedby')).toBe(screen.getByRole('tooltip').id)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
  it('se va al salir del cuadro', () => {
    render(<Prueba />)
    const celda = screen.getByTestId('celda')
    fireEvent.focus(celda)
    fireEvent.blur(celda)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
  it('sin contenido no muestra nada', () => {
    render(<Prueba vacio />)
    fireEvent.focus(screen.getByTestId('celda'))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})
