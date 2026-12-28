import { useMemo, type CSSProperties } from 'react'
import { useSesion } from '../lib/sesion'
import { horas, useMinutos, useTareas } from '../lib/datos'
import { ambiente, estadoVisible } from '../lib/ambientes'
import { hoyISO } from '../lib/fechas'
import { ir } from '../lib/ruta'
import { Marco, type ItemNav } from './Marco'

/** Resumen para el jefe: cómo viene cada empresa en el mes. Solo jefe. */
export function Resumen({ items }: { items: (n: number) => ItemNav[] }) {
  const { areaNombre, empresas, periodos, rol } = useSesion()
  const { tareas } = useTareas({ soloMias: false })
  const p = periodos[0]; const hoy = hoyISO()
  // Del mes = las que pertenecen a este mes. Las que vienen sin terminar de un mes anterior cuentan para su mes.
  const delMes = (tareas ?? []).filter(t => t.mes_trabajo_id === p?.id && t.estado !== 'anulada')
  const anteriores = (tareas ?? []).filter(t => t.mes_trabajo_id !== p?.id && !['terminada', 'anulada'].includes(t.estado))
  const minutos = useMinutos(delMes.map(t => t.id))
  const porEmpresa = useMemo(() => empresas.map(e => {
    const ts = delMes.filter(t => t.empresa_id === e.id)
    return { e, total: ts.length, hechas: ts.filter(t => t.estado === 'terminada').length, curso: ts.filter(t => t.estado === 'en_curso').length,
      vencidas: ts.filter(t => estadoVisible(t, hoy) === 'vencida').length, otroMes: anteriores.filter(t => t.empresa_id === e.id).length,
      min: ts.reduce((s, t) => s + (minutos.get(t.id) ?? 0), 0) }
  }).filter(x => x.total > 0), [delMes, anteriores, empresas, minutos, hoy])
  if (rol !== 'jefe') return <Marco items={items(0)} activo="resumen" seccion={areaNombre} titulo="Resumen"><div className="lista"><div className="vacio">El resumen es para el jefe del área.</div></div></Marco>
  const tot = delMes.length, hechas = delMes.filter(t => t.estado === 'terminada').length
  return (
    <Marco items={items(0)} activo="resumen" seccion={areaNombre} titulo="Resumen para tu jefe"
      acciones={<button className="btn btn-secundario" onClick={() => ir('carga')}>Ver carga de trabajo</button>}>
      <div className="resumen-dia entra-marcado">
        <div className="dato"><strong>{hechas}<span className="texto-3"> / {tot}</span></strong><span>Tareas terminadas del mes</span></div>
        <div className="dato"><strong>{tot ? Math.round(100 * hechas / tot) : 0}%</strong><span>Avance del área</span></div>
        <div className={`dato ${delMes.some(t => estadoVisible(t, hoy) === 'vencida') ? 'alerta' : ''}`}><strong>{delMes.filter(t => estadoVisible(t, hoy) === 'vencida').length}</strong><span>Vencidas</span></div>
        <div className="dato"><strong>{horas([...minutos.values()].reduce((a, b) => a + b, 0))}</strong><span>Registradas con cronómetro</span></div>
        {anteriores.length > 0 && <div className="dato" title="Cuando se terminan, cuentan para el mes al que pertenecen"><strong>{anteriores.length}</strong><span>Sin terminar de {[...new Set(anteriores.map(t => t.mes_trabajo_nombre))].join(' y ')}</span></div>}
      </div>
      <div className="tarjetas-empresa cascada">
        {porEmpresa.map(({ e, total, hechas, curso, vencidas, otroMes, min }, i) => {
          const a = ambiente(e.color); const pct = total ? hechas / total : 0
          return (
            <div key={e.id} className="tarjeta tarjeta-empresa" style={{ '--i': i, borderTop: `3px solid ${a.color}` } as CSSProperties}>
              <strong style={{ color: a.oscuro }}>{e.nombre}</strong>
              <div className="barra-empresa"><span style={{ width: `${pct * 100}%`, background: a.color }} /></div>
              <span className="texto-2">{hechas} de {total} terminadas · {Math.round(pct * 100)}%</span>
              <div className="mini-datos">
                <span><b>{curso}</b> en curso</span><span className={vencidas ? 'tarde' : ''}><b>{vencidas}</b> vencidas</span>
                <span><b>{otroMes}</b> de meses anteriores</span><span><b>{horas(min)}</b> registradas</span>
              </div>
            </div>
          )
        })}
      </div>
    </Marco>
  )
}
