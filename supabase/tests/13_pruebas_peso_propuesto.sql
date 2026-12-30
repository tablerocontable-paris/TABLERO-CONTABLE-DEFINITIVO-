-- Peso propuesto (30/12/2026, decisión de vale): el empleado propone el peso de una tarea mensual nueva
-- y lo confirma el jefe o su supervisor. Jefe y supervisor lo aplican directo. Las tareas de una vez no cambian.
-- Corre dentro de una transacción que se deshace al final.
begin;

create function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true); end $$;
create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'PRUEBA FALLIDA: %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;
create function pg_temp.valor(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como(p_uid); execute 'set local role authenticated'; execute p_sql into v; execute 'reset role'; return v;
exception when others then execute 'reset role'; return 'ERROR: ' || sqlerrm;
end $$;
create function pg_temp.error_de(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform pg_temp.como(p_uid); execute 'set local role authenticated'; execute p_sql; execute 'reset role'; return null;
exception when others then execute 'reset role'; return sqlerrm;
end $$;

do $$
declare
  a uuid; emp uuid; p_j uuid; p_s uuid; p_e uuid; p_otro uuid; v text; t_e uuid; t_s uuid; t_una uuid; pr_e uuid; e text;
  u_j uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_otro uuid := gen_random_uuid();
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
begin
  insert into public.areas (nombre) values ('Peso A') returning id into a;
  insert into public.empresas (nombre) values ('Empresa peso') returning id into emp;
  insert into public.personas (nombre, correo) values ('PJ', 'peso.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('PS', 'peso.s@parisautos.com.ar') returning id into p_s;
  insert into public.personas (nombre, correo) values ('PE', 'peso.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('PO', 'peso.o@parisautos.com.ar') returning id into p_otro;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 30), (p_s, a, 'supervisor', p_j, privado.hoy() - 30),
    (p_e, a, 'empleado', p_s, privado.hoy() - 30), (p_otro, a, 'empleado', p_j, privado.hoy() - 30);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
    (u_j, 'peso.j@parisautos.com.ar', '', now()), (u_s, 'peso.s@parisautos.com.ar', '', now()),
    (u_e, 'peso.e@parisautos.com.ar', '', now()), (u_otro, 'peso.o@parisautos.com.ar', '', now());
  perform privado.generar_periodo_interno(a, v_anio, v_mes);

  -- El empleado crea una tarea mensual con peso 5.
  v := pg_temp.valor(u_e, format($q$select public.crear_tarea(%L, 'Control de anticipos', 5::smallint, true, null, null, %L)$q$, a, emp));
  perform pg_temp.ok(v not like 'ERROR%', '1. el empleado crea la tarea mensual (' || v || ')');
  t_e := v::uuid;
  select programacion_id into pr_e from public.tareas where id = t_e;
  perform pg_temp.ok((select peso from public.tareas where id = t_e) = 1, '1. la tarea del mes arranca con el peso de la definición (1), no con el propuesto');
  perform pg_temp.ok((select peso is null and peso_propuesto = 5 and peso_propuesto_por = p_e from public.programaciones where id = pr_e),
    '1. el 5 queda como propuesta del empleado');
  perform pg_temp.ok((select tt.peso from public.tareas_tipo tt join public.programaciones pr on pr.tarea_tipo_id = tt.id where pr.id = pr_e) = 1,
    '1. la definición nueva del catálogo no toma el peso propuesto');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_s and tarea_id = t_e and motivo like '%Propone peso 5%') = 1,
    '1. su supervisor recibe el aviso con el peso que propone');

  -- Nadie que no sea jefe o su supervisor lo confirma.
  e := pg_temp.error_de(u_e, format('select public.fijar_peso(%L, 5::smallint)', pr_e));
  perform pg_temp.ok(e is not null, '2. el empleado no se confirma su propio peso');
  e := pg_temp.error_de(u_otro, format('select public.fijar_peso(%L, 5::smallint)', pr_e));
  perform pg_temp.ok(e is not null, '2. otro empleado tampoco');

  -- El supervisor confirma: se aplica y la propuesta queda resuelta.
  e := pg_temp.error_de(u_s, format('select public.fijar_peso(%L, 5::smallint)', pr_e));
  perform pg_temp.ok(e is null, '3. su supervisor confirma el peso (' || coalesce(e, '') || ')');
  perform pg_temp.ok((select peso = 5 and peso_propuesto is null and peso_propuesto_por is null from public.programaciones where id = pr_e),
    '3. el peso queda fijado y la propuesta se borra');
  perform pg_temp.ok((select peso from public.tareas where id = t_e) = 5, '3. y se aplica a la tarea abierta del mes');

  -- Un supervisor que crea una tarea mensual la aplica directo.
  v := pg_temp.valor(u_s, format($q$select public.crear_tarea(%L, 'Revisión de retenciones', 3::smallint, true, null, null, %L)$q$, a, emp));
  t_s := v::uuid;
  perform pg_temp.ok((select t.peso = 3 and pr.peso = 3 and pr.peso_propuesto is null from public.tareas t join public.programaciones pr on pr.id = t.programacion_id where t.id = t_s),
    '4. jefe o supervisor: el peso se aplica directo');

  -- Una tarea de una sola vez sigue con el peso que elige quien la crea.
  v := pg_temp.valor(u_e, format($q$select public.crear_tarea(%L, 'Llamar al banco', 2::smallint)$q$, a));
  t_una := v::uuid;
  perform pg_temp.ok((select peso from public.tareas where id = t_una) = 2, '5. la tarea de una sola vez no cambia: queda con su peso');
end $$;

do $$ begin raise notice 'PESO PROPUESTO: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
