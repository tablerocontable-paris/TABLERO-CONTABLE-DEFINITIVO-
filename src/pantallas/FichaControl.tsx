import { useCallback, useEffect, useState } from 'react'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { aImporte } from '../lib/texto'
import { fechaHora, hoyISO } from '../lib/fechas'
import { Icono } from '../ui/Icono'
import type { Tarea } from '../lib/tipos'

/** Piezas de control de la ficha de una tarea (brainstorming del 31/12/2026): evidencia, firmas y partidas de la conciliación. */

export interface ControlDefinicion { riesgo: 'bajo' | 'medio' | 'alto'; pide_ruta_papel: boolean; pide_asiento: boolean; tolerancia: number | null }
export const RIESGO_TEXTO = { bajo: 'Riesgo bajo', medio: 'Riesgo medio', alto: 'Riesgo alto' } as const
const pesos = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const plata = (n: number) => `$ ${pesos.format(n)}`
const fecha = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${a}` }

/** Evidencia: ruta del archivo del papel de trabajo del mes y número de asiento de Quiter. Si la definición la pide, no se termina sin ella. */
export function BloqueEvidencia({ t, control, ruta, asiento, editable, alGuardar }: {
  t: Tarea; control: ControlDefinicion | null; ruta: string | null; asiento: string | null; editable: boolean; alGuardar: () => void
}) {
  const { avisar } = useAvisos()
  const [r, setR] = useState(ruta ?? ''); const [s, setS] = useState(asiento ?? '')
  useEffect(() => { setR(ruta ?? ''); setS(asiento ?? '') }, [ruta, asiento])
  const [enviando, enviar] = useEnvio()
  const pide = control && (control.pide_ruta_papel || control.pide_asiento || control.riesgo === 'alto')
  if (!pide && !ruta && !asiento && !editable) return null
  const sucio = (r.trim() || null) !== (ruta ?? null) || (s.trim() || null) !== (asiento ?? null)
  async function guardar() {
    const { error } = await supabase.rpc('guardar_evidencia', { p_tarea: t.id, p_ruta: r.trim() || null, p_asiento: s.trim() || null })
    if (error) { avisar(textoError(error), 'error'); return }
    avisar('Evidencia guardada'); alGuardar()
  }
  const pedido = control?.riesgo === 'alto' && !control.pide_ruta_papel && !control.pide_asiento
    ? 'Es de riesgo alto: no se termina sin la ruta o el asiento.'
    : [control?.pide_ruta_papel && 'la ruta del papel de trabajo', control?.pide_asiento && 'el asiento de Quiter'].filter(Boolean).join(' y ')
  return (
    <div className="bloque">
      <div className="bloque-titulo"><Icono n="carpeta" t={16} />Evidencia {pedido && <span className="texto-3">{pedido.startsWith('Es de') ? pedido : `Pide ${pedido}`}</span>}</div>
      <div className="conciliacion">
        <label className="campo" style={{ gridColumn: '1 / -1' }}><span className="campo-etiqueta">Archivo del papel de trabajo de este mes</span>
          <input value={r} disabled={!editable} maxLength={500} onChange={e => setR(e.target.value)} placeholder="\\servidor\contable\..." /></label>
        <label className="campo"><span className="campo-etiqueta">Asiento de Quiter</span>
          <input value={s} disabled={!editable} maxLength={100} onChange={e => setS(e.target.value)} placeholder="Número de asiento" /></label>
      </div>
      {editable && sucio && <div className="fila-botones" style={{ justifyContent: 'flex-end' }}><button className="btn btn-secundario btn-chico" disabled={enviando} onClick={() => void enviar(guardar)}>Guardar evidencia</button></div>}
    </div>
  )
}

interface Firma { id: string; tipo: 'preparo' | 'reviso'; firmada_el: string; persona_id: string; personas: { nombre: string } | null; firmas_anuladas: { motivo: string; anulada_el: string } | { motivo: string; anulada_el: string }[] | null }
/** Firmas de una tarea con doble firma. Si un saldo o el asiento cambiaron después de firmar, la firma figura anulada. */
export function BloqueFirmas({ t, version }: { t: Tarea; version: string }) {
  const [lista, setLista] = useState<Firma[]>([])
  useEffect(() => {
    let vivo = true
    supabase.from('firmas').select('id, tipo, firmada_el, persona_id, personas(nombre), firmas_anuladas(motivo, anulada_el)').eq('tarea_id', t.id).order('firmada_el')
      .then(({ data, error }) => { if (vivo && !error) setLista((data ?? []) as unknown as Firma[]) })
    return () => { vivo = false }
  }, [t.id, version])
  if (!lista.length) return null
  return (
    <div className="bloque">
      <div className="bloque-titulo"><Icono n="revision" t={16} />Firmas</div>
      {lista.map(f => {
        const an = Array.isArray(f.firmas_anuladas) ? f.firmas_anuladas[0] : f.firmas_anuladas
        return (
          <div key={f.id} className={`hallazgo ${an ? 'corregido' : ''}`}>
            <span className="insignia" style={{ background: 'var(--hover)' }}>{f.tipo === 'preparo' ? 'Preparó' : 'Revisó'}</span>
            <span style={{ flex: 1 }}>{f.personas?.nombre} · {fechaHora(f.firmada_el)}</span>
            {an && <span className="texto-3">Anulada: {an.motivo}</span>}
          </div>
        )
      })}
    </div>
  )
}

type TipoPartida = 'temporaria' | 'registracion' | 'imputacion' | 'clasificacion' | 'periodo' | 'duplicacion' | 'omision'
export const TIPOS_PARTIDA: Record<TipoPartida, string> = { temporaria: 'Temporaria', registracion: 'Registración', imputacion: 'Imputación', clasificacion: 'Clasificación', periodo: 'Período', duplicacion: 'Duplicación', omision: 'Omisión' }
export interface Partida { id: string; fecha: string; comprobante: string | null; descripcion: string; importe: number; tipo: TipoPartida; dias: number; de_este_mes: boolean; explica: boolean; cerrada_el: string | null; cerrada_aca: boolean; asiento_sugerido: string | null }

/** Partidas que explican la diferencia: las de este mes y las que siguen abiertas de meses anteriores de la misma cuenta.
 *  Pasados 60 días van en rojo; las de meses anteriores se cierran con la fecha en que se resolvieron. */
export function Partidas({ t, editable, partidas, alCambiar }: { t: Tarea; editable: boolean; partidas: Partida[]; alCambiar: () => void }) {
  const { avisar } = useAvisos()
  const [abierto, setAbierto] = useState(false)
  const [f, setF] = useState(hoyISO()); const [comp, setComp] = useState(''); const [desc, setDesc] = useState(''); const [imp, setImp] = useState(''); const [tipo, setTipo] = useState<TipoPartida>('temporaria')
  const [cerrando, setCerrando] = useState<string | null>(null); const [fCierre, setFCierre] = useState(hoyISO())
  const [enviando, enviar] = useEnvio()
  async function agregar() {
    const n = aImporte(imp)
    if (n === null || Number.isNaN(n) || n === 0) { avisar('El importe va con signo: positivo si los libros tienen de más, negativo si tienen de menos (por ejemplo -30.000,00).', 'error'); return }
    const { error } = await supabase.rpc('agregar_partida', { p_tarea: t.id, p_fecha: f, p_comprobante: comp.trim() || null, p_descripcion: desc.trim(), p_importe: n, p_tipo: tipo })
    if (error) { avisar(textoError(error), 'error'); return }
    setComp(''); setDesc(''); setImp(''); setAbierto(false); avisar('Partida cargada'); alCambiar()
  }
  async function quitar(p: Partida) {
    const { error } = await supabase.rpc('quitar_partida', { p_partida: p.id })
    if (error) avisar(textoError(error), 'error'); else { avisar('Partida quitada'); alCambiar() }
  }
  async function cerrar(p: Partida) {
    const { error } = await supabase.rpc('cerrar_partida', { p_partida: p.id, p_tarea: t.id, p_fecha: fCierre })
    if (error) { avisar(textoError(error), 'error'); return }
    setCerrando(null); avisar('Partida cerrada'); alCambiar()
  }
  const anteriores = partidas.filter(p => !p.de_este_mes && !p.cerrada_el)
  return (
    <div className="partidas" style={{ display: 'grid', gap: 8, gridColumn: '1 / -1' }}>
      <span className="campo-etiqueta">Partidas que explican la diferencia{anteriores.length > 0 && <span className="texto-3"> · {anteriores.length === 1 ? '1 abierta de meses anteriores' : `${anteriores.length} abiertas de meses anteriores`}</span>}</span>
      {partidas.length === 0 && <span className="texto-3">Sin partidas. Cargalas una por una en vez de explicar la diferencia con un texto.</span>}
      {partidas.map(p => (
        <div key={p.id} className={`hallazgo ${p.cerrada_el ? 'corregido' : ''}`} style={{ flexWrap: 'wrap' }}>
          <span className="insignia" style={{ background: 'var(--hover)' }}>{TIPOS_PARTIDA[p.tipo]}</span>
          <span style={{ flex: 1, minWidth: 160 }}>{p.descripcion}{p.comprobante && <span className="texto-3"> · {p.comprobante}</span>}
            <span className="texto-3"> · {fecha(p.fecha)}{!p.de_este_mes && ' · de un mes anterior'}</span>
            {p.asiento_sugerido && !p.cerrada_el && <span className="texto-3" style={{ display: 'block' }}>{p.asiento_sugerido}</span>}</span>
          <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{plata(Number(p.importe))}</strong>
          <span className={!p.cerrada_el && p.dias > 60 ? 'partida-vieja' : 'texto-3'} title={!p.cerrada_el && p.dias > 60 ? 'Abierta hace más de 60 días' : undefined}>
            {p.cerrada_el ? `Cerrada el ${fecha(p.cerrada_el)}` : p.dias === 1 ? '1 día' : `${p.dias} días`}</span>
          {editable && !p.cerrada_el && (p.de_este_mes
            ? <button className="btn btn-silencioso btn-chico" onClick={() => void enviar(() => quitar(p))} disabled={enviando}>Quitar</button>
            : <button className="btn btn-silencioso btn-chico" onClick={() => setCerrando(cerrando === p.id ? null : p.id)}>Cerrar con fecha</button>)}
          {cerrando === p.id && <div className="fila-botones" style={{ width: '100%' }}>
            <label className="campo" style={{ flex: 1 }}><span className="campo-etiqueta">Fecha en que se resolvió</span><input type="date" value={fCierre} max={hoyISO()} onChange={e => setFCierre(e.target.value)} /></label>
            <button className="btn btn-secundario btn-chico" disabled={enviando || !fCierre} onClick={() => void enviar(() => cerrar(p))}>Cerrar partida</button></div>}
        </div>
      ))}
      {editable && (abierto ? (
        <div className="conciliacion">
          <label className="campo"><span className="campo-etiqueta">Fecha</span><input type="date" value={f} onChange={e => setF(e.target.value)} /></label>
          <label className="campo"><span className="campo-etiqueta">Comprobante</span><input value={comp} maxLength={100} onChange={e => setComp(e.target.value)} placeholder="Opcional" /></label>
          <label className="campo" style={{ gridColumn: '1 / -1' }}><span className="campo-etiqueta">Qué es</span><input value={desc} maxLength={500} onChange={e => setDesc(e.target.value)} placeholder="Por ejemplo: depósito en tránsito" /></label>
          <label className="campo"><span className="campo-etiqueta">Importe (con signo)</span><input inputMode="decimal" value={imp} onChange={e => setImp(e.target.value)} placeholder="0,00" /></label>
          <label className="campo"><span className="campo-etiqueta">Tipo</span><select value={tipo} onChange={e => setTipo(e.target.value as TipoPartida)}>{(Object.keys(TIPOS_PARTIDA) as TipoPartida[]).map(k => <option key={k} value={k}>{TIPOS_PARTIDA[k]}</option>)}</select></label>
          <div className="fila-botones" style={{ gridColumn: '1 / -1', justifyContent: 'flex-end' }}>
            <button className="btn btn-silencioso btn-chico" onClick={() => setAbierto(false)}>Cancelar</button>
            <button className="btn btn-secundario btn-chico" disabled={enviando || desc.trim().length < 3 || !imp.trim() || !f} onClick={() => void enviar(agregar)}>Cargar partida</button></div>
        </div>
      ) : <button className="btn btn-silencioso btn-chico" style={{ justifySelf: 'start' }} onClick={() => setAbierto(true)}><Icono n="mas" t={14} />Cargar partida</button>)}
    </div>
  )
}

/** Lee las partidas de una conciliación (las de este mes y las abiertas de la misma cuenta). */
export function usePartidas(t: Tarea | null) {
  const [lista, setLista] = useState<Partida[]>([])
  const cargar = useCallback(async () => {
    if (!t || t.tipo !== 'conciliacion') { setLista([]); return }
    const { data, error } = await supabase.rpc('partidas_de_conciliacion', { p_tarea: t.id })
    if (!error) setLista(((data ?? []) as Partida[]).map(p => ({ ...p, importe: Number(p.importe) })))
  }, [t])
  useEffect(() => { cargar() }, [cargar])
  return { partidas: lista, recargarPartidas: cargar }
}
