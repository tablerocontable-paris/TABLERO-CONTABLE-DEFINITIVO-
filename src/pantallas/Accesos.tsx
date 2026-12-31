import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { useMiembros } from '../lib/datos'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { fechaHora } from '../lib/fechas'
import { Marco } from './Marco'
import { Ventana } from '../ui/Ventana'
import { Icono } from '../ui/Icono'
import { EtiquetaEmpresa, Vacio } from '../ui/piezas'
import { copiar } from '../lib/texto'

interface Acceso { id: string; sitio: string; direccion: string | null; usuario: string | null; empresa_id: string | null; accesos_titulares: { persona_id: string }[]; accesos_cambios: { persona_id: string; cambiado_el: string }[] }

/** Accesos SIN claves: sitio, usuario y quién lo tiene. Cuando alguien cambia la clave lo marca acá y se avisa al resto. */
export function Accesos() {
  const { areaNombre, rol, persona, empresaPorId } = useSesion()
  const { avisar } = useAvisos()
  const [marcando, enviarMarca] = useEnvio()
  const miembros = useMiembros()
  const [lista, setLista] = useState<Acceso[] | null>(null)
  const [nuevo, setNuevo] = useState(false)
  const nombre = (id: string) => miembros.find(m => m.persona_id === id)?.personas?.nombre ?? '—'
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('accesos').select('id, sitio, direccion, usuario, empresa_id, accesos_titulares(persona_id), accesos_cambios(persona_id, cambiado_el)').eq('activo', true).order('sitio')
    if (error) avisar(textoError(error), 'error'); else setLista((data ?? []) as Acceso[])
  }, [avisar])
  useEffect(() => { cargar() }, [cargar])
  async function cambieClave(a: Acceso) {
    const { error } = await supabase.from('accesos_cambios').insert({ acceso_id: a.id, persona_id: persona.id })
    if (error) avisar(textoError(error), 'error'); else { avisar('Listo: les avisamos a los demás titulares'); cargar() }
  }
  return (
    <Marco activo="accesos" seccion={areaNombre} titulo="Accesos"
      acciones={rol === 'jefe' ? <button className="btn btn-secundario" onClick={() => setNuevo(true)}><Icono n="mas" t={16} />Agregar acceso</button> : undefined}>
      <div className="aviso-linea"><Icono n="cierre" />El tablero no guarda contraseñas. Cada uno guarda las suyas en su propio gestor (por ejemplo Bitwarden, gratis).</div>
      <div className="lista cascada">
        {lista && lista.length === 0 && <Vacio titulo="Todavía no hay accesos cargados." texto={rol === 'jefe' ? 'Cargá cada sistema que usa el área con su usuario y quiénes lo usan. Las claves no se guardan acá.' : 'Los carga el jefe del área. Las claves no se guardan acá.'}
          accion={rol === 'jefe' ? { texto: 'Agregar acceso', hacer: () => setNuevo(true) } : undefined} />}
        {(lista ?? []).map(a => {
          const ultimo = [...a.accesos_cambios].sort((x, y) => y.cambiado_el.localeCompare(x.cambiado_el))[0]
          const soyTitular = a.accesos_titulares.some(t => t.persona_id === persona.id)
          return (
            <div key={a.id} className="nota">
              <div className="nota-texto">
                <p><strong>{a.sitio}</strong> {a.empresa_id && <EtiquetaEmpresa empresa={empresaPorId.get(a.empresa_id)} />}</p>
                <span className="texto-3">Usuario: {a.usuario ?? '—'} · Lo tienen: {a.accesos_titulares.map(t => nombre(t.persona_id)).join(', ') || 'nadie'}</span>
                <span className="texto-3">{ultimo ? `Última clave cambiada por ${nombre(ultimo.persona_id)} el ${fechaHora(ultimo.cambiado_el)}` : 'Sin cambios de clave registrados'}</span>
              </div>
              <div className="fila-botones">
                {a.usuario && <button className="btn btn-silencioso btn-chico" onClick={async () => { if (await copiar(a.usuario!)) avisar('Usuario copiado'); else avisar('No se pudo copiar: copialo a mano.', 'error') }}><Icono n="copiar" t={14} />Usuario</button>}
                {a.direccion && <a className="btn btn-silencioso btn-chico" href={a.direccion} target="_blank" rel="noopener noreferrer">Abrir sitio</a>}
                {soyTitular && <button className="btn btn-secundario btn-chico" disabled={marcando} onClick={() => enviarMarca(() => cambieClave(a))}>Cambié la clave</button>}
              </div>
            </div>
          )
        })}
      </div>
      {nuevo && <NuevoAcceso miembros={miembros.map(m => ({ id: m.persona_id, nombre: m.personas?.nombre ?? '' }))} cerrar={() => setNuevo(false)} listo={() => { setNuevo(false); cargar() }} />}
    </Marco>
  )
}

function NuevoAcceso({ miembros, cerrar, listo }: { miembros: { id: string; nombre: string }[]; cerrar: () => void; listo: () => void }) {
  const { areaId, empresas } = useSesion()
  const [sitio, setSitio] = useState(''); const [dir, setDir] = useState(''); const [usuario, setUsuario] = useState(''); const [emp, setEmp] = useState('')
  const [tit, setTit] = useState<string[]>([]); const [error, setError] = useState<string | null>(null)
  const [enviando, enviar] = useEnvio()
  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (!sitio.trim()) { setError('Poné el nombre del sitio.'); return }
    if (dir && !/^https:\/\//.test(dir.trim())) { setError('La dirección tiene que empezar con https://'); return }
    // Acceso y titulares juntos: si algo falla no queda un acceso sin titulares.
    const { error } = await supabase.rpc('crear_acceso', { p_area: areaId, p_sitio: sitio.trim(), p_direccion: dir.trim() || null,
      p_usuario: usuario.trim() || null, p_empresa: emp || null, p_titulares: tit })
    if (error) { setError(textoError(error)); return }
    listo()
  }
  return (
    <Ventana titulo="Agregar acceso" cerrar={cerrar}>
      <form onSubmit={e => { e.preventDefault(); void enviar(() => guardar(e)) }} style={{ display: 'grid', gap: 12 }}>
        <label className="campo"><span className="campo-etiqueta">Sitio</span><input autoFocus value={sitio} maxLength={120} onChange={e => setSitio(e.target.value)} /></label>
        <label className="campo"><span className="campo-etiqueta">Dirección (opcional)</span><input value={dir} maxLength={500} inputMode="url" onChange={e => setDir(e.target.value)} placeholder="https://" /></label>
        <label className="campo"><span className="campo-etiqueta">Usuario (nunca la clave)</span><input value={usuario} maxLength={120} onChange={e => setUsuario(e.target.value)} autoComplete="off" /></label>
        <label className="campo"><span className="campo-etiqueta">Empresa</span><select value={emp} onChange={e => setEmp(e.target.value)}><option value="">Todas / ninguna</option>{empresas.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
        <fieldset className="campo" style={{ border: 0, padding: 0 }}><span className="campo-etiqueta">Quién lo tiene</span>
          {miembros.map(m => <label key={m.id} style={{ display: 'flex', gap: 8 }}><input type="checkbox" checked={tit.includes(m.id)} onChange={e => setTit(e.target.checked ? [...tit, m.id] : tit.filter(x => x !== m.id))} />{m.nombre}</label>)}</fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila-botones"><button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button><button className="btn btn-primario" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button></div>
      </form>
    </Ventana>
  )
}
