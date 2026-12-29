-- Rendimiento (29/12/2026, migración "rendimiento_reglas_por_tarea").
-- Las reglas de lo que cuelga de una tarea preguntan por esa tarea puntual (exists ... where id = tarea_id)
-- en vez de recorrer todas las tareas. Estas pruebas cuidan que la regla siga siendo la misma
-- (se ve solo lo de las tareas que se ven) y que nadie vuelva a la forma lenta.
-- Corre dentro de una transacción que SIEMPRE se deshace.

begin;

create function pg_temp.valor(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
exception when others then
  execute 'reset role';
  return 'ERROR: ' || sqlerrm;
end $$;

create temp table fallas (n serial, prueba text) on commit drop;
create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then insert into fallas (prueba) values (p_msg); raise notice 'FALLA - %', p_msg;
  else raise notice 'ok - %', p_msg; end if;
end $$;

do $$
declare
  a uuid; per uuid; t1 uuid; t2 uuid;
  u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid();
  p1 uuid; p2 uuid; v text; n int;
begin
  -- 1. Nadie vuelve a la forma lenta: ninguna regla recorre todas las tareas con "in (select ... from tareas)".
  select count(*) into n from pg_policies
  where schemaname = 'public' and coalesce(qual, '') ~* 'tarea_id\s+in\s+\(\s*select\s+ta\.id\s+from\s+tareas';
  perform pg_temp.ok(n = 0, '1. ninguna regla usa "tarea_id in (select id from tareas)"');
  select count(*) into n from pg_policies
  where schemaname = 'public' and policyname = 'ver'
    and tablename in ('tareas_pasos', 'conciliaciones', 'firmas', 'hallazgos', 'comentarios', 'tiempos', 'historial')
    and qual ~* 'exists';
  perform pg_temp.ok(n = 7, '1. las 7 reglas preguntan por la tarea puntual');

  -- 2. La regla es la misma: cada empleado ve los pasos, tiempos y comentarios de su tarea y no los de otro.
  insert into public.areas (nombre) values ('Rendimiento') returning id into a;
  insert into public.personas (nombre, correo) values ('Uno', 'rend.uno@parisautos.com.ar') returning id into p1;
  insert into public.personas (nombre, correo) values ('Dos', 'rend.dos@parisautos.com.ar') returning id into p2;
  insert into auth.users (id, email) values (u1, 'rend.uno@parisautos.com.ar'), (u2, 'rend.dos@parisautos.com.ar');
  insert into public.membresias (persona_id, area_id, rol, desde) values (p1, a, 'empleado', '2025-01-01'), (p2, a, 'empleado', '2025-01-01');
  insert into public.periodos (area_id, anio, mes) values (a, extract(year from privado.hoy()), extract(month from privado.hoy())) returning id into per;
  insert into public.tareas (periodo_id, area_id, nombre, responsable_id, origen) values (per, a, 'De Uno', p1, 'suelta') returning id into t1;
  insert into public.tareas (periodo_id, area_id, nombre, responsable_id, origen) values (per, a, 'De Dos', p2, 'suelta') returning id into t2;
  insert into public.tareas_pasos (tarea_id, orden, texto) values (t1, 1, 'Paso uno'), (t2, 1, 'Paso dos');
  insert into public.tiempos (tarea_id, persona_id, inicio, fin) values (t1, p1, now() - interval '1 hour', now()), (t2, p2, now() - interval '1 hour', now());
  insert into public.comentarios (tarea_id, autor_id, texto) values (t1, p1, 'Nota de Uno'), (t2, p2, 'Nota de Dos');

  v := pg_temp.valor(u1, format($q$select string_agg(texto, ',') from public.tareas_pasos where tarea_id in (%L, %L)$q$, t1, t2));
  perform pg_temp.ok(v = 'Paso uno', '2. Uno ve los pasos de su tarea y no los de Dos (vio: ' || coalesce(v, 'nada') || ')');
  v := pg_temp.valor(u2, format('select count(*) from public.tiempos where tarea_id = %L', t1));
  perform pg_temp.ok(v = '0', '2. Dos no ve los tiempos de la tarea de Uno');
  v := pg_temp.valor(u2, format('select count(*) from public.tiempos where tarea_id = %L', t2));
  perform pg_temp.ok(v = '1', '2. Dos ve los tiempos de su tarea');
  v := pg_temp.valor(u1, $q$select string_agg(texto, ',') from public.comentarios$q$);
  perform pg_temp.ok(v = 'Nota de Uno', '2. Uno ve solo los comentarios de su tarea');
  v := pg_temp.valor(u1, format($q$select pasos_total || '/' || minutos from public.tareas_con_mes where id = %L$q$, t1));
  perform pg_temp.ok(v like '1/%', '2. la vista sigue trayendo el avance y los minutos (' || coalesce(v, 'nada') || ')');
end $$;

do $$
declare n int;
begin
  select count(*) into n from fallas;
  if n > 0 then raise exception 'RENDIMIENTO: % prueba(s) fallaron', n; end if;
  raise notice 'RENDIMIENTO: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
