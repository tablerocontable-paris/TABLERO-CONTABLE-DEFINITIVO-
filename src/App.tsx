import { ProveedorSesion } from './lib/sesion'
import { ProveedorAvisos } from './lib/avisos'
import { useRuta } from './lib/ruta'
import { Ingreso } from './pantallas/Ingreso'
import { Hoy } from './pantallas/Hoy'
import { Tablero } from './pantallas/Tablero'
import type { ItemNav } from './pantallas/Marco'

function items(contadorHoy: number): ItemNav[] {
  return [
    { id: 'hoy', texto: 'Hoy', icono: 'hoy', contador: contadorHoy },
    { id: 'tablero', texto: 'Tablero', icono: 'tablero' },
  ]
}

function Pantallas() {
  const ruta = useRuta()
  switch (ruta.pantalla) {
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
