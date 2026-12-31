import { useMemo, type CSSProperties } from 'react'
import { useSesion } from '../lib/sesion'
import { useMiembros, useTareas } from '../lib/datos'
import { ir } from '../lib/ruta'
import { fechaLarga, hoyISO } from '../lib/fechas'
import { estadoVisible, periodoEnCurso } from '../lib/estados'
import type { Tarea } from '../lib/tipos'
import { Marco } from './Marco'
import { Ficha } from './Ficha'
import { useGlobo } from '../ui/Globo'
import { ChipEstado, EtiquetaEmpresa, Vacio } from '../ui/piezas'

const DIAS = ['D', 'L', 'M', 'M', 'J', 'V', 'S']
/** Mapa del mes: cuánta carga vence cada día y por persona, para planificar los cierres. */
export function Mapa({ tareaAbierta }: { tareaAbierta: string | null }) {
  const { areaNombre, periodos, rol, persona, empresaPorId } = useSesion()
  const { disparador, globo } = useGlobo()
  const { tareas, cronometro, recargar } = useTareas({ soloMias: rol === 'empleado' })
  const miembros = useMiembros()
  const p = periodoEnCurso(periodos)
  const hoy = hoyISO()
  const dias = p ? new Date(Date.UTC(p.anio, p.mes, 0)).getUTCDate() : 30
  const gente = rol === 'empleado' ? miembros.filter(m => m.persona_id === persona.id) : miembros
  const celdas = useMemo(() => {
    const m = new Map<string, { puntos: number; n: number; tareas: Tarea[] }>()
    for (const t of tareas ?? []) {
      if (t.estado === 'anulada' || t.periodo_id !== p?.id) continue
      const d = t.vence_el && t.vence_el.startsWith(`${p.anio}-${String(p.mes).padStart(2, '0')}`) ? Number(t.vence_el.slice(8, 10)) : 0
      const k = `${t.responsable_id}|${d}`; const c = m.get(k) ?? { puntos: 0, n: 0, tareas: [] }; c.puntos += t.peso; c.n++; c.tareas.push(t); m.set(k, c)
    }
    return m
  }, [tareas, p?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const max = Math.max(1, ...[...celdas.entries()].filter(([k]) => !k.endsWith('|0')).map(([, v]) => v.puntos))
  /** Mini resumen del cuadro: qué tareas son, de qué empresa y cómo están. */
  const resumen = (nombre: string, dia: number) => () => {
    const c = celdas.get(`${nombre}|${dia}`); if (!c || !p) return null
    const quien = gente.find(g => g.persona_id === nombre)?.personas?.nombre ?? ''
    const cuando = dia ? fechaLarga(`${p.anio}-${String(p.mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`) : 'sin fecha o con vencimiento en otro mes'
    const orden = [...c.tareas].sort((a, b) => Number(a.estado === 'terminada') - Number(b.estado === 'terminada') || b.peso - a.peso)
    return (
      <div className="globo-tareas">
        <div className="globo-cabecera"><strong>{quien}</strong><span>{cuando}</span></div>
        <span className="texto-3">{c.n} {c.n === 1 ? 'tarea' : 'tareas'} · {c.puntos} {c.puntos === 1 ? 'punto' : 'puntos'}</span>
        <ul>{orden.slice(0, 6).map(t => (
          <li key={t.id}><span className="globo-nombre">{t.nombre}</span><EtiquetaEmpresa empresa={t.empresa_id ? empresaPorId.get(t.empresa_id) : undefined} /><ChipEstado estado={estadoVisible(t, hoy)} chico /></li>
        ))}</ul>
        {orden.length > 6 && <span className="texto-3">y {orden.length - 6} más</span>}
      </div>
    )
  }
  if (!p) return <Marco activo="mapa" seccion={areaNombre} titulo="Mapa del mes"><Vacio titulo="No hay mes abierto." texto="El mes se abre solo el día 1. Mientras tanto, lo de cada día está en Hoy." accion={{ texto: 'Ir a Hoy', hacer: () => ir('hoy') }} /></Marco>
  return (
    <Marco activo="mapa" seccion={areaNombre} titulo="Mapa del mes" alCrear={recargar}>
      <p className="texto-2">Cada cuadro muestra los puntos de las tareas que vencen ese día; pasá el cursor por encima para ver cuáles son. Las tareas sin fecha, o que vencen en otro mes (por ejemplo, las que vienen sin terminar de un mes anterior), quedan en la última columna.</p>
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
              return <span key={i} className={`mapa-celda ${finde ? 'finde' : ''} ${c ? 'con-tareas' : ''}`} tabIndex={c ? 0 : undefined}
                aria-label={c ? `${m.personas?.nombre}, día ${i + 1}: ${c.n} ${c.n === 1 ? 'tarea' : 'tareas'}, ${c.puntos} puntos` : undefined}
                {...(c ? disparador(`${m.persona_id}|${i + 1}`, resumen(m.persona_id, i + 1)) : {})}
                style={c ? { background: `color-mix(in srgb, var(--tinta) ${Math.round(15 + 70 * c.puntos / max)}%, transparent)`, color: c.puntos / max > .5 ? 'var(--blanco)' : 'var(--tinta)' } : undefined}>{c ? c.puntos : ''}</span>
            })}
            {(() => { const c = celdas.get(`${m.persona_id}|0`); return (
              <span className={`mapa-celda sin-fecha ${c ? 'con-tareas' : ''}`} tabIndex={c ? 0 : undefined}
                aria-label={c ? `${m.personas?.nombre}, sin fecha: ${c.n} ${c.n === 1 ? 'tarea' : 'tareas'}, ${c.puntos} puntos` : undefined}
                {...(c ? disparador(`${m.persona_id}|0`, resumen(m.persona_id, 0)) : {})}>{c?.puntos ?? ''}</span>) })()}
          </div>
        ))}
      </div>
      {globo}
      {tareaAbierta && <Ficha id={tareaAbierta} cerrar={() => ir('mapa')} alCambiar={recargar} cronometroEn={cronometro?.tarea_id ?? null} />}
    </Marco>
  )
}
