import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, textoError } from './supabase'
import type { Empresa, Membresia, Periodo, Persona, Rol } from './tipos'
import { CrearClave, MARCA_PEDIR_CLAVE } from '../pantallas/Ingreso'
import { Bienvenida } from '../pantallas/Bienvenida'

interface Contexto {
  persona: Persona
  membresias: Membresia[]
  areaId: string
  areaNombre: string
  rol: Rol
  empresas: Empresa[]
  empresaPorId: Map<string, Empresa>
  periodos: Periodo[]          // meses abiertos del área, el más reciente primero
  salir: () => Promise<void>
  recargarBase: () => Promise<void>
}
const Ctx = createContext<Contexto | null>(null)
export function useSesion(): Contexto {
  const c = useContext(Ctx); if (!c) throw new Error('Sin sesión'); return c
}

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'sin_sesion' }
  | { tipo: 'sin_persona'; correo: string }
  | { tipo: 'error'; texto: string }
  | { tipo: 'lista'; ctx: Omit<Contexto, 'salir' | 'recargarBase'> }

export function ProveedorSesion({ ingreso, children }: { ingreso: ReactNode; children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [claveLista, setClaveLista] = useState(false)
  const [bienvenidaLista, setBienvenidaLista] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const cargar = useCallback(async (s: Session) => {
    try {
      const { data: p, error: e1 } = await supabase.from('personas')
        .select('id, nombre, correo, es_admin, ve_todas_las_areas').eq('auth_user_id', s.user.id).maybeSingle()
      if (e1) throw e1
      if (!p) { setEstado({ tipo: 'sin_persona', correo: s.user.email ?? '' }); return }
      const [{ data: ms, error: e2 }, { data: es, error: e3 }] = await Promise.all([
        supabase.from('membresias').select('area_id, rol, jefe_directo_id, areas(id, nombre)')
          .eq('persona_id', p.id).is('hasta', null),
        supabase.from('empresas').select('id, nombre, color, reporta_a_fabrica').eq('activa', true).order('nombre'),
      ])
      if (e2) throw e2
      if (e3) throw e3
      const membresias = (ms ?? []) as unknown as Membresia[]
      const guardada = localStorage.getItem('tablero.area')
      const m = membresias.find(x => x.area_id === guardada) ?? membresias[0]
      if (!m) { setEstado({ tipo: 'error', texto: 'Tu usuario no está en ningún área. Pedile a tu jefe que te dé de alta.' }); return }
      const { data: pe, error: e4 } = await supabase.from('periodos').select('id, area_id, anio, mes, estado')
        .eq('area_id', m.area_id).eq('estado', 'abierto').order('anio', { ascending: false }).order('mes', { ascending: false })
      if (e4) throw e4
      const empresas = (es ?? []) as Empresa[]
      setEstado({ tipo: 'lista', ctx: {
        persona: p as Persona, membresias, areaId: m.area_id, areaNombre: m.areas?.nombre ?? 'Área',
        rol: p.ve_todas_las_areas ? 'jefe' : m.rol, empresas,
        empresaPorId: new Map(empresas.map(e => [e.id, e])), periodos: (pe ?? []) as Periodo[],
      } })
    } catch (e) { setEstado({ tipo: 'error', texto: textoError(e) }) }
  }, [])

  useEffect(() => {
    if (session === undefined) return
    if (!session) { setEstado({ tipo: 'sin_sesion' }); return }
    setEstado(prev => prev.tipo === 'lista' ? prev : { tipo: 'cargando' })
    cargar(session)
  }, [session === undefined ? 'leyendo' : session ? session.user.id : 'sin_sesion', cargar]) // eslint-disable-line react-hooks/exhaustive-deps

  const salir = useCallback(async () => { await supabase.auth.signOut(); setEstado({ tipo: 'sin_sesion' }) }, [])
  const recargarBase = useCallback(async () => { if (session) await cargar(session) }, [session, cargar])

  const valor = useMemo(() => estado.tipo === 'lista' ? { ...estado.ctx, salir, recargarBase } : null, [estado, salir, recargarBase])

  if (estado.tipo === 'cargando') return <div className="pantalla-carga" aria-busy="true"><span className="carga-punto" /></div>
  if (estado.tipo === 'sin_sesion') return <>{ingreso}</>
  if (estado.tipo === 'sin_persona') return <Aviso titulo="Tu correo no está dado de alta"
    texto={`Ingresaste con ${estado.correo}, pero ese correo no figura en el tablero. Pedile a tu jefe que te dé de alta.`} salir={salir} />
  if (estado.tipo === 'error') return <Aviso titulo="No pudimos cargar el tablero" texto={estado.texto} salir={salir} />
  const faltaClave = !claveLista && (session?.user.user_metadata?.tiene_clave !== true || localStorage.getItem(MARCA_PEDIR_CLAVE) === '1')
  if (faltaClave && valor) return <CrearClave nombre={valor.persona.nombre} listo={() => setClaveLista(true)} salir={salir} />
  if (valor && !bienvenidaLista && session?.user.user_metadata?.primer_ingreso_listo !== true)
    return <Bienvenida persona={valor.persona} rol={valor.rol} areaId={valor.areaId} areaNombre={valor.areaNombre} empresas={valor.empresaPorId}
      listo={() => { localStorage.removeItem('tablero.tutorialVisto'); setBienvenidaLista(true) }} />
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

function Aviso({ titulo, texto, salir }: { titulo: string; texto: string; salir: () => void }) {
  return (
    <div className="pantalla-aviso">
      <div className="aviso-caja entra-marcado">
        <h1>{titulo}</h1>
        <p>{texto}</p>
        <div className="fila-botones">
          <button className="btn btn-secundario" onClick={() => location.reload()}>Probar de nuevo</button>
          <button className="btn btn-silencioso" onClick={salir}>Salir</button>
        </div>
      </div>
    </div>
  )
}
