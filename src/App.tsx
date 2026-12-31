import { lazy, Suspense, useEffect } from 'react'
import { ProveedorSesion, type PantallasDeSesion } from './lib/sesion'
import { ProveedorAvisos } from './ui/avisos'
import { useRuta } from './lib/ruta'
import { CrearClave, Ingreso } from './pantallas/Ingreso'
import { Bienvenida } from './pantallas/Bienvenida'
import { Hoy } from './pantallas/Hoy'
import { Tablero } from './pantallas/Tablero'
import { Resguardo } from './ui/Resguardo'

// Las pantallas que se usan todos los días (Hoy, Tablero y la ficha) vienen en el archivo principal.
// El resto se baja aparte: la primera carga es más liviana y, apenas la página queda quieta, se bajan todas por detrás,
// así al tocarlas ya están (y si se publicó una versión nueva mientras tanto, la página se recarga sola: ver main.tsx).
const cargas = {
  cierre: () => import('./pantallas/Cierre').then(m => ({ default: m.Cierre })),
  anotador: () => import('./pantallas/Anotador').then(m => ({ default: m.Anotador })),
  equipo: () => import('./pantallas/Equipo').then(m => ({ default: m.Equipo })),
  admin: () => import('./pantallas/Administracion').then(m => ({ default: m.Administracion })),
  bandeja: () => import('./pantallas/Bandeja').then(m => ({ default: m.Bandeja })),
  pedidos: () => import('./pantallas/Pedidos').then(m => ({ default: m.Pedidos })),
  mapa: () => import('./pantallas/Mapa').then(m => ({ default: m.Mapa })),
  calendario: () => import('./pantallas/Calendario').then(m => ({ default: m.Calendario })),
  resumen: () => import('./pantallas/Resumen').then(m => ({ default: m.Resumen })),
  carga: () => import('./pantallas/Carga').then(m => ({ default: m.Carga })),
  ausencias: () => import('./pantallas/Ausencias').then(m => ({ default: m.Ausencias })),
  accesos: () => import('./pantallas/Accesos').then(m => ({ default: m.Accesos })),
  catalogo: () => import('./pantallas/Catalogo').then(m => ({ default: m.Catalogo })),
  mejoras: () => import('./pantallas/Mejoras').then(m => ({ default: m.Mejoras })),
  bajas: () => import('./pantallas/Bajas').then(m => ({ default: m.Bajas })),
  estado: () => import('./pantallas/Estado').then(m => ({ default: m.Estado })),
  historial: () => import('./pantallas/Historial').then(m => ({ default: m.Historial })),
  control: () => import('./pantallas/Control').then(m => ({ default: m.Control })),
  mejora: () => import('./pantallas/MejoraContinua').then(m => ({ default: m.MejoraContinua })),
  reportes: () => import('./pantallas/Reportes').then(m => ({ default: m.Reportes })),
  polivalencia: () => import('./pantallas/Polivalencia').then(m => ({ default: m.Polivalencia })),
}
const Cierre = lazy(cargas.cierre)
const Anotador = lazy(cargas.anotador)
const Equipo = lazy(cargas.equipo)
const Administracion = lazy(cargas.admin)
const Bandeja = lazy(cargas.bandeja)
const Pedidos = lazy(cargas.pedidos)
const Mapa = lazy(cargas.mapa)
const Calendario = lazy(cargas.calendario)
const Resumen = lazy(cargas.resumen)
const Carga = lazy(cargas.carga)
const Ausencias = lazy(cargas.ausencias)
const Accesos = lazy(cargas.accesos)
const Catalogo = lazy(cargas.catalogo)
const Mejoras = lazy(cargas.mejoras)
const Bajas = lazy(cargas.bajas)
const Estado = lazy(cargas.estado)
const Historial = lazy(cargas.historial)
const Control = lazy(cargas.control)
const MejoraContinua = lazy(cargas.mejora)
const Reportes = lazy(cargas.reportes)
const Polivalencia = lazy(cargas.polivalencia)

/** Baja las pantallas que faltan cuando la página ya está quieta (no compite con la primera carga). */
function PrecargarPantallas() {
  useEffect(() => {
    const precargar = () => { for (const f of Object.values(cargas)) f().catch(() => {}) }
    const ric = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    const id = ric ? ric(precargar, { timeout: 4000 }) : window.setTimeout(precargar, 2500)
    return () => { if (!ric) clearTimeout(id) }
  }, [])
  return null
}

function Pantallas() {
  const ruta = useRuta()
  switch (ruta.pantalla) {
    case 'equipo': return <Equipo tareaAbierta={ruta.tarea} />
    case 'bandeja': return <Bandeja />
    case 'pedidos': return <Pedidos />
    case 'mapa': return <Mapa tareaAbierta={ruta.tarea} />
    case 'calendario': return <Calendario tareaAbierta={ruta.tarea} />
    case 'resumen': return <Resumen />
    case 'carga': return <Carga />
    case 'ausencias': return <Ausencias />
    case 'accesos': return <Accesos />
    case 'catalogo': return <Catalogo />
    case 'mejoras': return <Mejoras />
    case 'admin': return <Administracion />
    case 'estado': return <Estado />
    case 'historial': return <Historial />
    case 'control': return <Control tareaAbierta={ruta.tarea} />
    case 'mejora': return <MejoraContinua />
    case 'reportes': return <Reportes />
    case 'polivalencia': return <Polivalencia />
    case 'bajas': return <Bajas bajaAbierta={ruta.baja} />
    case 'cierre': return <Cierre />
    case 'anotador': return <Anotador />
    case 'tablero': return <Tablero tareaAbierta={ruta.tarea} />
    default: return <Hoy tareaAbierta={ruta.tarea} />
  }
}

/** Lo que se ve antes del tablero: ingreso, crear la contraseña y la bienvenida del primer ingreso. */
const PANTALLAS_DE_SESION: PantallasDeSesion = {
  ingreso: <Ingreso />,
  crearClave: p => <CrearClave {...p} />,
  bienvenida: p => <Bienvenida {...p} />,
}

export function App() {
  return (
    <ProveedorAvisos>
      <Resguardo>
        <ProveedorSesion pantallas={PANTALLAS_DE_SESION}>
          <PrecargarPantallas />
          <Suspense fallback={<div className="pantalla-carga" aria-busy="true"><span className="carga-punto" /></div>}>
            <Pantallas />
          </Suspense>
        </ProveedorSesion>
      </Resguardo>
    </ProveedorAvisos>
  )
}
