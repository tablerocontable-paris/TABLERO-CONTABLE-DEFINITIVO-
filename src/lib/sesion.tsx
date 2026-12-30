import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/auth-js'
import { MARCA_PEDIR_CLAVE, MOTIVO_SALIDA, supabase, textoError } from './supabase'
import { areasDisponibles } from './areas'
import { armarCubiertos, consultasCubiertosPorCuenta } from './cubiertos'
import { guardarCache, vaciarCache } from './cache'
import { hoyISO } from './fechas'
import type { Empresa, Membresia, Periodo, Persona, Rol } from './tipos'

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
  /** Vuelve a abrir el cuestionario de tareas, tiempos y pesos. */
  repasarTareas: () => void
  cambiarArea: (areaId: string) => void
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
  | { tipo: 'lista'; ctx: Omit<Contexto, 'salir' | 'recargarBase' | 'repasarTareas' | 'cambiarArea'> }

/** Pantallas que la sesión muestra antes del tablero. Las pasa App: así lib/ no depende de pantallas/. */
export interface PantallasDeSesion {
  /** Sin sesión: pedir el ingreso. */
  ingreso: ReactNode
  /** Con sesión pero sin contraseña propia todavía. */
  crearClave: (p: { nombre: string; listo: () => void; salir: () => void }) => ReactNode
  /** Primer ingreso (o repaso desde el menú): tareas, tiempos y pesos. */
  bienvenida: (p: { repaso: boolean; persona: Persona; rol: Rol; areaId: string; areaNombre: string; empresas: Map<string, Empresa>; listo: () => void }) => ReactNode
}

export function ProveedorSesion({ pantallas, children }: { pantallas: PantallasDeSesion; children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [claveLista, setClaveLista] = useState(false)
  const [bienvenidaLista, setBienvenidaLista] = useState(false)
  const [repaso, setRepaso] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const cargar = useCallback(async (s: Session) => {
    try {
      // Todo lo que necesita el arranque va en un solo viaje (antes eran cuatro, uno detrás del otro): la persona con sus
      // áreas, las empresas, los meses abiertos de sus áreas y a quién cubre hoy (lo usa "Hoy" apenas abre).
      const hoy = hoyISO()
      const [rp, re, rpe, ra, rt] = await Promise.all([
        supabase.from('personas')
          .select('id, nombre, correo, es_admin, ve_todas_las_areas, membresias!membresias_persona_id_fkey(area_id, rol, jefe_directo_id, areas(id, nombre))')
          .eq('auth_user_id', s.user.id).is('membresias.hasta', null).maybeSingle(),
        supabase.from('empresas').select('id, nombre, color, reporta_a_fabrica').eq('activa', true).order('nombre'),
        supabase.from('periodos').select('id, area_id, anio, mes, estado').eq('estado', 'abierto').order('anio', { ascending: false }).order('mes', { ascending: false }),
        ...consultasCubiertosPorCuenta(s.user.id, hoy),
      ])
      if (rp.error) throw rp.error
      const fila = rp.data as (Persona & { membresias: Membresia[] }) | null
      if (!fila) { setEstado({ tipo: 'sin_persona', correo: s.user.email ?? '' }); return }
      if (re.error) throw re.error
      if (rpe.error) throw rpe.error
      const { membresias: propias, ...p } = fila
      // Gerencia y un administrador sin área eligen entre todas las áreas activas (solo en esos casos se lee la lista).
      let todas: { id: string; nombre: string }[] = []
      if (p.ve_todas_las_areas || (p.es_admin && propias.length === 0)) {
        const ra2 = await supabase.from('areas').select('id, nombre').eq('activa', true).order('nombre')
        if (ra2.error) throw ra2.error
        todas = (ra2.data ?? []) as typeof todas
      }
      const membresias = areasDisponibles(p, propias, todas)
      // A quién cubre hoy: queda leído para la primera pantalla (si falló, la pantalla lo vuelve a pedir).
      if (!ra.error && !rt.error) guardarCache(`cubiertos|${p.id}|${hoy}`, armarCubiertos(p.id, hoy, ra.data, rt.data))
      const guardada = localStorage.getItem('tablero.area')
      const m = membresias.find(x => x.area_id === guardada) ?? membresias[0]
      if (!m) { setEstado({ tipo: 'error', texto: 'Tu usuario no está en ningún área. Pedile a tu jefe que te dé de alta.' }); return }
      const pe = ((rpe.data ?? []) as Periodo[]).filter(x => x.area_id === m.area_id)
      const empresas = (re.data ?? []) as Empresa[]
      setEstado({ tipo: 'lista', ctx: {
        persona: p as Persona, membresias, areaId: m.area_id, areaNombre: m.areas?.nombre ?? 'Área',
        rol: p.ve_todas_las_areas ? 'jefe' : m.rol, empresas,
        empresaPorId: new Map(empresas.map(e => [e.id, e])), periodos: pe,
      } })
    } catch (e) { setEstado({ tipo: 'error', texto: textoError(e) }) }
  }, [])

  useEffect(() => {
    if (session === undefined) return
    if (!session) { vaciarCache(); setEstado({ tipo: 'sin_sesion' }); return }
    setEstado(prev => prev.tipo === 'lista' ? prev : { tipo: 'cargando' })
    cargar(session)
  }, [session === undefined ? 'leyendo' : session ? session.user.id : 'sin_sesion', cargar]) // eslint-disable-line react-hooks/exhaustive-deps

  const salir = useCallback(async () => { await supabase.auth.signOut(); setEstado({ tipo: 'sin_sesion' }) }, [])
  // Por inactividad se cierra solo esta computadora: el celular u otra PC donde la persona sí está trabajando siguen abiertos.
  const salirPorInactividad = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {}); setEstado({ tipo: 'sin_sesion' })
  }, [])
  const recargarBase = useCallback(async () => { if (session) await cargar(session) }, [session, cargar])
  const repasarTareas = useCallback(() => setRepaso(true), [])
  const cambiarArea = useCallback((id: string) => { localStorage.setItem('tablero.area', id); if (session) { setEstado({ tipo: 'cargando' }); cargar(session) } }, [session, cargar])

  const valor = useMemo(() => estado.tipo === 'lista' ? { ...estado.ctx, salir, recargarBase, repasarTareas, cambiarArea } : null, [estado, salir, recargarBase, repasarTareas, cambiarArea])

  if (estado.tipo === 'cargando') return <div className="pantalla-carga" aria-busy="true"><span className="carga-punto" /></div>
  if (estado.tipo === 'sin_sesion') return <>{pantallas.ingreso}</>
  if (estado.tipo === 'sin_persona') return <Aviso titulo="Tu correo no está dado de alta"
    texto={`Ingresaste con ${estado.correo}, pero ese correo no figura en el tablero. Pedile a tu jefe que te dé de alta.`} salir={salir} />
  if (estado.tipo === 'error') return <Aviso titulo="No pudimos cargar el tablero" texto={estado.texto} salir={salir} />
  const faltaClave = !claveLista && (session?.user.user_metadata?.tiene_clave !== true || localStorage.getItem(MARCA_PEDIR_CLAVE) === '1')
  if (faltaClave && valor) return <>{pantallas.crearClave({ nombre: valor.persona.nombre, listo: () => setClaveLista(true), salir })}</>
  const datosBienvenida = valor && { persona: valor.persona, rol: valor.rol, areaId: valor.areaId, areaNombre: valor.areaNombre, empresas: valor.empresaPorId }
  if (datosBienvenida && repaso) return <>{pantallas.bienvenida({ ...datosBienvenida, repaso: true, listo: () => setRepaso(false) })}</>
  if (datosBienvenida && !bienvenidaLista && session?.user.user_metadata?.primer_ingreso_listo !== true)
    return <>{pantallas.bienvenida({ ...datosBienvenida, repaso: false,
      listo: () => { localStorage.removeItem('tablero.tutorialVisto'); setBienvenidaLista(true) } })}</>
  return <Ctx.Provider value={valor}><Inactividad salir={salirPorInactividad} />{children}</Ctx.Provider>
}

/** Minutos sin usar el tablero antes de cerrar la sesión (ahorra consultas a la base). */
export const MINUTOS_INACTIVIDAD = 30
const AVISO_SEGUNDOS = 60
/** Último uso, compartido entre pestañas: una pestaña olvidada no cierra la sesión de la que se está usando. */
export const CLAVE_ACTIVIDAD = 'tablero.ultimaActividad'

/** Cierra la sesión después de un rato sin uso. Un minuto antes avisa, por si estás leyendo.
 *  Cuenta el uso de todas las pestañas abiertas del tablero en esta computadora.
 *  Con la pestaña oculta deja de renovar el acceso, así no consume nada mientras no la mirás. */
export function Inactividad({ salir }: { salir: () => Promise<void> }) {
  const ultima = useRef(Date.now())
  const guardada = useRef(0)
  const [restan, setRestan] = useState<number | null>(null)
  useEffect(() => {
    const guardar = (n: number) => { guardada.current = n; try { localStorage.setItem(CLAVE_ACTIVIDAD, String(n)) } catch { /* sin almacenamiento */ } }
    const marcar = () => { const n = Date.now(); ultima.current = n; if (n - guardada.current > 5000) guardar(n) }
    guardar(ultima.current)
    const eventos = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    let ultimoMovimiento = 0
    const mover = () => { const n = Date.now(); if (n - ultimoMovimiento > 5000) { ultimoMovimiento = n; marcar() } }
    eventos.forEach(e => addEventListener(e, marcar, { passive: true }))
    addEventListener('pointermove', mover, { passive: true })
    const visible = () => {
      if (document.hidden) supabase.auth.stopAutoRefresh()
      else { supabase.auth.startAutoRefresh(); revisar() }
    }
    document.addEventListener('visibilitychange', visible)
    function revisar() {
      const otra = Number(localStorage.getItem(CLAVE_ACTIVIDAD) ?? 0)
      if (otra > ultima.current) ultima.current = otra
      const quieto = (Date.now() - ultima.current) / 1000
      const limite = MINUTOS_INACTIVIDAD * 60
      if (quieto >= limite) { clearInterval(i); sessionStorage.setItem(MOTIVO_SALIDA, 'inactividad'); salir(); return }
      setRestan(quieto >= limite - AVISO_SEGUNDOS ? Math.ceil(limite - quieto) : null)
    }
    const i = setInterval(revisar, 1000)
    return () => {
      clearInterval(i); document.removeEventListener('visibilitychange', visible)
      eventos.forEach(e => removeEventListener(e, marcar)); removeEventListener('pointermove', mover)
    }
  }, [salir])
  if (restan === null) return null
  return (
    <div className="aviso-inactividad entra-marcado" role="alertdialog" aria-live="assertive">
      <span>Por falta de uso, tu sesión se cierra en <b>{restan} s</b>.</span>
      <button className="btn btn-primario btn-chico" onClick={() => { ultima.current = Date.now(); localStorage.setItem(CLAVE_ACTIVIDAD, String(ultima.current)); setRestan(null) }}>Sigo acá</button>
    </div>
  )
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
