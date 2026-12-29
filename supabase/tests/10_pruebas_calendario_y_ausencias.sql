-- Calendario, tareas que toma un reemplazo y avisos de calendario (29/12/2026). Corre dentro de
-- una transacción que SIEMPRE se deshace: los datos de prueba no quedan en ninguna base.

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
  a uuid; a2 uuid; emp uuid; emp2 uuid;
  u_j uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_r uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  p_j uuid; p_e uuid; p_r uuid; p_x uuid;
  tt uuid; tt_iva uuid; pr uuid; pr_iva uuid; per_dic uuid; t uuid; aus uuid; aus_x uuid;
  v text; n int; o_iva uuid;
begin
  insert into public.areas (nombre) values ('Calendario A') returning id into a;
  insert into public.areas (nombre) values ('Calendario B') returning id into a2;
  insert into public.empresas (nombre, cuit) values ('Empresa cal 8', '30000000008') returning id into emp;
  insert into public.empresas (nombre, cuit) values ('Empresa cal 6', '30000000006') returning id into emp2;
  insert into public.personas (nombre, correo) values ('Jefa', 'cal.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('Emple', 'cal.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('Reemplazo', 'cal.r@parisautos.com.ar') returning id into p_r;
  insert into public.personas (nombre, correo) values ('Otra area', 'cal.x@parisautos.com.ar') returning id into p_x;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id) values
    (p_j, a, 'jefe', null), (p_e, a, 'empleado', p_j), (p_r, a, 'empleado', p_j), (p_x, a2, 'empleado', null);
  insert into auth.users (id, email) values (u_j, 'cal.j@parisautos.com.ar'), (u_e, 'cal.e@parisautos.com.ar'),
    (u_r, 'cal.r@parisautos.com.ar'), (u_x, 'cal.x@parisautos.com.ar');
  insert into public.periodos (area_id, anio, mes) values (a, 2026, 12) returning id into per_dic;

  insert into public.tareas_tipo (area_id, nombre) values (a, 'CONCILIACION prueba') returning id into tt;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia) values (tt, emp, p_e, 'dia_fijo', 15) returning id into pr;
  insert into public.obligaciones (empresa_id, organismo, impuesto) values (emp, 'ARCA', 'IVA') returning id into o_iva;
  insert into public.obligaciones (empresa_id, organismo, impuesto) values (emp2, 'ARCA', 'IVA');
  insert into public.obligaciones (empresa_id, organismo, impuesto, periodos) values (emp, 'ARCA', 'Ganancias DDJJ presentación', '{7}');
  insert into public.tareas_tipo (area_id, nombre, vence_con_organismo, vence_con_impuesto) values (a, 'ASIENTO IVA cal', 'ARCA', 'IVA') returning id into tt_iva;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, revisor_id) values (tt_iva, emp, p_e, p_j) returning id into pr_iva;
  t := privado.crear_tarea_de_programacion(pr, per_dic);

  -- 1. Fecha prevista de un mes que no se abrió -------------------------------------------------
  perform pg_temp.ok(privado.fecha_prevista(pr, 2027, 1) = '2027-01-15', '1. día fijo 15 de enero de 2027 (viernes)');
  perform pg_temp.ok(privado.fecha_prevista(pr, 2027, 5) = '2027-05-17', '1. día fijo 15/05/2027 es sábado: pasa al lunes 17');
  perform pg_temp.ok(privado.fecha_prevista(pr_iva, 2027, 2) = (select fecha from public.vencimientos v where v.obligacion_id = o_iva and date_trunc('month', v.fecha) = '2027-02-01'),
                     '1. tarea impositiva: el vencimiento oficial del mes');
  perform pg_temp.ok(privado.fecha_prevista(pr, 2026, 12) = (select vence_el from public.tareas where id = t), '1. mes abierto: igual que la tarea creada');

  -- 2. Qué toma el reemplazo --------------------------------------------------------------------
  update public.tareas set vence_el = '2026-12-15' where id = t;
  insert into public.ausencias (persona_id, reemplazo_id, desde, hasta, creada_por) values (p_e, p_r, '2027-01-11', '2027-02-25', p_j) returning id into aus;
  perform pg_temp.como(u_r); set local role authenticated;
  select count(*) filter (where origen = 'prevista'), string_agg(fecha::text, ',' order by fecha) into n, v from public.tareas_de_ausencia(aus);
  reset role;
  perform pg_temp.ok(n >= 3, '2. el reemplazo ve las previstas de enero y febrero (' || coalesce(v, '-') || ')');
  perform pg_temp.ok(v like '%2027-01-15%' and v like '%2027-02-15%', '2. incluye la conciliación del 15 de enero y del 15 de febrero');
  perform pg_temp.ok(v not like '%2026-12-15%', '2. no incluye la tarea de diciembre, que vence antes de la ausencia');
  perform pg_temp.ok(pg_temp.valor(u_j, format('select count(*) from public.tareas_de_ausencia(%L)', aus))::int = n,
                     '2. la jefa ve lo mismo');
  perform pg_temp.ok(pg_temp.error_de(u_x, format('select * from public.tareas_de_ausencia(%L)', aus)) like 'No encontramos esa ausencia%',
                     '2. alguien de otra área no la puede ver');
  insert into public.ausencias (persona_id, reemplazo_id, desde, hasta, creada_por) values (p_e, p_r, '2026-12-20', '2026-12-31', p_j) returning id into aus_x;
  perform pg_temp.ok(pg_temp.valor(u_r, format('select count(*) from public.tareas_de_ausencia(%L) where tarea_id = %L', aus_x, t))::int = 1,
                     '2. ausencia en curso: la tarea atrasada sin terminar también la toma el reemplazo');
  delete from public.ausencias where id = aus_x;

  -- 3. Calendario por rol -------------------------------------------------------------------------
  perform pg_temp.ok(pg_temp.valor(u_j, $q$select count(*) from public.calendario('2027-01-01', '2027-01-31') where tipo = 'impuesto' and titulo like '%Empresa cal%'$q$)::int = 2,
                     '3. la jefa ve el IVA de las dos empresas');
  perform pg_temp.ok(pg_temp.valor(u_e, $q$select count(*) from public.calendario('2027-01-01', '2027-01-31') where tipo = 'impuesto' and titulo like '%Empresa cal%'$q$)::int = 1,
                     '3. el empleado ve solo el IVA de la empresa de su tarea');
  perform pg_temp.ok(pg_temp.valor(u_e, $q$select count(*) from public.calendario('2027-01-01', '2027-03-31') where tipo = 'ausencia'$q$)::int = 1,
                     '3. el empleado ve su ausencia');
  perform pg_temp.ok(pg_temp.valor(u_x, $q$select count(*) from public.calendario('2027-01-01', '2027-03-31') where tipo = 'ausencia'$q$)::int = 0,
                     '3. alguien de otra área no ve la ausencia');
  perform pg_temp.ok(pg_temp.valor(u_j, $q$select max(fecha)::text from public.calendario('2027-01-01', '2027-12-31') where tipo = 'cierre_ejercicio' and titulo like '%Empresa cal 8'$q$) = '2027-07-31',
                     '3. cierre de ejercicio: 31/07/2027 (mes de cierre 7)');
  perform pg_temp.ok(pg_temp.valor(u_j, $q$select count(*) from public.calendario('2027-07-01', '2027-07-31') where tipo = 'feriado'$q$)::int >= 1,
                     '3. muestra los feriados (9 de julio)');
  perform pg_temp.ok(pg_temp.error_de(u_j, $q$select * from public.calendario('2027-01-01', '2028-06-01')$q$) like 'El calendario se pide%',
                     '3. rango de más de un año: error claro');
  perform pg_temp.ok(pg_temp.error_de(null, $q$select * from public.calendario('2027-01-01', '2027-01-31')$q$) is not null,
                     '3. sin sesión no se puede pedir');

  -- 4. Avisos de calendario -------------------------------------------------------------------------
  select fecha::text into v from public.vencimientos where obligacion_id = o_iva and date_trunc('month', fecha) = '2027-01-01';
  n := public.generar_avisos_calendario(v::date - 3);
  perform pg_temp.ok(exists (select 1 from public.avisos where persona_id = p_e and clave = 'cal:impuesto:' || v and pide_correo and motivo like 'El %vence: IVA · Empresa cal 8.'),
                     '4. tres días antes: aviso del IVA al empleado, marcado para correo');
  perform pg_temp.ok(public.generar_avisos_calendario(v::date - 3) = 0, '4. correrlo dos veces no duplica avisos');
  perform pg_temp.ok(pg_temp.error_de(u_r, $q$insert into public.avisos_calendario (persona_id, impuestos) values ((select id from public.personas where correo = 'cal.e@parisautos.com.ar'), null)$q$) is not null,
                     '4. nadie cambia los avisos de otro');
  perform pg_temp.ok(pg_temp.error_de(u_r, $q$insert into public.avisos_calendario (persona_id, impuestos, ausencias) values ((select id from public.personas where correo = 'cal.r@parisautos.com.ar'), null, 10)$q$) is null,
                     '4. cada uno elige sus avisos (sin impuestos, ausencias con 10 días)');
  n := public.generar_avisos_calendario('2027-01-01');
  perform pg_temp.ok(exists (select 1 from public.avisos where persona_id = p_r and clave = 'cal:ausencia:' || aus and motivo like 'El 11/01 empezás a reemplazar a Emple%tomás%'),
                     '4. diez días antes: el reemplazo recibe cuántas tareas toma');
  perform pg_temp.ok(not exists (select 1 from public.avisos where persona_id = p_e and clave = 'cal:ausencia:' || aus),
                     '4. a quien falta le llega con sus 3 días de fábrica, todavía no');
  perform pg_temp.ok(pg_temp.error_de(u_j, $q$select public.generar_avisos_calendario()$q$) is not null, '4. solo lo corre el sistema');
  perform pg_temp.ok((select count(*) from public.correos_por_enviar()) = 0, '4. con el correo apagado no sale ningún correo');

  if exists (select 1 from fallas) then
    raise exception 'PRUEBAS FALLIDAS (%): %', (select count(*) from fallas), (select string_agg(prueba, ' | ' order by fallas.n) from fallas);
  end if;
  raise notice 'CALENDARIO Y AUSENCIAS: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
