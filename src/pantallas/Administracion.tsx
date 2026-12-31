import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSesion } from '../lib/sesion'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import type { Rol } from '../lib/tipos'
import { Marco } from './Marco'
import { Avatar, Vacio } from '../ui/piezas'
import { Ventana } from '../ui/Ventana'
import { Icono } from '../ui/Icono'
import { irBaja } from '../lib/ruta'
import { avisarCambioBajas } from '../lib/datos'
import { ordenEs } from '../lib/texto'
import { olvidarCache } from '../lib/cache'
import { AjustesArea, AjustesEquipo } from './AjustesArea'
import { FuncionesArea } from './FuncionesArea'

interface Fila { persona_id: string; rol: Rol; jefe_directo_id: string | null; desde: string; personas: { nombre: string; correo: string; activa: boolean; auth_user_id: string | null } | null }
const ROLES: { id: Rol; texto: string; ayuda: string }[] = [
  { id: 'empleado', texto: 'Empleado', ayuda: 've y trabaja sus tareas' },
  { id: 'supervisor', texto: 'Supervisor', ayuda: 've las tareas de su equipo' },
  { id: 'jefe', texto: 'Jefe', ayuda: 've todo el área; lo da de alta un administrador' },
]

/** Administración: altas, roles, jefe directo y bajas del área. Lo hace el jefe del área o un administrador. */
export function Administracion() {
  const { areaId, areaNombre, persona, rol } = useSesion()
  const { avisar } = useAvisos()
  const [filas, setFilas] = useState<Fila[] | null>(null)
  const [dominios, setDominios] = useState<string[]>([])
  const [alta, setAlta] = useState(false)
  const [editando, setEditando] = useState<Fila | null>(null)
  const puede = rol === 'jefe' || persona.es_admin

  // Las personas del área quedan guardadas unos minutos para Hoy, Mapa, Carga y Mi equipo: tras un cambio se vuelven a leer.
  const cargar = useCallback(async () => {
    olvidarCache(`miembros|${areaId}`); olvidarCache('personas')
    const [{ data, error }, { data: d }] = await Promise.all([
      supabase.from('membresias').select('persona_id, rol, jefe_directo_id, desde, personas!membresias_persona_id_fkey(nombre, correo, activa, auth_user_id)').eq('area_id', areaId).is('hasta', null),
      supabase.from('dominios_permitidos').select('dominio'),
    ])
    if (error) { avisar(textoError(error), 'error'); return }
    setFilas(((data ?? []) as unknown as Fila[]).sort((a, b) => ordenEs(a.personas?.nombre ?? '', b.personas?.nombre ?? '')))
    setDominios(((d ?? []) as { dominio: string }[]).map(x => x.dominio))
  }, [areaId, avisar])
  useEffect(() => { cargar() }, [cargar])

  const nombreDe = (id: string | null) => filas?.find(f => f.persona_id === id)?.personas?.nombre

  return (
    <Marco activo="admin" seccion={areaNombre} titulo="Administración"
      acciones={puede ? <button className="btn btn-secundario" onClick={() => setAlta(true)}><Icono n="mas" t={16} />Dar de alta</button> : undefined}>
      {!puede ? <div className="lista"><div className="vacio">Las altas y los roles los maneja el jefe del área.</div></div> : (<>
        <div className="aviso-linea"><Icono n="equipo" />Solo pueden entrar los correos que des de alta acá{dominios.length ? `, de ${dominios.join(', ')}` : ''}. La persona entra la primera vez con un enlace a su correo y crea su contraseña.</div>
        <div className="lista cascada">
          <div className="fila fila-admin encabezado-tabla" aria-hidden="true"><span>Persona</span><span>Rol</span><span>Jefe directo</span><span>Estado</span><span /></div>
          {filas?.length === 0 && <Vacio titulo="Todavía no hay nadie en el área." texto="Dá de alta a cada persona con su correo de la empresa: le llega el enlace para entrar la primera vez." accion={{ texto: 'Dar de alta', hacer: () => setAlta(true) }} />}
          {filas?.map(f => (
            <div key={f.persona_id} className="fila fila-admin">
              <span className="persona"><Avatar nombre={f.personas?.nombre ?? '?'} /><span><strong>{f.personas?.nombre}</strong><span className="texto-3">{f.personas?.correo}</span></span></span>
              <span>{ROLES.find(r => r.id === f.rol)?.texto}</span>
              <span className="texto-2">{nombreDe(f.jefe_directo_id) ?? '—'}</span>
              <span className="texto-2">{f.personas?.auth_user_id ? 'Ya entró' : 'Nunca entró'}</span>
              <button className="btn btn-silencioso btn-chico" onClick={() => setEditando(f)} disabled={f.persona_id === persona.id && !persona.es_admin}>Cambiar</button>
            </div>
          ))}
        </div>
        <AjustesArea areaId={areaId} />
        <AjustesEquipo areaId={areaId} />
        {rol === 'jefe' || persona.es_admin ? <FuncionesArea areaId={areaId} /> : null}
      </>)}
      {alta && <VentanaAlta filas={filas ?? []} dominios={dominios} esAdmin={persona.es_admin} cerrar={() => setAlta(false)} listo={() => { setAlta(false); cargar() }} />}
      {editando && <VentanaCambio fila={editando} filas={filas ?? []} esAdmin={persona.es_admin} cerrar={() => setEditando(null)} listo={() => { setEditando(null); cargar() }} />}
    </Marco>
  )
}

function SelectorJefe({ filas, valor, cambiar, excluir }: { filas: Fila[]; valor: string; cambiar: (v: string) => void; excluir?: string }) {
  return (
    <label className="campo"><span className="campo-etiqueta">Jefe directo</span>
      <select value={valor} onChange={e => cambiar(e.target.value)}>
        <option value="">Sin jefe directo</option>
        {filas.filter(f => f.persona_id !== excluir && f.rol !== 'empleado').map(f => <option key={f.persona_id} value={f.persona_id}>{f.personas?.nombre}</option>)}
      </select></label>
  )
}
function SelectorRol({ valor, cambiar, esAdmin }: { valor: Rol; cambiar: (r: Rol) => void; esAdmin: boolean }) {
  return (
    <label className="campo"><span className="campo-etiqueta">Rol</span>
      <select value={valor} onChange={e => cambiar(e.target.value as Rol)}>
        {ROLES.filter(r => esAdmin || r.id !== 'jefe').map(r => <option key={r.id} value={r.id}>{r.texto}: {r.ayuda}</option>)}
      </select></label>
  )
}

function VentanaAlta({ filas, dominios, esAdmin, cerrar, listo }: { filas: Fila[]; dominios: string[]; esAdmin: boolean; cerrar: () => void; listo: () => void }) {
  const { areaId } = useSesion()
  const { avisar } = useAvisos()
  const [nombre, setNombre] = useState(''); const [correo, setCorreo] = useState('')
  const [rol, setRol] = useState<Rol>('empleado'); const [jefe, setJefe] = useState('')
  const [error, setError] = useState<string | null>(null); const [enviando, setEnviando] = useState(false)
  async function guardar(e: FormEvent) {
    e.preventDefault()
    const c = correo.trim().toLowerCase()
    if (nombre.trim().length < 3) { setError('Escribí nombre y apellido.'); return }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) { setError('Escribí un correo válido.'); return }
    if (dominios.length && !dominios.includes(c.split('@')[1] ?? '')) { setError(`El correo tiene que ser de ${dominios.join(' o ')}.`); return }
    setEnviando(true); setError(null)
    const { error } = await supabase.rpc('dar_de_alta', { p_nombre: nombre.trim(), p_correo: c, p_area: areaId, p_rol: rol, p_jefe_directo: jefe || null })
    setEnviando(false)
    if (error) { setError(textoError(error)); return }
    avisar(`Alta lista: ${nombre.trim()}`); listo()
  }
  return (
    <Ventana titulo="Dar de alta" cerrar={cerrar}>
      <form onSubmit={guardar} style={{ display: 'grid', gap: 14 }}>
        <label className="campo"><span className="campo-etiqueta">Nombre y apellido</span><input autoFocus value={nombre} maxLength={120} onChange={e => setNombre(e.target.value)} /></label>
        <label className="campo"><span className="campo-etiqueta">Correo de la empresa</span><input type="email" value={correo} onChange={e => setCorreo(e.target.value)} /></label>
        <SelectorRol valor={rol} cambiar={setRol} esAdmin={esAdmin} />
        <SelectorJefe filas={filas} valor={jefe} cambiar={setJefe} />
        <p className="texto-3">No se manda ningún correo ahora. La persona entra al tablero, toca "Es mi primera vez" y recibe el enlace.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila-botones"><button type="button" className="btn btn-silencioso" onClick={cerrar}>Cancelar</button><button className="btn btn-primario" disabled={enviando}>Dar de alta</button></div>
      </form>
    </Ventana>
  )
}

function VentanaCambio({ fila, filas, esAdmin, cerrar, listo }: { fila: Fila; filas: Fila[]; esAdmin: boolean; cerrar: () => void; listo: () => void }) {
  const { areaId } = useSesion()
  const { avisar } = useAvisos()
  const [rol, setRol] = useState<Rol>(fila.rol); const [jefe, setJefe] = useState(fila.jefe_directo_id ?? '')
  const [baja, setBaja] = useState(false); const [error, setError] = useState<string | null>(null)
  const [enviando, enviar] = useEnvio()
  async function guardar() {
    const { error } = await supabase.rpc('cambiar_membresia', { p_persona: fila.persona_id, p_area: areaId, p_rol: rol, p_jefe_directo: jefe || null })
    if (error) { setError(textoError(error)); return }
    avisar('Cambios guardados'); listo()
  }
  async function darDeBaja() {
    const { data, error } = await supabase.rpc('dar_de_baja', { p_persona: fila.persona_id, p_area: areaId })
    if (error) { setError(textoError(error)); return }
    avisar(`Baja lista: ${fila.personas?.nombre} ya no entra al área`); avisarCambioBajas(); listo()
    if (data) irBaja(data as string)
  }
  return (
    <Ventana titulo={fila.personas?.nombre ?? 'Persona'} cerrar={cerrar}>
      {!baja ? (<>
        <SelectorRol valor={rol} cambiar={setRol} esAdmin={esAdmin} />
        <SelectorJefe filas={filas} valor={jefe} cambiar={setJefe} excluir={fila.persona_id} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila-botones" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn-peligro btn-chico" onClick={() => setBaja(true)}>Dar de baja</button>
          <span className="fila-botones"><button className="btn btn-silencioso" onClick={cerrar}>Cancelar</button><button className="btn btn-primario" disabled={enviando} onClick={() => enviar(guardar)}>Guardar</button></span>
        </div>
      </>) : (<>
        <p>{fila.personas?.nombre} deja de entrar al área desde hoy. Después te llevo a un panel con todo lo que tenía a cargo (tareas del mes, tareas mensuales, revisiones y personas a cargo) para repartirlo entre el equipo. Se avisa en la Bandeja a su jefe directo y a los jefes del área. El historial no se borra.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="fila-botones"><button className="btn btn-silencioso" onClick={() => setBaja(false)}>Volver</button><button className="btn btn-primario" disabled={enviando} onClick={() => enviar(darDeBaja)}>Dar de baja y repartir</button></div>
      </>)}
    </Ventana>
  )
}
