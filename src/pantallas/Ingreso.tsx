import { useEffect, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { Logo } from '../ui/Logo'
import { ENTORNO } from '../config'

function errorIngreso(m: string): string {
  if (/Database error saving new user|no habilitado|Signups not allowed/i.test(m)) return 'Ese correo no está dado de alta en el tablero. Pedile a tu jefe que te dé de alta.'
  if (/rate limit|too many|seconds/i.test(m)) return 'Pediste varios códigos seguidos. Esperá unos minutos y probá de nuevo.'
  if (/expired|invalid|Token has expired/i.test(m)) return 'El código no es válido o ya venció. Pedí uno nuevo.'
  if (/Failed to fetch|NetworkError/i.test(m)) return 'No hay conexión. Probá de nuevo en un momento.'
  return m
}

export function Ingreso() {
  const [paso, setPaso] = useState<'correo' | 'codigo'>('correo')
  const [correo, setCorreo] = useState(() => localStorage.getItem('tablero.correo') ?? '')
  const [codigo, setCodigo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const refCodigo = useRef<HTMLInputElement>(null)

  useEffect(() => { if (paso === 'codigo') refCodigo.current?.focus() }, [paso])

  async function pedirCodigo(e?: FormEvent) {
    e?.preventDefault()
    const c = correo.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) { setError('Escribí un correo válido.'); return }
    setEnviando(true); setError(null)
    const { error } = await supabase.auth.signInWithOtp({ email: c, options: { shouldCreateUser: true, emailRedirectTo: location.origin } })
    setEnviando(false)
    if (error) { setError(errorIngreso(error.message)); return }
    localStorage.setItem('tablero.correo', c)
    setPaso('codigo')
  }

  async function verificar(e: FormEvent) {
    e.preventDefault()
    const t = codigo.replace(/\D/g, '')
    if (t.length < 6) { setError('El código tiene 6 números.'); return }
    setEnviando(true); setError(null)
    const { error } = await supabase.auth.verifyOtp({ email: correo.trim().toLowerCase(), token: t, type: 'email' })
    setEnviando(false)
    if (error) setError(errorIngreso(error.message))
  }

  return (
    <div className="ingreso">
      <div className="ingreso-panel">
        <div className="ingreso-marca"><Logo dibujar alto={40} /></div>
        <div className="ingreso-caja entra-marcado" key={paso}>
          {paso === 'correo' ? (
            <form onSubmit={pedirCodigo} noValidate>
              <h1>Ingresá al tablero</h1>
              <p className="texto-2">Te mandamos un código a tu correo. No hace falta contraseña.</p>
              <label className="campo">
                <span className="campo-etiqueta">Correo</span>
                <input type="email" autoComplete="email" inputMode="email" value={correo} autoFocus
                  onChange={e => setCorreo(e.target.value)} placeholder="nombre@parisautos.com.ar" />
              </label>
              {error && <p className="error" role="alert">{error}</p>}
              <button className="btn btn-primario btn-ancho" disabled={enviando}>{enviando ? 'Enviando…' : 'Recibir código'}</button>
            </form>
          ) : (
            <form onSubmit={verificar} noValidate>
              <h1>Revisá tu correo</h1>
              <p className="texto-2">Mandamos un código a <strong>{correo}</strong>. Escribilo acá o tocá el enlace del correo.</p>
              <label className="campo">
                <span className="campo-etiqueta">Código</span>
                <input ref={refCodigo} className="input-codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={10}
                  value={codigo} onChange={e => setCodigo(e.target.value.replace(/\D/g, ''))} placeholder="000000" />
              </label>
              {error && <p className="error" role="alert">{error}</p>}
              <button className="btn btn-primario btn-ancho" disabled={enviando}>{enviando ? 'Verificando…' : 'Entrar'}</button>
              <div className="fila-botones centro">
                <button type="button" className="btn btn-silencioso" onClick={() => { setPaso('correo'); setCodigo(''); setError(null) }}>Cambiar correo</button>
                <button type="button" className="btn btn-silencioso" disabled={enviando} onClick={() => pedirCodigo()}>Mandar otro código</button>
              </div>
            </form>
          )}
        </div>
        <p className="ingreso-pie texto-3">Solo entran los correos que dio de alta tu jefe.</p>
      </div>
      <div className="ingreso-lado" aria-hidden="true">
        <div className="ingreso-lado-texto">
          <span className="sobretitulo">Tablero de tareas</span>
          <p>Orden, control y nada que se pierda.</p>
        </div>
      </div>
      {ENTORNO === 'prueba' && <span className="marca-entorno">Prueba</span>}
    </div>
  )
}
