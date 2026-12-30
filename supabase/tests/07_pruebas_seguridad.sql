-- Revisión de seguridad (29/12/2026, migración "seguridad_ingreso_y_limites").
-- Corre dentro de una transacción que SIEMPRE se deshace: los datos de prueba no quedan en
-- ninguna base. Junta todas las fallas y, si hay alguna, corta con error al final.

begin;

create function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

create function pg_temp.error_de(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform pg_temp.como(p_uid);
  if p_uid is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
  execute p_sql;
  execute 'reset role';
  return null;
exception when others then
  return sqlerrm;
end $$;

create function pg_temp.valor(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como(p_uid);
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
  if p_cond is distinct from true then
    insert into fallas (prueba) values (p_msg);
    raise notice 'FALLA - %', p_msg;
  else
    raise notice 'ok - %', p_msg;
  end if;
end $$;


do $$
declare
  a uuid; emp uuid; per uuid; tt uuid; pr uuid; t uuid;
  u_e uuid := gen_random_uuid(); u_e2 uuid := gen_random_uuid(); u_nuevo uuid := gen_random_uuid();
  p_e uuid; p_e2 uuid; p_nuevo uuid;
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
  e text; v text; i int;
begin
  -- Datos de prueba -------------------------------------------------------------------------
  insert into public.areas (nombre) values ('Seguridad A') returning id into a;
  insert into public.empresas (nombre) values ('Empresa seguridad') returning id into emp;
  insert into public.personas (nombre, correo) values ('SE', 'seg.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('SE2', 'seg.e2@parisautos.com.ar') returning id into p_e2;
  insert into public.personas (nombre, correo) values ('Nueva', 'seg.nueva@parisautos.com.ar') returning id into p_nuevo;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_e, a, 'jefe', null, privado.hoy() - 30), (p_e2, a, 'empleado', p_e, privado.hoy() - 30),
    (p_nuevo, a, 'empleado', p_e, privado.hoy() - 30);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at)
    values (u_e, 'seg.e@parisautos.com.ar', '', now()), (u_e2, 'seg.e2@parisautos.com.ar', '', now());
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Tarea de seguridad') returning id into tt;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt, emp, p_e2) returning id into pr;
  perform public.generar_periodo(a, v_anio, v_mes);
  select id into per from public.periodos where area_id = a and anio = v_anio and mes = v_mes;
  select id into t from public.tareas where programacion_id = pr and periodo_id = per;

  -- 1. Alta de cuentas: solo con el enlace al correo ------------------------------------------
  -- Así crea la cuenta el servicio de ingreso de Supabase cuando alguien pide el código por primera vez:
  -- sin confirmar y con una contraseña al azar (o la de un intruso que usó el alta por la API).
  insert into auth.users (id, email, encrypted_password, raw_user_meta_data)
    values (u_nuevo, 'seg.nueva@parisautos.com.ar', '$2a$10$clave.del.intruso', '{"tiene_clave": true, "primer_ingreso_listo": true, "otra": 1}');
  perform pg_temp.ok((select auth_user_id from public.personas where id = p_nuevo) = u_nuevo,
                     '1. pedir el código por primera vez crea la cuenta y la vincula a la persona');
  perform pg_temp.ok((select raw_user_meta_data from auth.users where id = u_nuevo) = '{"otra": 1}'::jsonb,
                     '1. quien crea la cuenta no puede marcar que ya tiene contraseña ni que hizo el primer ingreso');
  begin
    insert into auth.users (id, email, encrypted_password) values (gen_random_uuid(), 'alguien@gmail.com', '');
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e is not null, '1. un correo que no está dado de alta sigue sin poder crear cuenta');
  begin
    insert into auth.users (id, email, encrypted_password, email_confirmed_at) values (gen_random_uuid(), 'seg.e2@parisautos.com.ar', '$2a$10$x', now());
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e is not null, '1. no se crea una cuenta ya confirmada con contraseña (' || coalesce(e, 'pasó') || ')');
  begin
    update auth.users set encrypted_password = '$2a$10$otra.del.intruso' where id = u_nuevo;
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e is not null and (select encrypted_password from auth.users where id = u_nuevo) = '$2a$10$clave.del.intruso',
                     '1. sin confirmar el correo no se le cambia la contraseña a la cuenta (' || coalesce(e, 'pasó') || ')');
  update auth.users set email_confirmed_at = now() where id = u_nuevo;
  perform pg_temp.ok((select coalesce(encrypted_password, '') from auth.users where id = u_nuevo) = '',
                     '1. al entrar con el código se borra la contraseña previa (la del intruso deja de servir)');
  update auth.users set encrypted_password = '$2a$10$clave.propia' where id = u_nuevo;
  perform pg_temp.ok((select encrypted_password from auth.users where id = u_nuevo) = '$2a$10$clave.propia',
                     '1. después de entrar con el enlace, la persona crea su contraseña');
  update auth.users set encrypted_password = '$2a$10$clave.nueva', email_confirmed_at = now() where id = u_nuevo;
  perform pg_temp.ok((select encrypted_password from auth.users where id = u_nuevo) = '$2a$10$clave.nueva',
                     '1. y la puede cambiar cuando se la olvida (volver a entrar no la borra)');

  -- 2. Límite de frecuencia -------------------------------------------------------------------
  for i in 1..30 loop
    e := pg_temp.error_de(u_e2, format('insert into public.anotador (persona_id, texto) values (%L, %L)', p_e2, 'nota ' || i));
    exit when e is not null;
  end loop;
  perform pg_temp.ok(e is null, '2. 30 notas en un minuto entran (' || coalesce(e, 'ok') || ')');
  e := pg_temp.error_de(u_e2, format('insert into public.anotador (persona_id, texto) values (%L, %L)', p_e2, 'nota 31'));
  perform pg_temp.ok(e like 'Hiciste demasiados cambios seguidos%', '2. la nota 31 del mismo minuto se frena con un mensaje claro (' || coalesce(e, 'pasó') || ')');
  perform pg_temp.ok((select count(*) from public.anotador where persona_id = p_e2) = 30, '2. (quedaron 30 notas, no 31)');
  e := pg_temp.error_de(u_e2, format('insert into public.comentarios (tarea_id, autor_id, texto) values (%L, %L, %L)', t, p_e2, 'comentario'));
  perform pg_temp.ok(e is null, '2. el límite es por tabla: un comentario sí entra (' || coalesce(e, 'ok') || ')');
  e := pg_temp.error_de(u_e, format('insert into public.anotador (persona_id, texto) values (%L, %L)', p_e, 'nota de otra persona'));
  perform pg_temp.ok(e is null, '2. y por persona: otra persona escribe sin problema (' || coalesce(e, 'ok') || ')');
  insert into public.anotador (persona_id, texto) values (p_e2, 'carga automática sin sesión');
  perform pg_temp.ok(true, '2. las tareas automáticas (sin sesión) no tienen límite');
  v := (select string_agg(c.relname, ', ' order by c.relname) from pg_trigger g join pg_class c on c.oid = g.tgrelid
        where g.tgname = 'limitar_frecuencia');
  perform pg_temp.ok(v = 'accesos_cambios, anotador, comentarios, mejoras, pedidos, vistas_guardadas',
                     '2. el límite cubre todo lo que se escribe directo desde la pantalla (' || coalesce(v, 'nada') || ')');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'privado.limites', 'select')
                     and not has_function_privilege('authenticated', 'privado.limitar_frecuencia()', 'execute'),
                     '2. nadie lee ni toca el contador desde la pantalla');

  if exists (select 1 from fallas) then
    raise exception 'PRUEBAS FALLIDAS (%): %', (select count(*) from fallas), (select string_agg(prueba, ' | ' order by fallas.n) from fallas);
  end if;
  raise notice 'SEGURIDAD: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
