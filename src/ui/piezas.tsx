import { useState } from 'react'
import { Icono } from './Icono'
import { ESTADOS, ambiente, type EstadoVisible } from '../lib/ambientes'
import type { Empresa } from '../lib/tipos'

export function ChipEstado({ estado, chico = false }: { estado: EstadoVisible; chico?: boolean }) {
  const e = ESTADOS[estado]
  return (
    <span className={`chip chip-${e.clase} ${chico ? 'chip-chico' : ''}`}>
      <span className="chip-icono" aria-hidden="true">{e.icono}</span>{e.texto}
    </span>
  )
}

export function EtiquetaEmpresa({ empresa }: { empresa: Empresa | undefined }) {
  if (!empresa) return <span className="etiqueta-empresa sin-empresa">Sin empresa</span>
  const a = ambiente(empresa.color)
  return (
    <span className="etiqueta-empresa" style={{ color: a.oscuro }}>
      <span className="punto" style={{ background: a.color }} aria-hidden="true" />{empresa.nombre}
    </span>
  )
}

export function Avatar({ nombre, t = 32 }: { nombre: string; t?: number }) {
  const ini = nombre.split(/\s+/).filter(x => /^\p{L}/u.test(x)).slice(0, 2).map(x => x[0]?.toUpperCase()).join('')
  return <span className="avatar" style={{ width: t, height: t, fontSize: t * 0.38 }} aria-hidden="true">{ini}</span>
}

export function Progreso({ hechos, total }: { hechos: number; total: number }) {
  if (total === 0) return null
  return (
    <span className="progreso" title={`${hechos} de ${total} pasos`}>
      <span className="progreso-barra"><span style={{ width: `${(hechos / total) * 100}%` }} /></span>
      <span className="progreso-texto">{hechos}/{total}</span>
    </span>
  )
}

/** Campo de contraseña con el ojito para ver lo que se escribe. */
export function CampoClave({ etiqueta, valor, alCambiar, autoComplete, autoFocus }: {
  etiqueta: string; valor: string; alCambiar: (v: string) => void; autoComplete: string; autoFocus?: boolean
}) {
  const [ver, setVer] = useState(false)
  return (
    <label className="campo"><span className="campo-etiqueta">{etiqueta}</span>
      <span className="campo-clave">
        <input type={ver ? 'text' : 'password'} autoComplete={autoComplete} autoFocus={autoFocus} value={valor}
          onChange={e => alCambiar(e.target.value)} spellCheck={false} autoCapitalize="off" />
        <button type="button" className="ojito" onClick={() => setVer(v => !v)} aria-label={ver ? 'Ocultar la contraseña' : 'Ver la contraseña'}
          aria-pressed={ver} title={ver ? 'Ocultar' : 'Ver lo que escribí'}>
          <Icono n={ver ? 'ojoNo' : 'ojo'} t={18} />
        </button>
      </span>
    </label>
  )
}

/** Selector de peso: 1, 2, 3 o 5 puntos. Sin valor de fábrica: hay que elegirlo. */
export const PESOS = [
  { n: 1, texto: 'Liviana' }, { n: 2, texto: 'Media' }, { n: 3, texto: 'Pesada' }, { n: 5, texto: 'Muy pesada' },
] as const
export function SelectorPeso({ valor, alCambiar, chico = false, deshabilitado = false }: { valor: number | null; alCambiar: (n: number) => void; chico?: boolean; deshabilitado?: boolean }) {
  return (
    <span className={`selector-peso ${chico ? 'chico' : ''}`} role="radiogroup" aria-label="Peso">
      {PESOS.map(p => (
        <button key={p.n} type="button" role="radio" aria-checked={valor === p.n} disabled={deshabilitado}
          className={valor === p.n ? 'activo' : ''} onClick={() => alCambiar(p.n)} title={`${p.n} ${p.n === 1 ? 'punto' : 'puntos'} · ${p.texto}`}>
          <b>{p.n}</b>{!chico && <span>{p.texto}</span>}
        </button>
      ))}
    </span>
  )
}
