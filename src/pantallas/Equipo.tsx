import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useSesion } from '../lib/sesion'
import { useTareas } from '../lib/datos'
import { supabase } from '../lib/supabase'
import { ir } from '../lib/ruta'
import { ambiente, estadoVisible } from '../lib/ambientes'
import { cuandoVence, hoyISO } from '../lib/fechas'
import type { Rol, Tarea } from '../lib/tipos'
import { Avatar, ChipEstado } from '../ui/piezas'
import { Icono } from '../ui/Icono'
import { Marco, type ItemNav } from './Marco'
import { Ficha } from './Ficha'
import { ordenEs } from '../lib/texto'

interface Miembro { persona_id: string; rol: Rol; jefe_directo_id: string | null; personas: { nombre: string; correo: string } | null }
const ROL = { jefe: 'Jefe', supervisor: 'Supervisor', empleado: 'Empleado' } as const
const ABIERTAS = ['pendiente', 'en_curso', 'esperando', 'en_revision']

/** Mi equipo: qué tiene cada uno y qué falta. Sin porcentajes ni rankings; los puntos de carga los ven jefe y supervisor. */
export function Equipo({ items, tareaAbierta }: { items: (n: number) => ItemNav[]; tareaAbierta: string | null }) {
  const { areaId, areaNombre, rol, empresaPorId, persona } = useSesion()
  const { tareas, cronometro, recargar } = useTareas({ soloMias: false })
  const [miembros, setMiembros] = useState<Miembro[]>([])
  const [abierto, setAbierto] = useState<string | null>(null)
  const hoy = hoyISO()

  useEffect(() => {
    supabase.from('membresias').select('persona_id, rol, jefe_directo_id, personas!membresias_persona_id_fkey(nombre, correo)').eq('area_id', areaId).is('hasta', null)
      .then(({ data }) => setMiembros(((data ?? []) as unknown as Miembro[]).sort((a, b) => ordenEs(a.personas?.nombre ?? '', b.personas?.nombre ?? ''))))
  }, [areaId])

  const porPersona = useMemo(() => {
    const m = new Map<string, Tarea[]>(); for (const t of tareas ?? []) { const l = m.get(t.responsable_id) ?? []; l.push(t); m.set(t.responsable_id, l) } return m
  }, [tareas])

  // Organigrama: cada persona con la gente que tiene a cargo debajo. El jefe ve toda el área;
  // el supervisor, su rama (él y quienes dependen de él, directa o indirectamente).
  const { raices, hijos } = useMemo(() => {
    const ids = new Set(miembros.map(m => m.persona_id))
    const hijos = new Map<string, Miembro[]>()
    for (const m of miembros) if (m.jefe_directo_id && ids.has(m.jefe_directo_id)) { const l = hijos.get(m.jefe_directo_id) ?? []; l.push(m); hijos.set(m.jefe_directo_id, l) }
    const orden = (a: Miembro, b: Miembro) => (hijos.has(b.persona_id) ? 1 : 0) - (hijos.has(a.persona_id) ? 1 : 0) || ordenEs(a.personas?.nombre ?? '', b.personas?.nombre ?? '')
    for (const l of hijos.values()) l.sort(orden)
    const yo = miembros.find(m => m.persona_id === persona.id)
    const raices = rol === 'jefe' ? miembros.filter(m => !m.jefe_directo_id || !ids.has(m.jefe_directo_id)).sort(orden) : yo ? [yo] : []
    return { raices, hijos }
  }, [miembros, rol, persona.id])

  const cuentas = (id: string) => {
    const ts = porPersona.get(id) ?? []
    const ab = ts.filter(t => ABIERTAS.includes(t.estado))
    return { ts, ab, venc: ab.filter(t => estadoVisible(t, hoy) === 'vencida').length, puntos: ab.reduce((s, t) => s + t.peso, 0) }
  }
  const rama = (id: string): string[] => (hijos.get(id) ?? []).flatMap(h => [h.persona_id, ...rama(h.persona_id)])
  let indice = 0

  // Se arma con una función (no un componente adentro de otro): así React no vuelve a crear cada fila
  // en cada cambio, y el foco y las animaciones no se pierden al abrir a una persona.
  function nodo(mb: Miembro, nivel: number) {
    const { ts, ab, venc, puntos } = cuentas(mb.persona_id)
    const esta = abierto === mb.persona_id
    const aCargo = hijos.get(mb.persona_id) ?? []
    const equipo = rama(mb.persona_id).map(cuentas)
    const vencEquipo = equipo.reduce((s, c) => s + c.venc, 0)
    const i = indice++
    return (
      <Fragment key={mb.persona_id}>
        <div style={{ '--i': i, '--nivel': nivel } as CSSProperties} className={`nodo-equipo ${nivel > 0 ? 'con-guia' : ''}`}>
          <button className="fila fila-equipo" onClick={() => setAbierto(esta ? null : mb.persona_id)} aria-expanded={esta}>
            <span className="persona"><Avatar nombre={mb.personas?.nombre ?? '?'} />
              <span><strong>{mb.personas?.nombre}{mb.persona_id === persona.id && <span className="texto-3"> · vos</span>}</strong>
                <span className="texto-3">{ROL[mb.rol]}{aCargo.length > 0 && ` · equipo de ${equipo.length} · ${equipo.reduce((s, c) => s + c.puntos, 0)} pts`}
                  {vencEquipo > 0 && <span className="tarde"> · {vencEquipo} {vencEquipo === 1 ? 'vencida' : 'vencidas'}</span>}</span></span></span>
            <span className="num" data-etiqueta="Pend.">{ts.filter(t => t.estado === 'pendiente').length}</span>
            <span className="num" data-etiqueta="Curso">{ts.filter(t => t.estado === 'en_curso').length}</span>
            <span className="num" data-etiqueta="Esper.">{ts.filter(t => t.estado === 'esperando').length}</span>
            <span className={`num ${venc ? 'tarde' : ''}`} data-etiqueta="Venc.">{venc}</span>
            <span className="num" data-etiqueta="Term.">{ts.filter(t => t.estado === 'terminada').length}</span>
            <span className="num" data-etiqueta="Carga" title="Puntos de las tareas abiertas">{puntos} pts</span>
            <Icono n="flecha" t={16} className={`ir giro ${esta ? 'abierto' : ''}`} />
          </button>
          {esta && (
            <div className="equipo-detalle entra-medio">
              {ab.length === 0 ? <span className="texto-3">No tiene tareas abiertas.</span> : [...ab].sort((a, b) => (a.vence_el ?? '9').localeCompare(b.vence_el ?? '9')).map(t => {
                const e = t.empresa_id ? empresaPorId.get(t.empresa_id) : undefined
                return (
                  <button key={t.id} className="equipo-tarea" onClick={() => ir('equipo', t.id)}>
                    <span className="punto" style={{ background: ambiente(e?.color).color }} />
                    <ChipEstado estado={estadoVisible(t, hoy)} chico />
                    <span className="nombre-corto">{t.nombre}</span>
                    <span className="texto-3">{t.vence_el ? cuandoVence(t.vence_el, hoy) : 'Sin fecha'}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
        {nivel < 4 && aCargo.map(h => nodo(h, nivel + 1))}
      </Fragment>
    )
  }

  return (
    <Marco items={items(0)} activo="equipo" seccion={areaNombre} titulo="Mi equipo" alCrear={recargar}>
      {rol === 'empleado' ? <div className="lista"><div className="vacio">Esta pantalla es para quien tiene gente a cargo.</div></div> : (
        <div className="lista cascada organigrama">
          <div className="fila fila-equipo encabezado-tabla" aria-hidden="true">
            <span>Persona</span><span>Pendientes</span><span>En curso</span><span>Esperando</span><span>Vencidas</span><span>Terminadas</span><span>Carga</span><span />
          </div>
          {raices.map(mb => nodo(mb, 0))}
          {rol !== 'jefe' && raices.length > 0 && !hijos.has(raices[0]!.persona_id) && <div className="vacio">Todavía no tenés personas a cargo. Las asigna tu jefe en Administración.</div>}
        </div>
      )}
      {tareaAbierta && <Ficha id={tareaAbierta} cerrar={() => ir('equipo')} alCambiar={recargar} cronometroEn={cronometro?.tarea_id ?? null} />}
    </Marco>
  )
}
