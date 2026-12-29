import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { useTareas } from '../lib/datos'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../lib/avisos'
import { useEnvio } from '../lib/envio'
import { ir } from '../lib/ruta'
import { estadoVisible, ambiente } from '../lib/ambientes'
import { fechaLarga, hoyISO } from '../lib/fechas'
import type { Tarea } from '../lib/tipos'
import { Marco, type ItemNav } from './Marco'
import { Ficha } from './Ficha'
import { Ventana } from '../ui/Ventana'
import { Icono } from '../ui/Icono'
import { useGlobo, type PropsDisparador } from '../ui/Globo'
import { ChipEstado, EtiquetaEmpresa } from '../ui/piezas'

type TipoEvento = 'impuesto' | 'ganancias' | 'cierre_mes' | 'cierre_ejercicio' | 'ausencia' | 'feriado'
interface Evento { tipo: TipoEvento; fecha: string; hasta: string; titulo: string; detalle: string; empresa_id: string | null; persona_id: string | null; ref: string | null }
type Capa = 'impuestos' | 'ganancias' | 'cierres' | 'ausencias' | 'tareas'

const CAPAS: { id: Capa; texto: string }[] = [
  { id: 'impuestos', texto: 'Impuestos' }, { id: 'ganancias', texto: 'Ganancias' }, { id: 'cierres', texto: 'Cierres' },
  { id: 'ausencias', texto: 'Ausencias' }, { id: 'tareas', texto: 'Tareas' },
]
const CAPA_DE: Record<TipoEvento, Capa | null> = {
  impuesto: 'impuestos', ganancias: 'ganancias', cierre_mes: 'cierres', cierre_ejercicio: 'cierres', ausencia: 'ausencias', feriado: null,
}
const ORDEN: Record<TipoEvento, number> = { cierre_ejercicio: 0, cierre_mes: 1, ganancias: 2, impuesto: 3, ausencia: 4, feriado: 5 }
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const iso = (d: Date) => d.toISOString().slice(0, 10)
const sumar = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d) }

/** Calendario de vencimientos impositivos, Ganancias, cierres de mes y de ejercicio, ausencias y tareas del mes.
 *  Cada uno ve lo suyo: el empleado sus impuestos y ausencias, el supervisor su equipo y el jefe todo (lo decide la base). */
export function Calendario({ items, tareaAbierta }: { items: (n: number) => ItemNav[]; tareaAbierta: string | null }) {
  const { areaNombre, rol, empresaPorId } = useSesion()
  const { avisar } = useAvisos()
  const hoy = hoyISO()
  const [mes, setMes] = useState(() => ({ anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) }))
  const [elegido, setElegido] = useState(hoy)
  const [capas, setCapas] = useState<Set<Capa>>(() => new Set(CAPAS.map(c => c.id)))
  const [eventos, setEventos] = useState<Evento[] | null>(null)
  const [ajustes, setAjustes] = useState(false)
  const { tareas, cronometro, recargar } = useTareas({ soloMias: rol === 'empleado' })
  const { disparador, globo } = useGlobo()

  // La grilla arranca el lunes de la semana del día 1 y termina el domingo de la semana del último día.
  const dias = useMemo(() => {
    const primero = new Date(Date.UTC(mes.anio, mes.mes - 1, 1))
    const desde = sumar(iso(primero), -((primero.getUTCDay() + 6) % 7))
    const ultimo = new Date(Date.UTC(mes.anio, mes.mes, 0))
    const hasta = sumar(iso(ultimo), (7 - ultimo.getUTCDay()) % 7)
    const lista: string[] = []
    for (let d = desde; d <= hasta; d = sumar(d, 1)) lista.push(d)
    return lista
  }, [mes])
  const desde = dias[0]!, hasta = dias[dias.length - 1]!

  const cargar = useCallback(async () => {
    setEventos(null)
    const { data, error } = await supabase.rpc('calendario', { p_desde: desde, p_hasta: hasta })
    if (error) { avisar(textoError(error), 'error'); setEventos([]) } else setEventos((data ?? []) as Evento[])
  }, [desde, hasta, avisar])
  useEffect(() => { void cargar() }, [cargar])

  const porDia = useMemo(() => {
    const m = new Map<string, Evento[]>()
    for (const e of eventos ?? []) {
      for (let d = e.fecha; d <= e.hasta; d = sumar(d, 1)) { const l = m.get(d) ?? []; l.push(e); m.set(d, l) }
    }
    for (const l of m.values()) l.sort((a, b) => ORDEN[a.tipo] - ORDEN[b.tipo] || a.titulo.localeCompare(b.titulo, 'es'))
    return m
  }, [eventos])
  const tareasPorDia = useMemo(() => {
    const m = new Map<string, Tarea[]>()
    for (const t of tareas ?? []) { if (!t.vence_el || t.estado === 'anulada') continue; const l = m.get(t.vence_el) ?? []; l.push(t); m.set(t.vence_el, l) }
    return m
  }, [tareas])

  const visible = (e: Evento) => { const c = CAPA_DE[e.tipo]; return c === null || capas.has(c) }
  const delDia = (d: string) => (porDia.get(d) ?? []).filter(visible)
  const tareasDel = (d: string) => (capas.has('tareas') ? tareasPorDia.get(d) ?? [] : [])
  const cambiarMes = (n: number) => setMes(m => { const t = m.mes - 1 + n; return { anio: m.anio + Math.floor(t / 12), mes: ((t % 12) + 12) % 12 + 1 } })
  const alternar = (c: Capa) => setCapas(s => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n })
  const irAHoy = () => { setMes({ anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) }); setElegido(hoy) }

  const resumenTareas = (d: string) => () => {
    const l = tareasDel(d); if (!l.length) return null
    return (
      <div className="globo-tareas">
        <div className="globo-cabecera"><strong>Tareas que vencen</strong><span>{fechaLarga(d)}</span></div>
        <ul>{l.slice(0, 6).map(t => <li key={t.id}><span className="globo-nombre">{t.nombre}</span><EtiquetaEmpresa empresa={t.empresa_id ? empresaPorId.get(t.empresa_id) : undefined} /><ChipEstado estado={estadoVisible(t, hoy)} chico /></li>)}</ul>
        {l.length > 6 && <span className="texto-3">y {l.length - 6} más: tocá el día para verlas todas</span>}
      </div>
    )
  }
  const resumenEvento = (e: Evento) => () => (
    <div className="globo-tareas"><div className="globo-cabecera"><strong>{e.titulo}</strong></div><span className="texto-3">{e.detalle}</span></div>
  )

  const eventosElegido = delDia(elegido)
  const tareasElegido = tareasDel(elegido)
  const proximos = useMemo(() => (eventos ?? []).filter(e => e.tipo !== 'feriado' && e.fecha >= hoy && visible(e)).slice(0, 8), [eventos, hoy, capas]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Marco items={items(0)} activo="calendario" seccion={areaNombre} titulo="Calendario" alCrear={recargar}
      acciones={<button className="btn btn-secundario" onClick={() => setAjustes(true)}><Icono n="bandeja" t={16} /><span className="solo-compu">Avisos por mail</span></button>}>
      <div className="cal-barra">
        <div className="cal-mes">
          <button className="btn btn-silencioso btn-chico" onClick={() => cambiarMes(-1)} aria-label="Mes anterior"><Icono n="flecha" t={16} className="giro-izq" /></button>
          <h2 aria-live="polite">{MESES[mes.mes - 1]} {mes.anio}</h2>
          <button className="btn btn-silencioso btn-chico" onClick={() => cambiarMes(1)} aria-label="Mes siguiente"><Icono n="flecha" t={16} /></button>
          <button className="btn btn-secundario btn-chico" onClick={irAHoy}>Hoy</button>
        </div>
        <div className="cal-capas" role="group" aria-label="Qué mostrar">
          {CAPAS.map(c => <button key={c.id} type="button" className={`cal-capa capa-${c.id} ${capas.has(c.id) ? 'activa' : ''}`} aria-pressed={capas.has(c.id)} onClick={() => alternar(c.id)}>
            <span className="cal-muestra" aria-hidden="true" />{c.texto}</button>)}
        </div>
      </div>

      <div className="cal-cuerpo">
        <div className={`cal-grilla entra-marcado ${eventos === null ? 'cargando' : ''}`} role="grid" aria-label={`${MESES[mes.mes - 1]} ${mes.anio}`}>
          <div className="cal-semana cal-cabecera" role="row">{SEMANA.map(s => <span key={s} role="columnheader">{s}</span>)}</div>
          {Array.from({ length: dias.length / 7 }, (_, w) => (
            <div key={w} className="cal-semana" role="row">
              {dias.slice(w * 7, w * 7 + 7).map((d, i) => {
                const ev = delDia(d); const ts = tareasDel(d)
                const feriado = (porDia.get(d) ?? []).find(e => e.tipo === 'feriado')
                const fuera = Number(d.slice(5, 7)) !== mes.mes
                const finde = i >= 5
                const lista = ev.filter(e => e.tipo !== 'feriado')
                const max = ts.length ? 2 : 3
                return (
                  <div key={d} role="gridcell" aria-selected={d === elegido}
                    className={`cal-dia ${fuera ? 'fuera' : ''} ${finde || feriado ? 'no-habil' : ''} ${d === hoy ? 'hoy' : ''} ${d === elegido ? 'elegido' : ''}`}>
                    <button type="button" className="cal-dia-boton" onClick={() => setElegido(d)}
                      aria-label={`${fechaLarga(d)}${feriado ? `, feriado: ${feriado.titulo}` : ''}: ${lista.length + ts.length ? `${lista.length} vencimientos o eventos, ${ts.length} tareas` : 'sin eventos'}`}>
                      <span className="cal-numero">{Number(d.slice(8))}</span>
                      {feriado && <span className="cal-feriado">{feriado.titulo}</span>}
                    </button>
                    <div className="cal-eventos">
                      {lista.slice(0, max).map((e, k) => <PildoraEvento key={`${e.tipo}${e.ref}${k}`} e={e} dia={d} color={e.empresa_id ? ambiente(empresaPorId.get(e.empresa_id)?.color).color : null}
                        {...disparador(`${d}|${e.tipo}|${e.ref}|${k}`, resumenEvento(e))} />)}
                      {lista.length > max && <button type="button" className="cal-mas" onClick={() => setElegido(d)}>+{lista.length - max} más</button>}
                      {ts.length > 0 && <button type="button" className="cal-pildora cal-tareas" onClick={() => setElegido(d)} {...disparador(`${d}|tareas`, resumenTareas(d))}>
                        <Icono n="tablero" t={12} />{ts.length} {ts.length === 1 ? 'tarea' : 'tareas'}</button>}
                    </div>
                  </div>
                )
              })}
            </div>
          ))}
        </div>

        <aside className="cal-detalle" aria-label="Detalle del día">
          <h3>{elegido === hoy ? 'Hoy, ' : ''}{fechaLarga(elegido)}</h3>
          {eventosElegido.length === 0 && tareasElegido.length === 0 && <p className="texto-3">Nada para este día.</p>}
          {eventosElegido.length > 0 && (
            <ul className="cal-lista">
              {eventosElegido.map((e, k) => <li key={`${e.tipo}${e.ref}${k}`} className={`cal-item tipo-${e.tipo}`}>
                <span className="cal-item-marca" style={e.empresa_id ? { background: ambiente(empresaPorId.get(e.empresa_id)?.color).color } : undefined} aria-hidden="true" />
                <span><strong>{e.titulo}</strong><span className="texto-3">{e.detalle}</span></span></li>)}
            </ul>
          )}
          {tareasElegido.length > 0 && (
            <>
              <h4 className="sobretitulo">Tareas que vencen</h4>
              <ul className="cal-lista">
                {tareasElegido.map(t => <li key={t.id}><button type="button" className="cal-tarea" onClick={() => ir('calendario', t.id)}>
                  <span className="globo-nombre">{t.nombre}</span><EtiquetaEmpresa empresa={t.empresa_id ? empresaPorId.get(t.empresa_id) : undefined} /><ChipEstado estado={estadoVisible(t, hoy)} chico /></button></li>)}
              </ul>
            </>
          )}
          {proximos.length > 0 && (
            <>
              <h4 className="sobretitulo">Próximos</h4>
              <ul className="cal-lista cal-proximos">
                {proximos.map((e, k) => <li key={`p${e.tipo}${e.ref}${k}`}><button type="button" onClick={() => setElegido(e.fecha)}>
                  <span className="cal-fecha-chica">{Number(e.fecha.slice(8))}/{Number(e.fecha.slice(5, 7))}</span><span>{e.titulo}</span></button></li>)}
              </ul>
            </>
          )}
        </aside>
      </div>
      {globo}
      {ajustes && <VentanaAvisos cerrar={() => setAjustes(false)} />}
      {tareaAbierta && <Ficha id={tareaAbierta} cerrar={() => ir('calendario')} alCambiar={recargar} cronometroEn={cronometro?.tarea_id ?? null} />}
    </Marco>
  )
}

function PildoraEvento({ e, dia, color, ...resto }: { e: Evento; dia: string; color: string | null } & PropsDisparador) {
  const inicio = e.tipo === 'ausencia' && (e.fecha === dia || new Date(`${dia}T00:00:00Z`).getUTCDay() === 1)
  const fin = e.tipo === 'ausencia' && (e.hasta === dia || new Date(`${dia}T00:00:00Z`).getUTCDay() === 0)
  const texto = e.tipo === 'ausencia' ? (inicio ? e.titulo.replace(/^Ausencia de /, '') : '\u00a0') : e.titulo
  return (
    <span className={`cal-pildora tipo-${e.tipo} ${inicio ? 'inicio' : ''} ${fin ? 'fin' : ''}`} tabIndex={-1} {...resto}>
      {color && e.tipo !== 'ausencia' && <span className="punto" style={{ background: color }} aria-hidden="true" />}
      {e.tipo === 'cierre_mes' && <Icono n="cierre" t={11} />}
      <span className="cal-pildora-texto">{texto}</span>
    </span>
  )
}

const TIPOS_AVISO: { k: 'impuestos' | 'ganancias' | 'cierre_mes' | 'cierre_ejercicio' | 'ausencias'; texto: string; ayuda: string; fabrica: number }[] = [
  { k: 'impuestos', texto: 'Vencimientos impositivos', ayuda: 'IVA, F.931, Convenio Multilateral e Ingresos Brutos', fabrica: 3 },
  { k: 'ganancias', texto: 'Ganancias', ayuda: 'Anticipos, presentación y pago de la DDJJ', fabrica: 7 },
  { k: 'cierre_mes', texto: 'Cierre de mes', ayuda: 'Para revisar lo que falta antes de cerrar cada empresa', fabrica: 3 },
  { k: 'cierre_ejercicio', texto: 'Cierre de balance', ayuda: 'Fin de ejercicio: preparar el balance y ver qué corregir', fabrica: 15 },
  { k: 'ausencias', texto: 'Vacaciones y ausencias', ayuda: 'Las tuyas y las que vas a cubrir, con las tareas que tomás', fabrica: 3 },
]
const OPCIONES = [0, 1, 2, 3, 5, 7, 10, 15, 30]

/** Qué recordatorios quiere cada uno y con cuánta anticipación. No son obligatorios. */
function VentanaAvisos({ cerrar }: { cerrar: () => void }) {
  const { persona } = useSesion()
  const { avisar } = useAvisos()
  const [valores, setValores] = useState<Record<string, number | null> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [enviando, enviar] = useEnvio()
  useEffect(() => {
    supabase.from('avisos_calendario').select('impuestos, ganancias, cierre_mes, cierre_ejercicio, ausencias').eq('persona_id', persona.id).maybeSingle()
      .then(({ data, error }) => {
        if (error) { setError(textoError(error)); return }
        setValores(data ?? Object.fromEntries(TIPOS_AVISO.map(t => [t.k, t.fabrica])))
      })
  }, [persona.id])
  async function guardar(e: FormEvent) {
    e.preventDefault(); if (!valores) return
    const { error } = await supabase.from('avisos_calendario').upsert({ persona_id: persona.id, ...valores, actualizado_el: new Date().toISOString() })
    if (error) setError(textoError(error)); else { avisar('Listo, guardamos tus avisos.'); cerrar() }
  }
  return (
    <Ventana titulo="Avisos de calendario" cerrar={cerrar} ancha>
      <form onSubmit={e => { e.preventDefault(); void enviar(() => guardar(e)) }} style={{ display: 'grid', gap: 14 }}>
        <p className="texto-2">Elegí qué recordatorios querés y con cuánta anticipación. Llegan a tu Bandeja a las 8 de la mañana y también por correo cuando el tablero tenga su propio servidor de correo.</p>
        {!valores && !error && <p className="texto-3" aria-busy="true">Cargando…</p>}
        {valores && <div className="lista avisos-lista">{TIPOS_AVISO.map(t => (
          <label key={t.k} className="aviso-fila">
            <span><strong>{t.texto}</strong><span className="texto-3">{t.ayuda}</span></span>
            <select value={valores[t.k] === null || valores[t.k] === undefined ? '' : String(valores[t.k])}
              onChange={e => setValores(v => ({ ...v, [t.k]: e.target.value === '' ? null : Number(e.target.value) }))}>
              <option value="">No avisarme</option>
              {OPCIONES.map(n => <option key={n} value={n}>{n === 0 ? 'El mismo día' : n === 1 ? '1 día antes' : `${n} días antes`}</option>)}
            </select>
          </label>
        ))}</div>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila-botones"><button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button>
          <button className="btn btn-primario" disabled={enviando || !valores}>{enviando ? 'Guardando…' : 'Guardar'}</button></div>
      </form>
    </Ventana>
  )
}
