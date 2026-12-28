import { useMemo, type CSSProperties } from 'react'
import { useSesion } from '../lib/sesion'
import { useMiembros, useTareas } from '../lib/datos'
import { ir } from '../lib/ruta'
import { hoyISO } from '../lib/fechas'
import { Marco, type ItemNav } from './Marco'
import { Ficha } from './Ficha'

const DIAS = ['D', 'L', 'M', 'M', 'J', 'V', 'S']
/** Mapa del mes: cuánta carga vence cada día y por persona, para planificar los cierres. */
export function Mapa({ items, tareaAbierta }: { items: (n: number) => ItemNav[]; tareaAbierta: string | null }) {
  const { areaNombre, periodos, rol, persona } = useSesion()
  const { tareas, cronometro, recargar } = useTareas({ soloMias: rol === 'empleado' })
  const miembros = useMiembros()
  const p = periodos[0]
  const hoy = hoyISO()
  const dias = p ? new Date(Date.UTC(p.anio, p.mes, 0)).getUTCDate() : 30
  const gente = rol === 'empleado' ? miembros.filter(m => m.persona_id === persona.id) : miembros
  const celdas = useMemo(() => {
    const m = new Map<string, { puntos: number; n: number }>()
    for (const t of tareas ?? []) {
      if (t.estado === 'anulada' || t.periodo_id !== p?.id) continue
      const d = t.vence_el && t.vence_el.startsWith(`${p.anio}-${String(p.mes).padStart(2, '0')}`) ? Number(t.vence_el.slice(8, 10)) : 0
      const k = `${t.responsable_id}|${d}`; const c = m.get(k) ?? { puntos: 0, n: 0 }; c.puntos += t.peso; c.n++; m.set(k, c)
    }
    return m
  }, [tareas, p?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const max = Math.max(1, ...[...celdas.entries()].filter(([k]) => !k.endsWith('|0')).map(([, v]) => v.puntos))
  if (!p) return <Marco items={items(0)} activo="mapa" seccion={areaNombre} titulo="Mapa del mes"><div className="vacio">No hay mes abierto.</div></Marco>
  return (
    <Marco items={items(0)} activo="mapa" seccion={areaNombre} titulo="Mapa del mes" alCrear={recargar}>
      <p className="texto-2">Cada cuadro muestra los puntos de las tareas que vencen ese día. Las tareas sin fecha quedan en la última columna hasta que se carguen los vencimientos.</p>
      <div className="mapa entra-marcado" style={{ '--dias': dias } as CSSProperties}>
        <div className="mapa-fila mapa-cabecera"><span />{Array.from({ length: dias }, (_, i) => {
          const f = new Date(Date.UTC(p.anio, p.mes - 1, i + 1)); const finde = [0, 6].includes(f.getUTCDay())
          const esHoy = `${p.anio}-${String(p.mes).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}` === hoy
          return <span key={i} className={`mapa-dia ${finde ? 'finde' : ''} ${esHoy ? 'hoy' : ''}`}><b>{i + 1}</b>{DIAS[f.getUTCDay()]}</span>
        })}<span className="mapa-dia">Sin<br />fecha</span></div>
        {gente.map(m => (
          <div key={m.persona_id} className="mapa-fila">
            <span className="mapa-persona">{m.personas?.nombre}</span>
            {Array.from({ length: dias }, (_, i) => {
              const c = celdas.get(`${m.persona_id}|${i + 1}`); const f = new Date(Date.UTC(p.anio, p.mes - 1, i + 1)); const finde = [0, 6].includes(f.getUTCDay())
              return <span key={i} className={`mapa-celda ${finde ? 'finde' : ''}`} title={c ? `${c.n} tareas, ${c.puntos} puntos` : ''}
                style={c ? { background: `color-mix(in srgb, var(--tinta) ${Math.round(15 + 70 * c.puntos / max)}%, transparent)`, color: c.puntos / max > .5 ? 'var(--blanco)' : 'var(--tinta)' } : undefined}>{c ? c.puntos : ''}</span>
            })}
            <span className="mapa-celda sin-fecha">{celdas.get(`${m.persona_id}|0`)?.puntos ?? ''}</span>
          </div>
        ))}
      </div>
      {tareaAbierta && <Ficha id={tareaAbierta} cerrar={() => ir('mapa')} alCambiar={recargar} cronometroEn={cronometro?.tarea_id ?? null} />}
    </Marco>
  )
}
