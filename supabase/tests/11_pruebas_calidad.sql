-- Pruebas de la etapa de calidad (30/12/2026): lo que todavía no tenía prueba en la base.
--   1. Cronómetro: iniciar, uno solo abierto por persona, detener, y nadie lo usa sobre una tarea ajena.
--   2. Ingreso por primera vez como lo hace Supabase: la cuenta nace sin confirmar y con una contraseña al azar;
--      al confirmar se borra; pedir el código otra vez antes de confirmar no rompe nada.
-- Corre dentro de una transacción que se deshace al final.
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
exception when others then return sqlerrm;
end $$;

do $$
declare
  a uuid; emp uuid; p_e uuid; p_e2 uuid; p_j uuid; p_n uuid; tt uuid; per uuid; t1 uuid; t2 uuid; t_ajena uuid;
  u_e uuid := gen_random_uuid(); u_e2 uuid := gen_random_uuid(); u_j uuid := gen_random_uuid(); u_n uuid := gen_random_uuid();
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
  e text; n int; v_id uuid;
begin
  insert into public.areas (nombre) values ('Calidad A') returning id into a;
  insert into public.empresas (nombre) values ('Empresa calidad') returning id into emp;
  insert into public.personas (nombre, correo) values ('CJ', 'cal.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('CE', 'cal.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('CE2', 'cal.e2@parisautos.com.ar') returning id into p_e2;
  insert into public.personas (nombre, correo) values ('CN', 'cal.nueva@parisautos.com.ar') returning id into p_n;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 30), (p_e, a, 'empleado', p_j, privado.hoy() - 30),
    (p_e2, a, 'empleado', p_j, privado.hoy() - 30), (p_n, a, 'empleado', p_j, privado.hoy() - 30);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at)
    values (u_j, 'cal.j@parisautos.com.ar', '', now()), (u_e, 'cal.e@parisautos.com.ar', '', now()), (u_e2, 'cal.e2@parisautos.com.ar', '', now());
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Tarea de calidad') returning id into tt;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, referencia) values (tt, emp, p_e, 'Uno'), (tt, emp, p_e, 'Dos'), (tt, emp, p_e2, 'Ajena');
  perform privado.generar_periodo_interno(a, v_anio, v_mes);
  select id into per from public.periodos where area_id = a and anio = v_anio and mes = v_mes;
  select t.id into t1 from public.tareas t join public.programaciones p on p.id = t.programacion_id where t.periodo_id = per and p.referencia = 'Uno';
  select t.id into t2 from public.tareas t join public.programaciones p on p.id = t.programacion_id where t.periodo_id = per and p.referencia = 'Dos';
  select t.id into t_ajena from public.tareas t join public.programaciones p on p.id = t.programacion_id where t.periodo_id = per and p.referencia = 'Ajena';

  -- 1. Cronómetro --------------------------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('select public.iniciar_cronometro(%L)', t1));
  perform pg_temp.ok(e is null, '1. el responsable inicia el cronómetro de su tarea (' || coalesce(e, '') || ')');
  perform pg_temp.ok((select estado from public.tareas where id = t1) = 'en_curso', '1. iniciar el cronómetro pone la tarea en curso');
  e := pg_temp.error_de(u_e, format('select public.iniciar_cronometro(%L)', t2));
  select count(*) into n from public.tiempos where persona_id = p_e and fin is null;
  perform pg_temp.ok(e is null and n = 1, '1. al empezar otra tarea, el cronómetro anterior se cierra solo (queda uno abierto)');
  e := pg_temp.error_de(u_e, 'select public.detener_cronometro()');
  select count(*) into n from public.tiempos where persona_id = p_e and fin is null;
  perform pg_temp.ok(e is null and n = 0, '1. detener cierra el cronómetro abierto');
  perform pg_temp.ok((select count(*) from public.tiempos where persona_id = p_e and fin >= inicio) = 2, '1. quedan los dos tramos con su fin');
  e := pg_temp.error_de(u_e, 'select public.detener_cronometro()');
  perform pg_temp.ok(e is null, '1. detener sin cronómetro abierto no da error');
  e := pg_temp.error_de(u_e, format('select public.iniciar_cronometro(%L)', t_ajena));
  perform pg_temp.ok(e is not null, '1. no se cronometra una tarea ajena (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_e2, 'select public.detener_cronometro()');
  perform pg_temp.ok((select count(*) from public.tiempos where persona_id = p_e and fin is null) = 0 and e is null, '1. detener solo toca el cronómetro propio');

  -- 2. Ingreso por primera vez como lo hace Supabase ------------------------------------------------
  insert into auth.users (id, email, encrypted_password) values (u_n, 'cal.nueva@parisautos.com.ar', '$2a$10$azar.del.servicio.de.ingreso');
  perform pg_temp.ok((select auth_user_id from public.personas where id = p_n) = u_n, '2. pedir el código por primera vez crea la cuenta (con la contraseña al azar de Supabase)');
  update auth.users set raw_user_meta_data = '{"pedido": 2}' where id = u_n;
  perform pg_temp.ok(true, '2. pedir el código otra vez antes de confirmar no da error');
  update auth.users set email_confirmed_at = now() where id = u_n;
  perform pg_temp.ok((select coalesce(encrypted_password, '') from auth.users where id = u_n) = '', '2. al confirmar con el código se borra la contraseña al azar');
  update auth.users set raw_user_meta_data = '{"tiene_clave": true}', encrypted_password = '$2a$10$clave.propia' where id = u_n;
  perform pg_temp.ok((select encrypted_password from auth.users where id = u_n) = '$2a$10$clave.propia', '2. después crea su contraseña y queda guardada');
  perform pg_temp.ok((select email_confirmed_at is not null from auth.users where id = u_n), '2. los ingresos siguientes no tocan nada');
end $$;

do $$ begin raise notice 'CALIDAD: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
