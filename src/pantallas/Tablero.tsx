import { useEffect, useState, type CSSProperties } from 'react'
import { useSesion } from '../lib/sesion'
import { useTareas } from '../lib/datos'
import { supabase } from '../lib/supabase'
import { ir } from '../lib/ruta'
import { ambiente, estadoVisible, varsAmbiente } from '../lib/ambientes'
import { cuandoVence, hoyISO } from '../lib/fechas'
import type { EstadoTarea, Tarea } from '../lib/tipos'
import { ChipEstado, EtiquetaEmpresa, Progreso, Avatar } from '../ui/piezas'
import { Marco, type ItemNav } from './Marco'
import { Ficha } from './Ficha'

const COLUMNAS: { estado: EstadoTarea; titulo: string }[] = [
  { estado: 'pendiente', titulo: 'Pendientes' },
  { estado: 'en_curso', titulo: 'En curso' },
  { estado: 'esperando', titulo: 'Esperando a otro' },
  { estado: 'en_revision', titulo: 'En revisión' },
  { estado: 'terminada', titulo: 'Terminadas' },
]

export function Tablero({ items, tareaAbierta }: { items: (n: number) => ItemNav[]; tareaAbierta: string | null }) {
  const { persona, rol, empresas, empresaPorId, areaNombre } = useSesion()
  const veEquipo = rol !== 'empleado'
  const [todo, setTodo] = useState(veEquipo)
  const { tareas, avance, cronometro, recargar } = useTareas({ soloMias: !todo })
  const [filtro, setFiltro] = useState<string | null>(null)
  const [personas, setPersonas] = useState<Map<string, string>>(new Map())
  const hoy = hoyISO()

  useEffect(() => {
    if (!todo) return
    supabase.from('personas').select('id, nombre').then(({ data }) =>
      setPersonas(new Map((data ?? []).map((p: { id: string; nombre: string }) => [p.id, p.nombre]))))
  }, [todo])

  const visibles = (tareas ?? []).filter(t => !filtro || t.empresa_id === filtro)
  const mias = (tareas ?? []).filter(t => t.responsable_id === persona.id && ['pendiente', 'en_curso', 'esperando', 'en_revision'].includes(t.estado)).length
  const emp = filtro ? empresaPorId.get(filtro) : undefined
  const amb = emp ? ambiente(emp.color) : null

  return (
    <Marco items={items(mias)} activo="tablero" seccion={areaNombre} titulo={emp ? `Tablero · ${emp.nombre}` : 'Tablero'}
      estilo={varsAmbiente(amb)} conAmbiente={!!amb} alCrear={recargar}
      acciones={veEquipo ? (
        <div className="segmentado" role="group" aria-label="Qué tareas ver">
          <button className={!todo ? 'activo' : ''} onClick={() => setTodo(false)}>Mías</button>
          <button className={todo ? 'activo' : ''} onClick={() => setTodo(true)}>{rol === 'jefe' ? 'Todo el área' : 'Mi equipo'}</button>
        </div>) : undefined}>
      <div className="filtros" role="toolbar" aria-label="Filtrar por empresa">
        <button className={`filtro ${!filtro ? 'activo' : ''}`} onClick={() => setFiltro(null)}>Todas</button>
        {empresas.map(e => (
          <button key={e.id} className={`filtro ${filtro === e.id ? 'activo' : ''}`} onClick={() => setFiltro(filtro === e.id ? null : e.id)}
            style={filtro === e.id ? { background: ambiente(e.color).color, borderColor: ambiente(e.color).color, color: ambiente(e.color).sobre } : undefined}>
            <span className="punto" style={{ background: filtro === e.id ? ambiente(e.color).sobre : ambiente(e.color).color }} />{e.nombre}
          </button>
        ))}
      </div>
      {tareas === null ? <div className="lista"><div className="vacio">Cargando…</div></div> : (
        <div className="kanban cascada" key={`${todo}-${filtro}`}>
          {COLUMNAS.map((c, i) => {
            const ts = visibles.filter(t => t.estado === c.estado).sort(orden(hoy))
            return (
              <section key={c.estado} className="kanban-columna" style={{ '--i': i } as CSSProperties} aria-label={c.titulo}>
                <header><h2>{c.titulo}</h2><span className="cuenta">{ts.length}</span></header>
                <div className="kanban-lista">
                  {ts.length === 0 && <span className="texto-3 kanban-vacio">Nada acá.</span>}
                  {ts.map(t => <TarjetaTarea key={t.id} t={t} hoy={hoy} avance={avance.get(t.id)} abierta={tareaAbierta === t.id}
                    responsable={todo ? personas.get(t.responsable_id) : undefined} />)}
                </div>
              </section>
            )
          })}
        </div>
      )}
      {tareaAbierta && <Ficha id={tareaAbierta} cerrar={() => ir('tablero')} alCambiar={recargar} cronometroEn={cronometro?.tarea_id ?? null} />}
    </Marco>
  )
}

function orden(hoy: string) {
  return (a: Tarea, b: Tarea) => Number(estadoVisible(b, hoy) === 'vencida') - Number(estadoVisible(a, hoy) === 'vencida')
    || Number(b.urgente) - Number(a.urgente) || (a.vence_el ?? '9').localeCompare(b.vence_el ?? '9') || a.nombre.localeCompare(b.nombre, 'es')
}

function TarjetaTarea({ t, hoy, avance, abierta, responsable }: { t: Tarea; hoy: string; avance?: { hechos: number; total: number }; abierta: boolean; responsable?: string }) {
  const { empresaPorId } = useSesion()
  const emp = t.empresa_id ? empresaPorId.get(t.empresa_id) : undefined
  const est = estadoVisible(t, hoy)
  return (
    <button className={`tarjeta-tarea ${abierta ? 'seleccionada' : ''}`} onClick={() => ir('tablero', t.id)}>
      <span className="franja" style={{ background: ambiente(emp?.color).color }} aria-hidden="true" />
      <span className="tt-arriba"><EtiquetaEmpresa empresa={emp} />{(est === 'vencida' || est === 'por_vencer') && <ChipEstado estado={est} chico />}</span>
      <strong>{t.nombre}</strong>
      <span className="tt-meta">
        {t.de_otro_mes && <span className="insignia insignia-otro-mes">De {t.mes_origen_nombre}</span>}
        {t.urgente && <span className="insignia insignia-urgente">Urgente</span>}
        {t.estado === 'esperando' && t.esperando_a && <span className="texto-3">Esperando a {t.esperando_a}</span>}
      </span>
      <span className="tt-abajo">
        {avance ? <Progreso hechos={avance.hechos} total={avance.total} /> : <span />}
        <span className={`texto-3 ${est === 'vencida' ? 'tarde' : ''}`}>{t.estado === 'terminada' ? (t.resultado === 'en_cero' ? 'En cero' : 'Hecha') : t.vence_el ? cuandoVence(t.vence_el, hoy) : 'Sin fecha'}</span>
        {responsable && <span title={responsable}><Avatar nombre={responsable} t={22} /></span>}
      </span>
    </button>
  )
}
