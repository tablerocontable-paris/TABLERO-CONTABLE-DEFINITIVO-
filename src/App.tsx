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
import type { ItemNav } from './pantallas/Marco'

function items(contadorHoy: number): ItemNav[] {
  return [
    { id: 'hoy', texto: 'Hoy', icono: 'hoy', contador: contadorHoy },
    { id: 'tablero', texto: 'Tablero', icono: 'tablero' },
    { id: 'equipo', texto: 'Mi equipo', icono: 'equipo', solo: ['jefe', 'supervisor'] },
    { id: 'anotador', texto: 'Anotador', icono: 'anotador' },
    { id: 'cierre', texto: 'Cierre', icono: 'cierre' },
    { id: 'admin', texto: 'Administración', icono: 'equipo', solo: ['jefe'] },
  ]
}

function Pantallas() {
  const ruta = useRuta()
  switch (ruta.pantalla) {
    case 'equipo': return <Equipo items={items} tareaAbierta={ruta.tarea} />
    case 'admin': return <Administracion items={items} />
    case 'cierre': return <Cierre items={items} />
    case 'anotador': return <Anotador items={items} />
    case 'tablero': return <Tablero items={items} tareaAbierta={ruta.tarea} />
    default: return <Hoy items={items} tareaAbierta={ruta.tarea} />
  }
}

export function App() {
  return (
    <ProveedorAvisos>
      <ProveedorSesion ingreso={<Ingreso />}>
        <Pantallas />
      </ProveedorSesion>
    </ProveedorAvisos>
  )
}
