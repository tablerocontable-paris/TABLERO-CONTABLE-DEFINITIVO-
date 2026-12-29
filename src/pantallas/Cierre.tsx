import { useCallback, useEffect, useState } from 'react'
import { useSesion } from '../lib/sesion'
import { useTareas } from '../lib/datos'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../lib/avisos'
import { ambiente } from '../lib/ambientes'
import { diasEntre, hoyISO } from '../lib/fechas'
import { fechaParaGuardar } from '../lib/texto'
import type { CierreEmpresa } from '../lib/tipos'
import { Marco, type ItemNav } from './Marco'
import { Ventana } from '../ui/Ventana'
import { Icono } from '../ui/Icono'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export function Cierre({ items }: { items: (n: number) => ItemNav[] }) {
  const { rol, empresas, periodos, areaNombre, recargarBase } = useSesion()
  const { avisar } = useAvisos()
  const periodo = periodos[periodos.length - 1] // el mes abierto más viejo es el que se cierra primero
  const { tareas } = useTareas({ soloMias: false })
  const [cierres, setCierres] = useState<Map<string, CierreEmpresa>>(new Map())
  const [confirmar, setConfirmar] = useState(false)
  const esJefe = rol === 'jefe'
  const hoy = hoyISO()

  const cargar = useCallback(async () => {
    if (!periodo) return
    const { data, error } = await supabase.from('cierres_empresa').select('empresa_id, fecha_estimada, fecha_real').eq('periodo_id', periodo.id)
    if (error) { avisar(`No se pudieron leer las fechas de cierre: ${textoError(error)}`, 'error'); return }
    setCierres(new Map(((data ?? []) as CierreEmpresa[]).map(c => [c.empresa_id, c])))
  }, [periodo?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { cargar() }, [cargar])

  async function guardarFecha(empresaId: string, campo: 'fecha_estimada' | 'fecha_real', valor: string | null) {
    if (!periodo) return
    const { error } = await supabase.from('cierres_empresa').upsert({ periodo_id: periodo.id, empresa_id: empresaId, [campo]: valor }, { onConflict: 'periodo_id,empresa_id' })
    if (error) avisar(textoError(error), 'error'); else { avisar('Fecha guardada'); cargar() }
  }

  const delMes = (tareas ?? []).filter(t => t.periodo_id === periodo?.id)
  // El mes se puede cerrar recién cuando terminó: lo que no se terminó al último día pasa al mes siguiente.
  const desde = periodo ? `${periodo.mes === 12 ? periodo.anio + 1 : periodo.anio}-${String(periodo.mes === 12 ? 1 : periodo.mes + 1).padStart(2, '0')}-01` : ''
  const terminoElMes = !!periodo && hoy >= desde
  const ultimoDia = periodo ? new Date(periodo.anio, periodo.mes, 0).getDate() : 0
  const sinTerminar = delMes.filter(t => !['terminada', 'anulada'].includes(t.estado))
  const nombreMes = periodo ? `${MESES[periodo.mes - 1]} ${periodo.anio}` : ''
  const sig = periodo ? (periodo.mes === 12 ? `${MESES[0]} ${periodo.anio + 1}` : `${MESES[periodo.mes]} ${periodo.anio}`) : ''

  return (
    <Marco items={items(0)} activo="cierre" seccion={areaNombre} titulo={periodo ? `Cierre de ${nombreMes}` : 'Cierre'}>
      {!periodo ? <div className="lista"><div className="vacio"><strong>No hay un mes abierto.</strong></div></div> : (<>
        <section className="seccion entra-marcado">
          <div className="seccion-titulo"><h2>Fecha de cierre por empresa</h2><span className="texto-3">· {esJefe ? 'la ponés vos; es estimativa' : 'la pone tu jefe'}</span></div>
          <div className="lista">
            {empresas.map(e => {
              const c = cierres.get(e.id); const a = ambiente(e.color)
              const d = c?.fecha_estimada ? diasEntre(hoy, c.fecha_estimada) : null
              const deEmpresa = delMes.filter(t => t.empresa_id === e.id)
              const faltan = deEmpresa.filter(t => !['terminada', 'anulada'].includes(t.estado)).length
              return (
                <div key={e.id} className="fila fila-cierre">
                  <span className="franja" style={{ background: a.color }} aria-hidden="true" />
                  <span className="nombre"><strong style={{ color: a.oscuro }}>{e.nombre}</strong>
                    <span className="meta">{e.reporta_a_fabrica ? 'Reporta a fábrica' : 'No reporta a fábrica'} · {faltan} de {deEmpresa.length} tareas sin terminar</span></span>
                  <CampoFecha etiqueta="Cierre estimado" valor={c?.fecha_estimada ?? ''} deshabilitado={!esJefe} guardar={v => guardarFecha(e.id, 'fecha_estimada', v)} />
                  <CampoFecha etiqueta="Cerró el" valor={c?.fecha_real ?? ''} deshabilitado={!esJefe} guardar={v => guardarFecha(e.id, 'fecha_real', v)} />
                  <span className="vence">{c?.fecha_real ? 'Cerrada' : d === null ? 'Sin fecha' : d < 0 ? `Pasó hace ${-d} días` : d === 0 ? 'Cierra hoy' : `Faltan ${d} días`}</span>
                </div>
              )
            })}
          </div>
        </section>

        <section className="seccion entra-marcado" style={{ animationDelay: '80ms' }}>
          <div className="seccion-titulo"><h2>Cerrar el mes en el tablero</h2></div>
          <div className="tarjeta" style={{ padding: 20, display: 'grid', gap: 12 }}>
            <p><strong>{cap(nombreMes)}</strong> se cierra solo el 1/{periodo!.mes === 12 ? 1 : periodo!.mes + 1} a la madrugada: se guarda una foto del mes y ya no se puede cambiar nada, ni vos. {cap(sig)} arranca limpio, desde el catálogo.</p>
            <p className="texto-2">Lo que no se termine al {ultimoDia} ({sinTerminar.length} {sinTerminar.length === 1 ? 'tarea hoy' : 'tareas hoy'}) pasa a {sig} con su checklist, marcado "De {nombreMes}". Cuando se termina, cuenta para {MESES[periodo!.mes - 1]}. Una corrección de un mes cerrado va como tarea anexa.</p>
            {terminoElMes && esJefe && <>
              <p className="aviso-linea"><Icono n="cierre" t={16} />{cap(nombreMes)} ya terminó y todavía no se cerró solo. Podés cerrarlo ahora.</p>
              <div className="fila-botones"><button className="btn btn-peligro" onClick={() => setConfirmar(true)}><Icono n="cierre" t={16} />Cerrar {nombreMes}</button></div>
            </>}
          </div>
        </section>
        <ComoQuedo />
      </>)}
      {confirmar && periodo && <ConfirmarCierre mes={nombreMes} sig={sig} pasan={sinTerminar.length} cerrar={() => setConfirmar(false)} confirmar={async () => {
        const { data, error } = await supabase.rpc('cerrar_periodo', { p_periodo: periodo.id })
        if (error) { avisar(textoError(error), 'error'); return }
        setConfirmar(false); avisar(`${cap(nombreMes)} cerrado. Pasaron ${data} tareas a ${sig}.`); await recargarBase()
      }} />}
    </Marco>
  )
}

function ConfirmarCierre({ mes, sig, pasan, cerrar, confirmar }: { mes: string; sig: string; pasan: number; cerrar: () => void; confirmar: () => void }) {
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const palabra = mes.split(' ')[0]!.toUpperCase()
  return (
    <Ventana titulo={`¿Cerrar ${mes}?`} cerrar={cerrar}>
      <p>No tiene vuelta atrás: el mes queda congelado. {pasan} {pasan === 1 ? 'tarea pasa' : 'tareas pasan'} a {sig} marcadas como de {mes}.</p>
      <label className="campo"><span className="campo-etiqueta">Para confirmar, escribí {palabra}</span>
        <input autoFocus value={texto} onChange={e => setTexto(e.target.value)} /></label>
      <div className="fila-botones">
        <button className="btn btn-silencioso" onClick={cerrar}>Cancelar</button>
        <button className="btn btn-primario" disabled={texto.trim().toUpperCase() !== palabra || enviando} onClick={async () => { setEnviando(true); await confirmar(); setEnviando(false) }}>
          {enviando ? 'Cerrando…' : `Cerrar ${mes}`}</button>
      </div>
    </Ventana>
  )
}
function cap(s: string) { return s.charAt(0).toUpperCase() + s.slice(1) }

/** Fecha que se guarda sola, pero solo cuando está entera: al tipear el año, el campo pasa por 0002, 0020…
 *  y antes se guardaba cada una (con su aviso). Si queda a medio escribir, al salir vuelve a la guardada. */
export function CampoFecha({ etiqueta, valor, deshabilitado, guardar }: { etiqueta: string; valor: string; deshabilitado: boolean; guardar: (v: string | null) => void }) {
  const [local, setLocal] = useState(valor)
  useEffect(() => setLocal(valor), [valor])
  return (
    <label className="campo campo-linea"><span className="campo-etiqueta">{etiqueta}</span>
      <input type="date" value={local} disabled={deshabilitado} min="2000-01-01" max="2100-12-31"
        onChange={ev => { const v = ev.target.value; setLocal(v); const g = fechaParaGuardar(v); if (g !== undefined && (g ?? '') !== valor) guardar(g) }}
        onBlur={() => { if (fechaParaGuardar(local) === undefined) setLocal(valor) }} /></label>
  )
}

interface Avance { empresa_id: string | null; total: number; terminadas_en_el_mes: number; terminadas_despues: number; en_cero: number; sin_terminar: number; anuladas: number }

/** Cómo quedó el último mes cerrado: cada tarea una vez, con lo que se terminó después del cierre
 *  contando para ese mes (por ejemplo, un banco de diciembre conciliado en enero). */
function ComoQuedo() {
  const { areaId, empresaPorId } = useSesion()
  const [mes, setMes] = useState<{ id: string; anio: number; mes: number } | null>(null)
  const [filas, setFilas] = useState<Avance[] | null>(null)
  useEffect(() => {
    supabase.from('periodos').select('id, anio, mes').eq('area_id', areaId).eq('estado', 'cerrado')
      .order('anio', { ascending: false }).order('mes', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => {
        setMes(data as typeof mes)
        if (data) supabase.rpc('avance_del_mes', { p_periodo: data.id }).then(({ data: a }) => setFilas((a ?? []) as Avance[]))
      })
  }, [areaId])
  if (!mes || !filas) return null
  const nombre = `${MESES[mes.mes - 1]} ${mes.anio}`
  const tot = filas.reduce((s, f) => ({ total: s.total + f.total, mes: s.mes + f.terminadas_en_el_mes, despues: s.despues + f.terminadas_despues, faltan: s.faltan + f.sin_terminar }), { total: 0, mes: 0, despues: 0, faltan: 0 })
  return (
    <section className="seccion entra-marcado" style={{ animationDelay: '120ms' }}>
      <div className="seccion-titulo"><h2>Cómo quedó {nombre}</h2><span className="texto-3">· lo que se terminó después del cierre cuenta para {MESES[mes.mes - 1]}</span></div>
      <div className="lista">
        <div className="fila fila-avance encabezado-tabla" aria-hidden="true"><span>Empresa</span><span>Tareas</span><span>En el mes</span><span>Después</span><span>Sin terminar</span></div>
        {filas.sort((a, b) => (empresaPorId.get(a.empresa_id ?? '')?.nombre ?? 'zz').localeCompare(empresaPorId.get(b.empresa_id ?? '')?.nombre ?? 'zz', 'es')).map(f => {
          const e = f.empresa_id ? empresaPorId.get(f.empresa_id) : undefined
          return (
            <div key={f.empresa_id ?? 'sin'} className="fila fila-avance">
              <span className="franja" style={{ background: ambiente(e?.color).color }} aria-hidden="true" />
              <strong style={{ color: e ? ambiente(e.color).oscuro : undefined }}>{e?.nombre ?? 'Sin empresa'}</strong>
              <span className="num">{f.total}</span><span className="num">{f.terminadas_en_el_mes}</span>
              <span className="num">{f.terminadas_despues}</span><span className={`num ${f.sin_terminar ? 'tarde' : ''}`}>{f.sin_terminar}</span>
            </div>
          )
        })}
        <div className="fila fila-avance total"><strong>Total</strong><span className="num">{tot.total}</span><span className="num">{tot.mes}</span><span className="num">{tot.despues}</span><span className={`num ${tot.faltan ? 'tarde' : ''}`}>{tot.faltan}</span></div>
      </div>
    </section>
  )
}
