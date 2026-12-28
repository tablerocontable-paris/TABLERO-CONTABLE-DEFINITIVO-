import { useSesion } from '../lib/sesion'
import { horas, useMiembros, useMinutos, useTareas } from '../lib/datos'
import { Marco, type ItemNav } from './Marco'

/** Carga de trabajo: puntos y horas por persona en el mes. Solo jefe. Sirve para repartir, no para comparar personas. */
export function Carga({ items }: { items: (n: number) => ItemNav[] }) {
  const { areaNombre, periodos, rol } = useSesion()
  const { tareas } = useTareas({ soloMias: false })
  const miembros = useMiembros()
  const p = periodos[0]
  const delMes = (tareas ?? []).filter(t => t.periodo_id === p?.id && t.estado !== 'anulada')
  const minutos = useMinutos(delMes.map(t => t.id))
  if (rol !== 'jefe') return <Marco items={items(0)} activo="carga" seccion={areaNombre} titulo="Carga de trabajo"><div className="lista"><div className="vacio">Esta pantalla es para el jefe del área.</div></div></Marco>
  const filas = miembros.map(m => {
    const ts = delMes.filter(t => t.responsable_id === m.persona_id)
    return { m, puntos: ts.reduce((s, t) => s + t.peso, 0), abiertos: ts.filter(t => t.estado !== 'terminada').reduce((s, t) => s + t.peso, 0), n: ts.length, min: ts.reduce((s, t) => s + (minutos.get(t.id) ?? 0), 0) }
  })
  const max = Math.max(1, ...filas.map(f => f.puntos))
  const sinPeso = delMes.filter(t => t.peso === 1).length
  return (
    <Marco items={items(0)} activo="carga" seccion={areaNombre} titulo="Carga de trabajo">
      <p className="texto-2">Puntos = peso de cada tarea (1, 2, 3 o 5), que se carga en el cuestionario de tareas o en el catálogo (lo fijan jefe o supervisor). Las horas salen del cronómetro.</p>
      <div className="lista cascada">
        <div className="fila fila-carga encabezado-tabla" aria-hidden="true"><span>Persona</span><span>Carga del mes</span><span>Puntos</span><span>Abiertos</span><span>Tareas</span><span>Horas</span></div>
        {filas.map(f => (
          <div key={f.m.persona_id} className="fila fila-carga">
            <strong>{f.m.personas?.nombre}</strong>
            <span className="barra-carga"><span className="total" style={{ width: `${100 * f.puntos / max}%` }}><span className="hecho" style={{ width: f.puntos ? `${100 * (f.puntos - f.abiertos) / f.puntos}%` : 0 }} /></span></span>
            <span className="num">{f.puntos}</span><span className="num">{f.abiertos}</span><span className="num">{f.n}</span><span className="num">{horas(f.min)}</span>
          </div>
        ))}
      </div>
      {sinPeso > 0 && <div className="aviso-linea">{sinPeso} tareas tienen peso 1 (el que viene por defecto). Revisá los pesos en el catálogo para que la carga refleje el esfuerzo real.</div>}
    </Marco>
  )
}
