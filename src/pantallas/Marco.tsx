import { useState, type CSSProperties, type ReactNode } from 'react'
import { useSesion } from '../lib/sesion'
import { ir } from '../lib/ruta'
import { Logo } from '../ui/Logo'
import { Icono, type NombreIcono } from '../ui/Icono'
import { Avatar } from '../ui/piezas'
import { NuevaTarea } from './NuevaTarea'
import { ENTORNO } from '../config'

export interface ItemNav { id: string; texto: string; icono: NombreIcono; contador?: number; solo?: ('jefe' | 'supervisor' | 'empleado')[] }

const ROL_TEXTO = { jefe: 'Jefe', supervisor: 'Supervisor', empleado: 'Empleado' } as const

export function Marco({ items, activo, seccion, titulo, acciones, estilo, conAmbiente, children, alCrear }: {
  items: ItemNav[]; activo: string; seccion: string; titulo: string; acciones?: ReactNode
  estilo?: CSSProperties; conAmbiente?: boolean; children: ReactNode; alCrear?: () => void
}) {
  const { persona, rol, areaNombre, salir } = useSesion()
  const [creando, setCreando] = useState(false)
  return (
    <div className="marco">
      <aside className="lateral" aria-label="Menú">
        <div className="lateral-logo"><Logo alto={26} /></div>
        <div className="selector-area" title="Área">{areaNombre}<Icono n="abajo" t={16} /></div>
        <nav className="nav">
          {items.filter(i => !i.solo || i.solo.includes(rol)).map(i => (
            <button key={i.id} className={`nav-item ${i.id === activo ? 'activo' : ''}`} onClick={() => ir(i.id)} aria-current={i.id === activo ? 'page' : undefined}>
              {i.id === activo && <span className="nav-fondo" />}
              <Icono n={i.icono} /><span>{i.texto}</span>
              {i.contador !== undefined && i.contador > 0 && <span className="nav-contador">{i.contador}</span>}
            </button>
          ))}
        </nav>
        <div className="lateral-pie">
          <Avatar nombre={persona.nombre} />
          <div className="quien"><strong>{persona.nombre}</strong><span>{ROL_TEXTO[rol]}{persona.es_admin ? ' · Administrador' : ''}</span></div>
          <button className="btn btn-silencioso btn-icono" onClick={salir} title="Salir" aria-label="Salir"><Icono n="salir" /></button>
        </div>
      </aside>
      <div className="principal" style={estilo}>
        <header className={`encabezado ${conAmbiente ? 'con-ambiente' : ''}`}>
          <div className="titulos"><span className="sobretitulo">{seccion}</span><h1>{titulo}</h1></div>
          <div className="acciones">
            {acciones}
            <button className="btn btn-primario" onClick={() => setCreando(true)}><Icono n="mas" t={16} />Nueva tarea</button>
          </div>
        </header>
        <main className="contenido">{children}</main>
      </div>
      {creando && <NuevaTarea cerrar={() => setCreando(false)} alCrear={(id) => { setCreando(false); alCrear?.(); ir(activo, id) }} />}
      {ENTORNO === 'prueba' && <span className="marca-entorno">Prueba</span>}
    </div>
  )
}
