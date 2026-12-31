import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { fechaHora } from '../lib/fechas'
import { Marco } from './Marco'
import { Ventana } from '../ui/Ventana'
import { Icono } from '../ui/Icono'
import { NuevaTarea } from './NuevaTarea'
import { useMiembros } from '../lib/datos'
import { hoyISO } from '../lib/fechas'

type Canal = 'formulario' | 'mail' | 'whatsapp' | 'llamada' | 'en_persona'
type EstadoPedido = 'recibido' | 'en_curso' | 'resuelto' | 'rechazado'
type Plazo = 'cerrado' | 'pospuesto' | 'sin_plazo' | 'vencido' | 'en_riesgo' | 'a_tiempo'
interface Pedido { id: string; area_destino_id: string; canal: Canal; pedido_por_texto: string | null; detalle: string; estado: EstadoPedido; creado_el: string; externo: string | null
  tipo_id: string | null; responsable_id: string | null; vence_el: string | null; motivo: string | null; duplicado_de: string | null; pospuesto_hasta: string | null; plazo: Plazo }
interface TipoPedido { id: string; nombre: string; plazo_habiles: number }
const PLAZO: Record<Plazo, string> = { cerrado: '', pospuesto: 'Pospuesto', sin_plazo: '', vencido: 'Vencido', en_riesgo: 'En riesgo', a_tiempo: 'A tiempo' }
const fecha = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${a}` }
type Accion = 'rechazar' | 'duplicado' | 'posponer'
const CANAL: Record<Canal, string> = { formulario: 'Formulario', mail: 'Mail', whatsapp: 'WhatsApp', llamada: 'Llamada', en_persona: 'En persona' }
const ESTADO: Record<EstadoPedido, string> = { recibido: 'Recibido', en_curso: 'En curso', resuelto: 'Resuelto', rechazado: 'Rechazado' }

/** Pedidos de otras áreas: llegan por formulario o se cargan a mano (mail, WhatsApp, llamada, en persona) para que no se pierdan. */
export function Pedidos() {
  const { areaId, areaNombre, rol } = useSesion()
  const { avisar } = useAvisos()
  const [lista, setLista] = useState<Pedido[] | null>(null)
  const [nuevo, setNuevo] = useState(false)
  const [pasando, setPasando] = useState<Pedido | null>(null)
  const [clasificando, setClasificando] = useState<{ p: Pedido; accion: Accion } | null>(null)
  const [tipos, setTipos] = useState<TipoPedido[]>([])
  const miembros = useMiembros()
  const gestiona = rol !== 'empleado'
  const { persona } = useSesion()
  useEffect(() => {
    supabase.from('tipos_pedido').select('id, nombre, plazo_habiles').eq('area_id', areaId).eq('activo', true).order('nombre').then(({ data }) => setTipos((data ?? []) as TipoPedido[]))
  }, [areaId])
  const nombre = (id: string | null) => miembros.find(m => m.persona_id === id)?.personas?.nombre
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('pedidos').select('id, area_destino_id, canal, pedido_por_texto, detalle, estado, creado_el, externo, tipo_id, responsable_id, vence_el, motivo, duplicado_de, pospuesto_hasta, plazo').eq('area_destino_id', areaId).order('creado_el', { ascending: false })
    if (error) avisar(textoError(error), 'error'); else setLista((data ?? []) as Pedido[])
  }, [avisar, areaId])
  useEffect(() => { cargar() }, [cargar])

  async function clasificar(p: Pedido, accion: 'aceptar' | 'resolver' | 'reabrir' | Accion, extra: { motivo?: string; duplicado?: string; hasta?: string } = {}) {
    const { error } = await supabase.rpc('clasificar_pedido', { p_pedido: p.id, p_accion: accion, p_motivo: extra.motivo ?? null, p_duplicado_de: extra.duplicado ?? null, p_hasta: extra.hasta ?? null })
    if (error) { avisar(textoError(error), 'error'); return false }
    cargar(); return true
  }
  async function asignar(p: Pedido, id: string) {
    const { error } = await supabase.rpc('asignar_pedido', { p_pedido: p.id, p_persona: id || null })
    if (error) avisar(textoError(error), 'error'); else { avisar('Pedido asignado'); cargar() }
  }
  async function aTarea(p: Pedido) {
    setPasando(null)
    if (await clasificar(p, 'aceptar')) avisar('Pasó a tarea')
  }
  const orden: Record<Plazo, number> = { vencido: 0, en_riesgo: 1, a_tiempo: 2, sin_plazo: 3, pospuesto: 4, cerrado: 5 }
  const abiertos = (lista ?? []).filter(p => p.estado === 'recibido' || p.estado === 'en_curso').sort((a, b) => orden[a.plazo] - orden[b.plazo] || (a.vence_el ?? '9').localeCompare(b.vence_el ?? '9'))
  const puedeClasificar = (p: Pedido) => gestiona || p.responsable_id === persona.id
  const cerrados = (lista ?? []).filter(p => p.estado === 'resuelto' || p.estado === 'rechazado')
  return (
    <Marco activo="pedidos" seccion={areaNombre} titulo="Pedidos de otras áreas"
      acciones={<button className="btn btn-secundario" onClick={() => setNuevo(true)}><Icono n="mas" t={16} />Cargar pedido</button>}>
      <section className="seccion">
        <div className="seccion-titulo"><h2>Abiertos</h2><span className="cuenta">{abiertos.length}</span></div>
        <div className="lista cascada">
          {lista && abiertos.length === 0 && <div className="vacio"><strong>No hay pedidos abiertos.</strong><span>Lo que te pidan por mail, WhatsApp, llamada o en persona, cargalo acá para que no se pierda.</span></div>}
          {abiertos.map(p => (
            <div key={p.id} className="nota">
              <div className="nota-texto"><p>{p.detalle}</p>
                <span className="texto-3">{p.pedido_por_texto ?? 'Sin nombre'} · {CANAL[p.canal]} · {fechaHora(p.creado_el)} · {ESTADO[p.estado]}{p.tipo_id && ` · ${tipos.find(t => t.id === p.tipo_id)?.nombre ?? ''}`}</span>
                <span className="texto-3">{PLAZO[p.plazo] && <span className={p.plazo === 'vencido' || p.plazo === 'en_riesgo' ? 'partida-vieja' : ''}>{PLAZO[p.plazo]}</span>}
                  {p.plazo === 'pospuesto' && p.pospuesto_hasta ? ` hasta el ${fecha(p.pospuesto_hasta)}${p.motivo ? ` (${p.motivo})` : ''}` : p.vence_el ? ` · vence el ${fecha(p.vence_el)}` : ''}
                  {' · '}{p.responsable_id ? `A cargo de ${nombre(p.responsable_id) ?? 'otra persona'}` : 'Sin responsable'}</span></div>
              {puedeClasificar(p) && <div className="fila-botones">
                {gestiona && <select className="input" style={{ height: 30, maxWidth: 170 }} aria-label="A cargo de" value={p.responsable_id ?? ''} onChange={e => void asignar(p, e.target.value)}>
                  <option value="">Sin responsable</option>{miembros.map(m => <option key={m.persona_id} value={m.persona_id}>{m.personas?.nombre}</option>)}</select>}
                <button className="btn btn-silencioso btn-chico" onClick={() => setClasificando({ p, accion: 'rechazar' })}>Rechazar</button>
                <button className="btn btn-silencioso btn-chico" onClick={() => setClasificando({ p, accion: 'duplicado' })}>Duplicado</button>
                <button className="btn btn-silencioso btn-chico" onClick={() => setClasificando({ p, accion: 'posponer' })}>Posponer</button>
                {p.estado === 'recibido' && <button className="btn btn-secundario btn-chico" onClick={() => void clasificar(p, 'aceptar')}>Aceptar</button>}
                {p.estado === 'recibido' && gestiona && <button className="btn btn-secundario btn-chico" onClick={() => setPasando(p)}>Pasar a tarea</button>}
                <button className="btn btn-secundario btn-chico" onClick={() => void clasificar(p, 'resolver')}><Icono n="tilde" t={14} />Resuelto</button>
              </div>}
            </div>
          ))}
        </div>
      </section>
      {cerrados.length > 0 && <details className="seccion plegable"><summary className="seccion-titulo"><Icono n="flecha" t={14} /><h2>Cerrados</h2><span className="cuenta">{cerrados.length}</span></summary>
        <div className="lista">{cerrados.map(p => <div key={p.id} className="nota"><div className="nota-texto"><p className="texto-2">{p.detalle}</p>
          <span className="texto-3">{p.pedido_por_texto} · {ESTADO[p.estado]}{p.duplicado_de ? ' · duplicado' : ''}{p.motivo ? ` · ${p.motivo}` : ''}</span></div>
          {gestiona && <div className="fila-botones"><button className="btn btn-silencioso btn-chico" onClick={() => void clasificar(p, 'reabrir')}>Reabrir</button></div>}</div>)}</div></details>}
      {clasificando && <Clasificar {...clasificando} otros={abiertos.filter(x => x.id !== clasificando.p.id)} cerrar={() => setClasificando(null)}
        listo={async extra => { if (await clasificar(clasificando.p, clasificando.accion, extra)) setClasificando(null) }} />}
      {nuevo && <NuevoPedido destino={areaId} tipos={tipos} cerrar={() => setNuevo(false)} listo={() => { setNuevo(false); cargar() }} />}
      {pasando && <NuevaTarea cerrar={() => setPasando(null)} alCrear={() => aTarea(pasando)}
        inicial={{ nombre: `Pedido: ${pasando.detalle.split('\n')[0]!.slice(0, 120)}`, detalle: `${pasando.detalle}\n\nPedido por ${pasando.pedido_por_texto ?? 'otra área'} (${CANAL[pasando.canal]}).`, origen: 'pedido' }} />}
    </Marco>
  )
}

/** Rechazar con motivo, marcar duplicado de otro pedido abierto o posponer hasta una fecha (el plazo vuelve a correr desde ahí). */
function Clasificar({ p, accion, otros, cerrar, listo }: { p: Pedido; accion: Accion; otros: Pedido[]; cerrar: () => void; listo: (extra: { motivo?: string; duplicado?: string; hasta?: string }) => void }) {
  const [motivo, setMotivo] = useState(''); const [dup, setDup] = useState(''); const [hasta, setHasta] = useState('')
  const titulo = accion === 'rechazar' ? 'Rechazar el pedido' : accion === 'duplicado' ? 'Marcar como duplicado' : 'Posponer el pedido'
  const listoPara = accion === 'rechazar' ? motivo.trim().length >= 3 : accion === 'duplicado' ? !!dup : !!hasta && hasta > hoyISO()
  return (
    <Ventana titulo={titulo} cerrar={cerrar}>
      <form onSubmit={e => { e.preventDefault(); if (listoPara) listo({ motivo: motivo.trim() || undefined, duplicado: dup || undefined, hasta: hasta || undefined }) }} style={{ display: 'grid', gap: 14 }}>
        <p className="texto-2">{p.detalle}</p>
        {accion === 'duplicado' && <label className="campo"><span className="campo-etiqueta">Es duplicado de</span>
          <select value={dup} onChange={e => setDup(e.target.value)} autoFocus><option value="">Elegí el pedido</option>{otros.map(o => <option key={o.id} value={o.id}>{o.detalle.slice(0, 80)}</option>)}</select></label>}
        {accion === 'posponer' && <label className="campo"><span className="campo-etiqueta">Hasta</span><input type="date" min={hoyISO()} value={hasta} onChange={e => setHasta(e.target.value)} autoFocus /></label>}
        <label className="campo"><span className="campo-etiqueta">{accion === 'rechazar' ? 'Motivo' : 'Motivo (opcional)'}</span>
          <textarea rows={2} maxLength={500} value={motivo} onChange={e => setMotivo(e.target.value)} autoFocus={accion === 'rechazar'} /></label>
        {accion === 'posponer' && <span className="texto-3">Mientras está pospuesto no corre el plazo; desde esa fecha vuelve a contar los días hábiles de su tipo.</span>}
        <div className="fila-botones"><button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button><button className="btn btn-primario" disabled={!listoPara}>{titulo.split(' ')[0]}</button></div>
      </form>
    </Ventana>
  )
}

function NuevoPedido({ destino, tipos, cerrar, listo }: { destino: string; tipos: TipoPedido[]; cerrar: () => void; listo: () => void }) {
  const { persona } = useSesion()
  const [quien, setQuien] = useState(''); const [canal, setCanal] = useState<Canal>('mail'); const [detalle, setDetalle] = useState(''); const [tipo, setTipo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, enviar] = useEnvio()
  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (quien.trim().length < 2 || detalle.trim().length < 3) { setError('Completá quién lo pidió y qué pidió.'); return }
    const { error } = await supabase.from('pedidos').insert({ area_destino_id: destino, canal, pedido_por_texto: quien.trim(), detalle: detalle.trim(), creado_por: persona.id, tipo_id: tipo || null })
    if (error) setError(textoError(error)); else listo()
  }
  return (
    <Ventana titulo="Cargar pedido" cerrar={cerrar}>
      <form onSubmit={e => { e.preventDefault(); void enviar(() => guardar(e)) }} style={{ display: 'grid', gap: 14 }}>
        <label className="campo"><span className="campo-etiqueta">Quién lo pidió (persona y área)</span><input autoFocus value={quien} maxLength={120} onChange={e => setQuien(e.target.value)} /></label>
        <label className="campo"><span className="campo-etiqueta">Cómo llegó</span>
          <select value={canal} onChange={e => setCanal(e.target.value as Canal)}>{(Object.keys(CANAL) as Canal[]).map(c => <option key={c} value={c}>{CANAL[c]}</option>)}</select></label>
        {tipos.length > 0 && <label className="campo"><span className="campo-etiqueta">Tipo de pedido</span>
          <select value={tipo} onChange={e => setTipo(e.target.value)}><option value="">Otro (plazo del área)</option>{tipos.map(t => <option key={t.id} value={t.id}>{t.nombre} · {t.plazo_habiles === 1 ? '1 día hábil' : `${t.plazo_habiles} días hábiles`}</option>)}</select></label>}
        <label className="campo"><span className="campo-etiqueta">Qué pidió</span><textarea rows={3} value={detalle} maxLength={2000} onChange={e => setDetalle(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila-botones"><button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button><button className="btn btn-primario" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button></div>
      </form>
    </Ventana>
  )
}
