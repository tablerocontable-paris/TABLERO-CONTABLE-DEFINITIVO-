import { useCallback, useEffect, useState } from 'react'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { Icono } from '../ui/Icono'
import { olvidarInterruptores } from '../lib/interruptores'

interface Funcion { clave: string; titulo: string; descripcion: string; encendido_por_defecto: boolean }

/** Funciones nuevas que el jefe prende o apaga para el área (interruptores, como Fowler y GitHub): sirve para probar
 *  algo nuevo con un equipo antes de abrirlo a todos. Para una sola persona: cambiar_interruptor con p_persona. */
export function FuncionesArea({ areaId }: { areaId: string }) {
  const { avisar } = useAvisos()
  const [lista, setLista] = useState<Funcion[] | null>(null)
  const [area, setArea] = useState<Map<string, boolean>>(new Map())
  const cargar = useCallback(async () => {
    const [{ data, error }, { data: i, error: e2 }] = await Promise.all([
      supabase.from('interruptores_catalogo').select('clave, titulo, descripcion, encendido_por_defecto').order('titulo'),
      supabase.from('interruptores').select('clave, encendido').eq('area_id', areaId),
    ])
    if (error || e2) { avisar(textoError(error ?? e2), 'error'); return }
    setLista((data ?? []) as Funcion[])
    setArea(new Map(((i ?? []) as { clave: string; encendido: boolean }[]).map(x => [x.clave, x.encendido])))
  }, [areaId, avisar])
  useEffect(() => { cargar() }, [cargar])
  async function cambiar(f: Funcion, valor: string) {
    const encendido = valor === 'si' ? true : valor === 'no' ? false : null
    const { error } = await supabase.rpc('cambiar_interruptor', { p_clave: f.clave, p_area: areaId, p_persona: null, p_encendido: encendido })
    if (error) { avisar(textoError(error), 'error'); return }
    olvidarInterruptores()
    avisar(encendido === null ? `${f.titulo}: como siempre` : `${f.titulo}: ${encendido ? 'prendida' : 'apagada'} para el área`)
    cargar()
  }
  if (!lista?.length) return null
  return (
    <section className="bloque" aria-labelledby="funciones-area">
      <div className="bloque-titulo" id="funciones-area"><Icono n="ayuda" t={16} />Funciones nuevas del área</div>
      <p className="texto-3">Prendé o apagá una función para toda el área. «Como siempre» usa el valor del tablero.</p>
      <div className="lista">
        {lista.map(f => (
          <div key={f.clave} className="fila fila-funcion">
            <span><strong>{f.titulo}</strong><span className="texto-3">{f.descripcion}</span></span>
            <select className="input input-chico" aria-label={`${f.titulo} en el área`} value={area.has(f.clave) ? (area.get(f.clave) ? 'si' : 'no') : 'siempre'}
              onChange={e => void cambiar(f, e.target.value)}>
              <option value="siempre">Como siempre ({f.encendido_por_defecto ? 'prendida' : 'apagada'})</option>
              <option value="si">Prendida</option>
              <option value="no">Apagada</option>
            </select>
          </div>
        ))}
      </div>
    </section>
  )
}
