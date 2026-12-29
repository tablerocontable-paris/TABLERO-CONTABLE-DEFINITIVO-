import { lazy, Suspense, useEffect } from 'react'
import { ProveedorSesion } from './lib/sesion'
import { ProveedorAvisos } from './lib/avisos'
import { useRuta } from './lib/ruta'
import { Ingreso } from './pantallas/Ingreso'
import { Hoy } from './pantallas/Hoy'
import { Tablero } from './pantallas/Tablero'
import type { ItemNav } from './pantallas/Marco'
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

function items(contadorHoy: number): ItemNav[] {
  return [
    { id: 'hoy', texto: 'Hoy', icono: 'hoy', contador: contadorHoy },
    { id: 'tablero', texto: 'Tablero', icono: 'tablero' },
    { id: 'bandeja', texto: 'Bandeja', icono: 'bandeja' },
    { id: 'pedidos', texto: 'Pedidos', icono: 'pedidos' },
    { id: 'anotador', texto: 'Anotador', icono: 'anotador' },
    { id: 'equipo', texto: 'Mi equipo', icono: 'equipo', solo: ['jefe', 'supervisor'], grupo: 'Equipo' },
    { id: 'mapa', texto: 'Mapa del mes', icono: 'mapa', grupo: 'Equipo' },
    { id: 'calendario', texto: 'Calendario', icono: 'calendario', grupo: 'Equipo' },
    { id: 'ausencias', texto: 'Ausencias y traspasos', icono: 'historial', grupo: 'Equipo' },
    { id: 'resumen', texto: 'Resumen', icono: 'tablero', solo: ['jefe'], grupo: 'Jefe' },
    { id: 'carga', texto: 'Carga de trabajo', icono: 'historial', solo: ['jefe'], grupo: 'Jefe' },
    { id: 'bajas', texto: 'Bajas', icono: 'persona', solo: ['jefe'], grupo: 'Jefe' },
    { id: 'cierre', texto: 'Cierre', icono: 'cierre', grupo: 'Jefe' },
    { id: 'catalogo', texto: 'Catálogo e instructivos', icono: 'ayuda', grupo: 'Área' },
    { id: 'accesos', texto: 'Accesos', icono: 'copiar', grupo: 'Área' },
    { id: 'mejoras', texto: 'Mejoras', icono: 'tilde', grupo: 'Área' },
    { id: 'admin', texto: 'Administración', icono: 'equipo', solo: ['jefe'], grupo: 'Área' },
    { id: 'estado', texto: 'Estado del sistema', icono: 'historial', soloAdmin: true, grupo: 'Área' },
  ]
}

function Pantallas() {
  const ruta = useRuta()
  switch (ruta.pantalla) {
    case 'equipo': return <Equipo items={items} tareaAbierta={ruta.tarea} />
    case 'bandeja': return <Bandeja items={items} />
    case 'pedidos': return <Pedidos items={items} />
    case 'mapa': return <Mapa items={items} tareaAbierta={ruta.tarea} />
    case 'calendario': return <Calendario items={items} tareaAbierta={ruta.tarea} />
    case 'resumen': return <Resumen items={items} />
    case 'carga': return <Carga items={items} />
    case 'ausencias': return <Ausencias items={items} />
    case 'accesos': return <Accesos items={items} />
    case 'catalogo': return <Catalogo items={items} />
    case 'mejoras': return <Mejoras items={items} />
    case 'admin': return <Administracion items={items} />
    case 'estado': return <Estado items={items} />
    case 'bajas': return <Bajas items={items} bajaAbierta={ruta.baja} />
    case 'cierre': return <Cierre items={items} />
    case 'anotador': return <Anotador items={items} />
    case 'tablero': return <Tablero items={items} tareaAbierta={ruta.tarea} />
    default: return <Hoy items={items} tareaAbierta={ruta.tarea} />
  }
}

export function App() {
  return (
    <ProveedorAvisos>
      <Resguardo>
        <ProveedorSesion ingreso={<Ingreso />}>
          <PrecargarPantallas />
          <Suspense fallback={<div className="pantalla-carga" aria-busy="true"><span className="carga-punto" /></div>}>
            <Pantallas />
          </Suspense>
        </ProveedorSesion>
      </Resguardo>
    </ProveedorAvisos>
  )
}
