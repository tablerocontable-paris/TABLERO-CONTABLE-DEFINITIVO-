import { useCallback, useEffect, useState } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../lib/avisos'
import { ir, irBaja } from '../lib/ruta'
import { fechaHora } from '../lib/fechas'
import { Marco, type ItemNav } from './Marco'
import { Icono } from '../ui/Icono'

interface Aviso { id: string; motivo: string; tarea_id: string | null; baja_id: string | null; creado_el: string; leido_el: string | null }

/** Bandeja: avisos del tablero (hallazgos, cambios de clave, devoluciones) para cada uno. */
export function Bandeja({ items }: { items: (n: number) => ItemNav[] }) {
  const { persona, areaNombre, rol } = useSesion()
  const { avisar } = useAvisos()
  const [lista, setLista] = useState<Aviso[] | null>(null)
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('avisos').select('id, motivo, tarea_id, baja_id, creado_el, leido_el').eq('persona_id', persona.id).order('creado_el', { ascending: false }).limit(200)
    if (error) avisar(textoError(error), 'error'); else setLista((data ?? []) as Aviso[])
  }, [persona.id, avisar])
  useEffect(() => { cargar() }, [cargar])
  async function leer(ids: string[]) {
    if (!ids.length) return
    const { error } = await supabase.from('avisos').update({ leido_el: new Date().toISOString() }).in('id', ids)
    if (error) avisar(textoError(error), 'error'); else cargar()
  }
  const nuevos = (lista ?? []).filter(a => !a.leido_el)
  return (
    <Marco items={items(0)} activo="bandeja" seccion={areaNombre} titulo="Bandeja"
      acciones={nuevos.length ? <button className="btn btn-secundario" onClick={() => leer(nuevos.map(a => a.id))}>Marcar todo como leído</button> : undefined}>
      <div className="aviso-linea"><Icono n="bandeja" />Acá llegan los avisos del tablero. Crear tareas desde un correo de Outlook está diseñado pero apagado: necesita una casilla propia.</div>
      <div className="lista cascada">
        {lista && lista.length === 0 && <div className="vacio"><strong>No tenés avisos.</strong><span>Cuando alguien cargue un hallazgo en tus tareas, cambie una clave compartida o deje el área, aparece acá.</span></div>}
        {(lista ?? []).map(a => (
          <div key={a.id} className={`nota ${a.leido_el ? '' : 'no-leido'}`}>
            <span className={`punto-aviso ${a.leido_el ? '' : 'activo'}`} aria-hidden="true" />
            <div className="nota-texto"><p>{a.motivo}</p><span className="texto-3">{fechaHora(a.creado_el)}</span></div>
            <div className="fila-botones">
              {a.baja_id && (rol === 'jefe' || persona.es_admin) && <button className="btn btn-secundario btn-chico" onClick={() => { leer([a.id]); irBaja(a.baja_id) }}>Repartir</button>}
              {a.baja_id && rol !== 'jefe' && !persona.es_admin && a.motivo.startsWith('Te pasaron') && <button className="btn btn-secundario btn-chico" onClick={() => { leer([a.id]); ir('hoy') }}>Ver mis tareas</button>}
              {a.tarea_id && <button className="btn btn-secundario btn-chico" onClick={() => { leer([a.id]); ir('hoy', a.tarea_id) }}>Ver tarea</button>}
              {!a.leido_el && <button className="btn btn-silencioso btn-chico" onClick={() => leer([a.id])}>Leído</button>}
            </div>
          </div>
        ))}
      </div>
    </Marco>
  )
}
