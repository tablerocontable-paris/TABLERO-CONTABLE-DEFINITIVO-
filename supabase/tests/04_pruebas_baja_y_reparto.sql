-- Baja de una persona y reparto de su trabajo (29/12/2026, migración "baja_y_reparto").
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
  a uuid; b uuid; emp uuid; per uuid; tt uuid; pr1 uuid; pr2 uuid; pr3 uuid;
  u_j uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_e1 uuid := gen_random_uuid();
  u_e2 uuid := gen_random_uuid(); u_e3 uuid := gen_random_uuid(); u_jb uuid := gen_random_uuid();
  p_j uuid; p_s uuid; p_e1 uuid; p_e2 uuid; p_e3 uuid; p_jb uuid;
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
  v_sig date := (make_date(extract(year from privado.hoy())::int, extract(month from privado.hoy())::int, 1) + interval '1 month')::date;
  t_pr1 uuid; t_pr2 uuid; t_pr2_sig uuid; t_suelta uuid; v_baja uuid; v_baja_s uuid; v text; e text; n int; j jsonb;
begin
  -- Datos de prueba -------------------------------------------------------------------------
  insert into public.areas (nombre) values ('Bajas A') returning id into a;
  insert into public.areas (nombre) values ('Bajas B') returning id into b;
  insert into public.empresas (nombre) values ('Empresa bajas') returning id into emp;
  insert into public.personas (nombre, correo) values ('Jefa', 'baja.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('Super', 'baja.s@parisautos.com.ar') returning id into p_s;
  insert into public.personas (nombre, correo) values ('Uno', 'baja.e1@parisautos.com.ar') returning id into p_e1;
  insert into public.personas (nombre, correo) values ('Dos', 'baja.e2@parisautos.com.ar') returning id into p_e2;
  insert into public.personas (nombre, correo) values ('Tres', 'baja.e3@parisautos.com.ar') returning id into p_e3;
  insert into public.personas (nombre, correo) values ('Jefe B', 'baja.jb@parisautos.com.ar') returning id into p_jb;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 30), (p_s, a, 'supervisor', p_j, privado.hoy() - 30),
    (p_e1, a, 'empleado', p_s, privado.hoy() - 30), (p_e2, a, 'empleado', p_j, privado.hoy() - 30),
    (p_e3, a, 'empleado', p_s, privado.hoy() - 30), (p_jb, b, 'jefe', null, privado.hoy() - 30);
  insert into auth.users (id, email) values (u_j, 'baja.j@parisautos.com.ar'), (u_s, 'baja.s@parisautos.com.ar'),
    (u_e1, 'baja.e1@parisautos.com.ar'), (u_e2, 'baja.e2@parisautos.com.ar'), (u_e3, 'baja.e3@parisautos.com.ar'),
    (u_jb, 'baja.jb@parisautos.com.ar');

  insert into public.tareas_tipo (area_id, nombre) values (a, 'Conciliación prueba baja') returning id into tt;
  -- Uno hace pr1 (lo revisa Dos) y pr3 (sin revisor); Dos hace pr2 y lo revisa Uno.
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, revisor_id, referencia) values (tt, emp, p_e1, p_e2, 'Banco 1') returning id into pr1;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, revisor_id, referencia) values (tt, emp, p_e2, p_e1, 'Banco 2') returning id into pr2;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, referencia) values (tt, emp, p_e1, 'Banco 3') returning id into pr3;
  perform public.generar_periodo(a, v_anio, v_mes);
  select id into per from public.periodos where area_id = a and anio = v_anio and mes = v_mes;
  select id into t_pr1 from public.tareas where programacion_id = pr1 and periodo_id = per;
  select id into t_pr2 from public.tareas where programacion_id = pr2 and periodo_id = per;
  insert into public.tareas (periodo_id, area_id, nombre, responsable_id, origen) values (per, a, 'Suelta de Uno', p_e1, 'suelta') returning id into t_suelta;
  -- Uno recibe la cartera de Tres desde hace 5 días y la reemplaza en una ausencia que viene.
  insert into public.traspasos (de_id, a_id, desde) values (p_e3, p_e1, privado.hoy() - 5);
  insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_e3, privado.hoy() + 7, privado.hoy() + 9, p_e1);

  -- 1. Quién da la baja --------------------------------------------------------------------------
  e := pg_temp.error_de(u_s, format('select public.dar_de_baja(%L, %L)', p_e1, a));
  perform pg_temp.ok(e is not null, '1. un supervisor no da bajas');
  e := pg_temp.error_de(u_jb, format('select public.dar_de_baja(%L, %L)', p_e1, a));
  perform pg_temp.ok(e is not null, '1. el jefe de otra área no da bajas acá');
  e := pg_temp.error_de(u_j, format('select public.dar_de_baja(%L, %L)', p_jb, a));
  perform pg_temp.ok(e is not null, '1. no se da de baja a alguien que no está en el área');

  -- 2. La baja ------------------------------------------------------------------------------------
  v := pg_temp.valor(u_j, format('select public.dar_de_baja(%L, %L)', p_e1, a));
  perform pg_temp.ok(v is not null and v not like 'ERROR%', '2. la jefa da de baja a Uno (' || coalesce(v, 'nada') || ')');
  v_baja := v::uuid;
  perform pg_temp.ok((select hasta from public.membresias where persona_id = p_e1 and area_id = a) = privado.hoy(), '2. su membresía termina hoy');
  perform pg_temp.ok(not (select activa from public.personas where id = p_e1), '2. ya no puede entrar');
  perform pg_temp.ok((select rol = 'empleado' and jefe_directo_id = p_s and dada_por = p_j and repartida_el is null
                      from public.bajas where id = v_baja), '2. la baja guarda rol, jefe directo y quién la dio');

  -- 3. Aviso -------------------------------------------------------------------------------------
  perform pg_temp.ok(exists (select 1 from public.avisos where persona_id = p_s and baja_id = v_baja and pide_correo),
                     '3. el jefe directo (Super) recibe el aviso, marcado para correo');
  perform pg_temp.ok(not exists (select 1 from public.avisos where persona_id = p_j and baja_id = v_baja), '3. quien dio la baja no se avisa a sí misma');
  perform pg_temp.ok(not exists (select 1 from public.avisos where persona_id in (p_e2, p_e3, p_jb, p_e1) and baja_id = v_baja),
                     '3. ni los compañeros, ni otra área, ni quien se fue');
  v := (select motivo from public.avisos where persona_id = p_s and baja_id = v_baja);
  perform pg_temp.ok(v like 'Uno dejó el área%' and v like '%1 tarea del mes%' and v like '%2 tareas mensuales%' and v like '%2 revisiones%',
                     '3. el aviso dice qué queda por repartir (' || coalesce(v, '') || ')');
  perform pg_temp.ok(pg_temp.valor(u_s, format('select count(*) from public.avisos where baja_id = %L', v_baja)) = '1', '3. Super lo ve en su Bandeja');

  -- 4. Deja de cubrir a otros -----------------------------------------------------------------------
  perform pg_temp.ok(not exists (select 1 from public.traspasos where a_id = p_e1 and (hasta is null or hasta >= privado.hoy())),
                     '4. ya no recibe la cartera de Tres');
  perform pg_temp.ok((select reemplazo_id from public.ausencias where persona_id = p_e3) is null, '4. ya no reemplaza a Tres en su ausencia');
  perform pg_temp.ok(array_length((select notas from public.bajas where id = v_baja), 1) = 2, '4. las dos cosas quedan anotadas en la baja');

  -- 5. Panel ----------------------------------------------------------------------------------------
  j := pg_temp.valor(u_j, format('select public.panel_baja(%L)::text', v_baja))::jsonb;
  perform pg_temp.ok(jsonb_array_length(j -> 'mensuales') = 2, '5. dos tareas mensuales para repartir');
  perform pg_temp.ok(jsonb_array_length((select x -> 'abiertas' from jsonb_array_elements(j -> 'mensuales') x where x ->> 'id' = pr1::text)) = 1,
                     '5. cada tarea mensual trae su tarea abierta del mes');
  perform pg_temp.ok(jsonb_array_length(j -> 'tareas') = 1 and j -> 'tareas' -> 0 ->> 'id' = t_suelta::text, '5. la tarea suelta aparece aparte');
  perform pg_temp.ok(jsonb_array_length(j -> 'revisiones') = 1 and jsonb_array_length(j -> 'revisiones_mensuales') = 1, '5. sus revisiones aparecen');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(j -> 'candidatos') x where x ->> 'persona_id' = p_e1::text)
                     and jsonb_array_length(j -> 'candidatos') = 4, '5. los candidatos son los 4 que siguen en el área');
  perform pg_temp.ok((j -> 'baja' ->> 'pendientes')::int = 5, '5. quedan 5 cosas por repartir (dio ' || coalesce(j -> 'baja' ->> 'pendientes', '?') || ')');
  perform pg_temp.ok(pg_temp.error_de(u_s, format('select public.panel_baja(%L)', v_baja)) is not null, '5. el supervisor no abre el panel');
  perform pg_temp.ok(pg_temp.error_de(u_jb, format('select public.panel_baja(%L)', v_baja)) is not null, '5. ni el jefe de otra área');
  perform pg_temp.ok(pg_temp.valor(u_j, format('select pendientes from public.bajas_del_area(%L) where id = %L', a, v_baja)) = '5',
                     '5. la lista de bajas muestra lo pendiente');
  perform pg_temp.ok(pg_temp.valor(u_e2, 'select count(*) from public.bajas') = '0', '5. un empleado no ve las bajas');
  perform pg_temp.ok(pg_temp.valor(u_j, 'select count(*) from public.bajas') = '1', '5. la jefa sí');

  -- 6. Mientras no se reparte, el mes nuevo se arma igual y nada se pierde.
  perform privado.generar_periodo_interno(a, extract(year from v_sig)::int, extract(month from v_sig)::int);
  j := pg_temp.valor(u_j, format('select public.panel_baja(%L)::text', v_baja))::jsonb;
  perform pg_temp.ok(jsonb_array_length((select x -> 'abiertas' from jsonb_array_elements(j -> 'mensuales') x where x ->> 'id' = pr1::text)) = 2,
                     '6. la tarea del mes siguiente también aparece para repartir');
  perform pg_temp.ok(jsonb_array_length(j -> 'revisiones') = 2, '6. y la revisión del mes siguiente');
  select id into t_pr2_sig from public.tareas where programacion_id = pr2 and id <> t_pr2;

  -- 7. Repartir: reglas --------------------------------------------------------------------------
  e := pg_temp.error_de(u_s, format($q$select public.repartir_baja(%L, '[{"que":"tarea","id":"%s","a":"%s"}]')$q$, v_baja, t_suelta, p_e3));
  perform pg_temp.ok(e is not null, '7. el supervisor no reparte');
  e := pg_temp.error_de(u_j, format($q$select public.repartir_baja(%L, '[{"que":"tarea","id":"%s","a":"%s"},{"que":"programacion","id":"%s","a":"%s"}]')$q$,
                                    v_baja, t_suelta, p_e3, pr1, p_e2));
  perform pg_temp.ok(e like '%revisa%', '7. no se asigna una tarea a quien la revisa (' || coalesce(e, 'sin error') || ')');
  perform pg_temp.ok((select responsable_id from public.tareas where id = t_suelta) = p_e1, '7. todo o nada: la suelta no se movió');
  e := pg_temp.error_de(u_j, format($q$select public.repartir_baja(%L, '[{"que":"tarea","id":"%s","a":"%s"}]')$q$, v_baja, t_suelta, p_e1));
  perform pg_temp.ok(e is not null, '7. no se asigna a quien se fue');
  e := pg_temp.error_de(u_j, format($q$select public.repartir_baja(%L, '[{"que":"tarea","id":"%s","a":"%s"}]')$q$, v_baja, t_suelta, p_jb));
  perform pg_temp.ok(e is not null, '7. ni a alguien de otra área');
  e := pg_temp.error_de(u_j, format($q$select public.repartir_baja(%L, '[{"que":"revision_tarea","id":"%s","a":"%s"}]')$q$, v_baja, t_pr2, p_e2));
  perform pg_temp.ok(e is not null, '7. nadie se revisa a sí mismo');
  e := pg_temp.error_de(u_j, format($q$select public.repartir_baja(%L, '[]')$q$, v_baja));
  perform pg_temp.ok(e is not null, '7. una lista vacía no hace nada');

  -- 8. Repartir en bloque -----------------------------------------------------------------------------
  v := pg_temp.valor(u_j, format($q$select public.repartir_baja(%L, '[
      {"que":"programacion","id":"%s","a":"%s"},
      {"que":"programacion","id":"%s","a":"%s"},
      {"que":"tarea","id":"%s","a":"%s"},
      {"que":"revision_tarea","id":"%s","a":"%s"},
      {"que":"revision_tarea","id":"%s","a":"%s"},
      {"que":"revision_programacion","id":"%s","a":"%s"}]')$q$,
      v_baja, pr1, p_e3, pr3, p_e3, t_suelta, p_e3, t_pr2, p_s, t_pr2_sig, p_s, pr2, p_j));
  perform pg_temp.ok(v = '0', '8. repartido todo de una vez, queda 0 (dio ' || coalesce(v, 'nada') || ')');
  perform pg_temp.ok((select responsable_id from public.programaciones where id = pr1) = p_e3
                     and (select responsable_id from public.programaciones where id = pr3) = p_e3, '8. las tareas mensuales pasan a Tres');
  perform pg_temp.ok(not exists (select 1 from public.tareas where programacion_id in (pr1, pr3) and responsable_id = p_e1),
                     '8. con sus tareas abiertas de los dos meses');
  perform pg_temp.ok((select responsable_id from public.tareas where id = t_suelta) = p_e3, '8. la suelta también');
  perform pg_temp.ok((select revisor_id from public.tareas where id = t_pr2) = p_s, '8. la revisión del mes pasa a Super');
  perform pg_temp.ok((select revisor_id from public.programaciones where id = pr2) = p_j, '8. la revisión mensual a la jefa');
  perform pg_temp.ok((select count(*) from public.reasignaciones_baja where baja_id = v_baja and por_id = p_j) = 6, '8. el historial del reparto tiene las 6');
  perform pg_temp.ok((select repartida_el is not null from public.bajas where id = v_baja), '8. la baja queda repartida');
  v := (select motivo from public.avisos where persona_id = p_e3 and baja_id = v_baja);
  perform pg_temp.ok(v = 'Te pasaron 3 tareas de Uno, que dejó el área. Lo repartió Jefa.', '8. Tres recibe un solo aviso (' || coalesce(v, 'ninguno') || ')');
  perform pg_temp.ok(exists (select 1 from public.avisos where persona_id = p_s and baja_id = v_baja and motivo like 'Te pasaron 2 revisiones%'),
                     '8. Super recibe el aviso de la revisión');
  perform pg_temp.ok(not exists (select 1 from public.avisos where persona_id = p_j and baja_id = v_baja), '8. la jefa no se avisa a sí misma');
  e := pg_temp.error_de(u_j, format($q$select public.repartir_baja(%L, '[{"que":"tarea","id":"%s","a":"%s"}]')$q$, v_baja, t_suelta, p_e2));
  perform pg_temp.ok(e like '%ya no está a cargo%', '8. lo ya repartido no se reparte dos veces');
  begin
    update public.reasignaciones_baja set a_id = p_e2 where baja_id = v_baja;
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e is not null, '8. el historial del reparto no se edita');

  -- 9. Baja de un supervisor: sus personas a cargo ------------------------------------------------------
  v := pg_temp.valor(u_j, format('select public.dar_de_baja(%L, %L)', p_s, a));
  v_baja_s := v::uuid;
  j := pg_temp.valor(u_j, format('select public.panel_baja(%L)::text', v_baja_s))::jsonb;
  perform pg_temp.ok(jsonb_array_length(j -> 'a_cargo') = 1 and j -> 'a_cargo' -> 0 ->> 'persona_id' = p_e3::text, '9. Tres queda sin jefe directo para asignar');
  e := pg_temp.error_de(u_j, format($q$select public.repartir_baja(%L, '[{"que":"persona_a_cargo","id":"%s","a":"%s"}]')$q$, v_baja_s, p_e3, p_e2));
  perform pg_temp.ok(e like '%no es supervisor ni jefe%', '9. un empleado no queda a cargo de otro');
  v := pg_temp.valor(u_j, format($q$select public.repartir_baja(%L, '[{"que":"persona_a_cargo","id":"%s","a":"%s"},{"que":"revision_tarea","id":"%s","a":"%s"},{"que":"revision_tarea","id":"%s","a":"%s"}]')$q$,
                                 v_baja_s, p_e3, p_j, t_pr2, p_j, t_pr2_sig, p_j));
  perform pg_temp.ok(v = '0', '9. Tres pasa a depender de la jefa y la revisión vuelve a la jefa (dio ' || coalesce(v, 'nada') || ')');
  perform pg_temp.ok((select jefe_directo_id from public.membresias where persona_id = p_e3 and area_id = a and hasta is null) = p_j, '9. jefe directo cambiado');

  -- 10. Baja sin nada a cargo: queda repartida sola.
  update public.programaciones set revisor_id = null where id = pr1;
  update public.tareas set revisor_id = null where programacion_id = pr1;
  update public.programaciones set responsable_id = p_e3 where id = pr2;
  update public.tareas set responsable_id = p_e3 where programacion_id = pr2;
  v := pg_temp.valor(u_j, format('select public.dar_de_baja(%L, %L)', p_e2, a));
  perform pg_temp.ok((select repartida_el is not null from public.bajas where id = v::uuid), '10. sin nada a cargo, la baja queda repartida al darla');

  -- 11. Correo: preparado y apagado ------------------------------------------------------------------
  perform pg_temp.ok(pg_temp.error_de(u_j, 'select * from public.correos_por_enviar()') is not null, '11. la pantalla no puede leer la cola de correo');
  perform pg_temp.ok((select count(*) from public.correos_por_enviar()) = 0, '11. con el correo apagado no sale nada');
  update public.ajustes_correo set activo = true;
  n := (select count(*) from public.correos_por_enviar() c where c.para = 'baja.s@parisautos.com.ar');
  perform pg_temp.ok(n = 0, '11. a quien ya no está activo no le llega (Super se fue)');
  n := (select count(*) from public.correos_por_enviar() c where c.para = 'baja.e3@parisautos.com.ar');
  perform pg_temp.ok(n >= 1, '11. encendido, sale el aviso de Tres');
  perform public.marcar_correo_enviado((select c.aviso_id from public.correos_por_enviar() c where c.para = 'baja.e3@parisautos.com.ar' limit 1));
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_e3 and enviado_correo_el is not null) = 1, '11. queda marcado como enviado');
  update public.ajustes_correo set activo = false;
  perform pg_temp.ok(pg_temp.error_de(u_j, 'update public.ajustes_correo set activo = true') is not null, '11. nadie lo enciende desde la pantalla');

  -- 12. Si la persona vuelve, su baja vieja no queda pendiente.
  perform pg_temp.como(u_j);
  perform public.dar_de_alta('Uno', 'baja.e1@parisautos.com.ar', a, 'empleado', p_j);
  perform pg_temp.ok(pg_temp.valor(u_j, format('select volvio::text || pendientes from public.bajas_del_area(%L) where id = %L', a, v_baja)) = 'true0',
                     '12. si vuelve, la baja figura como "volvió" y sin pendientes');

  if exists (select 1 from fallas) then
    raise exception 'PRUEBAS FALLIDAS (%): %', (select count(*) from fallas), (select string_agg(prueba, ' | ' order by fallas.n) from fallas);
  end if;
  raise notice 'BAJAS: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
