-- Pruebas de la revisión de la lógica de negocio (30/12/2026), migración "logica_de_negocio".
-- Cada una fallaba antes de esa migración.
--   1. Día fijo que cae en fin de semana a fin de mes: vence el hábil anterior, nunca en el mes siguiente.
--   2. "Esperando a otro" corta el cronómetro de la tarea.
--   3. Pasar la tarea a otra persona corta el cronómetro de quien la tenía.
--   4. No se cargan dos traspasos de lo mismo con fechas que se pisan.
--   5. El reemplazo de una ausencia tiene que estar activo.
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
  a uuid; emp uuid; p_j uuid; p_e uuid; p_e2 uuid; p_baja uuid; tt uuid; per uuid; t1 uuid;
  pr30 uuid; pr31 uuid; pr20 uuid; pr15 uuid; pe_ene uuid; pe_feb uuid; pe_oct uuid;
  u_j uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_e2 uuid := gen_random_uuid();
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
  e text; n int;
begin
  insert into public.areas (nombre) values ('Lógica A') returning id into a;
  insert into public.empresas (nombre) values ('Empresa lógica') returning id into emp;
  insert into public.personas (nombre, correo) values ('LJ', 'log.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('LE', 'log.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('LE2', 'log.e2@parisautos.com.ar') returning id into p_e2;
  insert into public.personas (nombre, correo, activa) values ('LBaja', 'log.baja@parisautos.com.ar', false) returning id into p_baja;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 30), (p_e, a, 'empleado', p_j, privado.hoy() - 30),
    (p_e2, a, 'empleado', p_j, privado.hoy() - 30), (p_baja, a, 'empleado', p_j, privado.hoy() - 30);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at)
    values (u_j, 'log.j@parisautos.com.ar', '', now()), (u_e, 'log.e@parisautos.com.ar', '', now()), (u_e2, 'log.e2@parisautos.com.ar', '', now());

  -- 1. Vencimiento de día fijo a fin de mes -----------------------------------------------------------
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Tarea de fin de mes') returning id into tt;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, referencia)
    values (tt, emp, p_e, 'dia_fijo', 31, 'el 31') returning id into pr31;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, referencia)
    values (tt, emp, p_e, 'dia_fijo', 30, 'el 30') returning id into pr30;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, referencia)
    values (tt, emp, p_e, 'dia_fijo', 20, 'el 20') returning id into pr20;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, referencia)
    values (tt, emp, p_e, 'dia_fijo', 15, 'el 15') returning id into pr15;
  -- Meses sueltos solo para calcular (no se generan tareas).
  insert into public.periodos (area_id, anio, mes) values (a, 2027, 1) returning id into pe_ene;
  insert into public.periodos (area_id, anio, mes) values (a, 2027, 2) returning id into pe_feb;
  insert into public.periodos (area_id, anio, mes) values (a, 2027, 10) returning id into pe_oct;
  perform pg_temp.ok(privado.calcular_vence(pr31, pe_ene) = date '2027-01-29',
    '1. el 31/1/2027 es domingo: vence el viernes 29/1, no el lunes 1/2 (ya es febrero)');
  perform pg_temp.ok(privado.calcular_vence(pr30, pe_ene) = date '2027-01-29',
    '1. el 30/1/2027 es sábado: tampoco pasa a febrero, vence el viernes 29/1');
  perform pg_temp.ok(privado.calcular_vence(pr31, pe_oct) = date '2027-10-29',
    '1. el 31/10/2027 es domingo: vence el viernes 29/10');
  perform pg_temp.ok(privado.calcular_vence(pr31, pe_feb) = date '2027-02-26',
    '1. febrero no tiene 31: el último día (domingo 28) pasa al viernes 26');
  perform pg_temp.ok(privado.calcular_vence(pr20, pe_feb) = date '2027-02-22',
    '1. dentro del mes no cambia: el 20/2/2027 (sábado) sigue venciendo el lunes 22');
  perform pg_temp.ok(privado.calcular_vence(pr15, pe_feb) = date '2027-02-15',
    '1. un día hábil queda igual (lunes 15/2/2027)');

  -- Tareas del mes en curso para los puntos 2 y 3.
  perform privado.generar_periodo_interno(a, v_anio, v_mes);
  select id into per from public.periodos where area_id = a and anio = v_anio and mes = v_mes;
  select t.id into t1 from public.tareas t where t.periodo_id = per and t.programacion_id = pr15;
  perform pg_temp.ok((select count(*) from public.tareas where periodo_id = per and vence_el > (make_date(v_anio, v_mes, 1) + interval '1 month - 1 day')::date) = 0,
    '1. ninguna tarea del mes en curso vence en el mes siguiente');

  -- 2. Esperando a otro corta el cronómetro ------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('select public.iniciar_cronometro(%L)', t1));
  perform pg_temp.ok(e is null, '2. el responsable pone el cronómetro (' || coalesce(e, '') || ')');
  e := pg_temp.error_de(u_e, format('select public.poner_esperando(%L, %L)', t1, 'el resumen del banco'));
  perform pg_temp.ok(e is null and (select estado from public.tareas where id = t1) = 'esperando', '2. queda esperando (' || coalesce(e, '') || ')');
  select count(*) into n from public.tiempos where tarea_id = t1 and fin is null;
  perform pg_temp.ok(n = 0, '2. al pasar a "Esperando a otro" el cronómetro de la tarea se corta');

  -- 3. Pasar la tarea a otra persona corta el cronómetro de quien la tenía -------------------------------
  e := pg_temp.error_de(u_e, format('select public.iniciar_cronometro(%L)', t1));
  perform pg_temp.ok(e is null, '3. vuelve a trabajarla con cronómetro (' || coalesce(e, '') || ')');
  e := pg_temp.error_de(u_j, format('select public.reasignar_tarea(%L, %L)', t1, p_e2));
  perform pg_temp.ok(e is null and (select responsable_id from public.tareas where id = t1) = p_e2, '3. el jefe se la pasa a otra persona (' || coalesce(e, '') || ')');
  select count(*) into n from public.tiempos where tarea_id = t1 and persona_id = p_e and fin is null;
  perform pg_temp.ok(n = 0, '3. el cronómetro de quien la tenía se corta');
  e := pg_temp.error_de(u_e2, format('select public.iniciar_cronometro(%L)', t1));
  perform pg_temp.ok(e is null, '3. la nueva responsable la cronometra sin problema (' || coalesce(e, '') || ')');

  -- 4. Traspasos que se pisan ------------------------------------------------------------------------
  insert into public.traspasos (de_id, a_id, desde, hasta) values (p_e, p_e2, date '2027-02-01', date '2027-02-28');
  begin
    insert into public.traspasos (de_id, a_id, desde, hasta) values (p_e, p_j, date '2027-02-15', date '2027-03-15');
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e like '%ya tiene un traspaso de su cartera%', '4. no se carga otro traspaso de la cartera con fechas que se pisan (' || coalesce(e, 'pasó') || ')');
  begin
    insert into public.traspasos (de_id, a_id, desde, hasta) values (p_e, p_j, date '2027-03-01', null);
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e is null, '4. uno que empieza después del anterior sí entra (' || coalesce(e, '') || ')');
  begin
    insert into public.traspasos (de_id, a_id, desde, hasta, programacion_id) values (p_e, p_j, date '2027-02-10', date '2027-02-12', pr20);
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e is null, '4. una tarea puntual sí puede ir a otra persona dentro de un traspaso de la cartera (' || coalesce(e, '') || ')');
  begin
    insert into public.traspasos (de_id, a_id, desde, hasta, programacion_id) values (p_e, p_e2, date '2027-02-11', date '2027-02-20', pr20);
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e like '%ya tiene un traspaso de esa tarea%', '4. pero no dos traspasos de la misma tarea que se pisan (' || coalesce(e, 'pasó') || ')');

  -- 5. Reemplazo dado de baja -----------------------------------------------------------------------
  begin
    insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_e, date '2027-04-01', date '2027-04-10', p_baja);
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e like '%dada de baja%', '5. no se elige como reemplazo a alguien dado de baja (' || coalesce(e, 'pasó') || ')');
  begin
    insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_e, date '2027-04-01', date '2027-04-10', p_e2);
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e is null, '5. con un reemplazo activo sí (' || coalesce(e, '') || ')');
end $$;

do $$ begin raise notice 'LÓGICA DE NEGOCIO: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
