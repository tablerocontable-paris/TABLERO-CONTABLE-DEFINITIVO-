import { startTransition, useCallback, useEffect, useOptimistic, useRef, useState, type FormEvent } from 'react'
import { esConflicto, supabase, textoError } from '../lib/supabase'
import { useSesion } from '../lib/sesion'
import { acciones, avisoAlReabrir, CAMPOS_TAREA, useCubro, useMiembros } from '../lib/datos'
import { aImporte, copiar } from '../lib/texto'
import { useAtraparFoco } from '../ui/foco'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { ambiente, varsAmbiente } from '../lib/ambientes'
import { estadoVisible } from '../lib/estados'
import { cuandoVence, fechaHora, hoyISO } from '../lib/fechas'
import type { Comentario, Conciliacion, Paso, Tarea } from '../lib/tipos'
import { Avatar, ChipEstado, EtiquetaEmpresa, InsigniaMesAnterior, Progreso } from '../ui/piezas'
import { Icono } from '../ui/Icono'
import { Ventana, VentanaTexto, useSalida } from '../ui/Ventana'
import { BloqueEvidencia, BloqueFirmas, Partidas, plata, usePartidas, type ControlDefinicion, type Partida } from './FichaControl'
import { irTarea } from '../lib/ruta'

export function Ficha({ id, cerrar: cerrarYa, alCambiar, cronometroEn }: { id: string; cerrar: () => void; alCambiar: () => void; cronometroEn: string | null }) {
  const { saliendo, salir: cerrar } = useSalida(cerrarYa, 220)
  const { persona, rol, empresaPorId, periodos } = useSesion()
  const { avisar, festejar } = useAvisos()
  const [t, setT] = useState<Tarea | null>(null)
  const [pasos, setPasos] = useState<Paso[]>([])
  const [comentarios, setComentarios] = useState<Comentario[]>([])
  // El comentario aparece al instante (useOptimistic); si la base no lo guarda, se va y el texto vuelve al campo.
  const [comentariosVista, agregarComentarioVista] = useOptimistic(comentarios, (l: Comentario[], c: Comentario) => [...l, c])
  const [instructivo, setInstructivo] = useState<string | null>(null)
  const [paraRevisar, setParaRevisar] = useState<string | null>(null)
  const leido = useRef(false)
  const [control, setControl] = useState<ControlDefinicion | null>(null)
  const [evidencia, setEvidencia] = useState<{ evidencia_ruta: string | null; asiento_quiter: string | null }>({ evidencia_ruta: null, asiento_quiter: null })
  const [toleranciaArea, setToleranciaArea] = useState(0)
  const [version, setVersion] = useState('')
  const [conc, setConc] = useState<Conciliacion | null>(null)
  const [noExiste, setNoExiste] = useState(false)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [ventana, setVentana] = useState<null | 'cero' | 'esperar' | 'devolver' | 'reabrir' | 'revision' | 'anular' | 'reasignar' | 'anexa'>(null)
  const [respaldo, setRespaldo] = useState<Paso | null>(null)
  // Saldos de la conciliación escritos y todavía sin guardar: la base termina con lo guardado, no con lo que se ve.
  const [concSinGuardar, setConcSinGuardar] = useState(false)
  const cubro = useCubro()
  const { partidas, recargarPartidas } = usePartidas(t)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('tareas_con_mes').select(CAMPOS_TAREA).eq('id', id).maybeSingle()
    // Un corte de red no es "no existe": se avisa y se puede reintentar.
    if (error) { setErrorCarga(textoError(error)); return }
    if (!data) { setNoExiste(true); return }
    const tarea = data as Tarea
    const [p, c, k, i, ev, aj] = await Promise.all([
      supabase.from('tareas_pasos').select('id, tarea_id, orden, texto, es_control, pide_respaldo, hecho, hecho_el, ruta_respaldo, es_cobro, vence_el').eq('tarea_id', id).order('orden'),
      supabase.from('comentarios').select('id, tarea_id, autor_id, texto, creado_el, personas(nombre)').eq('tarea_id', id).order('creado_el'),
      tarea.tipo === 'conciliacion' ? supabase.from('conciliaciones').select('tarea_id, saldo_libros, saldo_otra_fuente, diferencia, explicacion, actualizada_el').eq('tarea_id', id).maybeSingle() : Promise.resolve({ data: null }),
      tarea.tarea_tipo_id ? supabase.from('tareas_tipo').select('instructivo, instructivo_para_revisar, riesgo, pide_ruta_papel, pide_asiento, tolerancia').eq('id', tarea.tarea_tipo_id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.from('tareas').select('evidencia_ruta, asiento_quiter').eq('id', id).maybeSingle(),
      tarea.tipo === 'conciliacion' ? supabase.from('ajustes_area').select('tolerancia_conciliacion').eq('area_id', tarea.area_id).maybeSingle() : Promise.resolve({ data: null }),
    ])
    const fallo = [p, c, k, i, ev].map(r => (r as { error?: unknown }).error).find(Boolean)
    if (fallo) { setErrorCarga(`No se pudo leer toda la tarea (checklist, comentarios o instructivo): ${textoError(fallo)}`); return }
    setErrorCarga(null)
    setT(tarea); setPasos((p.data ?? []) as Paso[]); setComentarios((c.data ?? []) as unknown as Comentario[])
    setConc((k.data as Conciliacion | null) ?? null)
    const def = i.data as ({ instructivo: string | null; instructivo_para_revisar?: string | null } & Partial<ControlDefinicion>) | null
    setInstructivo(def?.instructivo ?? null); setParaRevisar(def?.instructivo_para_revisar ?? null)
    setControl(def && def.riesgo ? { riesgo: def.riesgo, pide_ruta_papel: !!def.pide_ruta_papel, pide_asiento: !!def.pide_asiento, tolerancia: def.tolerancia == null ? null : Number(def.tolerancia) } : null)
    const e = ev.data as { evidencia_ruta: string | null; asiento_quiter: string | null } | null
    setEvidencia({ evidencia_ruta: e?.evidencia_ruta ?? null, asiento_quiter: e?.asiento_quiter ?? null })
    setToleranciaArea(Number((aj.data as { tolerancia_conciliacion: number } | null)?.tolerancia_conciliacion ?? 0))
    setVersion(String(Date.now()))
  }, [id])

  useEffect(() => { setT(null); setNoExiste(false); setErrorCarga(null); cargar() }, [cargar])
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !ventana && !respaldo) cerrar() }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [cerrar, ventana, respaldo])

  const enCurso = useRef(false)
  async function hacer(f: () => PromiseLike<{ error: unknown; data?: unknown }>, ok?: string, alTerminar?: (data: unknown) => void) {
    if (enCurso.current) return false // doble clic: la primera ya está en camino
    enCurso.current = true; setOcupado(true)
    const { error, data } = await f().then(r => r, e => ({ error: e, data: undefined }))
    enCurso.current = false; setOcupado(false)
    if (error) { avisar(textoError(error), 'error'); return false }
    if (ok) avisar(ok)
    alTerminar?.(data)
    await cargar(); alCambiar()
    return true
  }

  if (errorCarga && !t) return <Panel cerrar={cerrar} saliendo={saliendo}><div className="panel-cuerpo"><div className="vacio" role="alert"><strong>No pudimos abrir la tarea.</strong><span>{errorCarga}</span>
    <button className="btn btn-secundario btn-chico" onClick={() => { setErrorCarga(null); cargar() }}>Reintentar</button></div></div></Panel>
  if (noExiste) return <Panel cerrar={cerrar} saliendo={saliendo}><div className="panel-cuerpo"><div className="vacio"><strong>No encontramos esta tarea.</strong><span>Puede que no la tengas a cargo o que ya no exista.</span></div></div></Panel>
  if (!t) return <Panel cerrar={cerrar} saliendo={saliendo}><div className="panel-cuerpo" aria-busy="true"><span className="esq" style={{ width: '70%', height: 20 }} /><span className="esq" /><span className="esq" style={{ width: '50%' }} /></div></Panel>

  const emp = t.empresa_id ? empresaPorId.get(t.empresa_id) : undefined
  const amb = emp ? ambiente(emp.color) : null
  const est = estadoVisible(t, hoyISO())
  // Una tarea de un mes cerrado (por ejemplo, abierta desde un aviso viejo) no se cambia: la base lo rechaza.
  const mesAbierto = periodos.some(p => p.id === t.periodo_id)
  const abierta = mesAbierto && ['pendiente', 'en_curso', 'esperando'].includes(t.estado)
  // Lo trabaja quien la tiene a cargo, quien la cubre hoy (ausencia o traspaso) y jefe o supervisor. La base vuelve a validarlo.
  const puedoTrabajar = t.responsable_id === persona.id || rol === 'jefe' || rol === 'supervisor' || cubro(t.responsable_id, t.programacion_id)
  // Doble firma: al terminarla pasa a revisión (si no tiene revisor, la revisa el superior).
  const conRevision = t.doble_firma
  const puedoRevisar = mesAbierto && t.estado === 'en_revision' && t.responsable_id !== persona.id && (t.revisor_id === persona.id || rol === 'jefe')
  // Gestión (urgente, reasignar, anular, reabrir una anulada): jefe del área o supervisor de la persona. El supervisor
  // solo ve las tareas de su equipo, así que con el rol alcanza para mostrar los botones; la base lo vuelve a validar.
  const puedoGestionar = mesAbierto && (rol === 'jefe' || (rol === 'supervisor' && t.responsable_id !== persona.id))
  const reabrirTexto = avisoAlReabrir(rol, t.responsable_id === persona.id)
  // El paso de cobro de una facturación va aparte: no frena el terminar y se tilda aunque la tarea esté terminada.
  const comunes = pasos.filter(p => !p.es_cobro)
  const cobro = t.resultado === 'en_cero' || t.estado === 'anulada' ? undefined : pasos.find(p => p.es_cobro)
  const hechos = comunes.filter(p => p.hecho).length
  const corriendo = cronometroEn === t.id

  async function tildar(p: Paso, ruta: string | null = null) {
    if (!abierta || !puedoTrabajar) return
    if (!p.hecho && p.pide_respaldo && !ruta) { setRespaldo(p); return }
    setPasos(ps => ps.map(x => x.id === p.id ? { ...x, hecho: !p.hecho } : x)) // se ve al instante; la base confirma
    const { error } = await acciones.marcarPaso(p.id, !p.hecho, ruta)
    if (error) { avisar(textoError(error), 'error'); setPasos(ps => ps.map(x => x.id === p.id ? { ...x, hecho: p.hecho } : x)); return }
    if (t!.estado === 'pendiente') { await cargar() }
    alCambiar()
  }

  async function tildarCobro(p: Paso) {
    if (!puedoTrabajar) return
    setPasos(ps => ps.map(x => x.id === p.id ? { ...x, hecho: !p.hecho, hecho_el: !p.hecho ? new Date().toISOString() : null } : x))
    const { error } = await acciones.marcarCobro(t!.id, !p.hecho)
    if (error) { avisar(textoError(error), 'error'); setPasos(ps => ps.map(x => x.id === p.id ? { ...x, hecho: p.hecho, hecho_el: p.hecho_el } : x)); return }
    if (!p.hecho) avisar('Cobro registrado')
    await cargar(); alCambiar()
  }

  /** Antes de terminar (o pasar a revisión) una conciliación, lo escrito en los saldos tiene que estar guardado. */
  function saldosGuardados() {
    if (t!.tipo !== 'conciliacion' || !concSinGuardar) return true
    avisar('Guardá los saldos de la conciliación antes de terminar: lo que escribiste todavía no se guardó.', 'error')
    return false
  }

  /** Botón de un clic: terminar y, si se pide, abrir la próxima tarea propia abierta (la que vence primero). */
  async function terminar(seguir = false) {
    if (!saldosGuardados()) return
    const ok = await hacer(() => acciones.terminar(t!.id), undefined, d => { if (d === 'terminada') festejar(); else avisar('Pasó a revisión') })
    if (!ok) return
    if (!seguir) { setTimeout(cerrar, 700); return }
    const abiertos = periodos.filter(p => p.estado === 'abierto').map(p => p.id)
    const { data } = await supabase.from('tareas').select('id').eq('responsable_id', persona.id).in('estado', ['pendiente', 'en_curso'])
      .in('periodo_id', abiertos).neq('id', t!.id).order('vence_el', { ascending: true, nullsFirst: false }).limit(1)
    const proxima = (data as { id: string }[] | null)?.[0]?.id
    if (proxima) setTimeout(() => irTarea(proxima), 700)
    else { avisar('No te quedan tareas abiertas en el mes'); setTimeout(cerrar, 700) }
  }

  return (
    <Panel cerrar={cerrar} saliendo={saliendo} estilo={varsAmbiente(amb)}>
      <div className="panel-cabecera">
        <div className="arriba">
          <ChipEstado estado={est} />
          <EtiquetaEmpresa empresa={emp} />
          <InsigniaMesAnterior t={t} />
          {t.urgente && <span className="insignia insignia-urgente">Urgente</span>}
          {control?.riesgo === 'alto' && <span className="insignia insignia-riesgo">Riesgo alto</span>}
          <button className="btn btn-silencioso btn-icono" style={{ marginLeft: 'auto' }} onClick={cerrar} aria-label="Cerrar"><Icono n="cerrar" /></button>
        </div>
        <h2>{t.nombre}</h2>
        {t.estado === 'esperando' && t.esperando_a && <span className="texto-2">Esperando a {t.esperando_a}{t.esperando_desde ? ` desde el ${fechaHora(t.esperando_desde)}` : ''}</span>}
      </div>

      <div className="panel-cuerpo">
        <div className="datos-ficha">
          <div><span>Vence</span><strong>{t.vence_el ? cuandoVence(t.vence_el) : 'Sin fecha'}</strong></div>
          <div><span>Mes</span><strong style={{ textTransform: 'capitalize' }}>{t.mes_nombre}</strong></div>
          <div><span>Peso</span><strong>{t.peso} {t.peso === 1 ? 'punto' : 'puntos'}</strong></div>
        </div>

        <p className="linea-revision"><Icono n="revision" t={16} />{t.estado === 'en_revision'
          ? 'Está en revisión: el revisor (o el jefe) la aprueba o la devuelve con un comentario.'
          : conRevision
            ? 'Lleva doble firma: al terminarla pasa sola a revisión.'
            : 'Sin revisión: al terminarla queda terminada. Si querés que la revisen, usá "Pedir revisión".'}</p>

        {t.detalle && <p className="instructivo">{t.detalle}</p>}

        {t.resultado === 'en_cero' && <div className="resultado-cero"><strong>Terminada en cero.</strong> {t.motivo_en_cero}</div>}

        {comunes.length > 0 && (
          <div className="bloque">
            <div className="bloque-titulo">Checklist <Progreso hechos={hechos} total={comunes.length} /></div>
            <div className="checklist">
              {comunes.map(p => (
                <label key={p.id} className={`paso ${p.hecho ? 'hecho' : ''}`}>
                  <input type="checkbox" checked={p.hecho} disabled={!abierta || !puedoTrabajar} onChange={() => tildar(p)} />
                  <span className="caja"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
                  <span className="paso-texto">{p.texto}{p.pide_respaldo && <span className="texto-3"> · pide respaldo</span>}{p.ruta_respaldo && <span className="texto-3"> · {p.ruta_respaldo}</span>}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {cobro && (
          <div className="bloque">
            <div className="bloque-titulo"><Icono n="calendario" t={16} />Cobro <span className="texto-3">· opcional, no frena el terminar</span></div>
            <div className="checklist">
              <label className={`paso ${cobro.hecho ? 'hecho' : ''}`}>
                <input type="checkbox" checked={cobro.hecho} disabled={!puedoTrabajar || ocupado} onChange={() => tildarCobro(cobro)} />
                <span className="caja"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
                <span className="paso-texto">Cobrado{cobro.hecho && cobro.hecho_el ? <span className="texto-3"> · el {fechaHora(cobro.hecho_el)}</span>
                  : cobro.vence_el ? <span className={cobro.vence_el < hoyISO() ? 'texto-alerta' : 'texto-3'}> · {cuandoVence(cobro.vence_el).toLowerCase()}</span>
                  : <span className="texto-3"> · al terminar la facturación, el cobro vence a los 15 días</span>}</span>
              </label>
            </div>
          </div>
        )}

        {t.tipo === 'conciliacion' && <BloqueConciliacion t={t} conc={conc} editable={abierta && puedoTrabajar} alGuardar={() => { cargar(); recargarPartidas() }} sinGuardar={setConcSinGuardar}
          tolerancia={control?.riesgo === 'alto' ? 0 : control?.tolerancia ?? toleranciaArea} partidas={partidas} />}

        <BloqueEvidencia t={t} control={control} ruta={evidencia.evidencia_ruta} asiento={evidencia.asiento_quiter} editable={abierta && puedoTrabajar} alGuardar={() => { cargar(); alCambiar() }} />

        {(t.doble_firma || t.estado === 'terminada') && <BloqueFirmas t={t} version={version} />}

        {t.ruta_papel && <div className="bloque"><div className="bloque-titulo"><Icono n="carpeta" t={16} />Papel de trabajo</div>
          <div className="fila-botones"><code className="instructivo" style={{ flex: 1 }}>{t.ruta_papel}</code>
            <button className="btn btn-secundario btn-chico" onClick={async () => { if (await copiar(t.ruta_papel!)) avisar('Ruta copiada'); else avisar('No se pudo copiar: seleccioná la ruta y copiala a mano.', 'error') }}><Icono n="copiar" t={14} />Copiar</button></div></div>}

        {instructivo && (
          <details className="bloque plegable" onToggle={e => {
            // Solo cuántas veces se abre por mes (para Ordenar la semana), no quién; una vez por ficha abierta.
            if ((e.currentTarget as HTMLDetailsElement).open && !leido.current && t.tarea_tipo_id) { leido.current = true; void supabase.rpc('leer_instructivo', { p_tarea_tipo: t.tarea_tipo_id }) }
          }}>
            <summary className="bloque-titulo"><Icono n="flecha" t={14} />¿Cómo se hace?</summary>
            {paraRevisar && <span className="texto-3">Este instructivo está para revisar ({paraRevisar}); puede no estar al día.</span>}
            <p className="instructivo">{instructivo}</p>
          </details>
        )}

        {puedoGestionar && abierta && (
          <div className="bloque">
            <div className="bloque-titulo"><Icono n="persona" t={16} />Gestión</div>
            <div className="fila-botones">
              <button className="btn btn-secundario btn-chico" disabled={ocupado} aria-pressed={t.urgente}
                onClick={() => hacer(() => acciones.marcarUrgente(t.id, !t.urgente), t.urgente ? 'Ya no es urgente' : 'Marcada como urgente')}>
                <Icono n="alerta" t={14} />{t.urgente ? 'Quitar urgente' : 'Marcar urgente'}</button>
              <button className="btn btn-secundario btn-chico" disabled={ocupado} onClick={() => setVentana('reasignar')}><Icono n="persona" t={14} />Reasignar</button>
              <button className="btn btn-silencioso btn-chico" disabled={ocupado} onClick={() => setVentana('anular')}><Icono n="cerrar" t={14} />Anular</button>
            </div>
          </div>
        )}

        <Hallazgos tarea={t} puedeCargar={mesAbierto && (t.revisor_id === persona.id || rol !== 'empleado')} puedeCorregir={abierta && puedoTrabajar} />

        <div className="bloque">
          <div className="bloque-titulo"><Icono n="comentario" t={16} />Comentarios</div>
          <div className="comentarios">
            {comentariosVista.length === 0 && <span className="texto-3">Todavía no hay comentarios.</span>}
            {comentariosVista.map(c => (
              <div key={c.id} className={`comentario entra-medio ${c.id.startsWith('nuevo-') ? 'guardando' : ''}`} aria-busy={c.id.startsWith('nuevo-') || undefined}>
                <Avatar nombre={c.personas?.nombre ?? '?'} t={28} />
                <div className="cuerpo"><span>{c.personas?.nombre} · {c.id.startsWith('nuevo-') ? 'Enviando…' : fechaHora(c.creado_el)}</span><p>{c.texto}</p></div>
              </div>
            ))}
          </div>
          <NuevoComentario tareaId={t.id} alAgregar={cargar} mostrar={agregarComentarioVista} />
        </div>
      </div>

      <div className="panel-pie">
        {abierta && puedoTrabajar && (<>
          {t.estado !== 'en_curso' && <button className="btn btn-secundario" disabled={ocupado} onClick={() => hacer(() => acciones.iniciar(t.id), 'Tarea en curso')}>Empezar</button>}
          {corriendo
            ? <button className="btn btn-secundario" disabled={ocupado} onClick={() => hacer(() => acciones.detenerCronometro(), 'Cronómetro detenido')}><Icono n="pausa" t={16} />Detener</button>
            : <button className="btn btn-secundario" disabled={ocupado} onClick={() => hacer(() => acciones.iniciarCronometro(t.id), 'Cronómetro en marcha')}><Icono n="play" t={16} />Cronómetro</button>}
          {t.estado !== 'esperando' && <button className="btn btn-silencioso" disabled={ocupado} onClick={() => setVentana('esperar')}><Icono n="esperando" t={16} />Esperando a otro</button>}
          <span style={{ flex: 1 }} />
          {t.permite_en_cero && <button className="btn btn-silencioso" disabled={ocupado} onClick={() => { if (saldosGuardados()) setVentana('cero') }}>Terminar en cero</button>}
          {!conRevision && <button className="btn btn-secundario" disabled={ocupado} onClick={() => { if (saldosGuardados()) setVentana('revision') }}><Icono n="revision" t={16} />Pedir revisión</button>}
          <button className="btn btn-secundario" disabled={ocupado} onClick={() => void terminar(true)} title="Termina esta tarea y abre la próxima tuya que vence primero">{conRevision ? 'A revisión y seguir' : 'Terminar y seguir'}</button>
          <button className="btn btn-primario" disabled={ocupado} onClick={() => void terminar()}><Icono n="tilde" t={16} />{conRevision ? 'Terminar y pasar a revisión' : 'Terminar'}</button>
        </>)}
        {puedoRevisar && (<>
          <span className="texto-2" style={{ alignSelf: 'center' }}>Te toca revisarla.</span><span style={{ flex: 1 }} />
          <button className="btn btn-silencioso" disabled={ocupado} onClick={() => setVentana('devolver')}>Devolver</button>
          <button className="btn btn-primario" disabled={ocupado} onClick={() => hacer(() => acciones.revisar(t.id, true, null), undefined, () => festejar())}><Icono n="tilde" t={16} />Aprobar</button>
        </>)}
        {t.estado === 'terminada' && <>
          <span className="texto-2" style={{ alignSelf: 'center' }}>Terminada{t.terminada_el ? ` el ${fechaHora(t.terminada_el)}` : ''}.</span>
          <span style={{ flex: 1 }} />
          {puedoTrabajar && mesAbierto && <button className="btn btn-secundario" disabled={ocupado} onClick={() => setVentana('reabrir')}><Icono n="reabrir" t={16} />Reabrir</button>}
        </>}
        {t.estado === 'en_revision' && !puedoRevisar && mesAbierto && <span className="texto-2">Esperando la revisión.</span>}
        {t.estado === 'anulada' && <>
          <span className="texto-2" style={{ alignSelf: 'center' }}>Anulada: no cuenta para el avance ni para la carga.</span>
          <span style={{ flex: 1 }} />
          {puedoGestionar && <button className="btn btn-secundario" disabled={ocupado} onClick={() => setVentana('reabrir')}><Icono n="reabrir" t={16} />Reabrir</button>}
        </>}
        {!mesAbierto && <>
          <span className="texto-2" style={{ alignSelf: 'center' }}>El mes de esta tarea está cerrado: una corrección va como tarea anexa en el mes abierto.</span>
          <span style={{ flex: 1 }} />
          {puedoTrabajar && <button className="btn btn-secundario" disabled={ocupado} onClick={() => setVentana('anexa')}><Icono n="mas" t={16} />Crear tarea anexa</button>}
        </>}
      </div>

      {ventana === 'cero' && <VentanaTexto titulo="Terminar en cero" etiqueta="Por qué no hubo movimiento" ayuda="Queda escrito en la tarea y como comentario. Por ejemplo: no se cumplió el objetivo, no hay nada que facturar."
        boton="Terminar en cero" minimo={5} cerrar={() => setVentana(null)}
        enviar={async m => { const ok = await hacer(() => acciones.terminarEnCero(t.id, m), undefined, d => { if (d === 'terminada') festejar(); else avisar('Pasó a revisión') }); if (ok) { setVentana(null); setTimeout(cerrar, 700) } }} />}
      {ventana === 'esperar' && <VentanaTexto titulo="Esperando a otro" etiqueta="A quién o qué estás esperando" ayuda="Por ejemplo: el resumen del banco, la respuesta de Tesorería." boton="Guardar" minimo={2}
        cerrar={() => setVentana(null)} enviar={async m => { if (await hacer(() => acciones.esperar(t.id, m), 'Marcada como esperando')) setVentana(null) }} />}
      {ventana === 'reabrir' && <VentanaTexto titulo="Reabrir la tarea" etiqueta="Por qué la reabrís" boton="Reabrir" minimo={3}
        ayuda={`Vuelve a En curso. ${reabrirTexto.ayuda}`}
        cerrar={() => setVentana(null)} enviar={async m => { if (await hacer(() => acciones.reabrir(t.id, m), reabrirTexto.listo)) setVentana(null) }} />}
      {ventana === 'anular' && <VentanaTexto titulo="Anular la tarea" etiqueta="Por qué se anula" boton="Anular" minimo={3}
        ayuda="No se borra: queda anulada, con el motivo en los comentarios y en el historial. Deja de contar para el avance y la carga. Se puede reabrir mientras el mes esté abierto."
        cerrar={() => setVentana(null)} enviar={async m => { if (await hacer(() => acciones.anular(t.id, m), 'Tarea anulada')) { setVentana(null); setTimeout(cerrar, 600) } }} />}
      {ventana === 'anexa' && <VentanaTexto titulo="Crear tarea anexa" etiqueta="Qué hay que corregir" boton="Crear tarea anexa" minimo={3}
        ayuda={`Se crea en el mes abierto como «Corrección: ${t.nombre}», a cargo de la misma persona y atada a esta tarea. El mes cerrado no se toca.`}
        cerrar={() => setVentana(null)} enviar={async d => { if (await hacer(() => acciones.crearAnexa(t.id, d), 'Tarea anexa creada en el mes abierto')) setVentana(null) }} />}
      {ventana === 'reasignar' && <Reasignar t={t} cerrar={() => setVentana(null)} ocupado={ocupado}
        elegir={async p => { if (await hacer(() => acciones.reasignar(t.id, p), 'Tarea reasignada')) setVentana(null) }} />}
      {ventana === 'revision' && <Ventana titulo="Pedir revisión" cerrar={() => setVentana(null)}>
        <p className="texto-2">La tarea se da por terminada y pasa a En revisión. La revisa tu jefe directo (o el jefe del área), que recibe un aviso y la aprueba o te la devuelve con un comentario.</p>
        <p className="texto-3">Necesita el checklist completo, igual que al terminarla.</p>
        <div className="fila-botones"><button className="btn btn-silencioso" onClick={() => setVentana(null)}>Cancelar</button>
          <button className="btn btn-primario" disabled={ocupado} onClick={async () => { if (await hacer(() => acciones.pedirRevision(t.id), 'Pasó a revisión')) { setVentana(null); setTimeout(cerrar, 600) } }}>Pedir revisión</button></div>
      </Ventana>}
      {respaldo && <VentanaTexto titulo="Respaldo del paso" etiqueta="Ruta del archivo en la carpeta de red" boton="Marcar hecho" minimo={3}
        ayuda={`«${respaldo.texto}» pide respaldo. Pegá la ruta del archivo, por ejemplo \\\\servidor\\contable\\...`}
        cerrar={() => setRespaldo(null)} enviar={r => { const p = respaldo; setRespaldo(null); tildar(p, r) }} />}
      {ventana === 'devolver' && <VentanaTexto titulo="Devolver la tarea" etiqueta="Qué hay que corregir" boton="Devolver" minimo={3}
        cerrar={() => setVentana(null)} enviar={async m => { if (await hacer(() => acciones.revisar(t.id, false, m), 'Tarea devuelta')) setVentana(null) }} />}
    </Panel>
  )
}

/** Elegir a quién pasarle la tarea: el jefe, a cualquiera del área; el supervisor, a alguien de su equipo (o a sí mismo). */
function Reasignar({ t, cerrar, elegir, ocupado }: { t: Tarea; cerrar: () => void; elegir: (persona: string) => void; ocupado: boolean }) {
  const { persona, rol } = useSesion()
  const miembros = useMiembros()
  const [elegida, setElegida] = useState('')
  // Capacidad contra carga hasta fin de mes: se ve al elegir, para no pasarle la tarea a quien ya no da abasto.
  const [capacidad, setCapacidad] = useState<Map<string, { porcentaje: number | null; se_pasa: boolean }>>(new Map())
  useEffect(() => {
    supabase.rpc('capacidad_contra_carga', { p_area: t.area_id }).then(({ data }) =>
      setCapacidad(new Map(((data ?? []) as { persona_id: string; porcentaje: number | null; se_pasa: boolean }[]).map(c => [c.persona_id, c]))))
  }, [t.area_id])
  const equipo = new Set<string>([persona.id])
  if (rol !== 'jefe') {
    let sumo = true
    while (sumo) { sumo = false; for (const m of miembros) if (m.jefe_directo_id && equipo.has(m.jefe_directo_id) && !equipo.has(m.persona_id)) { equipo.add(m.persona_id); sumo = true } }
  }
  const opciones = miembros.filter(m => m.persona_id !== t.responsable_id && (rol === 'jefe' || equipo.has(m.persona_id)))
  return (
    <Ventana titulo="Reasignar la tarea" cerrar={cerrar}>
      <form onSubmit={e => { e.preventDefault(); if (elegida) elegir(elegida) }} style={{ display: 'grid', gap: 14 }}>
        <label className="campo"><span className="campo-etiqueta">Pasársela a</span>
          <select className="input" value={elegida} onChange={e => setElegida(e.target.value)} autoFocus>
            <option value="">Elegí una persona</option>
            {opciones.map(m => <option key={m.persona_id} value={m.persona_id}>{m.personas?.nombre}</option>)}
          </select></label>
        {elegida && capacidad.get(elegida)?.porcentaje != null && <p className={capacidad.get(elegida)!.se_pasa ? 'texto-alerta' : 'texto-3'} role="status">
          {capacidad.get(elegida)!.se_pasa ? `Con lo que ya tiene abierto hasta fin de mes usa el ${capacidad.get(elegida)!.porcentaje} % de sus horas: se pasa.` : `Con lo que ya tiene abierto hasta fin de mes usa el ${capacidad.get(elegida)!.porcentaje} % de sus horas.`}</p>}
        <p className="texto-3">Solo cambia esta tarea de este mes. Si tenía el cronómetro en marcha, se corta. Para que cambie todos los meses, cambiá la tarea mensual en el catálogo.</p>
        <div className="fila-botones"><button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button>
          <button className="btn btn-primario" disabled={!elegida || ocupado}>Reasignar</button></div>
      </form>
    </Ventana>
  )
}

function Panel({ cerrar, estilo, saliendo, children }: { cerrar: () => void; estilo?: React.CSSProperties; saliendo?: boolean; children: React.ReactNode }) {
  const caja = useRef<HTMLElement>(null)
  useAtraparFoco(caja)
  return (<>
    <div className={`velo ${saliendo ? 'sale' : ''}`} onClick={cerrar} />
    <aside ref={caja} tabIndex={-1} data-capa-foco className={`panel ${saliendo ? 'sale' : ''}`} style={estilo} role="dialog" aria-modal="true" aria-label="Tarea">{children}</aside>
  </>)
}

function NuevoComentario({ tareaId, alAgregar, mostrar }: { tareaId: string; alAgregar: () => Promise<void> | void; mostrar: (c: Comentario) => void }) {
  const { persona } = useSesion()
  const { avisar } = useAvisos()
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  function enviar(e: FormEvent) {
    e.preventDefault(); const t = texto.trim(); if (!t || enviando) return
    setEnviando(true); setTexto('')
    startTransition(async () => {
      mostrar({ id: `nuevo-${Date.now()}`, tarea_id: tareaId, autor_id: persona.id, texto: t, creado_el: new Date().toISOString(), personas: { nombre: persona.nombre } })
      const { error } = await supabase.from('comentarios').insert({ tarea_id: tareaId, autor_id: persona.id, texto: t })
      if (error) { avisar(textoError(error), 'error'); setTexto(x => x || t) } else await alAgregar()
      setEnviando(false)
    })
  }
  return (
    <form onSubmit={enviar} style={{ display: 'grid', gap: 8 }}>
      <textarea className="input" rows={2} maxLength={2000} aria-label="Comentario" placeholder="Escribí un comentario. No se puede editar ni borrar después." value={texto} onChange={e => setTexto(e.target.value)} />
      <div className="fila-botones" style={{ justifyContent: 'flex-end' }}><button className="btn btn-secundario btn-chico" disabled={enviando || !texto.trim()}>Comentar</button></div>
    </form>
  )
}

const pesos = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function BloqueConciliacion({ t, conc, editable, alGuardar, sinGuardar, tolerancia, partidas }: { t: Tarea; conc: Conciliacion | null; editable: boolean; alGuardar: () => void; sinGuardar: (s: boolean) => void; tolerancia: number; partidas: Partida[] }) {
  const { avisar } = useAvisos()
  const [libros, setLibros] = useState(conc?.saldo_libros != null ? pesos.format(conc.saldo_libros) : '')
  const [otra, setOtra] = useState(conc?.saldo_otra_fuente != null ? pesos.format(conc.saldo_otra_fuente) : '')
  const [expl, setExpl] = useState(conc?.explicacion ?? '')
  const l = aImporte(libros), o = aImporte(otra)
  const dif = l !== null && o !== null && !Number.isNaN(l) && !Number.isNaN(o) ? Math.round((l - o) * 100) / 100 : null
  // Lo que explican las partidas (las de este mes y las abiertas de meses anteriores de la misma cuenta).
  const explicado = Math.round(partidas.filter(p => p.explica).reduce((s, p) => s + p.importe, 0) * 100) / 100
  const resto = dif === null ? null : Math.round((dif - explicado) * 100) / 100
  const cuadrada = resto !== null && resto === 0
  const dentro = resto !== null && Math.abs(resto) <= tolerancia
  // ¿Lo escrito difiere de lo guardado? (la base guarda con 2 decimales)
  const igual = (a: number | null, b: number | null | undefined) => (a === null ? b == null : b != null && !Number.isNaN(a) && Math.round(a * 100) === Math.round(Number(b) * 100))
  const sucio = editable && (!igual(l, conc?.saldo_libros) || !igual(o, conc?.saldo_otra_fuente) || (expl.trim() || null) !== (conc?.explicacion ?? null))
  useEffect(() => { sinGuardar(sucio) }, [sucio, sinGuardar])
  const [enviando, enviar] = useEnvio()
  async function guardar() {
    if (Number.isNaN(l) || Number.isNaN(o)) { avisar('Revisá los saldos: usá números, con coma para los centavos (por ejemplo 1.234,56).', 'error'); return }
    // Se manda la hora del último guardado que se ve: si otra persona guardó después, la base no pisa y avisa.
    const { error } = await acciones.conciliacion(t.id, l, o, expl.trim() || null, conc?.actualizada_el ?? '-infinity')
    if (error) {
      avisar(textoError(error), 'error')
      // Lo escrito queda en pantalla; se lee lo último guardado, así un segundo "Guardar saldos" deja los propios.
      if (esConflicto(error)) alGuardar()
    } else { avisar('Conciliación guardada'); alGuardar() }
  }
  return (
    <div className="bloque">
      <div className="bloque-titulo">Conciliación</div>
      <div className="conciliacion">
        <label className="campo"><span className="campo-etiqueta">Saldo según libros</span><input inputMode="decimal" value={libros} disabled={!editable} onChange={e => setLibros(e.target.value)} placeholder="0,00" /></label>
        <label className="campo"><span className="campo-etiqueta">Saldo según la otra fuente</span><input inputMode="decimal" value={otra} disabled={!editable} onChange={e => setOtra(e.target.value)} placeholder="0,00" /></label>
        <div className={`diferencia ${dif === null ? '' : cuadrada ? 'cero' : 'distinta'}`}><span>Diferencia{cuadrada && ' · Cuadrada'}</span><strong>{dif === null ? '—' : `$ ${pesos.format(dif)}`}</strong></div>
        {dif !== null && explicado !== 0 && <p className="texto-3" style={{ gridColumn: '1 / -1', margin: 0 }}>Explicado por partidas: {plata(explicado)} · Sin explicar: {plata(resto ?? 0)}</p>}
        {dif !== null && !cuadrada && dentro && <p className="texto-3" style={{ gridColumn: '1 / -1', margin: 0 }}>Dentro de la tolerancia de {plata(tolerancia)}: se puede terminar sin explicación.</p>}
        <Partidas t={t} editable={editable} partidas={partidas} alCambiar={alGuardar} />
        {dif !== null && !cuadrada && !dentro && <label className="campo" style={{ gridColumn: '1 / -1' }}><span className="campo-etiqueta">Explicación de la diferencia</span>
          <textarea value={expl} disabled={!editable} onChange={e => setExpl(e.target.value)} rows={2} placeholder={tolerancia > 0 ? `Lo que las partidas no explican y pasa de ${plata(tolerancia)} hay que explicarlo.` : 'La tarea no termina con diferencia sin explicar.'} /></label>}
      </div>
      {editable && <div className="fila-botones" style={{ justifyContent: 'flex-end' }}><button className="btn btn-secundario btn-chico" disabled={enviando} onClick={() => void enviar(guardar)}>Guardar saldos</button></div>}
    </div>
  )
}

const TIPOS_HALLAZGO = { registracion: 'Registración', imputacion: 'Imputación', clasificacion: 'Clasificación', periodo: 'Período', duplicacion: 'Duplicación', omision: 'Omisión' } as const
type TipoHallazgo = keyof typeof TIPOS_HALLAZGO
interface Hallazgo { id: string; tipo: TipoHallazgo; detalle: string; cargado_el: string; corregido: boolean }

/** Registro de hallazgos de la revisión (lo carga el revisor, el supervisor o el jefe; lo corrige quien hace la tarea). */
function Hallazgos({ tarea, puedeCargar, puedeCorregir }: { tarea: Tarea; puedeCargar: boolean; puedeCorregir: boolean }) {
  const { avisar } = useAvisos()
  const [lista, setLista] = useState<Hallazgo[]>([])
  const [tipo, setTipo] = useState<TipoHallazgo>('registracion'); const [detalle, setDetalle] = useState(''); const [abierto, setAbierto] = useState(false)
  const [enviando, enviar] = useEnvio()
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('hallazgos').select('id, tipo, detalle, cargado_el, corregido').eq('tarea_id', tarea.id).order('cargado_el')
    if (error) { avisar(`No se pudieron leer los hallazgos: ${textoError(error)}`, 'error'); return }
    setLista((data ?? []) as Hallazgo[])
  }, [tarea.id, avisar])
  useEffect(() => { cargar() }, [cargar])
  if (!lista.length && !puedeCargar) return null
  async function guardar() {
    const { error } = await supabase.rpc('cargar_hallazgo', { p_tarea: tarea.id, p_tipo: tipo, p_detalle: detalle.trim() })
    if (error) avisar(textoError(error), 'error'); else { setDetalle(''); setAbierto(false); avisar('Hallazgo cargado; le avisamos al responsable'); cargar() }
  }
  async function corregir(h: Hallazgo) {
    const { error } = await supabase.rpc('corregir_hallazgo', { p_hallazgo: h.id })
    if (error) avisar(textoError(error), 'error'); else cargar()
  }
  return (
    <div className="bloque">
      <div className="bloque-titulo"><Icono n="alerta" t={16} />Hallazgos {lista.length > 0 && <span className="texto-3">{lista.filter(h => !h.corregido).length} sin corregir</span>}</div>
      {lista.map(h => (
        <div key={h.id} className={`hallazgo ${h.corregido ? 'corregido' : ''}`}>
          <span className="insignia" style={{ background: 'var(--hover)' }}>{TIPOS_HALLAZGO[h.tipo]}</span>
          <span style={{ flex: 1 }}>{h.detalle}</span>
          {h.corregido ? <span className="texto-3">Corregido</span> : puedeCorregir && <button className="btn btn-silencioso btn-chico" onClick={() => corregir(h)}>Marcar corregido</button>}
        </div>
      ))}
      {puedeCargar && (abierto ? (
        <div style={{ display: 'grid', gap: 8 }}>
          <select className="input" aria-label="Tipo de hallazgo" value={tipo} onChange={e => setTipo(e.target.value as TipoHallazgo)}>{(Object.keys(TIPOS_HALLAZGO) as TipoHallazgo[]).map(k => <option key={k} value={k}>{TIPOS_HALLAZGO[k]}</option>)}</select>
          <textarea className="input" rows={2} maxLength={1000} aria-label="Detalle del hallazgo" placeholder="Qué encontraste (comprobante, cuenta, importe)" value={detalle} onChange={e => setDetalle(e.target.value)} />
          <div className="fila-botones" style={{ justifyContent: 'flex-end' }}><button className="btn btn-silencioso btn-chico" onClick={() => setAbierto(false)}>Cancelar</button>
            <button className="btn btn-secundario btn-chico" disabled={detalle.trim().length < 3 || enviando} onClick={() => enviar(guardar)}>Cargar hallazgo</button></div>
        </div>
      ) : <button className="btn btn-silencioso btn-chico" style={{ justifySelf: 'start' }} onClick={() => setAbierto(true)}><Icono n="mas" t={14} />Cargar hallazgo</button>)}
    </div>
  )
}
