import { useEffect, useMemo, useState, type CSSProperties } from 'react'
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

interface Miembro { persona_id: string; rol: Rol; jefe_directo_id: string | null; personas: { nombre: string; correo: string } | null }
const ROL = { jefe: 'Jefe', supervisor: 'Supervisor', empleado: 'Empleado' } as const
const ABIERTAS = ['pendiente', 'en_curso', 'esperando', 'en_revision']

/** Mi equipo: qué tiene cada uno y qué falta. Sin porcentajes ni rankings; los puntos de carga los ven jefe y supervisor. */
export function Equipo({ items, tareaAbierta }: { items: (n: number) => ItemNav[]; tareaAbierta: string | null }) {
  const { areaId, areaNombre, rol, empresaPorId } = useSesion()
  const { tareas, cronometro, recargar } = useTareas({ soloMias: false })
  const [miembros, setMiembros] = useState<Miembro[]>([])
  const [abierto, setAbierto] = useState<string | null>(null)
  const hoy = hoyISO()

  useEffect(() => {
    supabase.from('membresias').select('persona_id, rol, jefe_directo_id, personas!membresias_persona_id_fkey(nombre, correo)').eq('area_id', areaId).is('hasta', null)
      .then(({ data }) => setMiembros(((data ?? []) as unknown as Miembro[]).sort((a, b) => (a.personas?.nombre ?? '').localeCompare(b.personas?.nombre ?? '', 'es'))))
  }, [areaId])

  const porPersona = useMemo(() => {
    const m = new Map<string, Tarea[]>(); for (const t of tareas ?? []) { const l = m.get(t.responsable_id) ?? []; l.push(t); m.set(t.responsable_id, l) } return m
  }, [tareas])

  return (
    <Marco items={items(0)} activo="equipo" seccion={areaNombre} titulo="Mi equipo" alCrear={recargar}>
      {rol === 'empleado' ? <div className="lista"><div className="vacio">Esta pantalla es para quien tiene gente a cargo.</div></div> : (
        <div className="lista cascada">
          <div className="fila fila-equipo encabezado-tabla" aria-hidden="true">
            <span>Persona</span><span>Pendientes</span><span>En curso</span><span>Esperando</span><span>Vencidas</span><span>Terminadas</span><span>Carga</span><span />
          </div>
          {miembros.map((mb, i) => {
            const ts = porPersona.get(mb.persona_id) ?? []
            const ab = ts.filter(t => ABIERTAS.includes(t.estado))
            const venc = ab.filter(t => estadoVisible(t, hoy) === 'vencida').length
            const puntos = ab.reduce((s, t) => s + t.peso, 0)
            const esta = abierto === mb.persona_id
            return (
              <div key={mb.persona_id} style={{ '--i': i } as CSSProperties}>
                <button className="fila fila-equipo" onClick={() => setAbierto(esta ? null : mb.persona_id)} aria-expanded={esta}>
                  <span className="persona"><Avatar nombre={mb.personas?.nombre ?? '?'} /><span><strong>{mb.personas?.nombre}</strong><span className="texto-3">{ROL[mb.rol]}</span></span></span>
                  <span className="num">{ts.filter(t => t.estado === 'pendiente').length}</span>
                  <span className="num">{ts.filter(t => t.estado === 'en_curso').length}</span>
                  <span className="num">{ts.filter(t => t.estado === 'esperando').length}</span>
                  <span className={`num ${venc ? 'tarde' : ''}`}>{venc}</span>
                  <span className="num">{ts.filter(t => t.estado === 'terminada').length}</span>
                  <span className="num" title="Puntos de las tareas abiertas">{puntos} pts</span>
                  <Icono n="flecha" t={16} className={`ir giro ${esta ? 'abierto' : ''}`} />
                </button>
                {esta && (
                  <div className="equipo-detalle entra-medio">
                    {ab.length === 0 ? <span className="texto-3">No tiene tareas abiertas.</span> : ab.sort((a, b) => (a.vence_el ?? '9').localeCompare(b.vence_el ?? '9')).map(t => {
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
            )
          })}
        </div>
      )}
      {tareaAbierta && <Ficha id={tareaAbierta} cerrar={() => ir('equipo')} alCambiar={recargar} cronometroEn={cronometro?.tarea_id ?? null} />}
    </Marco>
  )
}
