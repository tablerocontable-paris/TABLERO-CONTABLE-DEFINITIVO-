-- Auditoría del backend (29/12/2026): cada hallazgo es una prueba que fallaba antes de la
-- migración 20261229 "auditoria_backend". Corre dentro de una transacción que SIEMPRE se
-- deshace: los datos de prueba no quedan en ninguna base. Junta todas las fallas y, si hay
-- alguna, corta con error al final mostrando la lista.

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
  a uuid; b uuid; c uuid; d uuid; emp uuid;
  u_j uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_e1 uuid := gen_random_uuid();
  u_e2 uuid := gen_random_uuid(); u_jb uuid := gen_random_uuid(); u_jd uuid := gen_random_uuid();
  p_j uuid; p_s uuid; p_e1 uuid; p_e2 uuid; p_jb uuid; p_jd uuid;
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
  v_ant date := (make_date(extract(year from privado.hoy())::int, extract(month from privado.hoy())::int, 1) - interval '1 month')::date;
  v_sig date := (make_date(extract(year from privado.hoy())::int, extract(month from privado.hoy())::int, 1) + interval '1 month')::date;
  v_sig2 date := (make_date(extract(year from privado.hoy())::int, extract(month from privado.hoy())::int, 1) + interval '2 months')::date;
  per_a uuid; per_b uuid; tt uuid; tt_df uuid; tt_baja uuid; tt_hab uuid; pr uuid; pr_hab uuid;
  t_b uuid; t_df uuid; t_rev uuid; t_hab uuid; v_vence date; v text; e text; n int;
begin
  -- Datos de prueba -----------------------------------------------------------------
  insert into public.areas (nombre) values ('Auditoría A') returning id into a;
  insert into public.areas (nombre) values ('Auditoría B') returning id into b;
  insert into public.areas (nombre) values ('Auditoría C') returning id into c;
  insert into public.areas (nombre) values ('Auditoría D') returning id into d;
  insert into public.empresas (nombre) values ('Empresa auditoría') returning id into emp;
  insert into public.personas (nombre, correo) values ('J', 'aud.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('S', 'aud.s@parisautos.com.ar') returning id into p_s;
  insert into public.personas (nombre, correo) values ('E1', 'aud.e1@parisautos.com.ar') returning id into p_e1;
  insert into public.personas (nombre, correo) values ('E2', 'aud.e2@parisautos.com.ar') returning id into p_e2;
  insert into public.personas (nombre, correo) values ('JB', 'aud.jb@parisautos.com.ar') returning id into p_jb;
  insert into public.personas (nombre, correo) values ('JD', 'aud.jd@parisautos.com.ar') returning id into p_jd;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id) values
    (p_j, a, 'jefe', null), (p_s, a, 'supervisor', p_j), (p_e1, a, 'empleado', p_s), (p_e2, a, 'empleado', p_j),
    (p_jb, b, 'jefe', null), (p_e1, b, 'empleado', p_jb), (p_jd, d, 'jefe', null);
  insert into auth.users (id, email) values (u_j, 'aud.j@parisautos.com.ar'), (u_s, 'aud.s@parisautos.com.ar'),
    (u_e1, 'aud.e1@parisautos.com.ar'), (u_e2, 'aud.e2@parisautos.com.ar'), (u_jb, 'aud.jb@parisautos.com.ar'),
    (u_jd, 'aud.jd@parisautos.com.ar');

  perform public.generar_periodo(a, v_anio, v_mes);
  perform public.generar_periodo(b, v_anio, v_mes);
  select id into per_a from public.periodos where area_id = a and anio = v_anio and mes = v_mes;
  select id into per_b from public.periodos where area_id = b and anio = v_anio and mes = v_mes;

  -- 1. Ciclo de jefes directos ---------------------------------------------------------
  -- Si el supervisor pasa a depender de su propio empleado, el empleado "gestiona" al
  -- supervisor y a todo el equipo (y a sí mismo): anula, reasigna, reabre.
  e := pg_temp.error_de(u_j, format('select public.cambiar_membresia(%L, %L, %L, %L)', p_s, a, 'supervisor', p_e1));
  perform pg_temp.ok(e is not null, '1. no se arma un ciclo de jefes (el supervisor no puede depender de su empleado)');
  perform pg_temp.ok((select jefe_directo_id from public.membresias where persona_id = p_s and area_id = a and hasta is null) = p_j,
                     '1. el jefe directo del supervisor sigue igual');

  -- 2. Equipo por área -------------------------------------------------------------------
  -- E1 está en A (su supervisor es S) y en B (su jefe es JB). S no tiene nada que ver en B.
  insert into public.tareas (periodo_id, area_id, nombre, responsable_id, origen) values (per_b, b, 'Tarea de E1 en B', p_e1, 'suelta') returning id into t_b;
  perform pg_temp.ok(pg_temp.valor(u_s, format('select count(*) from public.tareas where id = %L', t_b)) = '0',
                     '2. el supervisor de un área no ve las tareas de su colaborador en otra área');
  e := pg_temp.error_de(u_s, format($q$select public.anular_tarea(%L, 'no corresponde')$q$, t_b));
  perform pg_temp.ok(e is not null, '2. ni las puede anular');
  perform pg_temp.ok(pg_temp.valor(u_jb, format('select count(*) from public.tareas where id = %L', t_b)) = '1', '2. el jefe de esa área sí la ve');
  insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_e1, privado.hoy(), privado.hoy(), p_e2);
  perform pg_temp.ok(pg_temp.valor(u_e2, format('select count(*) from public.tareas where id = %L', t_b)) = '0',
                     '2. quien reemplaza en un área no ve lo de la otra área');
  delete from public.ausencias where persona_id = p_e1;

  -- 3. Doble firma sin revisor ------------------------------------------------------------
  insert into public.tareas_tipo (area_id, nombre, doble_firma) values (a, 'Con doble firma', true) returning id into tt_df;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt_df, emp, p_e1) returning id into pr;
  t_df := privado.crear_tarea_de_programacion(pr, per_a);
  v := pg_temp.valor(u_e1, format('select public.terminar_tarea(%L)', t_df));
  perform pg_temp.ok(v = 'en_revision', '3. una tarea con doble firma y sin revisor no se termina sin revisión (dio ' || coalesce(v, 'nada') || ')');
  perform pg_temp.ok((select revisor_id from public.tareas where id = t_df) = p_s, '3. la revisa el superior del responsable');

  -- 4. Pedir revisión no cambia el revisor asignado ----------------------------------------
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Con revisor asignado') returning id into tt;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, revisor_id) values (tt, emp, p_e1, p_e2) returning id into pr;
  t_rev := privado.crear_tarea_de_programacion(pr, per_a);
  e := pg_temp.error_de(u_e1, format('select public.pedir_revision(%L, %L)', t_rev, p_j));
  perform pg_temp.ok(e is not null and (select revisor_id from public.tareas where id = t_rev) = p_e2,
                     '4. el responsable no cambia al revisor que le asignaron');
  e := pg_temp.error_de(u_e1, format('select public.pedir_revision(%L)', t_rev));
  perform pg_temp.ok(e is null and (select revisor_id from public.tareas where id = t_rev) = p_e2, '4. sin elegir, la revisa el asignado');

  -- 5. Abrir meses fuera de lugar ------------------------------------------------------------
  -- Un mes viejo abierto por error frenaba el cierre automático (siempre "primero hay que cerrar ...").
  e := pg_temp.error_de(u_j, format('select public.generar_periodo(%L, %s, %s)', a, v_anio - 1, v_mes));
  perform pg_temp.ok(e is not null, '5. el jefe no abre un mes de hace un año');
  e := pg_temp.error_de(u_j, format('select public.generar_periodo(%L, %s, %s)', a, extract(year from v_ant), extract(month from v_ant)));
  perform pg_temp.ok(e is not null, '5. ni el mes anterior (ya pasó)');
  e := pg_temp.error_de(u_j, format('select public.generar_periodo(%L, %s, %s)', a, extract(year from v_sig2), extract(month from v_sig2)));
  perform pg_temp.ok(e is not null, '5. ni uno de dentro de dos meses');
  e := pg_temp.error_de(u_j, format('select public.generar_periodo(%L, %s, %s)', a, extract(year from v_sig), extract(month from v_sig)));
  perform pg_temp.ok(e is null, '5. el mes siguiente sí');
  insert into public.periodos (area_id, anio, mes, estado, cerrado_el) values (c, v_anio, v_mes, 'cerrado', now());
  perform pg_temp.como(null); -- lo que sigue corre como la tarea programada, sin usuario
  begin
    perform public.generar_periodo(c, extract(year from v_ant)::int, extract(month from v_ant)::int);
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e is not null, '5. nunca se abre un mes anterior a uno ya cerrado (quedaba trabado para siempre)');

  -- 6. Si el cierre automático falla, el jefe se entera --------------------------------------
  perform pg_temp.como(null);
  insert into public.periodos (area_id, anio, mes) values (d, extract(year from v_ant), extract(month from v_ant));
  insert into public.periodos (area_id, anio, mes, estado, cerrado_el) values (d, v_anio, v_mes, 'cerrado', now());
  perform public.cerrar_meses_vencidos();
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_jd and motivo like 'No se pudo cerrar%') = 1,
                     '6. si un mes no se puede cerrar solo, al jefe del área le llega un aviso con el motivo');
  perform public.cerrar_meses_vencidos();
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_jd and motivo like 'No se pudo cerrar%') = 1,
                     '6. el aviso no se repite cada noche si ya lo tiene sin leer');

  -- 7. Un feriado nuevo corrige los vencimientos del mes abierto ---------------------------
  perform pg_temp.como(null);
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Primer día hábil') returning id into tt_hab;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia) values (tt_hab, emp, p_e1, 'dia_habil', 1) returning id into pr_hab;
  t_hab := privado.crear_tarea_de_programacion(pr_hab, per_a);
  select vence_el into v_vence from public.tareas where id = t_hab;
  insert into public.feriados (fecha, alcance, nombre) values (v_vence, 'nacional', 'Feriado de prueba');
  perform pg_temp.ok((select vence_el from public.tareas where id = t_hab) > v_vence, '7. al cargar un feriado se corre el vencimiento de las tareas abiertas');
  delete from public.feriados where fecha = v_vence and alcance = 'nacional';
  perform pg_temp.ok((select vence_el from public.tareas where id = t_hab) = v_vence, '7. y vuelve si se borra el feriado');

  -- 8. Responsables de otra área ---------------------------------------------------------------
  e := pg_temp.error_de(u_j, format($q$select public.crear_tarea(%L, 'Para alguien de otra área', 1::smallint, false, null, %L)$q$, a, p_jb));
  perform pg_temp.ok(e is not null, '8. el jefe no asigna una tarea a alguien que no está en su área');
  e := pg_temp.error_de(u_j, format($q$select public.crear_tarea_suelta(%L, 'Suelta para otra área', %L)$q$, a, p_jb));
  perform pg_temp.ok(e is not null, '8. tampoco con la tarea suelta');
  e := pg_temp.error_de(u_j, format('insert into public.programaciones (tarea_tipo_id, responsable_id) values (%L, %L)', tt, p_jb));
  perform pg_temp.ok(e is not null, '8. ni en una programación');
  e := pg_temp.error_de(u_j, format('insert into public.programaciones (tarea_tipo_id, responsable_id, revisor_id) values (%L, %L, %L)', tt, p_e2, p_jb));
  perform pg_temp.ok(e is not null, '8. ni como revisor');
  e := pg_temp.error_de(u_j, format('insert into public.traspasos (de_id, a_id, creado_por) values (%L, %L, %L)', p_e2, p_jb, p_j));
  perform pg_temp.ok(e is not null, '8. ni como traspaso de cartera');
  e := pg_temp.error_de(u_j, format('insert into public.traspasos (de_id, a_id, creado_por) values (%L, %L, %L)', p_e2, p_s, p_j));
  perform pg_temp.ok(e is null, '8. un traspaso dentro del área sí');

  -- 9. Un empleado no revive una definición dada de baja -----------------------------------------
  insert into public.tareas_tipo (area_id, nombre, activa) values (a, 'Definición dada de baja', false) returning id into tt_baja;
  e := pg_temp.error_de(u_e1, format($q$select public.crear_tarea(%L, 'definición dada de baja', 1::smallint, true)$q$, a));
  perform pg_temp.ok(e is not null and not (select activa from public.tareas_tipo where id = tt_baja),
                     '9. un empleado no reactiva una definición que el jefe dio de baja');
  e := pg_temp.error_de(u_j, format($q$select public.crear_tarea(%L, 'definición dada de baja', 1::smallint, true)$q$, a));
  perform pg_temp.ok(e is null and (select activa from public.tareas_tipo where id = tt_baja), '9. el jefe sí la puede volver a usar');

  -- 10. La regla de la tabla (rápida) y la de las funciones dicen exactamente lo mismo.
  insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_e2, privado.hoy(), privado.hoy(), p_e1);
  declare u uuid; v_tabla text; v_func text;
  begin
    foreach u in array array[u_j, u_s, u_e1, u_e2, u_jb, u_jd] loop
      v_tabla := pg_temp.valor(u, $q$select md5(coalesce(string_agg(id::text, ',' order by id), '')) from public.tareas$q$);
      perform pg_temp.como(u);
      select md5(coalesce(string_agg(id::text, ',' order by id), '')) into v_func from public.tareas
      where privado.puede_ver_tarea(area_id, responsable_id, revisor_id, programacion_id);
      perform pg_temp.ok(v_tabla = v_func, '10. lo que se ve en la tabla es lo mismo que permiten las funciones ('
                                          || privado.nombre_persona(privado.persona_actual()) || ')');
    end loop;
  end;

  if exists (select 1 from fallas) then
    raise exception 'PRUEBAS FALLIDAS (%): %', (select count(*) from fallas), (select string_agg(prueba, ' | ' order by fallas.n) from fallas);
  end if;
  raise notice 'AUDITORÍA: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
