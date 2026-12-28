import { useState, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { acciones } from '../lib/datos'
import { textoError } from '../lib/supabase'
import { Ventana } from '../ui/Ventana'

/** Tarea suelta del mes (no se repite). La crea la base en el mes abierto. */
export function NuevaTarea({ cerrar, alCrear }: { cerrar: () => void; alCrear: (id: string) => void }) {
  const { areaId, empresas } = useSesion()
  const [nombre, setNombre] = useState('')
  const [empresa, setEmpresa] = useState('')
  const [vence, setVence] = useState('')
  const [detalle, setDetalle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (nombre.trim().length < 3) { setError('Escribí qué hay que hacer.'); return }
    setGuardando(true); setError(null)
    const { data, error } = await acciones.crearSuelta({ area: areaId, nombre: nombre.trim(), empresa: empresa || null, vence: vence || null, detalle: detalle.trim() || null })
    setGuardando(false)
    if (error) { setError(textoError(error)); return }
    alCrear(data as string)
  }

  return (
    <Ventana titulo="Nueva tarea" cerrar={cerrar}>
      <form onSubmit={guardar} style={{ display: 'grid', gap: 14 }}>
        <label className="campo"><span className="campo-etiqueta">Qué hay que hacer</span>
          <input autoFocus value={nombre} onChange={e => setNombre(e.target.value)} maxLength={140} /></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label className="campo"><span className="campo-etiqueta">Empresa</span>
            <select value={empresa} onChange={e => setEmpresa(e.target.value)}>
              <option value="">Sin empresa</option>
              {empresas.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select></label>
          <label className="campo"><span className="campo-etiqueta">Vence</span>
            <input type="date" value={vence} onChange={e => setVence(e.target.value)} /></label>
        </div>
        <label className="campo"><span className="campo-etiqueta">Detalle (opcional)</span>
          <textarea value={detalle} onChange={e => setDetalle(e.target.value)} rows={3} /></label>
        <p className="texto-3">Queda en el mes abierto, a tu nombre. Si se repite todos los meses, después la pasamos al catálogo.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila-botones" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button>
          <button className="btn btn-primario" disabled={guardando}>{guardando ? 'Creando…' : 'Crear tarea'}</button>
        </div>
      </form>
    </Ventana>
  )
}
