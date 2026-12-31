import { useCallback, useEffect, useState } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { horas, useMiembros, useMinutos, useTareas } from '../lib/datos'
import { Marco } from './Marco'
import { periodoEnCurso } from '../lib/estados'

/** Carga de trabajo: puntos y horas por persona en el mes. Solo jefe. Sirve para repartir, no para comparar personas. */
export function Carga() {
  const { areaNombre, periodos, rol } = useSesion()
  const { tareas } = useTareas({ soloMias: false })
  const miembros = useMiembros()
  const p = periodoEnCurso(periodos)
  const delMes = (tareas ?? []).filter(t => t.periodo_id === p?.id && t.estado !== 'anulada')
  const minutos = useMinutos(delMes)
  if (rol !== 'jefe') return <Marco activo="carga" seccion={areaNombre} titulo="Carga de trabajo"><div className="lista"><div className="vacio">Esta pantalla es para el jefe del área.</div></div></Marco>
  const filas = miembros.map(m => {
    const ts = delMes.filter(t => t.responsable_id === m.persona_id)
    return { m, puntos: ts.reduce((s, t) => s + t.peso, 0), abiertos: ts.filter(t => t.estado !== 'terminada').reduce((s, t) => s + t.peso, 0), n: ts.length, min: ts.reduce((s, t) => s + (minutos.get(t.id) ?? 0), 0) }
  })
  const max = Math.max(1, ...filas.map(f => f.puntos))
  const sinPeso = delMes.filter(t => t.peso === 1).length
  return (
    <Marco activo="carga" seccion={areaNombre} titulo="Carga de trabajo">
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
      <Capacidad nombre={id => miembros.find(m => m.persona_id === id)?.personas?.nombre ?? ''} />
      {sinPeso > 0 && <div className="aviso-linea">{sinPeso} tareas tienen peso 1 (el que viene por defecto). Revisá los pesos en el catálogo para que la carga refleje el esfuerzo real.</div>}
    </Marco>
  )
}

interface Fila { persona_id: string; horas_semana: number; dias_habiles: number; dias_ausente: number; horas_disponibles: number; tareas: number; sin_estandar: number; horas_carga: number; porcentaje: number | null; se_pasa: boolean }

/** Capacidad contra carga, de hoy a fin de mes: horas disponibles (días hábiles menos ausencias, por las horas por semana) contra
 *  los minutos estándar que le faltan a lo que cada uno tiene abierto. En rojo quien se pasa. Las horas por persona las fija el jefe. */
function Capacidad({ nombre }: { nombre: (id: string) => string }) {
  const { areaId } = useSesion()
  const { avisar } = useAvisos()
  const [filas, setFilas] = useState<Fila[] | null>(null)
  const [editando, setEditando] = useState<string | null>(null); const [horas, setHoras] = useState('')
  const [enviando, enviar] = useEnvio()
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.rpc('capacidad_contra_carga', { p_area: areaId })
    if (error) avisar(textoError(error), 'error'); else setFilas((data ?? []) as Fila[])
  }, [areaId, avisar])
  useEffect(() => { cargar() }, [cargar])
  async function guardar(id: string) {
    const h = horas.trim() ? Number(horas.replace(',', '.')) : null
    if (h !== null && (Number.isNaN(h) || h <= 0 || h > 60)) { avisar('Las horas por semana van de más de 0 a 60. Vacío: las del área.', 'error'); return }
    const { error } = await supabase.rpc('fijar_horas_semana', { p_area: areaId, p_persona: id, p_horas: h })
    if (error) { avisar(textoError(error), 'error'); return }
    setEditando(null); avisar('Horas guardadas'); cargar()
  }
  if (!filas) return null
  const n = (x: number) => Number(x).toLocaleString('es-AR')
  return (
    <section className="bloque" aria-labelledby="capacidad">
      <div className="bloque-titulo" id="capacidad">Capacidad contra carga, de hoy a fin de mes</div>
      <span className="texto-3">Horas disponibles: días hábiles menos ausencias, por las horas por semana. Carga: minutos estándar que le faltan a lo abierto que vence hasta fin de mes (o no tiene fecha). Lo que no tiene minutos estándar no suma: cargalos en el catálogo.</span>
      <div className="tabla-control" style={{ gridTemplateColumns: 'minmax(120px, 1fr) repeat(4, auto)' }} role="table" aria-label="Capacidad contra carga">
        <div role="row" style={{ display: 'contents' }}>
          <span role="columnheader" className="texto-3">Persona</span><span role="columnheader" className="texto-3 num">Disponibles</span>
          <span role="columnheader" className="texto-3 num">Carga</span><span role="columnheader" className="texto-3 num">Uso</span><span role="columnheader" className="texto-3">Horas por semana</span>
        </div>
        {filas.map(f => <div key={f.persona_id} role="row" style={{ display: 'contents' }}>{[
          <span key={f.persona_id + 'n'} role="cell"><strong>{nombre(f.persona_id)}</strong>{f.dias_ausente > 0 && <span className="texto-3"> · {f.dias_ausente === 1 ? '1 día ausente' : `${f.dias_ausente} días ausente`}</span>}</span>,
          <span key={f.persona_id + 'd'} role="cell" className="num">{n(f.horas_disponibles)} h</span>,
          <span key={f.persona_id + 'c'} role="cell" className="num">{n(f.horas_carga)} h{f.sin_estandar > 0 && <span className="texto-3"> · {f.sin_estandar} sin estándar</span>}</span>,
          <span key={f.persona_id + 'p'} role="cell" className={`num ${f.se_pasa ? 'partida-vieja' : ''}`}>{f.porcentaje == null ? 'sin días' : `${f.porcentaje} %`}{f.se_pasa && ' · se pasa'}</span>,
          <span key={f.persona_id + 'h'} role="cell">{editando === f.persona_id
            ? <span className="fila-botones"><input className="input" style={{ width: 70 }} inputMode="decimal" aria-label={`Horas por semana de ${nombre(f.persona_id)}`} value={horas} onChange={e => setHoras(e.target.value)} />
                <button className="btn btn-primario btn-chico" disabled={enviando} onClick={() => void enviar(() => guardar(f.persona_id))}>Guardar</button></span>
            : <button className="btn btn-silencioso btn-chico" onClick={() => { setEditando(f.persona_id); setHoras(String(f.horas_semana)) }}>{n(f.horas_semana)} h</button>}</span>,
        ]}</div>)}
      </div>
    </section>
  )
}
