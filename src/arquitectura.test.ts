// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Capas del código (ver ARQUITECTURA.md): lib/ (datos y reglas, sin pantallas) ← ui/ (piezas reutilizables) ← pantallas/.
// Una capa de abajo nunca importa a una de arriba: así una pieza se puede cambiar o probar sin arrastrar pantallas.
const SRC = join(process.cwd(), 'src')

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? archivos(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : []
  })
}

/** Imports que llegan al armado (los `import type` desaparecen al compilar y no cuentan). */
function importsReales(archivo: string): string[] {
  const texto = readFileSync(archivo, 'utf8')
  return [...texto.matchAll(/^\s*(?:import|export)\s+(?!type\b)[^'"]*?from\s+['"]([^'"]+)['"]/gm)].map(m => m[1]!)
}

function violaciones(capa: string, prohibidas: string[]): string[] {
  const salida: string[] = []
  for (const f of archivos(join(SRC, capa))) {
    for (const i of importsReales(f)) {
      if (prohibidas.some(p => i.includes(`../${p}/`) || i.includes(`/${p}/`))) salida.push(`${relative(SRC, f)} → ${i}`)
    }
  }
  return salida
}

describe('arquitectura: dependencias entre capas', () => {
  it('lib/ no importa pantallas ni piezas de interfaz', () => {
    expect(violaciones('lib', ['pantallas', 'ui'])).toEqual([])
  })
  it('ui/ no importa pantallas', () => {
    expect(violaciones('ui', ['pantallas'])).toEqual([])
  })
  it('los nombres de los meses viven solo en lib/fechas.ts', () => {
    const otros = archivos(SRC).filter(f => !f.endsWith(join('lib', 'fechas.ts')) && /['"](enero|Enero)['"]\s*,\s*['"](febrero|Febrero)['"]/.test(readFileSync(f, 'utf8')))
    expect(otros.map(f => relative(SRC, f))).toEqual([])
  })
})
