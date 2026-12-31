import { useCallback, useEffect, useState } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { ir, irBaja } from '../lib/ruta'
import { fechaHora, hoyISO } from '../lib/fechas'
import { Marco } from './Marco'
import { Icono } from '../ui/Icono'

interface Aviso { id: string; motivo: string; tarea_id: string | null; baja_id: string | null; creado_el: string; leido_el: string | null; pospuesto_hasta: string | null; pospuesto_por_novedad: boolean }
/** Fecha ISO de dentro de n días (para posponer). */
const enDias = (n: number) => { const d = new Date(`${hoyISO()}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
const lunes = () => { const d = new Date(`${hoyISO()}T12:00:00`); const falta = ((8 - d.getDay()) % 7) || 7; return enDias(falta) }
const fecha = (iso: string) => { const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}` }

/** Bandeja: avisos del tablero (hallazgos, cambios de clave, devoluciones) para cada uno. */
export function Bandeja() {
  const { persona, areaNombre, rol } = useSesion()
  const { avisar } = useAvisos()
  const [lista, setLista] = useState<Aviso[] | null>(null)
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('avisos').select('id, motivo, tarea_id, baja_id, creado_el, leido_el, pospuesto_hasta, pospuesto_por_novedad').eq('persona_id', persona.id).order('creado_el', { ascending: false }).limit(200)
    if (error) avisar(textoError(error), 'error'); else setLista((data ?? []) as Aviso[])
  }, [persona.id, avisar])
  useEffect(() => { cargar() }, [cargar])
  async function leer(ids: string[]) {
    if (!ids.length) return
    const { error } = await supabase.from('avisos').update({ leido_el: new Date().toISOString() }).in('id', ids)
    if (error) avisar(textoError(error), 'error'); else cargar()
  }
  async function posponer(a: Aviso, opcion: string) {
    if (!opcion) return
    const args = opcion === 'novedad' ? { p_aviso: a.id, p_hasta: null, p_por_novedad: true }
      : opcion === 'mostrar' ? { p_aviso: a.id, p_hasta: null, p_por_novedad: false } : { p_aviso: a.id, p_hasta: opcion, p_por_novedad: false }
    const { error } = await supabase.rpc('posponer_aviso', args)
    if (error) { avisar(textoError(error), 'error'); return }
    avisar(opcion === 'mostrar' ? 'Aviso de vuelta en la Bandeja' : opcion === 'novedad' ? 'Pospuesto hasta que haya una novedad en la tarea' : `Pospuesto hasta el ${fecha(opcion)}`); cargar()
  }
  const hoy = hoyISO()
  const pospuesto = (a: Aviso) => a.pospuesto_por_novedad || (!!a.pospuesto_hasta && a.pospuesto_hasta > hoy)
  const visibles = (lista ?? []).filter(a => !pospuesto(a))
  const pospuestos = (lista ?? []).filter(pospuesto)
  const nuevos = visibles.filter(a => !a.leido_el)
  return (
    <Marco activo="bandeja" seccion={areaNombre} titulo="Bandeja"
      acciones={nuevos.length ? <button className="btn btn-secundario" onClick={() => leer(nuevos.map(a => a.id))}>Marcar todo como leído</button> : undefined}>
      <div className="aviso-linea"><Icono n="bandeja" />Acá llegan los avisos del tablero. Crear tareas desde un correo de Outlook está diseñado pero apagado: necesita una casilla propia.</div>
      <div className="lista cascada">
        {lista && visibles.length === 0 && pospuestos.length > 0 && <div className="vacio"><strong>Nada para hoy.</strong><span>Tenés avisos pospuestos más abajo.</span></div>}
        {lista && lista.length === 0 && <div className="vacio"><strong>No tenés avisos.</strong><span>Cuando alguien cargue un hallazgo en tus tareas, cambie una clave compartida o deje el área, aparece acá.</span></div>}
        {visibles.map(a => (
          <div key={a.id} className={`nota ${a.leido_el ? '' : 'no-leido'}`}>
            <span className={`punto-aviso ${a.leido_el ? '' : 'activo'}`} aria-hidden="true" />
            <div className="nota-texto"><p>{a.motivo}</p><span className="texto-3">{fechaHora(a.creado_el)}</span></div>
            <div className="fila-botones">
              {a.baja_id && (rol === 'jefe' || persona.es_admin) && <button className="btn btn-secundario btn-chico" onClick={() => { leer([a.id]); irBaja(a.baja_id) }}>Repartir</button>}
              {a.baja_id && rol !== 'jefe' && !persona.es_admin && a.motivo.startsWith('Te pasaron') && <button className="btn btn-secundario btn-chico" onClick={() => { leer([a.id]); ir('hoy') }}>Ver mis tareas</button>}
              {a.tarea_id && <button className="btn btn-secundario btn-chico" onClick={() => { leer([a.id]); ir('hoy', a.tarea_id) }}>Ver tarea</button>}
              <select className="input" style={{ height: 30, maxWidth: 150 }} aria-label="Posponer el aviso" value="" onChange={e => void posponer(a, e.target.value)}>
                <option value="">Posponer</option><option value={enDias(1)}>Hasta mañana</option><option value={lunes()}>Hasta el lunes</option><option value={enDias(7)}>Una semana</option>
                {a.tarea_id && <option value="novedad">Hasta una novedad</option>}
              </select>
              {!a.leido_el && <button className="btn btn-silencioso btn-chico" onClick={() => leer([a.id])}>Leído</button>}
            </div>
          </div>
        ))}
      </div>
      {pospuestos.length > 0 && <details className="seccion plegable"><summary className="seccion-titulo"><Icono n="flecha" t={14} /><h2>Pospuestos</h2><span className="cuenta">{pospuestos.length}</span></summary>
        <div className="lista">{pospuestos.map(a => (
          <div key={a.id} className="nota"><div className="nota-texto"><p className="texto-2">{a.motivo}</p>
            <span className="texto-3">{a.pospuesto_por_novedad ? 'Hasta que haya una novedad en la tarea' : `Hasta el ${fecha(a.pospuesto_hasta!)}`}</span></div>
            <div className="fila-botones"><button className="btn btn-silencioso btn-chico" onClick={() => void posponer(a, 'mostrar')}>Mostrar ahora</button></div></div>))}</div></details>}
    </Marco>
  )
}
