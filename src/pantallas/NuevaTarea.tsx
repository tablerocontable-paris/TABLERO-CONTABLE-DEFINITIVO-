import { useEffect, useState, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { useMiembros } from '../lib/datos'
import { supabase, textoError } from '../lib/supabase'
import { Ventana } from '../ui/Ventana'
import { Icono } from '../ui/Icono'
import { SelectorPeso } from '../ui/piezas'
import { claveNombre } from '../lib/texto'
import { fechaConAnio } from '../lib/fechas'
import { periodoEnCurso } from '../lib/estados'

export interface InicialTarea { nombre?: string; detalle?: string; origen?: 'suelta' | 'pedido' | 'anotador' }

/** Tarea nueva: primero pregunta si es de una sola vez o un proceso de todos los meses.
 *  El peso se elige siempre (no viene puesto) y se puede armar el checklist. */
export function NuevaTarea({ cerrar, alCrear, inicial }: { cerrar: () => void; alCrear: (id: string) => void; inicial?: InicialTarea }) {
  const { areaId, empresas, rol, persona, periodos } = useSesion()
  const miembros = useMiembros()
  const [repite, setRepite] = useState<boolean | null>(null)
  const [nombre, setNombre] = useState(inicial?.nombre ?? '')
  const [referencia, setReferencia] = useState('')
  const [empresa, setEmpresa] = useState('')
  const [responsable, setResponsable] = useState('')
  const [vence, setVence] = useState('')
  const [dia, setDia] = useState('')
  const [peso, setPeso] = useState<number | null>(null)
  const [pasos, setPasos] = useState<string[]>([])
  const [detalle, setDetalle] = useState(inicial?.detalle ?? '')
  const [catalogo, setCatalogo] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const asigna = rol !== 'empleado'

  useEffect(() => {
    if (!repite) return
    supabase.from('tareas_tipo').select('nombre').eq('area_id', areaId).eq('activa', true).order('nombre')
      .then(({ data }) => setCatalogo((data ?? []).map((x: { nombre: string }) => x.nombre)))
  }, [repite, areaId])
  // Igual que la base: sin tildes ni mayúsculas, así el aviso coincide con lo que después hace al guardar.
  const existe = repite && catalogo.find(c => claveNombre(c) === claveNombre(nombre))
  // La base acepta un vencimiento desde el 1° del mes abierto y hasta un año después.
  const mes = periodoEnCurso(periodos)
  const minVence = mes ? `${mes.anio}-${String(mes.mes).padStart(2, '0')}-01` : undefined
  const maxVence = mes ? `${mes.anio + 1}-${String(mes.mes).padStart(2, '0')}-01` : undefined

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (nombre.trim().length < 3) { setError('Escribí qué hay que hacer.'); return }
    if (!peso) { setError('Elegí el peso de la tarea.'); return }
    const d = dia ? Number(dia) : null
    if (repite && d !== null && (d < 1 || d > 31)) { setError('El día del mes va del 1 al 31.'); return }
    if (!repite && vence && minVence && maxVence && (vence < minVence || vence > maxVence)) {
      setError(`La fecha de vencimiento tiene que estar entre el ${fechaConAnio(minVence)} y el ${fechaConAnio(maxVence)}.`); return
    }
    setGuardando(true); setError(null)
    const { data, error } = await supabase.rpc('crear_tarea', {
      p_area: areaId, p_nombre: nombre.trim(), p_peso: peso, p_repite: !!repite, p_pasos: pasos.map(p => p.trim()).filter(Boolean),
      p_responsable: responsable || null, p_empresa: empresa || null, p_vence_el: !repite && vence ? vence : null,
      p_dia: repite ? d : null, p_detalle: detalle.trim() || null, p_referencia: repite ? referencia.trim() || null : null,
      p_origen: inicial?.origen ?? 'suelta',
    })
    setGuardando(false)
    if (error) { setError(textoError(error)); return }
    alCrear(data as string)
  }

  if (repite === null) return (
    <Ventana titulo="Nueva tarea" cerrar={cerrar}>
      <p className="texto-2">¿Es algo de una sola vez o un proceso que se repite todos los meses?</p>
      <div className="opciones-tipo">
        <button type="button" className="opcion-tipo" onClick={() => setRepite(false)} autoFocus>
          <Icono n="tilde" t={20} /><strong>Solamente una vez</strong><span>Queda en el mes abierto y no vuelve.</span>
        </button>
        <button type="button" className="opcion-tipo" onClick={() => setRepite(true)}>
          <Icono n="historial" t={20} /><strong>Proceso mensual</strong><span>Se suma al catálogo y aparece sola todos los meses.</span>
        </button>
      </div>
      <div className="fila-botones"><button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button></div>
    </Ventana>
  )

  return (
    <Ventana ancha titulo={repite ? 'Nueva tarea mensual' : 'Nueva tarea de una sola vez'} cerrar={cerrar}>
      <form onSubmit={guardar} className="form-nueva">
        <button type="button" className="btn btn-silencioso btn-chico volver-tipo" onClick={() => setRepite(null)}>
          <Icono n="flecha" t={14} className="espejo" />{repite ? 'Es mensual' : 'Es de una sola vez'} · cambiar
        </button>
        <label className="campo"><span className="campo-etiqueta">Qué hay que hacer</span>
          <input autoFocus value={nombre} onChange={e => setNombre(e.target.value)} maxLength={140} list={repite ? 'catalogo-nombres' : undefined} />
          {repite && <datalist id="catalogo-nombres">{catalogo.map(c => <option key={c} value={c} />)}</datalist>}
          {existe && <span className="texto-3">Ya está en el catálogo: se usa esa definición, con su checklist e instructivo.</span>}
        </label>
        {repite && <label className="campo"><span className="campo-etiqueta">Qué la distingue (opcional)</span>
          <input value={referencia} onChange={e => setReferencia(e.target.value)} maxLength={80} placeholder="Banco, cuenta o marca" />
          <span className="texto-3">Una conciliación es una sola definición; acá va el banco o la cuenta de este caso.</span></label>}
        <div className="dos-columnas">
          <label className="campo"><span className="campo-etiqueta">Empresa</span>
            <select value={empresa} onChange={e => setEmpresa(e.target.value)}>
              <option value="">Sin empresa</option>
              {empresas.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select></label>
          {repite
            ? <label className="campo"><span className="campo-etiqueta">Vence el día (opcional)</span>
                <input inputMode="numeric" value={dia} onChange={e => setDia(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="Sin fecha" /></label>
            : <label className="campo"><span className="campo-etiqueta">Vence (opcional)</span>
                <input type="date" value={vence} min={minVence} max={maxVence} onChange={e => setVence(e.target.value)} /></label>}
        </div>
        {asigna && <label className="campo"><span className="campo-etiqueta">Responsable</span>
          <select value={responsable} onChange={e => setResponsable(e.target.value)}>
            <option value="">Yo ({persona.nombre})</option>
            {miembros.filter(m => m.persona_id !== persona.id).map(m => <option key={m.persona_id} value={m.persona_id}>{m.personas?.nombre}</option>)}
          </select></label>}
        <div className="campo"><span className="campo-etiqueta">Peso</span>
          <SelectorPeso valor={peso} alCambiar={setPeso} />
          <span className="texto-3">{repite && !asigna
            ? 'Cuánto pesa en la carga de trabajo. Es tu propuesta: la confirma tu jefe o tu supervisor.'
            : 'Cuánto pesa en la carga de trabajo. No viene elegido: elegilo vos.'}</span>
        </div>
        <div className="campo"><span className="campo-etiqueta">Checklist (opcional)</span>
          <div className="editor-pasos">
            {pasos.map((p, i) => (
              <div key={i} className="paso-editable entra-medio">
                <span className="paso-numero">{i + 1}</span>
                <input className="input" value={p} onChange={e => setPasos(pasos.map((x, j) => j === i ? e.target.value : x))}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setPasos([...pasos.slice(0, i + 1), '', ...pasos.slice(i + 1)]) } }}
                  autoFocus={i === pasos.length - 1 && !p} placeholder="Qué hay que hacer en este paso" />
                <button type="button" className="btn btn-silencioso btn-icono" aria-label="Quitar paso" onClick={() => setPasos(pasos.filter((_, j) => j !== i))}><Icono n="cerrar" t={14} /></button>
              </div>
            ))}
            <button type="button" className="btn btn-silencioso btn-chico" onClick={() => setPasos([...pasos, ''])}><Icono n="mas" t={14} />Agregar paso</button>
          </div>
          {repite && existe && pasos.some(p => p.trim()) && <span className="texto-3">Si la definición ya tiene checklist, se usa ese.</span>}
        </div>
        <label className="campo"><span className="campo-etiqueta">Detalle (opcional)</span>
          <textarea value={detalle} onChange={e => setDetalle(e.target.value)} rows={2} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila-botones" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button>
          <button className="btn btn-primario" disabled={guardando}>{guardando ? 'Creando…' : repite ? 'Crear tarea mensual' : 'Crear tarea'}</button>
        </div>
      </form>
    </Ventana>
  )
}
