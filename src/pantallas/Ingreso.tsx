import { useEffect, useState, type FormEvent } from 'react'
import { MOTIVO_SALIDA, supabase } from '../lib/supabase'
import { Logo } from '../ui/Logo'
import { ENTORNO } from '../config'
import { CampoClave } from '../ui/piezas'

export const MARCA_PEDIR_CLAVE = 'tablero.pedirClave'
export { MOTIVO_SALIDA }

function errorIngreso(m: string): string {
  if (/Invalid login credentials/i.test(m)) return 'El correo o la contraseña no coinciden. Si es tu primera vez o no la recordás, pedí un enlace.'
  if (/Email not confirmed/i.test(m)) return 'Todavía no creaste tu contraseña. Pedí un enlace para entrar por primera vez.'
  if (/Database error saving new user|no habilitado|Signups not allowed/i.test(m)) return 'Ese correo no está dado de alta en el tablero. Pedile a tu jefe que te dé de alta.'
  if (/rate limit|too many|seconds/i.test(m)) return 'Pediste varios enlaces seguidos. Esperá unos minutos y probá de nuevo.'
  if (/expired|invalid|Token has expired/i.test(m)) return 'El enlace o el código ya no es válido. Pedí uno nuevo.'
  if (/Failed to fetch|NetworkError/i.test(m)) return 'No hay conexión. Probá de nuevo en un momento.'
  return m
}
/** Respuesta de la base cuando el correo no está dado de alta (no se le muestra a quien pide el enlace). */
export const NO_HABILITADO = /Database error saving new user|no habilitado|Signups not allowed/i
const correoValido = (c: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)

/** Ingreso: correo y contraseña. La primera vez (o si te olvidaste la contraseña) entrás con un enlace al correo y creás la contraseña. */
export function Ingreso() {
  const [paso, setPaso] = useState<'clave' | 'enlace' | 'revisa'>('clave')
  const [correo, setCorreo] = useState(() => localStorage.getItem('tablero.correo') ?? '')
  const [clave, setClave] = useState('')
  const [codigo, setCodigo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const c = correo.trim().toLowerCase()
  // Presentación: el logo se dibuja grande, en primer plano, una vez por sesión del navegador.
  const [intro, setIntro] = useState(() => !sessionStorage.getItem('tablero.introVista') && !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [conIntro] = useState(intro)
  const [motivo] = useState(() => { const m = sessionStorage.getItem(MOTIVO_SALIDA); sessionStorage.removeItem(MOTIVO_SALIDA); return m })
  useEffect(() => {
    if (!intro) return
    sessionStorage.setItem('tablero.introVista', '1')
    const t = setTimeout(() => setIntro(false), 3400)
    return () => clearTimeout(t)
  }, [intro])

  async function entrar(e: FormEvent) {
    e.preventDefault()
    if (!correoValido(c)) { setError('Escribí un correo válido.'); return }
    if (!clave) { setError('Escribí tu contraseña.'); return }
    setEnviando(true); setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: c, password: clave })
    setEnviando(false)
    if (error) { setError(errorIngreso(error.message)); return }
    localStorage.setItem('tablero.correo', c)
  }

  async function pedirEnlace(e?: FormEvent) {
    e?.preventDefault()
    if (!correoValido(c)) { setError('Escribí un correo válido.'); return }
    setEnviando(true); setError(null)
    const { error } = await supabase.auth.signInWithOtp({ email: c, options: { shouldCreateUser: true, emailRedirectTo: location.origin } })
    setEnviando(false)
    // Un correo que no está dado de alta sigue el mismo camino que uno que sí: así nadie puede probar
    // correos para saber quién tiene usuario en el tablero. Al que no está dado de alta no le llega nada.
    if (error && !NO_HABILITADO.test(error.message)) { setError(errorIngreso(error.message)); return }
    localStorage.setItem('tablero.correo', c)
    localStorage.setItem(MARCA_PEDIR_CLAVE, '1') // al volver con el enlace, pide crear o cambiar la contraseña
    setPaso('revisa')
  }

  async function verificarCodigo(e: FormEvent) {
    e.preventDefault()
    const t = codigo.replace(/\D/g, '')
    if (t.length < 6) { setError('El código tiene 6 números.'); return }
    setEnviando(true); setError(null)
    const { error } = await supabase.auth.verifyOtp({ email: c, token: t, type: 'email' })
    setEnviando(false)
    if (error) setError(errorIngreso(error.message))
  }

  const cambiar = (p: typeof paso) => { setPaso(p); setError(null) }

  return (
    <div className="ingreso">
      {intro && (
        <button type="button" className="intro" onClick={() => setIntro(false)} aria-label="Saltar la presentación">
          <span className="intro-logo"><Logo dibujar alto={120} /></span>
        </button>
      )}
      <div className={`ingreso-panel ${intro ? 'esperando-intro' : ''}`}>
        <div className="ingreso-marca"><Logo alto={48} dibujar={!conIntro} /></div>
        {!intro && <div className="ingreso-caja entra-marcado" key={paso}>
          {paso === 'clave' && (
            <form onSubmit={entrar} noValidate>
              <h1>Ingresá al tablero</h1>
              {motivo === 'inactividad' && <p className="aviso-linea">Cerramos tu sesión porque pasaron 30 minutos sin usar el tablero. Volvé a entrar.</p>}
              {motivo === 'vencida' && <p className="aviso-linea">Tu sesión venció y no se pudo renovar. Volvé a entrar: lo que ya guardaste está a salvo.</p>}
              <label className="campo"><span className="campo-etiqueta">Correo</span>
                <input type="email" autoComplete="username" inputMode="email" value={correo} autoFocus={!correo}
                  onChange={e => setCorreo(e.target.value)} placeholder="nombre@parisautos.com.ar" /></label>
              <CampoClave etiqueta="Contraseña" valor={clave} alCambiar={setClave} autoComplete="current-password" autoFocus={!!correo} />
              {error && <p className="error" role="alert">{error}</p>}
              <button className="btn btn-primario btn-ancho" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
              <div className="fila-botones centro">
                <button type="button" className="btn btn-silencioso" onClick={() => cambiar('enlace')}>Es mi primera vez</button>
                <button type="button" className="btn btn-silencioso" onClick={() => cambiar('enlace')}>Olvidé mi contraseña</button>
              </div>
            </form>
          )}
          {paso === 'enlace' && (
            <form onSubmit={pedirEnlace} noValidate>
              <h1>Te mandamos un enlace</h1>
              <p className="texto-2">Con el enlace entrás una vez y creás tu contraseña. Sirve para la primera vez y si te olvidaste la contraseña.</p>
              <label className="campo"><span className="campo-etiqueta">Correo</span>
                <input type="email" autoComplete="email" inputMode="email" value={correo} autoFocus onChange={e => setCorreo(e.target.value)} placeholder="nombre@parisautos.com.ar" /></label>
              {error && <p className="error" role="alert">{error}</p>}
              <button className="btn btn-primario btn-ancho" disabled={enviando}>{enviando ? 'Enviando…' : 'Recibir enlace'}</button>
              <div className="fila-botones centro"><button type="button" className="btn btn-silencioso" onClick={() => cambiar('clave')}>Volver</button></div>
            </form>
          )}
          {paso === 'revisa' && (
            <form onSubmit={verificarCodigo} noValidate>
              <h1>Revisá tu correo</h1>
              <p className="texto-2">Si <strong>{c}</strong> está dado de alta en el tablero, en un momento te llega un enlace. Abrilo <strong>en este mismo navegador</strong>: entrás y creás tu contraseña.</p>
              <p className="texto-2">¿No llega en unos minutos? Revisá que el correo esté bien escrito o pedile a tu jefe que revise tu alta.</p>
              <details className="plegable">
                <summary className="texto-2">Si el correo trae un código de números</summary>
                <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                  <label className="campo"><span className="campo-etiqueta">Código</span>
                    <input className="input-codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={10}
                      value={codigo} onChange={e => setCodigo(e.target.value.replace(/\D/g, ''))} placeholder="000000" /></label>
                  <button className="btn btn-primario btn-ancho" disabled={enviando}>{enviando ? 'Verificando…' : 'Entrar con el código'}</button>
                </div>
              </details>
              {error && <p className="error" role="alert">{error}</p>}
              <div className="fila-botones centro">
                <button type="button" className="btn btn-silencioso" onClick={() => cambiar('clave')}>Volver</button>
                <button type="button" className="btn btn-silencioso" disabled={enviando} onClick={() => pedirEnlace()}>Mandar otro enlace</button>
              </div>
            </form>
          )}
        </div>}
      </div>
      <div className="ingreso-lado" aria-hidden="true">
        <div className="ingreso-lado-texto"><span className="sobretitulo">Tablero de tareas</span><p>Orden, control y nada que se pierda.</p></div>
      </div>
      {ENTORNO === 'prueba' && <span className="marca-entorno">Prueba</span>}
    </div>
  )
}

/** Se muestra después de entrar con el enlace: la primera vez o al recuperar la contraseña. */
export function CrearClave({ nombre, listo, salir }: { nombre: string; listo: () => void; salir: () => void }) {
  const [a, setA] = useState(''); const [b, setB] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reglas = [
    { ok: a.length >= 10, texto: 'Al menos 10 caracteres' },
    { ok: /[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(a) && /\d/.test(a), texto: 'Letras y números' },
    { ok: a.length > 0 && a === b, texto: 'Las dos coinciden' },
  ]
  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (!reglas.every(r => r.ok)) { setError('Revisá que la contraseña cumpla las tres condiciones.'); return }
    setEnviando(true); setError(null)
    const { error } = await supabase.auth.updateUser({ password: a, data: { tiene_clave: true } })
    setEnviando(false)
    if (error) { setError(/should be different/i.test(error.message) ? 'Tiene que ser distinta de la anterior.' : /weak|pwned/i.test(error.message) ? 'Esa contraseña es muy fácil de adivinar. Probá con otra.' : error.message); return }
    localStorage.removeItem(MARCA_PEDIR_CLAVE)
    // Contraseña nueva: se cierran las sesiones abiertas en otras computadoras o celulares
    // (si alguien la conocía o tenía la sesión abierta, deja de entrar). Esta sigue abierta.
    await supabase.auth.signOut({ scope: 'others' }).catch(() => {})
    listo()
  }
  return (
    <div className="pantalla-aviso">
      <form className="aviso-caja entra-marcado" onSubmit={guardar} style={{ width: 'min(400px, 100%)', gap: 14 }}>
        <Logo alto={28} />
        <h1>Creá tu contraseña, {nombre.split(' ')[0]}</h1>
        <p className="texto-2">Desde ahora entrás con tu correo y esta contraseña. El enlace queda solo para la primera vez o si te la olvidás.</p>
        <CampoClave etiqueta="Contraseña nueva" valor={a} alCambiar={setA} autoComplete="new-password" autoFocus />
        <CampoClave etiqueta="Repetila" valor={b} alCambiar={setB} autoComplete="new-password" />
        <ul className="reglas-clave">{reglas.map(r => <li key={r.texto} className={r.ok ? 'ok' : ''}><span aria-hidden="true">{r.ok ? '✓' : '○'}</span>{r.texto}</li>)}</ul>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primario btn-ancho" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar y entrar'}</button>
        <button type="button" className="btn btn-silencioso" onClick={salir}>Salir</button>
      </form>
    </div>
  )
}
