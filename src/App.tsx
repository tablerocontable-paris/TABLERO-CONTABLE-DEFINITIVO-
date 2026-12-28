import { ProveedorSesion } from './lib/sesion'
import { ProveedorAvisos } from './lib/avisos'
import { useRuta } from './lib/ruta'
import { Ingreso } from './pantallas/Ingreso'
import { Hoy } from './pantallas/Hoy'
import type { ItemNav } from './pantallas/Marco'

function items(contadorHoy: number): ItemNav[] {
  return [{ id: 'hoy', texto: 'Hoy', icono: 'hoy', contador: contadorHoy }]
}

function Pantallas() {
  const ruta = useRuta()
  switch (ruta.pantalla) {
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
