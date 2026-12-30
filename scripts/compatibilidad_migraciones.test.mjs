// Pruebas del control de compatibilidad de migraciones. Corren con: node --test scripts/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { revisar } from './compatibilidad_migraciones.mjs'

const rompe = (sql, cuantos = 1) => assert.equal(revisar(sql).length, cuantos, `${sql}\n→ ${revisar(sql).join(' | ')}`)
const pasa = sql => assert.deepEqual(revisar(sql), [], sql)

test('frena lo que rompe a la página publicada', () => {
  rompe('drop table public.mejoras;')
  rompe('drop view public.tareas_con_mes;')
  rompe('drop function public.terminar_tarea(uuid);')
  rompe('alter table public.tareas drop column urgente;')
  rompe('alter table public.tareas drop urgente;')
  rompe('alter table public.tareas rename column urgente to apurada;')
  rompe('alter table public.tareas rename to trabajos;')
  rompe('alter table public.tareas alter column peso type numeric;')
  rompe('alter table public.tareas alter column peso set data type numeric;')
  rompe('alter table public.tareas add column origen text not null;')
  rompe('alter table public.tareas add column a text, add column b int not null;')
  rompe('do $$ begin execute $q$x$q$; end $$; drop table x;')
  rompe('do $$ begin drop table public.vieja; end $$;')
})

test('deja pasar lo que solo agrega', () => {
  pasa('alter table public.tareas add column origen text;')
  pasa('alter table public.tareas add column origen text not null default \'manual\';')
  pasa("alter table public.avisos add column pide_correo boolean not null default false, add column baja_id uuid references public.bajas(id);")
  pasa('alter table public.tareas add column total int generated always as (a + b) stored not null;')
  pasa('alter table public.tareas drop constraint tareas_peso_check;')
  pasa('alter table public.tareas alter column peso drop default;')
  pasa('alter table public.tareas alter column peso drop not null;')
  pasa('alter table public.tareas add constraint x check (peso > 0) not valid;')
  pasa('alter table public.tareas rename constraint a to b;')
  pasa('drop function public.dar_de_baja(uuid, uuid);\ncreate function public.dar_de_baja(p_persona uuid, p_area uuid) returns uuid language sql as $$ select 1 $$;')
  pasa('drop view if exists public.v; create or replace view public.v as select 1;')
  pasa('drop policy ver on public.tareas; create policy ver on public.tareas for select using (true);')
  pasa('drop trigger historial on public.tareas;')
  pasa('drop index public.tareas_peso;')
})

test('no mira el cuerpo de las funciones ni los comentarios', () => {
  pasa('-- drop table public.tareas;\ncreate function f() returns void language plpgsql as $$ begin drop table public.temporal; end $$;')
  pasa("comment on table public.tareas is 'drop table'; /* alter table x drop column y; */")
})

test('las migraciones ya unidas pasan (calibración)', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url)
  for (const f of readdirSync(dir).filter(n => n.endsWith('.sql'))) {
    assert.deepEqual(revisar(readFileSync(new URL(f, dir), 'utf8')), [], f)
  }
})
