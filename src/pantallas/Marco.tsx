import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useSesion } from '../lib/sesion'
import { ir } from '../lib/ruta'
import { Logo } from '../ui/Logo'
import { Icono, type NombreIcono } from '../ui/Icono'
import { Avatar } from '../ui/piezas'
import { Buscador } from '../ui/Buscador'
import { Tutorial } from '../ui/Tutorial'
import { NuevaTarea } from './NuevaTarea'
import { ENTORNO } from '../config'

export interface ItemNav { id: string; texto: string; icono: NombreIcono; contador?: number; solo?: ('jefe' | 'supervisor' | 'empleado')[]; grupo?: string }

const ROL_TEXTO = { jefe: 'Jefe', supervisor: 'Supervisor', empleado: 'Empleado' } as const

export function Marco({ items, activo, seccion, titulo, acciones, estilo, conAmbiente, children, alCrear }: {
  items: ItemNav[]; activo: string; seccion: string; titulo: string; acciones?: ReactNode
  estilo?: CSSProperties; conAmbiente?: boolean; children: ReactNode; alCrear?: () => void
}) {
  const { persona, rol, areaNombre, salir } = useSesion()
  const [creando, setCreando] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [mas, setMas] = useState(false)
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscando(true) } }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  const visibles = items.filter(i => !i.solo || i.solo.includes(rol))
  const grupos = [...new Set(visibles.map(i => i.grupo ?? ''))]
  const pestañas = ['hoy', rol === 'jefe' ? 'resumen' : 'tablero', 'anotador', 'bandeja'].map(id => visibles.find(i => i.id === id)).filter(Boolean) as ItemNav[]

  return (
    <div className="marco">
      <aside className="lateral" aria-label="Menú">
        <div className="lateral-logo"><Logo alto={30} /></div>
        <div className="selector-area" title="Área">{areaNombre}<Icono n="abajo" t={16} /></div>
        <nav className="nav">
          {grupos.map(g => (
            <div key={g} className="nav">
              {g && <span className="nav-grupo sobretitulo">{g}</span>}
              {visibles.filter(i => (i.grupo ?? '') === g).map(i => (
                <button key={i.id} className={`nav-item ${i.id === activo ? 'activo' : ''}`} onClick={() => ir(i.id)} aria-current={i.id === activo ? 'page' : undefined}>
                  {i.id === activo && <span className="nav-fondo" />}
                  <Icono n={i.icono} /><span>{i.texto}</span>
                  {i.contador !== undefined && i.contador > 0 && <span className="nav-contador">{i.contador}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="lateral-pie">
          <Avatar nombre={persona.nombre} />
          <div className="quien"><strong>{persona.nombre}</strong><span>{ROL_TEXTO[rol]}{persona.es_admin ? ' · Administrador' : ''}</span></div>
          <button className="btn btn-silencioso btn-icono" onClick={() => dispatchEvent(new Event('tablero:tutorial'))} title="Ver el recorrido guiado" aria-label="Ver el recorrido guiado"><Icono n="ayuda" /></button>
          <button className="btn btn-silencioso btn-icono" onClick={salir} title="Salir" aria-label="Salir"><Icono n="salir" /></button>
        </div>
      </aside>
      <div className="principal" style={estilo}>
        <header className={`encabezado ${conAmbiente ? 'con-ambiente' : ''}`}>
          <div className="titulos"><span className="sobretitulo">{seccion}</span><h1>{titulo}</h1></div>
          <div className="acciones">
            {acciones}
            <button className="boton-buscar" onClick={() => setBuscando(true)} aria-label="Buscar"><Icono n="buscar" t={16} /><span className="solo-compu">Buscar</span><kbd className="solo-compu">Ctrl K</kbd></button>
            <button className="btn btn-primario" onClick={() => setCreando(true)} aria-label="Nueva tarea"><Icono n="mas" t={16} /><span className="solo-compu">Nueva tarea</span></button>
          </div>
        </header>
        <main className="contenido">{children}</main>
      </div>
      <nav className="pestañas" aria-label="Menú del celular">
        {pestañas.map(i => (
          <button key={i.id} className={i.id === activo ? 'activo' : ''} onClick={() => ir(i.id)}><Icono n={i.icono} /><span>{i.id === 'anotador' ? 'Anotar' : i.texto}</span>
            {!!i.contador && <span className="pestaña-contador">{i.contador}</span>}</button>
        ))}
        <button className={mas ? 'activo' : ''} onClick={() => setMas(true)}><Icono n="menu" /><span>Más</span></button>
      </nav>
      {mas && (
        <div className="velo" onClick={() => setMas(false)}>
          <div className="hoja-mas entra-marcado" onClick={e => e.stopPropagation()}>
            <div className="hoja-agarre" />
            {visibles.map(i => <button key={i.id} className={`nav-item ${i.id === activo ? 'activo-suave' : ''}`} onClick={() => { setMas(false); ir(i.id) }}><Icono n={i.icono} /><span>{i.texto}</span></button>)}
            <button className="nav-item" onClick={salir}><Icono n="salir" /><span>Salir</span></button>
          </div>
        </div>
      )}
      {creando && <NuevaTarea cerrar={() => setCreando(false)} alCrear={(id) => { setCreando(false); alCrear?.(); ir(activo, id) }} />}
      {buscando && <Buscador items={items} cerrar={() => setBuscando(false)} />}
      {activo === 'hoy' && <Tutorial />}
      {ENTORNO === 'prueba' && <span className="marca-entorno">Prueba</span>}
    </div>
  )
}
