import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useSesion } from '../lib/sesion'
import { ir } from '../lib/ruta'
import { Logo } from '../ui/Logo'
import { Icono, type NombreIcono } from '../ui/Icono'
import { Avatar } from '../ui/piezas'
import { Buscador } from '../ui/Buscador'
import { Tutorial } from '../ui/Tutorial'
import { NuevaTarea } from './NuevaTarea'
import { ENTORNO } from '../config'
import { useTema, type Tema } from '../lib/tema'
import { useAtraparFoco } from '../ui/foco'
import { supabase } from '../lib/supabase'

export interface ItemNav { id: string; texto: string; icono: NombreIcono; contador?: number; solo?: ('jefe' | 'supervisor' | 'empleado')[]; soloAdmin?: boolean; grupo?: string }

const ROL_TEXTO = { jefe: 'Jefe', supervisor: 'Supervisor', empleado: 'Empleado' } as const

export function Marco({ items, activo, seccion, titulo, acciones, estilo, conAmbiente, children, alCrear, aPantalla }: {
  items: ItemNav[]; activo: string; seccion: string; titulo: string; acciones?: ReactNode
  estilo?: CSSProperties; conAmbiente?: boolean; children: ReactNode; alCrear?: () => void
  /** El contenido ocupa justo la pantalla (sin barra de la página): cada parte se desplaza por dentro. */
  aPantalla?: boolean
}) {
  const { persona, rol, areaNombre, salir, membresias, areaId, cambiarArea, repasarTareas } = useSesion()
  const [creando, setCreando] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [mas, setMas] = useState(false)
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscando(true) } }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  const bajasPendientes = useBajasPendientes(rol === 'jefe' || persona.es_admin ? areaId : null)
  const visibles = items.filter(i => (!i.solo || i.solo.includes(rol)) && (!i.soloAdmin || persona.es_admin))
    .map(i => i.grupo === 'Jefe' && rol !== 'jefe' ? { ...i, grupo: 'Mes' } : i)
    .map(i => (i.id === 'bajas' ? { ...i, contador: bajasPendientes } : i))
  const grupos = [...new Set(visibles.map(i => i.grupo ?? ''))]
  const pestañas = ['hoy', rol === 'jefe' ? 'resumen' : 'tablero', 'anotador', 'bandeja'].map(id => visibles.find(i => i.id === id)).filter(Boolean) as ItemNav[]

  return (
    <div className="marco">
      <aside className="lateral" aria-label="Menú">
        <div className="lateral-logo"><Logo alto={42} />{ENTORNO === 'prueba' && <span className="marca-entorno-lateral" title="Estás en la base de prueba">Prueba</span>}</div>
        <SelectorArea actual={areaId} nombre={areaNombre} areas={membresias.map(m => ({ id: m.area_id, nombre: m.areas?.nombre ?? 'Área' }))} elegir={cambiarArea} />
        <nav className="nav nav-principal">
          {grupos.map(g => (
            <div key={g} className="nav">
              {g && <span className="nav-grupo sobretitulo">{g}</span>}
              {visibles.filter(i => (i.grupo ?? '') === g).map(i => (
                <button key={i.id} className={`nav-item ${i.id === activo ? 'activo' : ''}`} onClick={() => ir(i.id)} aria-current={i.id === activo ? 'page' : undefined} title={i.texto}>
                  {i.id === activo && <span className="nav-fondo" />}
                  <Icono n={i.icono} /><span>{i.texto}</span>
                  {i.contador !== undefined && i.contador > 0 && <span className="nav-contador">{i.contador}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="lateral-pie">
          <MenuPersona nombre={persona.nombre} detalle={`${ROL_TEXTO[rol]}${persona.es_admin ? ' · Administrador' : ''}`} repasar={repasarTareas} />
          <button className="btn btn-silencioso btn-salir" onClick={salir} title="Cerrar sesión"><Icono n="salir" t={16} /><span>Cerrar sesión</span></button>
        </div>
      </aside>
      <div className="principal" style={estilo}>
        <header className={`encabezado ${conAmbiente ? 'con-ambiente' : ''}`}>
          <div className="titulos"><span className="sobretitulo">{seccion}{ENTORNO === 'prueba' && <span className="marca-entorno-celular">Prueba</span>}</span><h1>{titulo}</h1></div>
          <div className="acciones">
            {acciones}
            <button className="boton-buscar" onClick={() => setBuscando(true)} aria-label="Buscar"><Icono n="buscar" t={16} /><span className="solo-compu">Buscar</span><kbd className="solo-compu">Ctrl K</kbd></button>
            <button className="btn btn-primario" onClick={() => setCreando(true)} aria-label="Nueva tarea"><Icono n="mas" t={16} /><span className="solo-compu">Nueva tarea</span></button>
          </div>
        </header>
        <main className={`contenido ${aPantalla ? 'a-pantalla' : ''}`}>{children}</main>
      </div>
      <nav className="pestanas" aria-label="Menú del celular">
        {pestañas.map(i => (
          <button key={i.id} className={i.id === activo ? 'activo' : ''} onClick={() => ir(i.id)}><Icono n={i.icono} /><span>{i.id === 'anotador' ? 'Anotar' : i.texto}</span>
            {!!i.contador && <span className="pestana-contador">{i.contador}</span>}</button>
        ))}
        <button className={mas ? 'activo' : ''} onClick={() => setMas(true)}><Icono n="menu" /><span>Más</span></button>
      </nav>
      {mas && (
        <HojaMas cerrar={() => setMas(false)}>
            <div className="hoja-agarre" />
            {visibles.map(i => <button key={i.id} className={`nav-item ${i.id === activo ? 'activo-suave' : ''}`} onClick={() => { setMas(false); ir(i.id) }}><Icono n={i.icono} /><span>{i.texto}</span></button>)}
            <div className="hoja-tema"><span className="texto-3">Tema</span><ElegirTema /></div>
            <button className="nav-item" onClick={() => { setMas(false); repasarTareas() }}><Icono n="persona" /><span>Mis tareas, tiempos y pesos</span></button>
            <button className="nav-item" onClick={salir}><Icono n="salir" /><span>Cerrar sesión</span></button>
        </HojaMas>
      )}
      {creando && <NuevaTarea cerrar={() => setCreando(false)} alCrear={(id) => { setCreando(false); alCrear?.(); ir(activo, id) }} />}
      {buscando && <Buscador items={items} cerrar={() => setBuscando(false)} />}
      {activo === 'hoy' && <Tutorial />}
    </div>
  )
}

/** Hoja "Más" del celular: se cierra tocando afuera o con Escape, y el foco queda adentro mientras está abierta. */
function HojaMas({ cerrar, children }: { cerrar: () => void; children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null)
  useAtraparFoco(caja)
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [cerrar])
  return (
    <div className="velo" onClick={cerrar}>
      <div ref={caja} tabIndex={-1} data-capa-foco className="hoja-mas entra-marcado" role="dialog" aria-modal="true" aria-label="Más opciones" onClick={e => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}

/** Selector de área: hoy Contabilidad; cuando se sumen otras áreas, se elige acá. */
function SelectorArea({ actual, nombre, areas, elegir }: { actual: string; nombre: string; areas: { id: string; nombre: string }[]; elegir: (id: string) => void }) {
  const [abierto, setAbierto] = useState(false)
  const ref = useCerrarAfuera<HTMLDivElement>(abierto, () => setAbierto(false))
  return (
    <div className="selector-area-caja" ref={ref}>
      <button className="selector-area" onClick={() => setAbierto(a => !a)} aria-expanded={abierto} aria-haspopup="listbox" title="Área">
        {nombre}<Icono n="abajo" t={16} className={`giro-abajo ${abierto ? 'abierto' : ''}`} />
      </button>
      {abierto && (
        <div className="menu-flotante entra-medio" role="listbox" aria-label="Áreas">
          {areas.map(a => (
            <button key={a.id} role="option" aria-selected={a.id === actual} className="menu-item" onClick={() => { setAbierto(false); if (a.id !== actual) elegir(a.id) }}>
              <span style={{ flex: 1 }}>{a.nombre}</span>{a.id === actual && <Icono n="tilde" t={16} />}
            </button>
          ))}
          {areas.length === 1 && <p className="texto-3 menu-nota">Cuando se sumen otras áreas de la empresa, las elegís desde acá.</p>}
        </div>
      )}
    </div>
  )
}

/** Menú de la persona: tema, cuestionario de tareas y recorrido guiado. */
function MenuPersona({ nombre, detalle, repasar }: { nombre: string; detalle: string; repasar: () => void }) {
  const [abierto, setAbierto] = useState(false)
  const ref = useCerrarAfuera<HTMLDivElement>(abierto, () => setAbierto(false))
  return (
    <div className="menu-persona" ref={ref}>
      <button className="persona-boton" onClick={() => setAbierto(a => !a)} aria-expanded={abierto} aria-haspopup="menu">
        <Avatar nombre={nombre} />
        <span className="quien"><strong>{nombre}</strong><span>{detalle}</span></span>
        <Icono n="plegar" t={16} />
      </button>
      {abierto && (
        <div className="menu-flotante hacia-arriba entra-medio" role="menu">
          <div className="menu-seccion"><span className="texto-3">Tema</span><ElegirTema /></div>
          <button role="menuitem" className="menu-item" onClick={() => { setAbierto(false); repasar() }}><Icono n="persona" t={16} />Mis tareas, tiempos y pesos</button>
          <button role="menuitem" className="menu-item" onClick={() => { setAbierto(false); ir('hoy'); setTimeout(() => dispatchEvent(new Event('tablero:tutorial')), 300) }}><Icono n="ayuda" t={16} />Ver el recorrido guiado</button>
        </div>
      )}
    </div>
  )
}

function ElegirTema() {
  const [tema, setTema] = useTema()
  const op: { t: Tema; texto: string; icono: 'sol' | 'luna' | 'pantalla' }[] = [
    { t: 'claro', texto: 'Claro', icono: 'sol' }, { t: 'oscuro', texto: 'Oscuro', icono: 'luna' }, { t: 'sistema', texto: 'Sistema', icono: 'pantalla' }]
  return (
    <div className="segmentado tema" role="radiogroup" aria-label="Tema">
      {op.map(o => <button key={o.t} role="radio" aria-checked={tema === o.t} className={tema === o.t ? 'activo' : ''} onClick={() => setTema(o.t)} title={o.texto}><Icono n={o.icono} t={15} /><span>{o.texto}</span></button>)}
    </div>
  )
}

/** Bajas con tareas sin repartir (solo jefe). Se guarda un minuto y se vuelve a leer cuando cambia algo de una baja. */
let memoBajas: { area: string; n: number; cuando: number } | null = null
export function avisarCambioBajas() { memoBajas = null; dispatchEvent(new Event('tablero:bajas')) }
function useBajasPendientes(areaId: string | null) {
  const [n, setN] = useState(() => (memoBajas && memoBajas.area === areaId ? memoBajas.n : 0))
  useEffect(() => {
    if (!areaId) { setN(0); return }
    let vivo = true
    const leer = () => {
      if (memoBajas && memoBajas.area === areaId && Date.now() - memoBajas.cuando < 60000) { setN(memoBajas.n); return }
      supabase.rpc('bajas_del_area', { p_area: areaId }).then(({ data, error }) => {
        if (error || !vivo) return
        const cuenta = ((data ?? []) as { pendientes: number }[]).filter(b => b.pendientes > 0).length
        memoBajas = { area: areaId, n: cuenta, cuando: Date.now() }; setN(cuenta)
      })
    }
    leer(); addEventListener('tablero:bajas', leer)
    return () => { vivo = false; removeEventListener('tablero:bajas', leer) }
  }, [areaId])
  return n
}

function useCerrarAfuera<T extends HTMLElement>(activo: boolean, cerrar: () => void) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!activo) return
    const f = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) cerrar() }
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
    addEventListener('pointerdown', f); addEventListener('keydown', k)
    return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', k) }
  }, [activo, cerrar])
  return ref
}
