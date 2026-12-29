import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../lib/avisos'
import { useEnvio } from '../lib/envio'
import { fechaHora } from '../lib/fechas'
import { Marco, type ItemNav } from './Marco'
import { Ventana } from '../ui/Ventana'
import { Icono } from '../ui/Icono'
import { NuevaTarea } from './NuevaTarea'

type Canal = 'formulario' | 'mail' | 'whatsapp' | 'llamada' | 'en_persona'
type EstadoPedido = 'recibido' | 'en_curso' | 'resuelto' | 'rechazado'
interface Pedido { id: string; area_destino_id: string; canal: Canal; pedido_por_texto: string | null; detalle: string; estado: EstadoPedido; creado_el: string; externo: string | null }
const CANAL: Record<Canal, string> = { formulario: 'Formulario', mail: 'Mail', whatsapp: 'WhatsApp', llamada: 'Llamada', en_persona: 'En persona' }
const ESTADO: Record<EstadoPedido, string> = { recibido: 'Recibido', en_curso: 'En curso', resuelto: 'Resuelto', rechazado: 'Rechazado' }

/** Pedidos de otras áreas: llegan por formulario o se cargan a mano (mail, WhatsApp, llamada, en persona) para que no se pierdan. */
export function Pedidos({ items }: { items: (n: number) => ItemNav[] }) {
  const { areaId, areaNombre, rol } = useSesion()
  const { avisar } = useAvisos()
  const [lista, setLista] = useState<Pedido[] | null>(null)
  const [nuevo, setNuevo] = useState(false)
  const [pasando, setPasando] = useState<Pedido | null>(null)
  const gestiona = rol !== 'empleado'
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('pedidos').select('id, area_destino_id, canal, pedido_por_texto, detalle, estado, creado_el, externo').eq('area_destino_id', areaId).order('creado_el', { ascending: false })
    if (error) avisar(textoError(error), 'error'); else setLista((data ?? []) as Pedido[])
  }, [avisar, areaId])
  useEffect(() => { cargar() }, [cargar])

  async function cambiar(p: Pedido, estado: EstadoPedido) {
    const { error } = await supabase.from('pedidos').update({ estado }).eq('id', p.id)
    if (error) avisar(textoError(error), 'error'); else cargar()
  }
  async function aTarea(p: Pedido) {
    setPasando(null)
    await cambiar(p, 'en_curso'); avisar('Pasó a tarea')
  }
  const abiertos = (lista ?? []).filter(p => p.estado === 'recibido' || p.estado === 'en_curso')
  const cerrados = (lista ?? []).filter(p => p.estado === 'resuelto' || p.estado === 'rechazado')
  return (
    <Marco items={items(0)} activo="pedidos" seccion={areaNombre} titulo="Pedidos de otras áreas"
      acciones={<button className="btn btn-secundario" onClick={() => setNuevo(true)}><Icono n="mas" t={16} />Cargar pedido</button>}>
      <section className="seccion">
        <div className="seccion-titulo"><h2>Abiertos</h2><span className="cuenta">{abiertos.length}</span></div>
        <div className="lista cascada">
          {lista && abiertos.length === 0 && <div className="vacio"><strong>No hay pedidos abiertos.</strong><span>Lo que te pidan por mail, WhatsApp, llamada o en persona, cargalo acá para que no se pierda.</span></div>}
          {abiertos.map(p => (
            <div key={p.id} className="nota">
              <div className="nota-texto"><p>{p.detalle}</p>
                <span className="texto-3">{p.pedido_por_texto ?? 'Sin nombre'} · {CANAL[p.canal]} · {fechaHora(p.creado_el)} · {ESTADO[p.estado]}</span></div>
              {gestiona && <div className="fila-botones">
                <button className="btn btn-silencioso btn-chico" onClick={() => cambiar(p, 'rechazado')}>Rechazar</button>
                {p.estado === 'recibido' && <button className="btn btn-secundario btn-chico" onClick={() => setPasando(p)}>Pasar a tarea</button>}
                <button className="btn btn-secundario btn-chico" onClick={() => cambiar(p, 'resuelto')}><Icono n="tilde" t={14} />Resuelto</button>
              </div>}
            </div>
          ))}
        </div>
      </section>
      {cerrados.length > 0 && <details className="seccion plegable"><summary className="seccion-titulo"><Icono n="flecha" t={14} /><h2>Cerrados</h2><span className="cuenta">{cerrados.length}</span></summary>
        <div className="lista">{cerrados.map(p => <div key={p.id} className="nota"><div className="nota-texto"><p className="texto-2">{p.detalle}</p><span className="texto-3">{p.pedido_por_texto} · {ESTADO[p.estado]}</span></div></div>)}</div></details>}
      {nuevo && <NuevoPedido destino={areaId} cerrar={() => setNuevo(false)} listo={() => { setNuevo(false); cargar() }} />}
      {pasando && <NuevaTarea cerrar={() => setPasando(null)} alCrear={() => aTarea(pasando)}
        inicial={{ nombre: `Pedido: ${pasando.detalle.split('\n')[0]!.slice(0, 120)}`, detalle: `${pasando.detalle}\n\nPedido por ${pasando.pedido_por_texto ?? 'otra área'} (${CANAL[pasando.canal]}).`, origen: 'pedido' }} />}
    </Marco>
  )
}

function NuevoPedido({ destino, cerrar, listo }: { destino: string; cerrar: () => void; listo: () => void }) {
  const { persona } = useSesion()
  const [quien, setQuien] = useState(''); const [canal, setCanal] = useState<Canal>('mail'); const [detalle, setDetalle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, enviar] = useEnvio()
  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (quien.trim().length < 2 || detalle.trim().length < 3) { setError('Completá quién lo pidió y qué pidió.'); return }
    const { error } = await supabase.from('pedidos').insert({ area_destino_id: destino, canal, pedido_por_texto: quien.trim(), detalle: detalle.trim(), creado_por: persona.id })
    if (error) setError(textoError(error)); else listo()
  }
  return (
    <Ventana titulo="Cargar pedido" cerrar={cerrar}>
      <form onSubmit={e => { e.preventDefault(); void enviar(() => guardar(e)) }} style={{ display: 'grid', gap: 14 }}>
        <label className="campo"><span className="campo-etiqueta">Quién lo pidió (persona y área)</span><input autoFocus value={quien} maxLength={120} onChange={e => setQuien(e.target.value)} /></label>
        <label className="campo"><span className="campo-etiqueta">Cómo llegó</span>
          <select value={canal} onChange={e => setCanal(e.target.value as Canal)}>{(Object.keys(CANAL) as Canal[]).map(c => <option key={c} value={c}>{CANAL[c]}</option>)}</select></label>
        <label className="campo"><span className="campo-etiqueta">Qué pidió</span><textarea rows={3} value={detalle} maxLength={2000} onChange={e => setDetalle(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila-botones"><button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button><button className="btn btn-primario" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button></div>
      </form>
    </Ventana>
  )
}
