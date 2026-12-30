import { useEffect, useState } from 'react'
import { supabase, textoError } from '../lib/supabase'
import { Logo } from '../ui/Logo'
import { ambiente } from '../lib/ambientes'
import type { Empresa, Persona, Rol } from '../lib/tipos'
import { SelectorPeso } from '../ui/piezas'
import { ordenEs } from '../lib/texto'
import { ROL_TEXTO as ROL } from '../lib/navegacion'

interface Prog { id: string; tarea_tipo_id: string; tareas_tipo: { nombre: string } | null; empresa_id: string | null; referencia: string | null; peso: number | null; minutos_estandar: number | null }

/** Primer ingreso: confirmar datos, revisar las tareas que te tocan y cuánto tiempo lleva cada una. Después arranca el recorrido guiado. */
export function Bienvenida({ persona, rol, areaId, areaNombre, empresas, listo, repaso = false }: { persona: Persona; rol: Rol; areaId: string; areaNombre: string; empresas: Map<string, Empresa>; listo: () => void; repaso?: boolean }) {
  const [paso, setPaso] = useState(repaso ? 1 : 0)
  const [pesos, setPesos] = useState<Record<string, number>>({})
  const [progs, setProgs] = useState<Prog[]>([])
  const [noMeToca, setNoMeToca] = useState<Set<string>>(new Set())
  const [minutos, setMinutos] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null); const [enviando, setEnviando] = useState(false)
  const [cargadas, setCargadas] = useState(false)
  useEffect(() => {
    supabase.from('programaciones').select('id, tarea_tipo_id, empresa_id, referencia, peso, minutos_estandar, tareas_tipo(nombre)').eq('responsable_id', persona.id).eq('activa', true)
      .then(({ data, error: e }) => {
        if (e) { setError(`No pudimos leer tus tareas: ${textoError(e)}. Probá de nuevo en un momento.`); return }
        setCargadas(true)
        const lista = ((data ?? []) as unknown as Prog[]).sort((a, b) => ordenEs(a.tareas_tipo?.nombre ?? '', b.tareas_tipo?.nombre ?? '')
          || (a.empresa_id ?? '').localeCompare(b.empresa_id ?? '') || (a.referencia ?? '').localeCompare(b.referencia ?? ''))
        setProgs(lista)
        // En el repaso se ve lo que ya estaba cargado.
        if (repaso) {
          setPesos(Object.fromEntries(lista.filter(p => p.peso).map(p => [p.id, p.peso!])))
          setMinutos(Object.fromEntries(lista.filter(p => p.minutos_estandar).map(p => [p.id, String(p.minutos_estandar)])))
        }
      })
  }, [persona.id, repaso])

  async function terminar() {
    setEnviando(true); setError(null)
    const est: Record<string, number> = {}
    for (const [k, v] of Object.entries(minutos)) { const n = Number(v); if (n > 0) est[k] = n }
    const nombre = (p: Prog) => `${p.tareas_tipo?.nombre}${p.referencia ? ` · ${p.referencia}` : ''}${p.empresa_id ? ` (${empresas.get(p.empresa_id)?.nombre})` : ''}`
    const lista = progs.filter(p => noMeToca.has(p.id)).map(p => `- ${nombre(p)}`)
    const tiempos = progs.filter(p => !noMeToca.has(p.id) && (est[p.id] || pesos[p.id]))
      .map(p => `- ${nombre(p)}: ${[est[p.id] ? `${est[p.id]} min` : '', pesos[p.id] ? `peso ${pesos[p.id]}` : ''].filter(Boolean).join(', ')}`)
    // Jefe y supervisor guardan peso y minutos directo; el empleado se los propone al jefe como pedido.
    // Todos juntos: si uno falla no queda ninguno a medias.
    if (rol !== 'empleado') {
      const cambios = progs.filter(p => !noMeToca.has(p.id) && (est[p.id] || pesos[p.id]))
        .map(p => ({ programacion: p.id, peso: pesos[p.id] ?? null, minutos: est[p.id] ?? null }))
      if (cambios.length) {
        const { error } = await supabase.rpc('fijar_pesos', { p_cambios: cambios })
        if (error) { setEnviando(false); setError(textoError(error)); return }
      }
    }
    const partes = [
      lista.length ? `Dice que estas tareas no le tocan. Revisar a quién se asignan:\n${lista.join('\n')}` : '',
      rol === 'empleado' && tiempos.length ? `Tiempo y peso que propone para cada tarea:\n${tiempos.join('\n')}` : '',
    ].filter(Boolean)
    if (partes.length) {
      const { error } = await supabase.from('pedidos').insert({ area_destino_id: areaId, pedido_por_id: persona.id, pedido_por_texto: persona.nombre, creado_por: persona.id,
        detalle: `${repaso ? 'Repaso de tareas' : 'Primer ingreso'} de ${persona.nombre}.\n\n${partes.join('\n\n')}` })
      if (error) { setEnviando(false); setError(textoError(error)); return }
    }
    const { error } = repaso ? { error: null } : await supabase.auth.updateUser({ data: { primer_ingreso_listo: true, minutos_por_tarea: est } })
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
          <h1>Hola, {persona.nombre.split(' ')[0]}</h1>
          <p className="texto-2">Antes de empezar, confirmá tus datos. Si algo está mal, avisale a tu jefe, que es quien maneja las altas.</p>
          <div className="datos-ficha" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div><span>Nombre</span><strong>{persona.nombre}</strong></div><div><span>Correo</span><strong>{persona.correo}</strong></div>
            <div><span>Área</span><strong>{areaNombre}</strong></div><div><span>Rol</span><strong>{ROL[rol]}</strong></div>
          </div>
          <div className="fila-botones" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primario" onClick={() => setPaso(1)}>Están bien</button></div>
        </>)}
        {paso === 1 && (<>
          <h1>Tus tareas de todos los meses</h1>
          <p className="texto-2">Estas son las tareas que figuran a tu nombre. Destildá las que no te tocan y, en cada una, anotá cuánto te lleva y cuánto pesa (1 liviana, 2 media, 3 pesada, 5 muy pesada).
            {rol === 'empleado' ? ' Tu jefe recibe tu propuesta y la confirma.' : ' Como jefe o supervisor, se guarda directo.'}</p>
          <div className="lista-bienvenida">
            {!cargadas && !error && <div className="vacio" aria-busy="true">Cargando…</div>}
            {cargadas && progs.length === 0 && <div className="vacio">Todavía no tenés tareas asignadas. Tu jefe te las asigna.</div>}
            {!cargadas && error && <div className="vacio" role="alert">{error}</div>}
            {progs.map(p => {
              const e = p.empresa_id ? empresas.get(p.empresa_id) : undefined; const toca = !noMeToca.has(p.id)
              return (
                <div key={p.id} className={`fila-bienvenida ${toca ? '' : 'no-toca'}`}>
                  <input type="checkbox" checked={toca} aria-label={`Me toca: ${p.tareas_tipo?.nombre ?? 'tarea'}${p.referencia ? ` · ${p.referencia}` : ''}${e ? ` · ${e.nombre}` : ''}`} onChange={() => { const s = new Set(noMeToca); toca ? s.add(p.id) : s.delete(p.id); setNoMeToca(s) }} />
                  <span className="punto" style={{ background: ambiente(e?.color).color }} />
                  <span className="nombre-corto">{p.tareas_tipo?.nombre}{p.referencia && <span className="texto-3"> · {p.referencia}</span>}{e && <span className="texto-3"> · {e.nombre}</span>}</span>
                  <SelectorPeso chico valor={pesos[p.id] ?? null} deshabilitado={!toca} alCambiar={n => setPesos({ ...pesos, [p.id]: n })} />
                  <label className="minutos"><input inputMode="numeric" disabled={!toca} value={minutos[p.id] ?? ''} onChange={ev => setMinutos({ ...minutos, [p.id]: ev.target.value.replace(/\D/g, '') })} placeholder="—" /> min</label>
                </div>
              )
            })}
          </div>
          <div className="fila-botones" style={{ justifyContent: 'space-between' }}><button className="btn btn-silencioso" onClick={() => repaso ? listo() : setPaso(0)}>{repaso ? 'Cancelar' : 'Volver'}</button><button className="btn btn-primario" disabled={!cargadas} onClick={() => setPaso(2)}>Seguir</button></div>
        </>)}
        {paso === 2 && (<>
          <h1>{repaso ? 'Listo' : 'Listo para arrancar'}</h1>
          <p className="texto-2">{noMeToca.size ? `Le avisamos a tu jefe que ${noMeToca.size === 1 ? 'una tarea no te toca' : `${noMeToca.size} tareas no te tocan`}, para que las reasigne. ` : ''}Los tiempos ayudan a tu jefe a repartir la carga.</p>
          {!repaso && <p className="texto-2">Ahora te mostramos el tablero en un recorrido corto. Lo podés volver a ver cuando quieras desde tu menú, abajo a la izquierda.</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="fila-botones" style={{ justifyContent: 'space-between' }}><button className="btn btn-silencioso" onClick={() => setPaso(1)}>Volver</button><button className="btn btn-primario" disabled={enviando} onClick={terminar}>{enviando ? 'Guardando…' : repaso ? 'Guardar' : 'Empezar'}</button></div>
        </>)}
      </div>
    </div>
  )
}
