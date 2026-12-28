import { useEffect, useState } from 'react'
import { supabase, textoError } from '../lib/supabase'
import { Logo } from '../ui/Logo'
import { ambiente } from '../lib/ambientes'
import type { Empresa, Persona, Rol } from '../lib/tipos'

interface Prog { id: string; tarea_tipo_id: string; tareas_tipo: { nombre: string } | null; empresa_id: string | null }
const ROL = { jefe: 'Jefe', supervisor: 'Supervisor', empleado: 'Empleado' } as const

/** Primer ingreso: confirmar datos, revisar las tareas que te tocan y cuánto tiempo lleva cada una. Después arranca el recorrido guiado. */
export function Bienvenida({ persona, rol, areaId, areaNombre, empresas, listo }: { persona: Persona; rol: Rol; areaId: string; areaNombre: string; empresas: Map<string, Empresa>; listo: () => void }) {
  const [paso, setPaso] = useState(0)
  const [progs, setProgs] = useState<Prog[]>([])
  const [noMeToca, setNoMeToca] = useState<Set<string>>(new Set())
  const [minutos, setMinutos] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null); const [enviando, setEnviando] = useState(false)
  useEffect(() => {
    supabase.from('programaciones').select('id, tarea_tipo_id, empresa_id, tareas_tipo(nombre)').eq('responsable_id', persona.id).eq('activa', true)
      .then(({ data }) => setProgs(((data ?? []) as unknown as Prog[]).sort((a, b) => (a.tareas_tipo?.nombre ?? '').localeCompare(b.tareas_tipo?.nombre ?? '', 'es'))))
  }, [persona.id])

  async function terminar() {
    setEnviando(true); setError(null)
    const est: Record<string, number> = {}
    for (const [k, v] of Object.entries(minutos)) { const n = Number(v); if (n > 0) est[k] = n }
    const nombre = (p: Prog) => `${p.tareas_tipo?.nombre}${p.empresa_id ? ` (${empresas.get(p.empresa_id)?.nombre})` : ''}`
    const lista = progs.filter(p => noMeToca.has(p.id)).map(p => `- ${nombre(p)}`)
    const tiempos = progs.filter(p => !noMeToca.has(p.id) && est[p.id]).map(p => `- ${nombre(p)}: ${est[p.id]} min`)
    // Jefe y supervisor guardan el tiempo estándar directo en el catálogo; el resto se lo pasa al jefe como pedido.
    if (rol !== 'empleado') {
      for (const p of progs) if (!noMeToca.has(p.id) && est[p.id]) await supabase.from('tareas_tipo').update({ minutos_estandar: est[p.id] }).eq('id', p.tarea_tipo_id)
    }
    const partes = [
      lista.length ? `Dice que estas tareas no le tocan. Revisar a quién se asignan:\n${lista.join('\n')}` : '',
      rol === 'empleado' && tiempos.length ? `Tiempo que le lleva cada tarea:\n${tiempos.join('\n')}` : '',
    ].filter(Boolean)
    if (partes.length) {
      const { error } = await supabase.from('pedidos').insert({ area_destino_id: areaId, pedido_por_id: persona.id, pedido_por_texto: persona.nombre, creado_por: persona.id,
        detalle: `Primer ingreso de ${persona.nombre}.\n\n${partes.join('\n\n')}` })
      if (error) { setEnviando(false); setError(textoError(error)); return }
    }
    const { error } = await supabase.auth.updateUser({ data: { primer_ingreso_listo: true, minutos_por_tarea: est } })
    setEnviando(false)
    if (error) { setError(textoError(error)); return }
    listo()
  }

  return (
    <div className="pantalla-aviso">
      <div className="aviso-caja bienvenida entra-marcado" key={paso}>
        <Logo alto={26} />
        <div className="pasos-bienvenida" aria-hidden="true">{[0, 1, 2].map(i => <span key={i} className={i <= paso ? 'activo' : ''} />)}</div>
        {paso === 0 && (<>
          <h1>Bienvenido, {persona.nombre.split(' ')[0]}</h1>
          <p className="texto-2">Antes de empezar, confirmá tus datos. Si algo está mal, avisale a tu jefe: él maneja las altas.</p>
          <div className="datos-ficha" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div><span>Nombre</span><strong>{persona.nombre}</strong></div><div><span>Correo</span><strong>{persona.correo}</strong></div>
            <div><span>Área</span><strong>{areaNombre}</strong></div><div><span>Rol</span><strong>{ROL[rol]}</strong></div>
          </div>
          <div className="fila-botones" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primario" onClick={() => setPaso(1)}>Están bien</button></div>
        </>)}
        {paso === 1 && (<>
          <h1>Tus tareas de todos los meses</h1>
          <p className="texto-2">Estas son las tareas que figuran a tu nombre. Destildá las que no te tocan y anotá cuánto te lleva cada una, más o menos.</p>
          <div className="lista-bienvenida">
            {progs.length === 0 && <div className="vacio">Todavía no tenés tareas asignadas. Tu jefe te las asigna.</div>}
            {progs.map(p => {
              const e = p.empresa_id ? empresas.get(p.empresa_id) : undefined; const toca = !noMeToca.has(p.id)
              return (
                <div key={p.id} className={`fila-bienvenida ${toca ? '' : 'no-toca'}`}>
                  <input type="checkbox" checked={toca} aria-label="Me toca" onChange={() => { const s = new Set(noMeToca); toca ? s.add(p.id) : s.delete(p.id); setNoMeToca(s) }} />
                  <span className="punto" style={{ background: ambiente(e?.color).color }} />
                  <span className="nombre-corto">{p.tareas_tipo?.nombre}</span>
                  <label className="minutos"><input inputMode="numeric" disabled={!toca} value={minutos[p.id] ?? ''} onChange={ev => setMinutos({ ...minutos, [p.id]: ev.target.value.replace(/\D/g, '') })} placeholder="—" /> min</label>
                </div>
              )
            })}
          </div>
          <div className="fila-botones" style={{ justifyContent: 'space-between' }}><button className="btn btn-silencioso" onClick={() => setPaso(0)}>Volver</button><button className="btn btn-primario" onClick={() => setPaso(2)}>Seguir</button></div>
        </>)}
        {paso === 2 && (<>
          <h1>Listo para arrancar</h1>
          <p className="texto-2">{noMeToca.size ? `Le avisamos a tu jefe que ${noMeToca.size === 1 ? 'una tarea no te toca' : `${noMeToca.size} tareas no te tocan`}, para que las reasigne. ` : ''}Los tiempos ayudan a tu jefe a repartir la carga.</p>
          <p className="texto-2">Ahora te mostramos el tablero en un recorrido corto. Lo podés volver a ver cuando quieras desde el botón de ayuda.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="fila-botones" style={{ justifyContent: 'space-between' }}><button className="btn btn-silencioso" onClick={() => setPaso(1)}>Volver</button><button className="btn btn-primario" disabled={enviando} onClick={terminar}>{enviando ? 'Guardando…' : 'Empezar'}</button></div>
        </>)}
      </div>
    </div>
  )
}
