#!/usr/bin/env node
// Arma docs/API.md: cada función y tabla que la base ofrece a la página, con qué recibe, qué devuelve,
// quién la puede usar, qué hace y dónde la usa la página. Sale de una base armada con TODAS las migraciones
// (las descripciones son los `comment on` de las migraciones), así nunca queda desactualizada.
//
// Uso:  DATABASE_URL=postgres://... node scripts/documentar_api.mjs              (escribe docs/API.md)
//       DATABASE_URL=postgres://... node scripts/documentar_api.mjs --verificar  (falla si no está al día
//                                                                                 o si algo no tiene descripción)
// GitHub lo verifica en cada cambio (trabajo base-de-datos), después de correr las migraciones.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const raiz = new URL('..', import.meta.url).pathname
const destino = join(raiz, 'docs/API.md')
const verificar = process.argv.includes('--verificar')
const url = process.env.DATABASE_URL
if (!url) { console.error('Falta DATABASE_URL (una base armada con todas las migraciones).'); process.exit(2) }

const consulta = `
select json_build_object(
  'funciones', (select coalesce(json_agg(f order by f.nombre, f.args), '[]') from (
    select p.proname as nombre, pg_get_function_identity_arguments(p.oid) as args, pg_get_function_result(p.oid) as devuelve,
           obj_description(p.oid, 'pg_proc') as descripcion, p.prosecdef as definer,
           has_function_privilege('authenticated', p.oid, 'execute') as con_sesion,
           has_function_privilege('anon', p.oid, 'execute') as sin_sesion,
           has_function_privilege('service_role', p.oid, 'execute') as servidor
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f') f),
  'tablas', (select coalesce(json_agg(t order by t.nombre), '[]') from (
    select c.relname as nombre, c.relkind = 'v' as vista, obj_description(c.oid, 'pg_class') as descripcion,
           c.relrowsecurity as rls,
           has_table_privilege('authenticated', c.oid, 'select') as lee,
           has_table_privilege('authenticated', c.oid, 'insert') as agrega,
           has_table_privilege('authenticated', c.oid, 'update') as cambia,
           has_table_privilege('authenticated', c.oid, 'delete') as borra,
           (select count(*) from pg_policy po where po.polrelid = c.oid) as reglas,
           (select json_agg(json_build_object('n', a.attname, 't', format_type(a.atttypid, a.atttypmod), 'obligatoria', a.attnotnull) order by a.attnum)
            from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as columnas
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v')) t)
)`
const datos = JSON.parse(execFileSync('psql', [url, '-At', '-v', 'ON_ERROR_STOP=1', '-c', consulta], { encoding: 'utf8' }))

// Dónde usa la página cada función y tabla (código de src/, sin las pruebas).
function archivos(dir) {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? archivos(p) : /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : []
  })
}
const fuentes = archivos(join(raiz, 'src')).map(p => ({ p: relative(raiz, p), texto: readFileSync(p, 'utf8') }))
const usos = nombre => fuentes.filter(f => new RegExp(`['"\`]${nombre}['"\`]`).test(f.texto)).map(f => `\`${f.p.replace(/^src\//, '')}\``)

// En qué migración está la versión vigente (supabase/FUNCIONES.md, que arma scripts/indice_funciones.mjs).
const indice = existsSync(join(raiz, 'supabase/FUNCIONES.md')) ? readFileSync(join(raiz, 'supabase/FUNCIONES.md'), 'utf8') : ''
const vigente = nombre => indice.match(new RegExp(`\\| \`public\\.${nombre}\` \\| \`([^\`]+)\``))?.[1]

const faltan = []
const quien = f => f.sin_sesion ? 'cualquiera, sin ingresar (¡revisar!)'
  : f.con_sesion ? 'con sesión; la función controla el rol'
  : f.servidor ? 'solo el servidor (clave secreta)' : 'solo la base (tareas automáticas)'
const celda = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')

const deLaPagina = datos.funciones.filter(f => f.con_sesion)
const internas = datos.funciones.filter(f => !f.con_sesion)
const lineas = []
lineas.push('# API de la base: funciones y tablas que usa la página', '')
lineas.push('Generado por `node scripts/documentar_api.mjs` desde una base armada con todas las migraciones. No se edita a mano:')
lineas.push('las descripciones son los `comment on` de las migraciones y GitHub verifica en cada cambio que este archivo esté al día')
lineas.push('y que nada quede sin descripción. Índice de dónde está definida cada función: [supabase/FUNCIONES.md](../supabase/FUNCIONES.md).', '')
lineas.push('## Cómo se usa', '')
lineas.push('- La página habla con la base por la API de Supabase (PostgREST) con la **clave publicable** y la sesión de la persona.')
lineas.push('- **Funciones:** `supabase.rpc(\'nombre\', { p_parametro: valor })`. Los cambios sobre una tarea van siempre por una función: la página no escribe directo en `tareas`.')
lineas.push('- **Tablas:** `supabase.from(\'tabla\').select(...)`. La seguridad por fila decide qué filas ve cada uno; la columna "Desde la página" dice qué operaciones tiene permitidas el rol con sesión.')
lineas.push('- **Errores:** las funciones responden con un mensaje en castellano para mostrar tal cual (`textoError` en `src/lib/supabase.ts`). Código `42501` = no tiene permiso; `23505`/`23P01` = repetido o superpuesto; `hint = conflicto` = otra persona guardó mientras tanto.')
lineas.push('- Sin sesión no se puede usar nada (ninguna función ni tabla está abierta al rol anónimo).', '')

lineas.push(`## Funciones que usa la página (${deLaPagina.length})`, '')
for (const f of deLaPagina) {
  if (!f.descripcion) faltan.push(`función public.${f.nombre}`)
  lineas.push(`### \`${f.nombre}\``, '')
  lineas.push(celda(f.descripcion ?? '**Sin descripción.**'), '')
  lineas.push(`- **Recibe:** ${f.args ? '`' + f.args + '`' : 'nada'}`)
  lineas.push(`- **Devuelve:** \`${f.devuelve}\``)
  lineas.push(`- **Quién:** ${quien(f)}${f.definer ? '' : ' (corre con los permisos de quien la usa)'}`)
  const u = usos(f.nombre)
  lineas.push(`- **La usa:** ${u.length ? u.join(', ') : 'ninguna pantalla todavía'}`)
  const v = vigente(f.nombre); if (v) lineas.push(`- **Definida en:** \`${v}\``)
  lineas.push('')
}

lineas.push(`## Funciones automáticas y del servidor (${internas.length})`, '')
lineas.push('No las puede llamar la página. Las corren las tareas automáticas de la base (pg_cron) o el respaldo nocturno con la clave secreta.', '')
lineas.push('| Función | Qué hace | Quién | Definida en |', '|---|---|---|---|')
for (const f of internas) {
  if (!f.descripcion) faltan.push(`función public.${f.nombre}`)
  lineas.push(`| \`${f.nombre}(${f.args})\` | ${celda(f.descripcion ?? '**Sin descripción.**')} | ${quien(f)} | \`${vigente(f.nombre) ?? '—'}\` |`)
}
lineas.push('')

const permisos = t => [t.lee && 'lee', t.agrega && 'agrega', t.cambia && 'cambia', t.borra && 'borra'].filter(Boolean).join(', ') || 'nada'
lineas.push(`## Tablas y vistas (${datos.tablas.length})`, '')
lineas.push('Todas con seguridad por fila. "Desde la página" es lo que permite el rol con sesión; además, cada regla por fila limita qué filas.', '')
lineas.push('| Tabla | Qué guarda | Desde la página | La usa |', '|---|---|---|---|')
for (const t of datos.tablas) {
  if (!t.descripcion) faltan.push(`${t.vista ? 'vista' : 'tabla'} public.${t.nombre}`)
  const u = usos(t.nombre)
  lineas.push(`| \`${t.nombre}\`${t.vista ? ' (vista)' : ''} | ${celda(t.descripcion ?? '**Sin descripción.**')} | ${permisos(t)} | ${u.length ? u.join(', ') : '—'} |`)
}
lineas.push('')
lineas.push('### Columnas', '')
for (const t of datos.tablas) {
  lineas.push(`- **\`${t.nombre}\`:** ${(t.columnas ?? []).map(c => `\`${c.n}\` ${c.t}${c.obligatoria ? '' : '?'}`).join(', ')}`)
}
lineas.push('', '`?` = puede quedar vacía.', '')

const texto = lineas.join('\n')
if (faltan.length) {
  console.error(`Sin descripción (agregá un "comment on" en una migración nueva):\n- ${faltan.join('\n- ')}`)
  process.exit(1)
}
if (verificar) {
  const actual = existsSync(destino) ? readFileSync(destino, 'utf8') : ''
  if (actual !== texto) {
    console.error('docs/API.md no está al día con las migraciones o con el uso en la página. Corré: DATABASE_URL=... node scripts/documentar_api.mjs')
    process.exit(1)
  }
  console.log(`docs/API.md al día (${datos.funciones.length} funciones, ${datos.tablas.length} tablas y vistas).`)
} else {
  writeFileSync(destino, texto)
  console.log(`Escrito docs/API.md (${datos.funciones.length} funciones, ${datos.tablas.length} tablas y vistas).`)
}
