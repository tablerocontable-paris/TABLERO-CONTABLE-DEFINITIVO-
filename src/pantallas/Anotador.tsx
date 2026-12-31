import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { ir } from '../lib/ruta'
import { fechaHora } from '../lib/fechas'
import { Marco } from './Marco'
import { Icono } from '../ui/Icono'
import { NuevaTarea } from './NuevaTarea'
import { Vacio } from '../ui/piezas'

interface Nota { id: string; texto: string; tarea_id: string | null; creado_el: string }

/** Anotador rápido: lo que te dicen una vez y no querés perder. Después lo pasás a tarea. */
export function Anotador() {
  const { persona, areaNombre } = useSesion()
  const { avisar } = useAvisos()
  const [notas, setNotas] = useState<Nota[] | null>(null)
  const [texto, setTexto] = useState('')
  const [pasando, setPasando] = useState<Nota | null>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  const [enviando, enviar] = useEnvio()

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('anotador').select('id, texto, tarea_id, creado_el').eq('persona_id', persona.id).order('creado_el', { ascending: false })
    if (error) avisar(textoError(error), 'error'); else setNotas((data ?? []) as Nota[])
  }, [persona.id, avisar])
  useEffect(() => { cargar() }, [cargar])

  async function anotar(e?: FormEvent) {
    e?.preventDefault(); if (!texto.trim()) return
    const { error } = await supabase.from('anotador').insert({ persona_id: persona.id, texto: texto.trim() })
    if (error) { avisar(textoError(error), 'error'); return }
    setTexto(''); ref.current?.focus(); cargar()
  }
  async function pasarATarea(n: Nota, tareaId: string) {
    setPasando(null)
    const { error } = await supabase.from('anotador').update({ tarea_id: tareaId }).eq('id', n.id)
    if (error) avisar(`La tarea se creó, pero la nota sigue en la lista: ${textoError(error)}`, 'error'); else avisar('Pasó a tarea')
    cargar()
  }
  async function borrar(n: Nota) {
    const { error } = await supabase.from('anotador').delete().eq('id', n.id)
    if (error) avisar(textoError(error), 'error'); else cargar()
  }

  const pendientes = (notas ?? []).filter(n => !n.tarea_id)
  const pasadas = (notas ?? []).filter(n => n.tarea_id)
  return (
    <Marco activo="anotador" seccion={areaNombre} titulo="Anotador">
      <form className="anotador-caja entra-marcado" onSubmit={e => { e.preventDefault(); void enviar(() => anotar()) }}>
        <textarea ref={ref} autoFocus rows={3} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Anotá lo que te pidieron, aunque sea al pasar." maxLength={2000} aria-label="Nota"
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void enviar(() => anotar()) } }} />
        <div className="fila-botones" style={{ justifyContent: 'space-between' }}>
          <span className="texto-3">Ctrl + Enter para guardar. Solo lo ves vos.</span>
          <button className="btn btn-primario" disabled={!texto.trim() || enviando}>Anotar</button>
        </div>
      </form>
      <section className="seccion">
        <div className="seccion-titulo"><h2>Para pasar a tarea</h2><span className="cuenta">{pendientes.length}</span></div>
        <div className="lista cascada">
          {notas && pendientes.length === 0 && <Vacio titulo="No tenés nada anotado sin pasar." texto="Escribí arriba lo que te acuerdes al pasar. Después, con un toque, lo pasás a tarea." />}
          {pendientes.map((n, i) => (
            <div key={n.id} className="nota" style={{ '--i': i } as CSSProperties}>
              <div className="nota-texto"><p>{n.texto}</p><span className="texto-3">{fechaHora(n.creado_el)}</span></div>
              <div className="fila-botones">
                <button className="btn btn-silencioso btn-chico" onClick={() => borrar(n)}>Borrar</button>
                <button className="btn btn-secundario btn-chico" onClick={() => setPasando(n)}><Icono n="flecha" t={14} />Pasar a tarea</button>
              </div>
            </div>
          ))}
        </div>
      </section>
      {pasadas.length > 0 && (
        <details className="seccion plegable">
          <summary className="seccion-titulo"><Icono n="flecha" t={14} /><h2>Ya pasadas a tarea</h2><span className="cuenta">{pasadas.length}</span></summary>
          <div className="lista">
            {pasadas.map(n => (
              <div key={n.id} className="nota">
                <div className="nota-texto"><p className="texto-2">{n.texto}</p><span className="texto-3">{fechaHora(n.creado_el)}</span></div>
                <button className="btn btn-silencioso btn-chico" onClick={() => ir('hoy', n.tarea_id)}>Ver tarea</button>
              </div>
            ))}
          </div>
        </details>
      )}
      {pasando && <NuevaTarea cerrar={() => setPasando(null)} alCrear={id => pasarATarea(pasando, id)}
        inicial={{ nombre: pasando.texto.split('\n')[0]!.slice(0, 140), detalle: pasando.texto.includes('\n') ? pasando.texto : undefined, origen: 'anotador' }} />}
    </Marco>
  )
}
