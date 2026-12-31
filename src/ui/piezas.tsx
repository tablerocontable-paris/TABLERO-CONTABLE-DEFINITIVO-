import { useEffect, useState } from 'react'
import { fechaParaGuardar } from '../lib/texto'
import { Icono } from './Icono'
import { ambiente } from '../lib/ambientes'
import { ESTADOS, mesAnterior, type EstadoVisible } from '../lib/estados'
import { useSesion } from '../lib/sesion'
import type { Empresa, Tarea } from '../lib/tipos'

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
      <span className="punto" style={{ background: a.color }} aria-hidden="true" /><span className="nombre-empresa" title={empresa.nombre}>{empresa.nombre}</span>
    </span>
  )
}

/** "De noviembre 2026": la tarea es de un mes anterior al que está en curso. Si es del mes en curso, no muestra nada. */
export function InsigniaMesAnterior({ t }: { t: Pick<Tarea, 'mes_trabajo_id' | 'mes_trabajo_nombre'> }) {
  const { periodos } = useSesion()
  const mes = mesAnterior(t, periodos)
  if (!mes) return null
  return <span className="insignia insignia-otro-mes" title="Es de un mes anterior: cuando la termines, cuenta para ese mes">De {mes}</span>
}

/** Botones para filtrar por empresa (Hoy y Tablero): "Todas" y una por empresa, con su color al elegirla.
 *  Con `conteo`, cada botón muestra cuántas tiene y solo aparecen las empresas que tienen alguna. */
export function FiltroEmpresas({ empresas, activa, elegir, conteo, total }: {
  empresas: Empresa[]; activa: string | null; elegir: (id: string | null) => void; conteo?: Map<string, number>; total?: number
}) {
  return (
    <div className="filtros" role="toolbar" aria-label="Filtrar por empresa">
      <button className={`filtro ${!activa ? 'activo' : ''}`} onClick={() => elegir(null)}>Todas{total !== undefined && <span className="n">{total}</span>}</button>
      {(conteo ? empresas.filter(e => conteo.has(e.id)) : empresas).map(e => {
        const a = ambiente(e.color); const elegida = activa === e.id
        return (
          <button key={e.id} className={`filtro ${elegida ? 'activo' : ''}`} onClick={() => elegir(elegida ? null : e.id)}
            style={elegida ? { background: a.color, borderColor: a.color, color: a.sobre } : undefined}>
            <span className="punto" style={{ background: elegida ? a.sobre : a.color }} />{e.nombre}{conteo && <span className="n">{conteo.get(e.id)}</span>}
          </button>
        )
      })}
    </div>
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

/** Fecha que se guarda sola, pero solo cuando está entera: al tipear el año, el campo pasa por 0002, 0020…
 *  y antes se guardaba cada una (con su aviso). Si queda a medio escribir, al salir vuelve a la guardada. */
export function CampoFecha({ etiqueta, valor, deshabilitado, guardar }: { etiqueta: string; valor: string; deshabilitado: boolean; guardar: (v: string | null) => void }) {
  const [local, setLocal] = useState(valor)
  useEffect(() => setLocal(valor), [valor])
  return (
    <label className="campo campo-linea"><span className="campo-etiqueta">{etiqueta}</span>
      <input type="date" value={local} disabled={deshabilitado} min="2000-01-01" max="2100-12-31"
        onChange={ev => { const v = ev.target.value; setLocal(v); const g = fechaParaGuardar(v); if (g !== undefined && (g ?? '') !== valor) guardar(g) }}
        onBlur={() => { if (fechaParaGuardar(local) === undefined) setLocal(valor) }} /></label>
  )
}

/** Pantalla o lista vacía que dice qué hacer (como Atlassian y GitHub): qué pasa, por qué y, si se puede, el botón para empezar. */
export function Vacio({ titulo, texto, accion, rol }: { titulo: string; texto?: string; accion?: { texto: string; hacer: () => void }; rol?: 'alert' }) {
  return (
    <div className="vacio" role={rol}>
      <strong>{titulo}</strong>
      {texto && <span>{texto}</span>}
      {accion && <button className="btn btn-secundario btn-chico vacio-accion" onClick={accion.hacer}>{accion.texto}</button>}
    </div>
  )
}
/** Abre "Nueva tarea" desde cualquier pantalla (lo escucha el marco). */
export const abrirNuevaTarea = () => dispatchEvent(new Event('tablero:nueva'))
