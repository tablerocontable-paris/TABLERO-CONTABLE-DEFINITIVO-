-- Pruebas de la clave única por acción (31/12/2026), migración "clave_por_accion".
--   1. Un pedido que escribe con clave nueva pasa y la clave queda anotada con su persona y ruta.
--   2. El mismo pedido repetido con la misma clave se corta con 409 "ya_aplicada".
--   3. Si el pedido falla después, la clave se deshace con él y el reintento pasa.
--   4. Sin clave, o en una lectura (GET), no hace nada (otras herramientas siguen como siempre).
--   5. Una clave mal escrita se ignora (no rompe el pedido).
--   6. Nadie de la página lee la tabla de claves; la limpieza borra las de más de 48 horas.
-- Corre dentro de una transacción que se deshace al final.
begin;

create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'PRUEBA FALLIDA: %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;
create function pg_temp.pedido(p_metodo text, p_info text, p_ruta text default '/rpc/terminar_tarea') returns text language plpgsql as $$
begin
  perform set_config('request.method', p_metodo, true);
  perform set_config('request.path', p_ruta, true);
  perform set_config('request.headers', case when p_info is null then '{}' else json_build_object('x-client-info', p_info)::text end, true);
  perform privado.antes_de_cada_pedido();
  return 'paso';
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;

do $$
declare
  u uuid := gen_random_uuid(); k uuid := gen_random_uuid(); k2 uuid := gen_random_uuid(); r text; n int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  -- 1
  r := pg_temp.pedido('POST', 'tablero-paris; accion=' || k);
  perform pg_temp.ok(r = 'paso', '1. pedido con clave nueva pasa');
  perform pg_temp.ok((select persona = u and ruta = '/rpc/terminar_tarea' from privado.claves_accion where clave = k), '1. la clave queda con su persona y ruta');
  -- 2
  r := pg_temp.pedido('POST', 'tablero-paris; accion=' || k);
  perform pg_temp.ok(r like 'PT409 ya_aplicada%', '2. el mismo pedido repetido se corta con 409 ya_aplicada (' || r || ')');
  r := pg_temp.pedido('PATCH', 'tablero-paris; accion=' || k, '/programaciones');
  perform pg_temp.ok(r like 'PT409%', '2. también en un cambio de tabla (PATCH)');
  -- 3: el pedido falla después de anotar la clave -> se deshace con él
  begin
    perform pg_temp.pedido('POST', 'tablero-paris; accion=' || k2);
    raise exception 'la acción falló';
  exception when others then null;
  end;
  perform pg_temp.ok(not exists (select 1 from privado.claves_accion where clave = k2), '3. si el pedido falla, la clave no queda');
  perform pg_temp.ok(pg_temp.pedido('POST', 'tablero-paris; accion=' || k2) = 'paso', '3. y el reintento pasa');
  -- 4
  select count(*) into n from privado.claves_accion;
  perform pg_temp.ok(pg_temp.pedido('POST', 'tablero-paris') = 'paso' and pg_temp.pedido('POST', null) = 'paso', '4. sin clave pasa');
  perform pg_temp.ok(pg_temp.pedido('GET', 'tablero-paris; accion=' || k) = 'paso', '4. una lectura con clave usada pasa (no se controla)');
  perform pg_temp.ok((select count(*) from privado.claves_accion) = n, '4. sin clave o en lectura no se anota nada');
  -- 5
  perform pg_temp.ok(pg_temp.pedido('POST', 'tablero-paris; accion=no-es-una-clave') = 'paso', '5. una clave mal escrita se ignora');
  -- 6
  update privado.claves_accion set creada_el = now() - interval '3 days' where clave = k;
  n := privado.limpiar_claves_accion();
  perform pg_temp.ok(n >= 1 and not exists (select 1 from privado.claves_accion where clave = k), '6. la limpieza borra las de más de 48 horas');
  perform pg_temp.ok(exists (select 1 from privado.claves_accion where clave = k2), '6. y deja las recientes');
end $$;

set local role authenticated;
do $$
begin
  begin
    perform 1 from privado.claves_accion limit 1;
    raise exception 'PRUEBA FALLIDA: 6. un usuario leyó la tabla de claves';
  exception when insufficient_privilege then raise notice 'ok - 6. nadie de la página lee la tabla de claves';
  end;
end $$;
reset role;

rollback;

-- 4b. Una función que solo lee (STABLE) corre en una transacción de solo lectura aunque venga por POST: con clave,
--     pasa y no anota nada (antes devolvía 405).
begin read only;
do $$
begin
  perform set_config('request.method', 'POST', true);
  perform set_config('request.path', '/rpc/cobros_por_seguir', true);
  perform set_config('request.headers', json_build_object('x-client-info', 'tablero-paris; accion=' || gen_random_uuid())::text, true);
  perform privado.antes_de_cada_pedido();
  raise notice 'ok - 4. una función que solo lee, aunque venga por POST con clave, pasa (transacción de solo lectura)';
exception when others then
  raise exception 'PRUEBA FALLIDA: 4. una función que solo lee con clave dio error: % %', sqlstate, sqlerrm;
end $$;
rollback;
