import { Component, type ErrorInfo, type ReactNode } from 'react'
import { anotarFalla } from '../lib/registro'

/** Si una pantalla falla al dibujarse, muestra un aviso con salida en vez de dejar la página en blanco. */
export class Resguardo extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Falla en la pantalla', error, info.componentStack)
    anotarFalla('pantalla_rota', error, `${error.stack ?? ''}\n${info.componentStack ?? ''}`)
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="pantalla-aviso" role="alert">
        <div className="aviso-caja entra-marcado">
          <h1>Algo falló en esta pantalla</h1>
          <p>No se perdió nada de lo guardado. Volvé a Hoy o recargá la página.</p>
          <div className="fila-botones">
            <button className="btn btn-primario" onClick={() => { location.hash = '#/hoy'; this.setState({ error: null }) }}>Ir a Hoy</button>
            <button className="btn btn-secundario" onClick={() => location.reload()}>Recargar</button>
          </div>
        </div>
      </div>
    )
  }
}
