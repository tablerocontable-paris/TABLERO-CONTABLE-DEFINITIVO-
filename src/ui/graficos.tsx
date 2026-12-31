import type { CSSProperties } from 'react'

/** Gráficos del reporte, hechos con HTML y CSS (sin librerías): se ven igual en pantalla, en modo oscuro y al imprimir
 *  o guardar como PDF. Reglas del sistema visual: blanco y negro, color solo para estados y empresas; barras finas con
 *  la punta redondeada; el número va en la punta de la barra; cada gráfico tiene su tabla con los mismos datos.
 *  Al pasar el mouse, cada marca muestra su valor (title). */

export interface Punto { etiqueta: string; valor: number | null; texto?: string }

/** Columnas de una sola serie (un valor por mes). Sin datos en un mes: queda el lugar vacío con "sin datos". */
export function Columnas({ puntos, max, titulo, alto = 140 }: { puntos: Punto[]; max?: number; titulo: string; alto?: number }) {
  const tope = max ?? Math.max(1, ...puntos.map(p => p.valor ?? 0))
  const conValor = puntos.filter(p => p.valor !== null)
  // Etiquetas selectivas: con pocas columnas van todas; con muchas, la última y la más alta.
  const mayor = conValor.reduce<Punto | null>((m, p) => !m || (p.valor ?? 0) > (m.valor ?? 0) ? p : m, null)
  const ultima = conValor[conValor.length - 1]
  const rotular = (p: Punto) => puntos.length <= 6 || p === mayor || p === ultima
  return (
    <figure className="grafico columnas" aria-label={titulo} style={{ '--alto': `${alto}px` } as CSSProperties}>
      <div className="columnas-area" role="img" aria-label={`${titulo}: ${puntos.map(p => `${p.etiqueta} ${p.texto ?? p.valor ?? 'sin datos'}`).join(', ')}`}>
        {puntos.map((p, i) => (
          <div key={i} className="columna" title={`${p.etiqueta}: ${p.valor === null ? 'sin datos' : p.texto ?? p.valor}`}>
            {p.valor === null
              ? <span className="columna-vacia">sin datos</span>
              : <>
                  {rotular(p) && <span className="columna-valor">{p.texto ?? p.valor}</span>}
                  <span className="columna-barra" style={{ height: `${Math.max(2, (p.valor / tope) * 100)}%`, '--i': i } as CSSProperties} />
                </>}
          </div>
        ))}
      </div>
      <div className="columnas-ejes" aria-hidden="true">{puntos.map((p, i) => <span key={i}>{p.etiqueta}</span>)}</div>
    </figure>
  )
}

export interface Fila { etiqueta: string; valor: number; texto?: string; color?: string; detalle?: string }

/** Una barra horizontal por fila (empresa, equipo, tipo). El color es el de la empresa o tinta. */
export function Barras({ filas, max, titulo }: { filas: Fila[]; max?: number; titulo: string }) {
  const tope = max ?? Math.max(1, ...filas.map(f => f.valor))
  return (
    <figure className="grafico barras" aria-label={titulo}>
      {filas.map((f, i) => (
        <div key={f.etiqueta + i} className="barra-fila" title={`${f.etiqueta}: ${f.texto ?? f.valor}${f.detalle ? ` · ${f.detalle}` : ''}`}>
          <span className="barra-etiqueta">{f.color && <span className="punto" style={{ background: f.color }} />}{f.etiqueta}</span>
          <span className="barra-pista">
            <span className="barra-relleno" style={{ width: `${Math.max(f.valor > 0 ? 1.5 : 0, (f.valor / tope) * 100)}%`, background: f.color ?? 'var(--tinta)', '--i': i } as CSSProperties} />
            <span className="barra-valor">{f.texto ?? f.valor}</span>
          </span>
        </div>
      ))}
    </figure>
  )
}

/** `claro`: tramo de color claro (gris), el número va en tinta en vez de sobre el color. */
export interface Serie { clave: string; texto: string; color: string; claro?: boolean }
export interface FilaApilada { etiqueta: string; color?: string; valores: Record<string, number> }

/** Barras apiladas por estado (en término, fuera, vencida...). Leyenda arriba; el número va dentro del tramo solo si entra. */
export function Apiladas({ filas, series, titulo }: { filas: FilaApilada[]; series: Serie[]; titulo: string }) {
  const tope = Math.max(1, ...filas.map(f => series.reduce((s, x) => s + (f.valores[x.clave] ?? 0), 0)))
  return (
    <figure className="grafico apiladas" aria-label={titulo}>
      <div className="leyenda">{series.map(s => <span key={s.clave}><span className="cuadro" style={{ background: s.color }} />{s.texto}</span>)}</div>
      {filas.map((f, i) => {
        const total = series.reduce((s, x) => s + (f.valores[x.clave] ?? 0), 0)
        return (
          <div key={f.etiqueta + i} className="barra-fila">
            <span className="barra-etiqueta">{f.color && <span className="punto" style={{ background: f.color }} />}{f.etiqueta}</span>
            <span className="barra-pista">
              <span className="apilada" style={{ width: `${(total / tope) * 100}%`, '--i': i } as CSSProperties}>
                {series.map(s => {
                  const v = f.valores[s.clave] ?? 0; if (!v) return null
                  const ancho = (v / total) * (total / tope) * 100
                  return <span key={s.clave} className="tramo" style={{ flexGrow: v, background: s.color }} title={`${f.etiqueta} · ${s.texto}: ${v}`}>
                    {ancho >= 7 && <span className="tramo-valor" style={s.claro ? { color: 'var(--tinta)' } : undefined}>{v}</span>}
                  </span>
                })}
              </span>
              <span className="barra-valor">{total}</span>
            </span>
          </div>
        )
      })}
    </figure>
  )
}

/** Días antes (izquierda, verde) o después (derecha, rojo) de una fecha objetivo, con la línea del cero al medio. */
export function Divergente({ filas, titulo, unidades = ['día', 'días'] }: { filas: { etiqueta: string; valor: number; color?: string }[]; titulo: string; unidades?: [string, string] }) {
  const tope = Math.max(1, ...filas.map(f => Math.abs(f.valor)))
  const u = (n: number) => `${n} ${n === 1 ? unidades[0] : unidades[1]}`
  const txt = (v: number) => v === 0 ? 'en fecha' : v < 0 ? `${u(-v)} antes` : `${u(v)} después`
  return (
    <figure className="grafico divergente" aria-label={titulo}>
      <div className="leyenda"><span><span className="cuadro" style={{ background: 'var(--estado-terminada)' }} />Antes de la fecha</span><span><span className="cuadro" style={{ background: 'var(--estado-vencida)' }} />Después</span></div>
      {filas.map((f, i) => (
        <div key={f.etiqueta + i} className="barra-fila" title={`${f.etiqueta}: ${txt(f.valor)}`}>
          <span className="barra-etiqueta">{f.color && <span className="punto" style={{ background: f.color }} />}{f.etiqueta}</span>
          <span className="divergente-pista">
            <span className="mitad izquierda">{f.valor < 0 && <span className="relleno" style={{ width: `${(-f.valor / tope) * 100}%` }} />}</span>
            <span className="cero" />
            <span className="mitad derecha">{f.valor > 0 && <span className="relleno" style={{ width: `${(f.valor / tope) * 100}%` }} />}</span>
          </span>
          <span className="divergente-valor">{txt(f.valor)}</span>
        </div>
      ))}
    </figure>
  )
}
