-- Posponer un aviso de la Bandeja (31/12/2026, brainstorming, etapa 4). Corre dentro de una transacción que se deshace.
begin;

create function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true); end $$;
create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'PRUEBA FALLIDA: %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;
create function pg_temp.error_de(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform pg_temp.como(p_uid); execute 'set local role authenticated'; execute p_sql; execute 'reset role'; return null;
exception when others then execute 'reset role'; return sqlerrm;
end $$;

do $$
declare
  a uuid; emp uuid; p_e uuid; p_f uuid; e text; t uuid; per uuid; av1 uuid; av2 uuid; tt uuid;
  u_e uuid := gen_random_uuid(); u_f uuid := gen_random_uuid();
  m0 date := date_trunc('month', privado.hoy())::date;
begin
  insert into public.areas (nombre) values ('Bandeja A') returning id into a;
  insert into public.empresas (nombre) values ('Empresa bandeja') returning id into emp;
  insert into public.personas (nombre, correo) values ('BE', 'bandeja.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('BF', 'bandeja.f@parisautos.com.ar') returning id into p_f;
  insert into public.membresias (persona_id, area_id, rol, desde) values (p_e, a, 'jefe', privado.hoy() - 10), (p_f, a, 'empleado', privado.hoy() - 10);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
    (u_e, 'bandeja.e@parisautos.com.ar', '', now()), (u_f, 'bandeja.f@parisautos.com.ar', '', now());
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Tarea de bandeja') returning id into tt;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt, emp, p_e);
  perform privado.generar_periodo_interno(a, extract(year from m0)::int, extract(month from m0)::int);
  select id into t from public.tareas where area_id = a limit 1;
  insert into public.avisos (persona_id, motivo, tarea_id) values (p_e, 'Primer aviso', t) returning id into av1;
  insert into public.avisos (persona_id, motivo) values (p_e, 'Aviso sin tarea') returning id into av2;

  e := pg_temp.error_de(u_f, format('select public.posponer_aviso(%L, %L)', av1, privado.hoy() + 3));
  perform pg_temp.ok(e like '%tu Bandeja%', '1. nadie pospone avisos de otra persona');
  e := pg_temp.error_de(u_e, format('select public.posponer_aviso(%L, %L)', av2, privado.hoy()));
  perform pg_temp.ok(e like '%mañana%', '2. se pospone hasta mañana en adelante');
  e := pg_temp.error_de(u_e, format('select public.posponer_aviso(%L, null, true)', av2));
  perform pg_temp.ok(e like '%de una tarea%', '3. un aviso sin tarea no espera una novedad');
  e := pg_temp.error_de(u_e, format('select public.posponer_aviso(%L, %L)', av2, privado.hoy() + 3));
  perform pg_temp.ok(e is null and (select pospuesto_hasta from public.avisos where id = av2) = privado.hoy() + 3, '4. se pospone hasta una fecha');
  e := pg_temp.error_de(u_e, format('select public.posponer_aviso(%L, null, true)', av1));
  perform pg_temp.ok(e is null and (select pospuesto_por_novedad from public.avisos where id = av1), '5. se pospone hasta una novedad de la tarea');
  insert into public.avisos (persona_id, motivo, tarea_id) values (p_e, 'Novedad', t);
  perform pg_temp.ok(not (select pospuesto_por_novedad from public.avisos where id = av1), '6. un aviso nuevo de la misma tarea lo vuelve a mostrar');
  e := pg_temp.error_de(u_e, format('select public.posponer_aviso(%L)', av2));
  perform pg_temp.ok(e is null and (select pospuesto_hasta from public.avisos where id = av2) is null, '7. sin fecha ni novedad, vuelve a mostrarse');
  raise notice 'POSPONER AVISOS: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
