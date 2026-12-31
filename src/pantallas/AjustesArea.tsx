import { useCallback, useEffect, useState } from 'react'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { aImporte } from '../lib/texto'
import { Icono } from '../ui/Icono'
import { useMiembros } from '../lib/datos'

const pesos = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Ajustes de control del área que fija el jefe (Administración): tolerancia de las conciliaciones y revisión por muestreo. */
export function AjustesArea({ areaId }: { areaId: string }) {
  const { avisar } = useAvisos()
  const [tol, setTol] = useState(''); const [muestreo, setMuestreo] = useState('10'); const [leido, setLeido] = useState(false)
  const [enviando, enviar] = useEnvio()
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('ajustes_area').select('tolerancia_conciliacion, muestreo_porcentaje').eq('area_id', areaId).maybeSingle()
    if (error) { avisar(textoError(error), 'error'); return }
    const d = data as { tolerancia_conciliacion: number; muestreo_porcentaje: number } | null
    setTol(pesos.format(Number(d?.tolerancia_conciliacion ?? 0))); setMuestreo(String(d?.muestreo_porcentaje ?? 10)); setLeido(true)
  }, [areaId, avisar])
  useEffect(() => { cargar() }, [cargar])
  async function guardar() {
    const t = tol.trim() ? aImporte(tol) : 0
    const m = Number(muestreo)
    if (t === null || Number.isNaN(t) || t < 0) { avisar('La tolerancia va en pesos, desde 0 (por ejemplo 1.000,00).', 'error'); return }
    if (!Number.isInteger(m) || m < 0 || m > 100) { avisar('El porcentaje de la revisión por muestreo va de 0 a 100.', 'error'); return }
    const { error } = await supabase.rpc('guardar_ajustes_area', { p_area: areaId, p_tolerancia: t, p_muestreo: m })
    if (error) { avisar(textoError(error), 'error'); return }
    avisar('Ajustes del área guardados'); cargar()
  }
  if (!leido) return null
  return (
    <section className="bloque" aria-labelledby="ajustes-area">
      <div className="bloque-titulo" id="ajustes-area"><Icono n="ayuda" t={16} />Ajustes de control del área</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        <label className="campo"><span className="campo-etiqueta">Tolerancia de las conciliaciones (pesos)</span>
          <input className="input" inputMode="decimal" value={tol} onChange={e => setTol(e.target.value)} />
          <span className="texto-3">Lo que las partidas no explican, hasta este monto, termina sin explicación. Cada definición puede tener la suya; las de riesgo alto, cero.</span></label>
        <label className="campo"><span className="campo-etiqueta">Revisión por muestreo (% de las tareas terminadas)</span>
          <input className="input" inputMode="numeric" value={muestreo} onChange={e => setMuestreo(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          <span className="texto-3">Todas las noches el tablero elige al azar ese porcentaje de lo terminado en el día (riesgo alto, el doble) y le avisa a quien revisa. 0 lo apaga.</span></label>
      </div>
      <div className="fila-botones" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primario btn-chico" disabled={enviando} onClick={() => void enviar(guardar)}>Guardar ajustes</button></div>
    </section>
  )
}

interface TipoPedido { id: string; nombre: string; plazo_habiles: number; activo: boolean }

/** Ajustes del equipo que fija el jefe (Administración): horas por semana (capacidad), plazo de los pedidos sin tipo, tipos de
 *  pedido con su plazo y el turno que recibe los pedidos nuevos (saltea a quien está ausente). */
export function AjustesEquipo({ areaId }: { areaId: string }) {
  const { avisar } = useAvisos()
  const miembros = useMiembros()
  const [horas, setHoras] = useState('40'); const [plazo, setPlazo] = useState('3'); const [leido, setLeido] = useState(false)
  const [tipos, setTipos] = useState<TipoPedido[]>([]); const [turno, setTurno] = useState<string[]>([])
  const [nuevoTipo, setNuevoTipo] = useState(''); const [nuevoPlazo, setNuevoPlazo] = useState('3')
  const [enviando, enviar] = useEnvio()
  const cargar = useCallback(async () => {
    const [a, t, u] = await Promise.all([
      supabase.from('ajustes_area').select('horas_semana, plazo_pedidos').eq('area_id', areaId).maybeSingle(),
      supabase.from('tipos_pedido').select('id, nombre, plazo_habiles, activo').eq('area_id', areaId).eq('activo', true).order('nombre'),
      supabase.from('turno_pedidos').select('persona_id, orden').eq('area_id', areaId).order('orden'),
    ])
    const fallo = a.error ?? t.error ?? u.error
    if (fallo) { avisar(textoError(fallo), 'error'); return }
    const d = a.data as { horas_semana: number; plazo_pedidos: number } | null
    setHoras(String(d?.horas_semana ?? 40)); setPlazo(String(d?.plazo_pedidos ?? 3))
    setTipos((t.data ?? []) as TipoPedido[]); setTurno(((u.data ?? []) as { persona_id: string }[]).map(x => x.persona_id)); setLeido(true)
  }, [areaId, avisar])
  useEffect(() => { cargar() }, [cargar])
  const nombre = (id: string) => miembros.find(m => m.persona_id === id)?.personas?.nombre ?? ''
  async function guardar() {
    const h = Number(horas.replace(',', '.')); const p = Number(plazo)
    if (Number.isNaN(h) || h <= 0 || h > 60) { avisar('Las horas por semana van de más de 0 a 60.', 'error'); return }
    if (!Number.isInteger(p) || p < 1 || p > 60) { avisar('El plazo de los pedidos va de 1 a 60 días hábiles.', 'error'); return }
    const { error } = await supabase.rpc('guardar_ajustes_equipo', { p_area: areaId, p_horas_semana: h, p_plazo_pedidos: p })
    if (error) { avisar(textoError(error), 'error'); return }
    avisar('Ajustes del equipo guardados'); cargar()
  }
  async function guardarTipo(id: string | null, nombreTipo: string, plazoTipo: number, activo = true) {
    if (nombreTipo.trim().length < 2 || !Number.isInteger(plazoTipo) || plazoTipo < 1 || plazoTipo > 60) { avisar('El tipo lleva un nombre y un plazo de 1 a 60 días hábiles.', 'error'); return }
    const { error } = await supabase.rpc('guardar_tipo_pedido', { p_area: areaId, p_tipo: id, p_nombre: nombreTipo.trim(), p_plazo: plazoTipo, p_activo: activo })
    if (error) { avisar(textoError(error), 'error'); return }
    if (!id) { setNuevoTipo(''); setNuevoPlazo('3') }
    avisar(activo ? 'Tipo de pedido guardado' : 'Tipo de pedido quitado'); cargar()
  }
  async function guardarTurno(lista: string[]) {
    const { error } = await supabase.rpc('guardar_turno_pedidos', { p_area: areaId, p_personas: lista })
    if (error) { avisar(textoError(error), 'error'); return }
    setTurno(lista)
  }
  if (!leido) return null
  return (
    <section className="bloque" aria-labelledby="ajustes-equipo">
      <div className="bloque-titulo" id="ajustes-equipo"><Icono n="equipo" t={16} />Ajustes del equipo y de los pedidos</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        <label className="campo"><span className="campo-etiqueta">Horas de trabajo por semana</span>
          <input className="input" inputMode="decimal" value={horas} onChange={e => setHoras(e.target.value)} />
          <span className="texto-3">Para la capacidad en Carga de trabajo. Si alguien trabaja otras horas, se cambia ahí, persona por persona.</span></label>
        <label className="campo"><span className="campo-etiqueta">Plazo de un pedido sin tipo (días hábiles)</span>
          <input className="input" inputMode="numeric" value={plazo} onChange={e => setPlazo(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>
      </div>
      <div className="fila-botones" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primario btn-chico" disabled={enviando} onClick={() => void enviar(guardar)}>Guardar ajustes</button></div>

      <div className="campo"><span className="campo-etiqueta">Tipos de pedido y su plazo</span>
        {tipos.length === 0 && <span className="texto-3">Todavía no hay tipos: todos los pedidos usan el plazo de arriba.</span>}
        {tipos.map(t => <div key={t.id} className="fila-botones"><span style={{ flex: 1 }}>{t.nombre} · {t.plazo_habiles === 1 ? '1 día hábil' : `${t.plazo_habiles} días hábiles`}</span>
          <button className="btn btn-silencioso btn-chico" aria-label={`Quitar el tipo ${t.nombre}`} onClick={() => void enviar(() => guardarTipo(t.id, t.nombre, t.plazo_habiles, false))}><Icono n="cerrar" t={14} /></button></div>)}
        <div className="fila-botones">
          <input className="input" style={{ flex: 1 }} placeholder="Nombre del tipo" aria-label="Nombre del tipo de pedido" maxLength={80} value={nuevoTipo} onChange={e => setNuevoTipo(e.target.value)} />
          <input className="input" style={{ width: 70 }} inputMode="numeric" aria-label="Plazo en días hábiles" value={nuevoPlazo} onChange={e => setNuevoPlazo(e.target.value.replace(/\D/g, '').slice(0, 2))} />
          <button className="btn btn-secundario btn-chico" disabled={enviando || nuevoTipo.trim().length < 2} onClick={() => void enviar(() => guardarTipo(null, nuevoTipo, Number(nuevoPlazo)))}><Icono n="mas" t={14} />Agregar tipo</button>
        </div></div>

      <div className="campo"><span className="campo-etiqueta">Turno que recibe los pedidos nuevos</span>
        <span className="texto-3">Cada pedido nuevo va al siguiente del turno que no esté ausente ese día, y se le avisa. Sin nadie en el turno, los pedidos entran sin responsable.</span>
        {turno.map((id, i) => <div key={id} className="fila-botones"><span style={{ flex: 1 }}>{i + 1}. {nombre(id)}</span>
          <button className="btn btn-silencioso btn-chico" aria-label={`Sacar a ${nombre(id)} del turno`} onClick={() => void enviar(() => guardarTurno(turno.filter(x => x !== id)))}><Icono n="cerrar" t={14} /></button></div>)}
        <select className="input" style={{ maxWidth: 260 }} aria-label="Sumar al turno" value="" onChange={e => { const id = e.target.value; if (id) void enviar(() => guardarTurno([...turno, id])) }}>
          <option value="">Sumar una persona al turno</option>
          {miembros.filter(m => !turno.includes(m.persona_id)).map(m => <option key={m.persona_id} value={m.persona_id}>{m.personas?.nombre}</option>)}
        </select></div>
    </section>
  )
}
