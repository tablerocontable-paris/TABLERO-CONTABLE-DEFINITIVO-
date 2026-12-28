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
  const ini = nombre.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]?.toUpperCase()).join('')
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
