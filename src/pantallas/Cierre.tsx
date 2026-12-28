import { useCallback, useEffect, useState } from 'react'
import { useSesion } from '../lib/sesion'
import { useTareas } from '../lib/datos'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../lib/avisos'
import { ambiente } from '../lib/ambientes'
import { diasEntre, hoyISO } from '../lib/fechas'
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
    const { data } = await supabase.from('cierres_empresa').select('empresa_id, fecha_estimada, fecha_real').eq('periodo_id', periodo.id)
    setCierres(new Map(((data ?? []) as CierreEmpresa[]).map(c => [c.empresa_id, c])))
  }, [periodo?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { cargar() }, [cargar])

  async function guardarFecha(empresaId: string, campo: 'fecha_estimada' | 'fecha_real', valor: string) {
    if (!periodo) return
    const { error } = await supabase.from('cierres_empresa').upsert({ periodo_id: periodo.id, empresa_id: empresaId, [campo]: valor || null }, { onConflict: 'periodo_id,empresa_id' })
    if (error) avisar(textoError(error), 'error'); else { avisar('Fecha guardada'); cargar() }
  }

  const delMes = (tareas ?? []).filter(t => t.periodo_id === periodo?.id)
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
                  <label className="campo campo-linea"><span className="campo-etiqueta">Cierre estimado</span>
                    <input type="date" value={c?.fecha_estimada ?? ''} disabled={!esJefe} onChange={ev => guardarFecha(e.id, 'fecha_estimada', ev.target.value)} /></label>
                  <label className="campo campo-linea"><span className="campo-etiqueta">Cerró el</span>
                    <input type="date" value={c?.fecha_real ?? ''} disabled={!esJefe} onChange={ev => guardarFecha(e.id, 'fecha_real', ev.target.value)} /></label>
                  <span className="vence">{c?.fecha_real ? 'Cerrada' : d === null ? 'Sin fecha' : d < 0 ? `Pasó hace ${-d} días` : d === 0 ? 'Cierra hoy' : `Faltan ${d} días`}</span>
                </div>
              )
            })}
          </div>
        </section>

        <section className="seccion entra-marcado" style={{ animationDelay: '80ms' }}>
          <div className="seccion-titulo"><h2>Cerrar el mes en el tablero</h2></div>
          <div className="tarjeta" style={{ padding: 20, display: 'grid', gap: 12 }}>
            <p>Al cerrar <strong>{nombreMes}</strong> se guarda una foto del mes y ya no se puede cambiar nada, ni vos. Se abre <strong>{sig}</strong> limpio, desde el catálogo.</p>
            <p className="texto-2">Las tareas sin terminar ({sinTerminar.length}) pasan a {sig} con su checklist y marcadas como "De {nombreMes}". Una corrección de un mes cerrado va como tarea anexa.</p>
            {esJefe
              ? <div className="fila-botones"><button className="btn btn-peligro" onClick={() => setConfirmar(true)}><Icono n="cierre" t={16} />Cerrar {nombreMes}</button></div>
              : <p className="texto-3">El mes lo cierra tu jefe.</p>}
          </div>
        </section>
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
