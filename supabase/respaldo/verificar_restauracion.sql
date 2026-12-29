-- Después de restaurar con restaurar_copia.py: compara cada tabla con la copia y busca referencias rotas.
-- Al terminar, borrar public._copia_original (no tiene seguridad por fila).
-- 1. Cada tabla restaurada es igual a la copia, fila por fila.
select tabla, jsonb_array_length(datos) as filas_copia,
  case when tabla = 'auth.users' then (select count(*) from auth.users)::int
       else (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', tabla), false, true, '')))[1]::text::int end as filas_restauradas,
  case when tabla = 'auth.users' then datos = (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email) order by id), '[]') from auth.users)
       else datos = (xpath('/row/d/text()', query_to_xml(format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), ''[]'')::text as d from public.%I x', tabla), false, true, '')))[1]::text::jsonb end as identica
from public._copia_original order by identica, tabla;
-- 2. Ninguna referencia rota (la carga corre sin disparadores, así que se revisa cada FK).
do $$
declare r record; n bigint; rotas int := 0;
begin
  for r in select c.conrelid::regclass as tabla, c.conname,
                  (select string_agg(format('h.%I', a.attname), ', ' order by k.ord) from unnest(c.conkey) with ordinality k(att, ord) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.att) as hijos,
                  (select string_agg(format('p.%I', a.attname), ', ' order by k.ord) from unnest(c.confkey) with ordinality k(att, ord) join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.att) as padres,
                  c.confrelid::regclass as ref
           from pg_constraint c join pg_namespace s on s.oid = c.connamespace where c.contype = 'f' and s.nspname = 'public' loop
    execute format('select count(*) from %s h where (%s) is not null and not exists (select 1 from %s p where (%s) = (%s))',
                   r.tabla, r.hijos, r.ref, r.padres, r.hijos) into n;
    if n > 0 then rotas := rotas + 1; raise notice 'REFERENCIA ROTA: % (%) %', r.tabla, r.conname, n; end if;
  end loop;
  raise notice 'Claves foráneas revisadas: % rotas', rotas;
end $$;
