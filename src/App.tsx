import { ProveedorSesion } from './lib/sesion'
import { ProveedorAvisos } from './lib/avisos'
import { useRuta } from './lib/ruta'
import { Ingreso } from './pantallas/Ingreso'
import { Hoy } from './pantallas/Hoy'
import { Tablero } from './pantallas/Tablero'
import { Cierre } from './pantallas/Cierre'
import { Anotador } from './pantallas/Anotador'
import { Equipo } from './pantallas/Equipo'
import { Administracion } from './pantallas/Administracion'
import { Bandeja } from './pantallas/Bandeja'
import { Pedidos } from './pantallas/Pedidos'
import { Mapa } from './pantallas/Mapa'
import { Resumen } from './pantallas/Resumen'
import { Carga } from './pantallas/Carga'
import { Ausencias } from './pantallas/Ausencias'
import { Accesos } from './pantallas/Accesos'
import { Catalogo } from './pantallas/Catalogo'
import { Mejoras } from './pantallas/Mejoras'
import { Bajas } from './pantallas/Bajas'
import type { ItemNav } from './pantallas/Marco'
import { Resguardo } from './ui/Resguardo'

function items(contadorHoy: number): ItemNav[] {
  return [
    { id: 'hoy', texto: 'Hoy', icono: 'hoy', contador: contadorHoy },
    { id: 'tablero', texto: 'Tablero', icono: 'tablero' },
    { id: 'bandeja', texto: 'Bandeja', icono: 'bandeja' },
    { id: 'pedidos', texto: 'Pedidos', icono: 'pedidos' },
    { id: 'anotador', texto: 'Anotador', icono: 'anotador' },
    { id: 'equipo', texto: 'Mi equipo', icono: 'equipo', solo: ['jefe', 'supervisor'], grupo: 'Equipo' },
    { id: 'mapa', texto: 'Mapa del mes', icono: 'mapa', grupo: 'Equipo' },
    { id: 'ausencias', texto: 'Ausencias y traspasos', icono: 'historial', grupo: 'Equipo' },
    { id: 'resumen', texto: 'Resumen', icono: 'tablero', solo: ['jefe'], grupo: 'Jefe' },
    { id: 'carga', texto: 'Carga de trabajo', icono: 'historial', solo: ['jefe'], grupo: 'Jefe' },
    { id: 'bajas', texto: 'Bajas', icono: 'persona', solo: ['jefe'], grupo: 'Jefe' },
    { id: 'cierre', texto: 'Cierre', icono: 'cierre', grupo: 'Jefe' },
    { id: 'catalogo', texto: 'Catálogo e instructivos', icono: 'ayuda', grupo: 'Área' },
    { id: 'accesos', texto: 'Accesos', icono: 'copiar', grupo: 'Área' },
    { id: 'mejoras', texto: 'Mejoras', icono: 'tilde', grupo: 'Área' },
    { id: 'admin', texto: 'Administración', icono: 'equipo', solo: ['jefe'], grupo: 'Área' },
  ]
}

function Pantallas() {
  const ruta = useRuta()
  switch (ruta.pantalla) {
    case 'equipo': return <Equipo items={items} tareaAbierta={ruta.tarea} />
    case 'bandeja': return <Bandeja items={items} />
    case 'pedidos': return <Pedidos items={items} />
    case 'mapa': return <Mapa items={items} tareaAbierta={ruta.tarea} />
    case 'resumen': return <Resumen items={items} />
    case 'carga': return <Carga items={items} />
    case 'ausencias': return <Ausencias items={items} />
    case 'accesos': return <Accesos items={items} />
    case 'catalogo': return <Catalogo items={items} />
    case 'mejoras': return <Mejoras items={items} />
    case 'admin': return <Administracion items={items} />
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
          <Pantallas />
        </ProveedorSesion>
      </Resguardo>
    </ProveedorAvisos>
  )
}
