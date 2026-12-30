#!/usr/bin/env node
// Índice de la base: para cada función y vista, en qué migración está su versión vigente.
// Las migraciones son solo hacia adelante, así que una función corregida se vuelve a definir en una migración
// nueva y la versión que vale es la última. Este índice evita buscarla a mano.
//
//   node scripts/indice_funciones.mjs              → reescribe supabase/FUNCIONES.md
//   node scripts/indice_funciones.mjs --verificar  → falla si FUNCIONES.md no está al día (lo corre GitHub)
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const raiz = new URL('..', import.meta.url).pathname
const dir = join(raiz, 'supabase', 'migrations')
const salida = join(raiz, 'supabase', 'FUNCIONES.md')

// Las definiciones empiezan al principio de una línea; las líneas comentadas (--) no cuentan.
const DEF = /^\s*create\s+(?:or\s+replace\s+)?(function|view)\s+("?[\w]+"?(?:\."?[\w]+"?)?)/gim
const BAJA = /^\s*drop\s+(function|view)\s+(?:if\s+exists\s+)?("?[\w]+"?(?:\."?[\w]+"?)?)/gim

const nombre = (crudo) => {
  const n = crudo.replaceAll('"', '').toLowerCase()
  return n.includes('.') ? n : `public.${n}`
}

const objetos = new Map() // clave "function public.x" → { tipo, nombre, migraciones: [], borrada: bool }
const migraciones = readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
for (const archivo of migraciones) {
  const texto = readFileSync(join(dir, archivo), 'utf8').split('\n').filter(l => !l.trimStart().startsWith('--')).join('\n')
  const eventos = []
  for (const m of texto.matchAll(DEF)) eventos.push({ pos: m.index, tipo: m[1].toLowerCase(), nombre: nombre(m[2]), baja: false })
  for (const m of texto.matchAll(BAJA)) eventos.push({ pos: m.index, tipo: m[1].toLowerCase(), nombre: nombre(m[2]), baja: true })
  eventos.sort((a, b) => a.pos - b.pos)
  for (const e of eventos) {
    const clave = `${e.tipo} ${e.nombre}`
    const o = objetos.get(clave) ?? { tipo: e.tipo, nombre: e.nombre, migraciones: [], borrada: false }
    if (e.baja) o.borrada = true
    else { o.borrada = false; if (o.migraciones.at(-1) !== archivo) o.migraciones.push(archivo) }
    objetos.set(clave, o)
  }
}

const vigentes = [...objetos.values()].filter(o => !o.borrada && o.migraciones.length)
  .sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nombre.localeCompare(b.nombre))
const corta = (f) => f.replace(/\.sql$/, '')
const fila = (o) => `| \`${o.nombre}\` | \`${corta(o.migraciones.at(-1))}\` | ${o.migraciones.length === 1 ? '1' : `${o.migraciones.length} (antes: ${o.migraciones.slice(0, -1).map(corta).map(x => x.split('_').slice(1).join('_')).join(', ')})`} |`
const tabla = (tipo) => vigentes.filter(o => o.tipo === tipo).map(fila).join('\n')
const redefinidas = vigentes.filter(o => o.migraciones.length > 1).length

const md = `# Índice de la base

Generado por \`node scripts/indice_funciones.mjs\` a partir de \`supabase/migrations\`. No se edita a mano: GitHub verifica que esté al día.

Las migraciones solo van hacia adelante: cuando una función se corrige, se vuelve a definir en una migración nueva y **vale la última**. Esta tabla dice en qué archivo está la versión vigente de cada una (${vigentes.length} objetos; ${redefinidas} se definieron más de una vez).

## Funciones

| Función | Versión vigente en | Veces definida |
|---|---|---|
${tabla('function')}

## Vistas

| Vista | Versión vigente en | Veces definida |
|---|---|---|
${tabla('view')}
`

if (process.argv.includes('--verificar')) {
  const actual = existsSync(salida) ? readFileSync(salida, 'utf8') : ''
  if (actual !== md) {
    console.error('supabase/FUNCIONES.md no está al día con las migraciones. Corré: node scripts/indice_funciones.mjs')
    process.exit(1)
  }
  console.log(`FUNCIONES.md al día (${vigentes.length} objetos).`)
} else {
  writeFileSync(salida, md)
  console.log(`supabase/FUNCIONES.md: ${vigentes.length} objetos, ${redefinidas} redefinidos.`)
}
