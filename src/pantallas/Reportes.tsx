import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { ambiente } from '../lib/ambientes'
import { hoyISO } from '../lib/fechas'
import {
  ATAJOS, ESTADO_CIERRE, TIPO_HALLAZGO, conciliacionesPorEmpresa, cumplimientoPorEmpresa, cumplimientoPorMes, fechaCorta, hallazgosPorMes,
  hallazgosPorTipo, hojasExcel, horasPorEmpresa, horasPorEquipo, horasTexto, impuestosPorEmpresa, indicadores, nombreMes, pctATiempo,
  pctTexto, pesos, rangoDe, textoRango, type Atajo, type Rango, type Reporte,
} from '../lib/reporte'
import { armarXlsx, bajarArchivo, TIPO_XLSX } from '../lib/xlsx'
import { Apiladas, Barras, Columnas, Divergente } from '../ui/graficos'
import { Logo } from '../ui/Logo'
import { Icono } from '../ui/Icono'
import { Marco } from './Marco'

/** Reportes: el reporte de gestión que el jefe lleva a dirección (vale, 31/12/2026). Ocho indicadores medidos con los
 *  datos del tablero, por empresa y por equipo, para un rango de meses; se exporta a PDF (imprimir del navegador) y a
 *  Excel. El detalle por persona se ve solo en pantalla: no se imprime ni va al Excel. Solo para el jefe. */
export function Reportes() {
  const { areaId, areaNombre, rol, persona, empresaPorId } = useSesion()
  const { avisar } = useAvisos()
  const hoy = hoyISO()
  const [atajo, setAtajo] = useState<Atajo | null>('tres')
  const [rango, setRango] = useState<Rango>(() => rangoDe('tres', hoy))
  const [reporte, setReporte] = useState<Reporte | null>(null)
  const [cargando, setCargando] = useState(true)
  const puede = rol === 'jefe' || persona.es_admin

  const cargar = useCallback(async () => {
    setCargando(true)
    const { data, error } = await supabase.rpc('reporte_de_gestion', { p_area: areaId, p_desde: rango.desde, p_hasta: rango.hasta })
    setCargando(false)
    if (error) { avisar(textoError(error), 'error'); return }
    setReporte(data as Reporte)
  }, [areaId, rango, avisar])
  useEffect(() => { if (puede) cargar() }, [cargar, puede])

  const empresa = useCallback((id: string | null) => id ? empresaPorId.get(id)?.nombre ?? 'Empresa' : 'Sin empresa', [empresaPorId])
  const color = useCallback((id: string | null) => ambiente(id ? empresaPorId.get(id)?.color : null).color, [empresaPorId])

  const elegirAtajo = (a: Atajo) => { setAtajo(a); setRango(rangoDe(a, hoy)) }
  const cambiarMes = (campo: 'desde' | 'hasta', valor: string) => {
    if (!/^\d{4}-\d{2}$/.test(valor)) return
    const r = { ...rango, [campo]: `${valor}-01` }
    if (r.desde > r.hasta) { if (campo === 'desde') r.hasta = r.desde; else r.desde = r.hasta }
    setAtajo(null); setRango(r)
  }

  const nombreArchivo = reporte ? `Reporte de gestión - ${reporte.area} - ${textoRango(reporte)}` : 'Reporte de gestión'
  const exportarExcel = () => {
    if (!reporte) return
    bajarArchivo(`${nombreArchivo}.xlsx`, armarXlsx(hojasExcel(reporte, empresa)), TIPO_XLSX)
    avisar('Excel descargado.', 'ok')
  }
  const exportarPdf = () => {
    // El nombre que propone el navegador al guardar como PDF es el título de la página.
    const antes = document.title; document.title = nombreArchivo
    const volver = () => { document.title = antes; window.removeEventListener('afterprint', volver) }
    window.addEventListener('afterprint', volver)
    window.print()
  }

  if (!puede) return <Marco activo="reportes" seccion={areaNombre} titulo="Reportes"><div className="lista"><div className="vacio">Los reportes son para el jefe del área.</div></div></Marco>

  return (
    <Marco activo="reportes" seccion={areaNombre} titulo="Reportes"
      acciones={<>
        <button className="btn btn-secundario" onClick={exportarExcel} disabled={!reporte || cargando}><Icono n="bajar" t={16} />Excel</button>
        <button className="btn btn-secundario" onClick={exportarPdf} disabled={!reporte || cargando} title="Abre la impresión: elegí «Guardar como PDF»"><Icono n="bajar" t={16} />PDF</button>
      </>}>
      <div className="reporte-controles no-imprimir">
        <div className="filtros" role="group" aria-label="Período del reporte">
          {ATAJOS.map(a => <button key={a.id} className={`filtro ${atajo === a.id ? 'activo' : ''}`} aria-pressed={atajo === a.id} onClick={() => elegirAtajo(a.id)}>{a.texto}</button>)}
        </div>
        <label className="campo-mes">Desde <input type="month" value={rango.desde.slice(0, 7)} max={hoy.slice(0, 7)} onChange={e => cambiarMes('desde', e.target.value)} /></label>
        <label className="campo-mes">Hasta <input type="month" value={rango.hasta.slice(0, 7)} max={hoy.slice(0, 7)} onChange={e => cambiarMes('hasta', e.target.value)} /></label>
        <span className="texto-3">PDF: en la ventana de impresión elegí «Guardar como PDF».</span>
      </div>

      {cargando && !reporte ? <div className="lista"><div className="vacio">Armando el reporte…</div></div>
        : reporte && <Documento r={reporte} empresa={empresa} color={color} cargando={cargando} />}
    </Marco>
  )
}

function Seccion({ n, titulo, nota, children, className = '' }: { n?: number; titulo: string; nota?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`reporte-seccion entra-marcado ${className}`}>
      <div className="reporte-seccion-titulo">{n && <span className="reporte-numero">{n}</span>}<h2>{titulo}</h2></div>
      {nota && <p className="texto-3">{nota}</p>}
      {children}
    </section>
  )
}
const Vacio = ({ children }: { children: ReactNode }) => <p className="reporte-vacio">{children}</p>

function Documento({ r, empresa, color, cargando }: { r: Reporte; empresa: (id: string | null) => string; color: (id: string | null) => string; cargando: boolean }) {
  const k = useMemo(() => indicadores(r), [r])
  const porMes = useMemo(() => cumplimientoPorMes(r), [r])
  const porEmpresa = useMemo(() => cumplimientoPorEmpresa(r).sort((a, b) => empresa(a.empresa_id).localeCompare(empresa(b.empresa_id))), [r, empresa])
  const impEmp = useMemo(() => impuestosPorEmpresa(r), [r])
  const concEmp = useMemo(() => conciliacionesPorEmpresa(r), [r])
  const hallMes = useMemo(() => hallazgosPorMes(r), [r])
  const hallTipo = useMemo(() => hallazgosPorTipo(r), [r])
  const variosMeses = r.meses.length > 1
  const cierresCerrados = r.cierres.filter(c => c.estado === 'cerrado' && c.dias_contra_estimada !== null)
  const cierresAbiertos = r.cierres.filter(c => c.estado !== 'cerrado')
  const generado = new Date(r.generado_el).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' })

  return (
    <article className={`reporte ${cargando ? 'actualizando' : ''}`} aria-busy={cargando}>
      <header className="reporte-portada">
        <span className="reporte-logo solo-impresion"><Logo alto={30} /></span>
        <div>
          <span className="sobretitulo">Reporte de gestión · {r.area}</span>
          <h2 className="reporte-titulo">{textoRango(r)}</h2>
          <p className="texto-3">Generado el {generado} con los datos del tablero de tareas. Por empresa y por equipo.</p>
        </div>
      </header>

      <div className="reporte-datos cascada">
        <Dato valor={pctTexto(k.aTiempo)} texto="Tareas hechas a tiempo" sub={k.medidas ? `de ${k.medidas} que ya vencían` : 'todavía nada vencido'} />
        <Dato valor={k.impuestosMedidos ? `${k.impuestosEnTermino} de ${k.impuestosMedidos}` : '—'} texto="Vencimientos impositivos en término" alerta={k.impuestosMedidos > k.impuestosEnTermino} />
        <Dato valor={String(k.vencidasSinTerminar)} texto="Tareas vencidas sin terminar" alerta={k.vencidasSinTerminar > 0} sub={k.pasaronDeMes ? `${k.pasaronDeMes} pasaron de mes` : undefined} />
        <Dato valor={k.cierresMedidos ? `${k.cierresATiempo} de ${k.cierresMedidos}` : '—'} texto="Cierres para fábrica a tiempo" />
        <Dato valor={k.conciliaciones ? `${k.conciliacionesCerradas} de ${k.conciliaciones}` : '—'} texto="Conciliaciones cerradas" sub={k.partidasAbiertas ? `${k.partidasAbiertas} partidas abiertas` : undefined} />
        <Dato valor={String(k.hallazgos)} texto="Hallazgos de revisión" sub={k.hallazgos ? `${k.hallazgosCorregidos} corregidos` : undefined} />
        <Dato valor={String(k.mejorasAdoptadas)} texto="Mejoras adoptadas" sub={`${k.mejorasPropuestas} propuestas`} />
        <Dato valor={horasTexto(k.minutos)} texto="Horas registradas" />
      </div>

      <Seccion n={1} titulo="Cumplimiento a tiempo" nota="De las tareas que ya tenían que estar hechas (terminadas o vencidas), qué parte se terminó antes de su vencimiento. Lo que todavía no vence no cuenta.">
        {!k.medidas ? <Vacio>En este período todavía no venció ninguna tarea.</Vacio> : <>
          {variosMeses && <><h3 className="reporte-sub">Toda el área, mes a mes</h3>
            <Columnas titulo="Cumplimiento a tiempo por mes" max={100} puntos={porMes.map(m => ({ etiqueta: nombreMes(m.anio, m.mes, true), valor: m.pct, texto: pctTexto(m.pct) }))} /></>}
          <div className="reporte-doble">
            <div><h3 className="reporte-sub">Por empresa</h3>
              <Barras titulo="Cumplimiento por empresa" max={100} filas={porEmpresa.filter(e => e.pct !== null).map(e => ({ etiqueta: empresa(e.empresa_id), valor: e.pct ?? 0, texto: pctTexto(e.pct), color: color(e.empresa_id), detalle: `${e.a_tiempo} a tiempo, ${e.tarde} tarde, ${e.vencidas} vencidas` }))} /></div>
            <div><h3 className="reporte-sub">Por equipo</h3>
              <Barras titulo="Cumplimiento por equipo" max={100} filas={r.equipos.filter(e => pctATiempo(e) !== null).map(e => ({ etiqueta: e.equipo, valor: pctATiempo(e) ?? 0, texto: pctTexto(pctATiempo(e)), detalle: `${e.a_tiempo} a tiempo, ${e.tarde} tarde, ${e.vencidas} vencidas` }))} /></div>
          </div>
        </>}
        <Tabla cabeza={['Empresa', 'Tareas', 'Terminadas', 'A tiempo', 'Tarde', 'Vencidas', '% a tiempo']}
          filas={porEmpresa.map(e => [empresa(e.empresa_id), e.total, e.terminadas, e.a_tiempo, e.tarde, e.vencidas, pctTexto(e.pct)])} />
      </Seccion>

      <Seccion n={2} titulo="Vencimientos impositivos" nota="Presentaciones contra la fecha oficial del calendario de ARCA y de Rentas.">
        {!r.impuestos.length ? <Vacio>No hay tareas impositivas en este período.</Vacio> : <>
          <Apiladas titulo="Vencimientos impositivos por empresa" series={[
            { clave: 'en_termino', texto: 'En término', color: 'var(--estado-terminada)' },
            { clave: 'fuera', texto: 'Fuera de término', color: 'var(--estado-porvencer)' },
            { clave: 'vencidas', texto: 'Vencidas sin presentar', color: 'var(--estado-vencida)' },
            { clave: 'pendientes', texto: 'Por vencer', color: 'var(--borde-fuerte)', claro: true },
          ]} filas={impEmp.map(e => ({ etiqueta: empresa(e.empresa_id), color: color(e.empresa_id), valores: { en_termino: e.en_termino, fuera: e.fuera, vencidas: e.vencidas, pendientes: e.pendientes } }))} />
          {r.impuestos_fuera.length > 0
            ? <><h3 className="reporte-sub">Lo que no se presentó en término</h3>
                <Tabla cabeza={['Empresa', 'Impuesto', 'Período', 'Vencía', 'Presentado', 'Situación']}
                  filas={r.impuestos_fuera.map(i => [empresa(i.empresa_id), `${i.organismo} · ${i.impuesto}`, i.periodo_fiscal ?? '', fechaCorta(i.vencimiento), fechaCorta(i.terminada) || '—', i.situacion === 'vencida' ? 'Sin presentar' : 'Fuera de término'])} /></>
            : <p className="reporte-bien"><Icono n="tilde" t={16} />Todo lo que vencía se presentó en término.</p>}
        </>}
      </Seccion>

      <Seccion n={3} titulo="Atrasos" nota="Tareas vencidas que siguen sin terminar, por cuántos días llevan, y tareas que pasaron de un mes al siguiente.">
        {!r.atrasos.some(a => a.hasta_7 + a.de_8_a_30 + a.mas_de_30 + a.pasaron_de_mes > 0) ? <Vacio>Sin atrasos en este período.</Vacio> : <>
          <Apiladas titulo="Vencidas sin terminar por antigüedad" series={[
            { clave: 'hasta_7', texto: 'Hasta 7 días', color: 'var(--estado-porvencer)' },
            { clave: 'de_8_a_30', texto: 'De 8 a 30 días', color: 'var(--estado-vencida)' },
            { clave: 'mas_de_30', texto: 'Más de 30 días', color: 'var(--atraso-grave)' },
          ]} filas={r.atrasos.filter(a => a.hasta_7 + a.de_8_a_30 + a.mas_de_30 > 0).map(a => ({ etiqueta: empresa(a.empresa_id), color: color(a.empresa_id), valores: { hasta_7: a.hasta_7, de_8_a_30: a.de_8_a_30, mas_de_30: a.mas_de_30 } }))} />
          {r.atrasos.some(a => a.pasaron_de_mes) && <p className="texto-2">{r.atrasos.reduce((s, a) => s + a.pasaron_de_mes, 0)} tareas pasaron de un mes al siguiente; {r.atrasos.reduce((s, a) => s + a.pasaron_y_siguen, 0)} siguen abiertas.</p>}
          {r.mas_atrasadas.length > 0 && <><h3 className="reporte-sub">Las más atrasadas</h3>
            <Tabla cabeza={['Tarea', 'Empresa', 'Equipo', 'Vencía', 'Días']} filas={r.mas_atrasadas.map(a => [a.nombre, empresa(a.empresa_id), a.equipo, fechaCorta(a.vence_el), a.dias])} /></>}
        </>}
      </Seccion>

      <Seccion n={4} titulo="Cierre para fábrica" nota="Días hábiles entre la fecha de cierre que fijó el jefe y la última tarea de cierre de cada empresa.">
        {!r.cierres.length ? <Vacio>No hay tareas de cierre en este período.</Vacio> : <>
          {cierresCerrados.length > 0
            ? <Divergente titulo="Cierre contra la fecha estimada" unidades={['día hábil', 'días hábiles']} filas={cierresCerrados.map(c => ({ etiqueta: `${empresa(c.empresa_id)} · ${nombreMes(c.anio, c.mes, true)}`, valor: c.dias_contra_estimada ?? 0, color: color(c.empresa_id) }))} />
            : <Vacio>Todavía ninguna empresa terminó su cierre en este período.</Vacio>}
          <Tabla cabeza={['Mes', 'Empresa', 'Fecha estimada', 'Terminado', 'Día hábil', 'Estado']}
            filas={[...cierresCerrados, ...cierresAbiertos].map(c => [nombreMes(c.anio, c.mes), empresa(c.empresa_id), fechaCorta(c.fecha_estimada) || 'sin fecha', fechaCorta(c.ultima_terminada) || `${c.abiertas} de ${c.tareas} abiertas`, c.dia_habil_cierre ?? '—', ESTADO_CIERRE[c.estado]])} />
        </>}
      </Seccion>

      <Seccion n={5} titulo="Conciliaciones" nota="Una conciliación se cierra cuando da cero o cuando la diferencia queda explicada con sus partidas.">
        {!concEmp.length ? <Vacio>No hay conciliaciones en este período.</Vacio> :
          <Apiladas titulo="Conciliaciones por empresa" series={[
            { clave: 'sin_diferencia', texto: 'Sin diferencia', color: 'var(--estado-terminada)' },
            { clave: 'explicadas', texto: 'Diferencia explicada', color: 'var(--grafito)' },
            { clave: 'abiertas', texto: 'Sin cerrar', color: 'var(--borde-fuerte)', claro: true },
          ]} filas={concEmp.map(e => ({ etiqueta: empresa(e.empresa_id), color: color(e.empresa_id), valores: { sin_diferencia: e.sin_diferencia, explicadas: e.explicadas, abiertas: e.abiertas } }))} />}
        {r.partidas_abiertas.length > 0 && <><h3 className="reporte-sub">Partidas abiertas al día de hoy</h3>
          <Tabla cabeza={['Empresa', 'Partidas', 'Importe', 'Hasta 30 días', 'De 31 a 90', 'Más de 90']}
            filas={r.partidas_abiertas.map(p => [empresa(p.empresa_id), p.cantidad, pesos(Number(p.importe)), p.hasta_30, p.de_31_a_90, p.mas_de_90])} /></>}
      </Seccion>

      <Seccion n={6} titulo="Calidad" nota="Errores que anotó quien revisa, por tipo. Que bajen mes a mes es la señal de que las mejoras funcionan.">
        {!k.hallazgos ? <Vacio>Sin hallazgos de revisión en este período.</Vacio> :
          <div className="reporte-doble">
            {variosMeses && <div><h3 className="reporte-sub">Hallazgos por mes</h3>
              <Columnas titulo="Hallazgos por mes" puntos={hallMes.map(m => ({ etiqueta: nombreMes(m.anio, m.mes, true), valor: m.cantidad }))} /></div>}
            <div><h3 className="reporte-sub">Por tipo</h3>
              <Barras titulo="Hallazgos por tipo" filas={hallTipo.map(h => ({ etiqueta: TIPO_HALLAZGO[h.tipo] ?? h.tipo, valor: h.cantidad, detalle: `${h.corregidos} corregidos` }))} /></div>
          </div>}
      </Seccion>

      <Seccion n={7} titulo="Mejora continua (Kaizen)" nota="Mejoras propuestas y adoptadas, y su efecto medido: tres meses antes de adoptarla contra tres meses después, en las tareas que toca.">
        <Tabla cabeza={['Mes', 'Propuestas', 'Adoptadas']} filas={r.mejoras_mes.map(m => [nombreMes(m.anio, m.mes), m.propuestas, m.adoptadas])} />
        {r.mejoras_efecto.length > 0
          ? <><h3 className="reporte-sub">Efecto de las mejoras adoptadas</h3>
              <Tabla cabeza={['Mejora', 'Adoptada', 'Hallazgos antes → después', 'Minutos promedio antes → después']}
                filas={r.mejoras_efecto.map(m => [m.titulo, fechaCorta(m.adoptada_el), `${m.antes_hallazgos} → ${m.despues_hallazgos}`,
                  m.antes_minutos !== null || m.despues_minutos !== null ? `${m.antes_minutos ?? '—'} → ${m.despues_minutos ?? '—'}` : 'sin cronómetro'])} /></>
          : <Vacio>Todavía no hay mejoras adoptadas con tareas atadas: el efecto se mide cuando se adopta una.</Vacio>}
      </Seccion>

      <Seccion n={8} titulo="Horas registradas" nota="Tiempo cargado con el cronómetro de cada tarea. Mide lo registrado, no la jornada completa.">
        {!k.minutos ? <Vacio>No se registró tiempo con el cronómetro en este período.</Vacio> :
          <div className="reporte-doble">
            <div><h3 className="reporte-sub">Por equipo</h3><Barras titulo="Horas por equipo" filas={horasPorEquipo(r).map(h => ({ etiqueta: h.equipo, valor: h.minutos, texto: horasTexto(h.minutos) }))} /></div>
            <div><h3 className="reporte-sub">Por empresa</h3><Barras titulo="Horas por empresa" filas={horasPorEmpresa(r).map(h => ({ etiqueta: empresa(h.empresa_id), valor: h.minutos, texto: horasTexto(h.minutos), color: color(h.empresa_id) }))} /></div>
          </div>}
      </Seccion>

      {r.personas.length > 0 && (
        <Seccion titulo="Detalle por persona" nota="Solo en pantalla: no se imprime ni va al Excel." className="no-imprimir">
          <Tabla cabeza={['Persona', 'Equipo', 'Tareas', 'Terminadas', 'A tiempo', 'Tarde', 'Vencidas', '% a tiempo']}
            filas={r.personas.map(p => [p.persona, p.equipo, p.total, p.terminadas, p.a_tiempo, p.tarde, p.vencidas, pctTexto(pctATiempo(p))])} />
        </Seccion>
      )}
    </article>
  )
}

function Dato({ valor, texto, sub, alerta }: { valor: string; texto: string; sub?: string; alerta?: boolean }) {
  return <div className={`dato reporte-dato ${alerta ? 'alerta' : ''}`}><strong>{valor}</strong><span>{texto}</span>{sub && <span className="texto-3">{sub}</span>}</div>
}

function Tabla({ cabeza, filas }: { cabeza: string[]; filas: (string | number | null)[][] }) {
  if (!filas.length) return null
  return (
    <div className="reporte-tabla-caja">
      <table className="reporte-tabla">
        <thead><tr>{cabeza.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{filas.map((f, i) => <tr key={i}>{f.map((c, j) => <td key={j} className={typeof c === 'number' ? 'num' : ''}>{c ?? '—'}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}
