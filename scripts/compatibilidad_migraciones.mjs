#!/usr/bin/env node
// Revisa que una migración nueva no rompa la página que ya está publicada.
//
// Por qué: en prueba la migración se aplica ANTES de unir el cambio, y en producción se aplica antes de publicar
// la página nueva (PUBLICAR.md). Durante ese rato la página vieja sigue andando contra la base nueva. Y si hay que
// volver la página a una versión anterior, la base no vuelve atrás sola. Por eso una migración solo puede
// "agregar": tablas, columnas con valor por defecto, funciones nuevas o corregidas con los mismos parámetros.
//
// Lo que rompe a la página vieja (y frena el cambio):
//   - borrar una tabla, una vista o una columna;
//   - renombrar una tabla o una columna;
//   - cambiar el tipo de una columna;
//   - agregar una columna obligatoria (not null) sin valor por defecto;
//   - borrar una función sin volver a crearla en el mismo archivo.
//
// Si de verdad hace falta (por ejemplo, una columna que ya nadie usa en ninguna versión publicada), la migración
// lleva una línea "-- rompe-compatibilidad: <motivo>" y el control pasa con un aviso. Ver VERSIONES.md.
//
// Uso: node scripts/compatibilidad_migraciones.mjs archivo.sql [...]   (sale con 1 si encuentra algo sin permiso)
import { readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Quita comentarios y el cuerpo de las funciones (corre después, no al aplicar). Los bloques `do` se dejan. */
export function sentenciasQueCorren(sql) {
  let salida = ''
  let i = 0
  while (i < sql.length) {
    if (sql.startsWith('--', i)) {
      const fin = sql.indexOf('\n', i)
      i = fin === -1 ? sql.length : fin
      continue
    }
    if (sql.startsWith('/*', i)) {
      const fin = sql.indexOf('*/', i + 2)
      i = fin === -1 ? sql.length : fin + 2
      continue
    }
    if (sql[i] === "'") {
      const fin = buscarFinTexto(sql, i)
      salida += "''"
      i = fin
      continue
    }
    const etiqueta = sql.slice(i).match(/^\$[A-Za-z_]*\$/)
    if (etiqueta) {
      const cierre = sql.indexOf(etiqueta[0], i + etiqueta[0].length)
      const fin = cierre === -1 ? sql.length : cierre + etiqueta[0].length
      const cuerpo = sql.slice(i + etiqueta[0].length, cierre === -1 ? sql.length : cierre)
      // Un bloque `do $$ ... $$` corre al aplicar: se revisa. El cuerpo de una función, no.
      salida += /\bdo\s*$/i.test(salida) ? ` ${sentenciasQueCorren(cuerpo)} ` : ' $cuerpo$ '
      i = fin
      continue
    }
    salida += sql[i]
    i++
  }
  return salida
}

function buscarFinTexto(sql, inicio) {
  let i = inicio + 1
  while (i < sql.length) {
    if (sql[i] === "'") {
      if (sql[i + 1] === "'") { i += 2; continue }
      return i + 1
    }
    i++
  }
  return sql.length
}

const nombreSimple = n => n.replace(/"/g, '').toLowerCase().replace(/^public\./, '')

/** Devuelve la lista de problemas de compatibilidad de un archivo de migración. */
export function revisar(sql) {
  const codigo = sentenciasQueCorren(sql)
  const sentencias = codigo.split(';')
    .map(s => s.replace(/\s+/g, ' ').trim().replace(/^(?:do )?(?:begin )?/i, ''))
    .filter(Boolean)
  const creadas = new Set()
  for (const s of sentencias) {
    const m = s.match(/^create (?:or replace )?(function|view) ([\w."]+)/i)
    if (m) creadas.add(`${m[1].toLowerCase()} ${nombreSimple(m[2])}`)
  }
  const problemas = []
  for (const s of sentencias) {
    const corta = s.length > 140 ? `${s.slice(0, 137)}...` : s
    let m
    if (/^drop table\b/i.test(s)) problemas.push(`borra una tabla: ${corta}`)
    if ((m = s.match(/^drop (?:materialized )?view (?:if exists )?([\w."]+)/i)) && !creadas.has(`view ${nombreSimple(m[1])}`)) {
      problemas.push(`borra una vista sin volver a crearla: ${corta}`)
    }
    if ((m = s.match(/^drop function (?:if exists )?([\w."]+)/i)) && !creadas.has(`function ${nombreSimple(m[1])}`)) {
      problemas.push(`borra una función sin volver a crearla: ${corta}`)
    }
    if (/^alter table\b/i.test(s)) {
      if (/\bdrop (?:column\b|(?!constraint\b|default\b|not\b|identity\b|expression\b|policy\b|trigger\b)[\w"]+ *(?:,|cascade\b|restrict\b|$))/i.test(s)) {
        problemas.push(`borra una columna: ${corta}`)
      }
      if (/\brename\b/i.test(s) && !/\brename constraint\b/i.test(s)) problemas.push(`renombra: ${corta}`)
      if (/\balter (?:column )?[\w"]+ (?:set data )?type\b/i.test(s)) problemas.push(`cambia el tipo de una columna: ${corta}`)
      for (const parte of s.split(/,(?![^(]*\))/)) {
        if (/\badd (?:column )?(?!constraint\b)[\w"]+ /i.test(parte) && /\bnot null\b/i.test(parte)
            && !/\b(default|generated)\b/i.test(parte)) {
          problemas.push(`agrega una columna obligatoria sin valor por defecto: ${corta}`)
        }
      }
    }
  }
  return problemas
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let errores = 0
  for (const archivo of process.argv.slice(2)) {
    const sql = readFileSync(archivo, 'utf8')
    const problemas = revisar(sql)
    if (!problemas.length) continue
    const permiso = sql.match(/^--\s*rompe-compatibilidad:\s*(\S.*)$/im)
    for (const p of problemas) {
      if (permiso) {
        console.log(`::warning file=${archivo}::${basename(archivo)} ${p} (aceptado: ${permiso[1].trim()})`)
      } else {
        console.log(`::error file=${archivo}::${basename(archivo)} ${p}. La página publicada todavía puede usarlo: hacelo en dos pasos (ver VERSIONES.md) o, si es seguro, agregá "-- rompe-compatibilidad: <motivo>".`)
        errores++
      }
    }
  }
  if (errores) process.exit(1)
  console.log('Migraciones compatibles con la página publicada.')
}
