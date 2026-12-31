import { useCallback, useEffect, useState } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { fechaHora } from '../lib/fechas'
import { VERSION } from '../lib/registro'
import { ENTORNO } from '../config'
import { compararConBase, MIGRACION, TEXTO_COMPATIBILIDAD } from '../lib/version'
import { Marco } from './Marco'
import { IndicesSugeridos } from './IndicesSugeridos'
import { VelocidadReal } from './VelocidadReal'

interface Alerta { tipo: string; titulo: string; detalle: string; abierta_el: string; cerrada_el: string | null }
interface Falla { tipo: string; mensaje: string; detalle: string | null; pantalla: string | null; version: string | null; navegador: string | null; veces: number; personas: number; quienes: string | null; ultima_vez: string }
interface TareaAuto { nombre: string; estado: string | null; cuando: string | null; mensaje: string | null }
interface Estado { alertas: Alerta[]; errores: Falla[]; tareas_automaticas: TareaAuto[]; respaldo: string | null; base_mb: number; ultima_migracion: string | null; revisado_el: string }
interface Accesos {
  administradores: { nombre: string; correo: string }[]
  jefes_y_supervisores: { nombre: string; area: string; rol: string }[]
  sin_ingresar_60_dias: { nombre: string; ultimo_ingreso: string | null }[]
  inactivas_con_cuenta: string[]; dominios_permitidos: string[]
  tablas_sin_seguridad_por_fila: number; funciones_sin_sesion: number; revisado_el: string
}

const TIPO: Record<string, string> = {
  error: 'Error de código', promesa: 'Error de código', pantalla_rota: 'Pantalla rota', servidor: 'La base falló',
  funcion_inexistente: 'Falta en la base', otro: 'Otro',
}
const NOMBRE_TAREA: Record<string, string> = {
  'tablero-abrir-meses': 'Abrir meses', 'tablero-cerrar-meses': 'Cerrar meses', 'tablero-revisar-salud': 'Revisión de salud',
}
const horasDesde = (ts: string | null) => (ts ? (Date.now() - new Date(ts).getTime()) / 3_600_000 : Infinity)

/** Estado del sistema: alertas, fallas de la pantalla, tareas automáticas, respaldo y espacio. Solo administradores. */
export function Estado() {
  const { persona, areaNombre } = useSesion()
  const [estado, setEstado] = useState<Estado | null>(null)
  const [accesos, setAccesos] = useState<Accesos | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.rpc('estado_sistema')
    if (error) setError(textoError(error)); else { setError(null); setEstado(data as Estado) }
  }, [])
  useEffect(() => { if (persona.es_admin) cargar() }, [cargar, persona.es_admin])
  async function verAccesos() {
    const { data, error } = await supabase.rpc('revision_de_accesos')
    if (error) setError(textoError(error)); else setAccesos(data as Accesos)
  }

  if (!persona.es_admin) {
    return <Marco activo="estado" seccion={areaNombre} titulo="Estado del sistema"><div className="lista"><div className="vacio">Esta pantalla es para los administradores.</div></div></Marco>
  }
  const abiertas = (estado?.alertas ?? []).filter(a => !a.cerrada_el)
  const respaldoAtrasado = horasDesde(estado?.respaldo ?? null) > 26
  return (
    <Marco activo="estado" seccion={areaNombre} titulo="Estado del sistema"
      acciones={<button className="btn btn-secundario" onClick={cargar}>Actualizar</button>}>
      {error && <div className="aviso-linea" role="alert">{error}</div>}
      {estado && (
        <>
          <div className="resumen-dia">
            <div className={`dato ${abiertas.length ? 'alerta' : ''}`}><strong>{abiertas.length}</strong><span>Alertas abiertas</span></div>
            <div className="dato"><strong>{estado.errores.reduce((s, f) => s + Number(f.veces), 0)}</strong><span>Fallas en 7 días</span></div>
            <div className={`dato ${respaldoAtrasado ? 'alerta' : ''}`}><strong>{estado.respaldo ? fechaHora(estado.respaldo) : 'nunca'}</strong><span>Último respaldo</span></div>
            <div className={`dato ${estado.base_mb > 400 ? 'alerta' : ''}`}><strong>{estado.base_mb}<span className="texto-3"> / 500 MB</span></strong><span>Espacio de la base</span></div>
          </div>

          <section className="bloque">
            <h2 className="bloque-titulo">Alertas</h2>
            <div className="lista">
              {estado.alertas.length === 0 && <div className="vacio"><strong>Todo en orden.</strong><span>La revisión corre cada hora y avisa en tu Bandeja si encuentra algo.</span></div>}
              {estado.alertas.map(a => (
                <div key={a.tipo + a.abierta_el} className="nota">
                  <span className={`chip chip-chico ${a.cerrada_el ? 'chip-terminada' : 'chip-vencida'}`}>{a.cerrada_el ? 'Resuelta' : 'Abierta'}</span>
                  <div className="nota-texto"><p><strong>{a.titulo}.</strong> {a.detalle}</p>
                    <span className="texto-3">Desde {fechaHora(a.abierta_el)}{a.cerrada_el ? ` hasta ${fechaHora(a.cerrada_el)}` : ''}</span></div>
                </div>
              ))}
            </div>
          </section>

          <section className="bloque">
            <h2 className="bloque-titulo">Tareas automáticas</h2>
            <div className="lista">
              {estado.tareas_automaticas.map(t => (
                <div key={t.nombre} className="nota">
                  <span className={`chip chip-chico ${t.estado === 'failed' ? 'chip-vencida' : t.estado ? 'chip-terminada' : 'chip-pendiente'}`}>{t.estado === 'failed' ? 'Falló' : t.estado === 'succeeded' ? 'Bien' : t.estado ?? 'Sin correr'}</span>
                  <div className="nota-texto"><p>{NOMBRE_TAREA[t.nombre] ?? t.nombre}</p>
                    <span className="texto-3">{t.cuando ? `Última vez: ${fechaHora(t.cuando)}` : 'Todavía no corrió'}{t.estado === 'failed' && t.mensaje ? ` · ${t.mensaje}` : ''}</span></div>
                </div>
              ))}
            </div>
          </section>

          <section className="bloque">
            <h2 className="bloque-titulo">Fallas de la pantalla (últimos 7 días)</h2>
            <div className="lista">
              {estado.errores.length === 0 && <div className="vacio"><strong>Sin fallas.</strong><span>Si a alguien se le rompe algo, aparece acá con la pantalla, el navegador y la versión.</span></div>}
              {estado.errores.map((f, i) => (
                <details key={i} className="nota" style={{ display: 'block' }}>
                  <summary style={{ cursor: 'pointer' }}>
                    <strong>{TIPO[f.tipo] ?? f.tipo}</strong> · {f.mensaje}
                    <span className="texto-3"> · {f.veces} {Number(f.veces) === 1 ? 'vez' : 'veces'}, {f.personas} {Number(f.personas) === 1 ? 'persona' : 'personas'} · {fechaHora(f.ultima_vez)}</span>
                  </summary>
                  <div className="mini-datos" style={{ marginTop: 8 }}>
                    <span>Pantalla: <b>{f.pantalla ?? '—'}</b></span><span>Versión: <b>{f.version ?? '—'}</b></span>
                    <span>Navegador: <b>{f.navegador ?? '—'}</b></span><span>Quiénes: <b>{f.quienes ?? '—'}</b></span>
                  </div>
                  {f.detalle && <pre className="texto-3" style={{ whiteSpace: 'pre-wrap', fontSize: 11.5, marginTop: 8 }}>{f.detalle}</pre>}
                </details>
              ))}
            </div>
          </section>

          <section className="bloque">
            <h2 className="bloque-titulo">Revisión de accesos</h2>
            <p className="texto-2">Para la auditoría mensual: quién administra, quién es jefe o supervisor, quién no entra hace 60 días y qué dominios de correo pueden ingresar.</p>
            {!accesos && <div><button className="btn btn-secundario" onClick={verAccesos}>Ver la revisión de accesos</button></div>}
            {accesos && (
              <div className="lista">
                <div className="nota"><div className="nota-texto"><p><strong>Administradores:</strong> {accesos.administradores.map(a => `${a.nombre} (${a.correo})`).join(', ') || 'ninguno'}</p></div></div>
                <div className="nota"><div className="nota-texto"><p><strong>Jefes y supervisores:</strong> {accesos.jefes_y_supervisores.map(j => `${j.nombre} · ${j.rol} de ${j.area}`).join('; ') || 'ninguno'}</p></div></div>
                <div className="nota"><div className="nota-texto"><p><strong>Sin ingresar hace 60 días o nunca:</strong> {accesos.sin_ingresar_60_dias.map(p => p.nombre).join(', ') || 'nadie'}</p></div></div>
                <div className="nota"><div className="nota-texto"><p><strong>Dadas de baja que conservan cuenta:</strong> {accesos.inactivas_con_cuenta.join(', ') || 'ninguna'}</p></div></div>
                <div className="nota"><div className="nota-texto"><p><strong>Dominios que pueden ingresar:</strong> {accesos.dominios_permitidos.join(', ')}</p></div></div>
                <div className="nota"><div className="nota-texto"><p><strong>Controles de la base:</strong> {accesos.tablas_sin_seguridad_por_fila} tablas sin seguridad por fila y {accesos.funciones_sin_sesion} funciones que se pueden usar sin ingresar (las dos tienen que dar 0).</p></div></div>
              </div>
            )}
          </section>

          <VelocidadReal />

          <IndicesSugeridos />

          {compararConBase(estado.ultima_migracion) === 'base_atrasada' && (
            <div className="aviso-linea" role="alert">A la base le faltan migraciones: la página espera la {MIGRACION} y la base tiene la {estado.ultima_migracion}. Aplicalas en orden (PUBLICAR.md).</div>
          )}
          <p className="texto-3">Base: {ENTORNO === 'prueba' ? 'prueba' : 'producción'} · última migración {estado.ultima_migracion ?? '—'} · página {VERSION}{MIGRACION ? ` (migración ${MIGRACION})` : ''} · {TEXTO_COMPATIBILIDAD[compararConBase(estado.ultima_migracion)]} · revisado {fechaHora(estado.revisado_el)}</p>
        </>
      )}
    </Marco>
  )
}
