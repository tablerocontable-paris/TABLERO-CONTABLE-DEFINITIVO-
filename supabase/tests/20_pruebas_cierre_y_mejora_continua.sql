-- Cierre y mejora continua (31/12/2026, brainstorming, vale: "vamos con todas"): duración del cierre por empresa, tareas
-- después del cierre, estándar contra real, instructivo verificado, Ordenar la semana, Kaizen medido y objetivos del área.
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
/** Pone una tarea como terminada en una fecha (solo para armar el caso). */
create function pg_temp.terminar(p_tarea uuid, p_cuando timestamptz, p_en_cero boolean default false) returns void language sql as $$
  update public.tareas set estado = 'terminada', resultado = case when p_en_cero then 'en_cero'::public.resultado_tarea else 'con_movimiento' end,
    motivo_en_cero = case when p_en_cero then 'Sin movimiento' end, terminada_el = p_cuando where id = p_tarea
$$;

do $$
declare
  a uuid; emp uuid; p_j uuid; p_s uuid; p_e uuid; e text; v text; n int;
  u_j uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_e uuid := gen_random_uuid();
  tt_cierre uuid; tt_cero uuid; tt_nadie uuid; tt_instr uuid; pr_cierre uuid; pr_despues uuid; pr_cero uuid; pr_nadie uuid; pr_instr uuid;
  per0 uuid; per1 uuid; per2 uuid; per3 uuid; t uuid; mej uuid; obj uuid;
  m0 date := date_trunc('month', privado.hoy())::date;
begin
  insert into public.areas (nombre) values ('Mejora A') returning id into a;
  insert into public.empresas (nombre) values ('Empresa mejora') returning id into emp;
  insert into public.personas (nombre, correo) values ('MJ', 'mejora.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('MS', 'mejora.s@parisautos.com.ar') returning id into p_s;
  insert into public.personas (nombre, correo) values ('ME', 'mejora.e@parisautos.com.ar') returning id into p_e;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 200), (p_s, a, 'supervisor', p_j, privado.hoy() - 200), (p_e, a, 'empleado', p_s, privado.hoy() - 200);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
    (u_j, 'mejora.j@parisautos.com.ar', '', now()), (u_s, 'mejora.s@parisautos.com.ar', '', now()), (u_e, 'mejora.e@parisautos.com.ar', '', now());

  insert into public.tareas_tipo (area_id, nombre, tipo, minutos_estandar) values (a, 'Cierre contable', 'cierre', 60) returning id into tt_cierre;
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Facturación de objetivos') returning id into tt_cero;
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Control que nadie hace') returning id into tt_nadie;
  insert into public.tareas_tipo (area_id, nombre, instructivo) values (a, 'Tarea con instructivo', 'Paso a paso') returning id into tt_instr;
  update public.tareas_tipo set creada_el = now() - interval '200 days' where area_id = a;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla) values (tt_cierre, emp, p_e, 'cierre_empresa') returning id into pr_cierre;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dias_despues, referencia) values (tt_cierre, emp, p_e, 'cierre_empresa', 2, 'reporte a fábrica') returning id into pr_despues;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt_cero, emp, p_e) returning id into pr_cero;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt_nadie, emp, p_e) returning id into pr_nadie;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt_instr, emp, p_e) returning id into pr_instr;
  for n in reverse 3..0 loop
    perform privado.generar_periodo_interno(a, extract(year from m0 - make_interval(months => n))::int, extract(month from m0 - make_interval(months => n))::int);
  end loop;
  select id into per0 from public.periodos where area_id = a and make_date(anio, mes, 1) = m0;
  select id into per1 from public.periodos where area_id = a and make_date(anio, mes, 1) = (m0 - interval '1 month')::date;
  select id into per2 from public.periodos where area_id = a and make_date(anio, mes, 1) = (m0 - interval '2 month')::date;
  select id into per3 from public.periodos where area_id = a and make_date(anio, mes, 1) = (m0 - interval '3 month')::date;

  -- 1. Tareas después del cierre -----------------------------------------------------------------------------
  insert into public.cierres_empresa (periodo_id, empresa_id, fecha_estimada) values (per1, emp, (m0 - interval '1 month')::date + 19);
  perform pg_temp.ok((select vence_el from public.tareas where programacion_id = pr_despues and periodo_id = per1)
                     = privado.habil_siguiente((m0 - interval '1 month')::date + 21, 'san_luis'),
    '1. una tarea "2 días después del cierre" vence el hábil siguiente a 2 días de la fecha de cierre');
  perform pg_temp.ok((select vence_el from public.tareas where programacion_id = pr_cierre and periodo_id = per1)
                     = privado.habil_anterior((m0 - interval '1 month')::date + 19, 'san_luis'),
    '1. la del día del cierre sigue igual');
  begin
    update public.programaciones set dias_antes = 1 where id = pr_despues; e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e is not null, '1. no se cargan días antes y después a la vez');

  -- 2. Duración del cierre por empresa ------------------------------------------------------------------------------
  perform pg_temp.terminar(id, ((m0 - interval '1 month')::date + 20)::timestamp at time zone 'America/Argentina/Buenos_Aires' + interval '12 hours')
  from public.tareas where periodo_id = per1 and programacion_id in (pr_cierre, pr_despues);
  v := pg_temp.valor(u_j, format($q$select estado || '|' || dia_habil_cierre || '|' || dias_contra_estimada from public.duracion_cierres(%L, 6) where anio = %s and mes = %s$q$,
        a, extract(year from m0 - interval '1 month'), extract(month from m0 - interval '1 month')));
  perform pg_temp.ok(v = 'cerrado|' || privado.habiles_entre((m0 - interval '1 month')::date - 1, (m0 - interval '1 month')::date + 20) || '|'
                         || privado.habiles_entre((m0 - interval '1 month')::date + 19, (m0 - interval '1 month')::date + 20),
    '2. el mes pasado quedó cerrado, con su día hábil de cierre y los días contra lo estimado (' || v || ')');
  insert into public.cierres_empresa (periodo_id, empresa_id, fecha_estimada) values (per2, emp, (m0 - interval '2 month')::date + 19);
  perform pg_temp.ok(pg_temp.valor(u_j, format($q$select estado from public.duracion_cierres(%L, 6) where anio = %s and mes = %s$q$,
        a, extract(year from m0 - interval '2 month'), extract(month from m0 - interval '2 month'))) = 'atrasado',
    '2. un cierre con tareas abiertas y la fecha estimada pasada figura atrasado');
  perform pg_temp.ok(pg_temp.error_de(u_s, format('select * from public.duracion_cierres(%L)', a)) like '%la ve el jefe%',
    '2. la duración del cierre por empresa es solo para el jefe');

  -- 3. Estándar contra real ---------------------------------------------------------------------------------------------
  insert into public.tiempos (tarea_id, persona_id, inicio, fin)
  select id, p_e, now() - interval '3 hours', now() - interval '1 hour' from public.tareas where periodo_id = per1 and programacion_id = pr_cierre;
  v := pg_temp.valor(u_s, format($q$select minutos_estandar || '|' || promedio_real || '|' || desvio_pct || '|' || fuera from public.estandar_contra_real(%L, 3) where programacion_id = %L$q$, a, pr_cierre));
  perform pg_temp.ok(v = '60|120.0|100|true', '3. 120 minutos reales contra 60 de estándar: desvío de 100 %, marcado (' || coalesce(v, 'nada') || ')');
  perform pg_temp.ok(pg_temp.valor(u_e, format('select count(*) from public.estandar_contra_real(%L, 3)', a)) = '1', '3. el empleado ve lo de sus tareas');

  -- 4. Instructivo verificado -----------------------------------------------------------------------------------------------
  perform pg_temp.ok(pg_temp.error_de(u_e, format('select public.verificar_instructivo(%L, %L)', tt_instr, p_e)) is not null,
    '4. un empleado que no es dueño no lo marca revisado');
  e := pg_temp.error_de(u_j, format('select public.verificar_instructivo(%L, %L, 6)', tt_instr, p_e));
  perform pg_temp.ok(e is null and (select instructivo_dueno_id = p_e and instructivo_revisado_hasta = (privado.hoy() + interval '6 months')::date from public.tareas_tipo where id = tt_instr),
    '4. el jefe lo marca revisado por 6 meses con el empleado como dueño (' || coalesce(e, '') || ')');
  perform pg_temp.ok(pg_temp.error_de(u_e, format('select public.verificar_instructivo(%L, %L, 6)', tt_instr, p_s)) like '%dueño del instructivo lo cambian%',
    '4. el dueño no se lo pasa a otro');
  select id into t from public.tareas where programacion_id = pr_instr and periodo_id = per0;
  perform pg_temp.error_de(u_s, format($q$select public.cargar_hallazgo(%L, 'omision', 'Faltó un paso')$q$, t));
  perform pg_temp.ok((select instructivo_para_revisar like 'Hallazgo de omision%' from public.tareas_tipo where id = tt_instr), '4. un hallazgo lo marca para revisar');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_e and motivo like 'Revisá el instructivo%') = 1, '4. y le avisa al dueño');
  e := pg_temp.error_de(u_e, format('select public.verificar_instructivo(%L, %L, 3)', tt_instr, p_e));
  perform pg_temp.ok(e is null and (select instructivo_para_revisar is null from public.tareas_tipo where id = tt_instr), '4. el dueño lo revisa y se limpia la marca');
  update public.tareas_tipo set instructivo_revisado_hasta = privado.hoy() - 1 where id = tt_instr;
  perform pg_temp.ok(public.avisar_instructivos_vencidos() >= 1 and public.avisar_instructivos_vencidos() = 0, '4. al vencer avisa una sola vez');

  -- 5. Ordenar la semana ---------------------------------------------------------------------------------------------------
  perform pg_temp.terminar(id, now() - interval '20 days', true) from public.tareas where programacion_id = pr_cero and periodo_id in (per1, per2, per3);
  update public.tareas set estado = 'anulada' where programacion_id = pr_nadie and periodo_id in (per1, per2);
  perform pg_temp.ok(pg_temp.valor(u_s, format($q$select string_agg(tipo || ':' || nombre, ', ' order by tipo) from public.ordenar_la_semana(%L) where objeto_id in (%L, %L, %L)$q$, a, pr_cero, pr_nadie, pr_cierre))
                     = 'nadie_la_termina:Control que nadie hace, siempre_en_cero:Facturación de objetivos',
    '5. propone el caso que terminó en cero tres meses y el que nadie terminó');
  perform pg_temp.ok(pg_temp.valor(u_s, format($q$select count(*) from public.ordenar_la_semana(%L) where tipo = 'instructivo_sin_uso'$q$, a)) = '1',
    '5. y el instructivo que nadie abrió en tres meses');
  perform pg_temp.error_de(u_e, format('select public.leer_instructivo(%L)', tt_instr));
  perform pg_temp.ok(pg_temp.valor(u_s, format($q$select count(*) from public.ordenar_la_semana(%L) where tipo = 'instructivo_sin_uso'$q$, a)) = '0',
    '5. en cuanto alguien lo abre deja de proponerlo');
  perform pg_temp.ok(pg_temp.error_de(u_e, format('select * from public.ordenar_la_semana(%L)', a)) is not null, '5. el empleado no ve Ordenar la semana');
  perform pg_temp.ok(pg_temp.error_de(u_s, format($q$select public.decidir_seiri(%L, 'siempre_en_cero', %L, 'quitar')$q$, a, pr_cero)) like '%lo hace el jefe%',
    '5. quitar un caso es del jefe');
  e := pg_temp.error_de(u_s, format($q$select public.decidir_seiri(%L, 'siempre_en_cero', %L, 'mantener')$q$, a, pr_cero));
  perform pg_temp.ok(e is null and pg_temp.valor(u_s, format($q$select count(*) from public.ordenar_la_semana(%L) where objeto_id = %L$q$, a, pr_cero)) = '0',
    '5. el supervisor lo mantiene y no vuelve a aparecer (' || coalesce(e, '') || ')');
  e := pg_temp.error_de(u_j, format($q$select public.decidir_seiri(%L, 'nadie_la_termina', %L, 'quitar')$q$, a, pr_nadie));
  perform pg_temp.ok(e is null and (select not activa from public.programaciones where id = pr_nadie), '5. el jefe quita el caso que nadie hace (' || coalesce(e, '') || ')');

  -- 6. Kaizen medido ---------------------------------------------------------------------------------------------------------
  insert into public.mejoras (area_id, propuesta_por, titulo) values (a, p_e, 'Plantilla del cierre') returning id into mej;
  perform pg_temp.ok(pg_temp.error_de(u_e, format('select public.atar_mejora(%L, array[%L]::uuid[])', mej, tt_cierre)) is not null, '6. el empleado no ata tareas a una mejora');
  perform pg_temp.ok(pg_temp.valor(u_s, format('select public.atar_mejora(%L, array[%L]::uuid[])', mej, tt_cierre)) = '1', '6. el supervisor la ata al cierre');
  update public.mejoras set estado = 'adoptada' where id = mej;
  perform pg_temp.ok((select adoptada_el is not null from public.mejoras where id = mej), '6. al adoptarla queda la fecha');
  update public.mejoras set adoptada_el = now() - interval '15 days' where id = mej;
  -- Antes: la del mes pasado con 120 min (terminada hace más de 15 días). Después: la de este mes con 30 min.
  update public.tareas set terminada_el = now() - interval '40 days' where programacion_id = pr_cierre and periodo_id = per1;
  select id into t from public.tareas where programacion_id = pr_cierre and periodo_id = per0;
  insert into public.tiempos (tarea_id, persona_id, inicio, fin) values (t, p_e, now() - interval '2 hours', now() - interval '90 minutes');
  perform pg_temp.terminar(t, now() - interval '1 day');
  v := pg_temp.valor(u_s, format($q$select antes_tareas || '|' || antes_minutos || '|' || despues_tareas || '|' || despues_minutos from public.impacto_mejora(%L)$q$, mej));
  perform pg_temp.ok(v = '2|120.0|1|30.0', '6. compara tareas y minutos antes y después de adoptarla (' || coalesce(v, 'nada') || ')');

  -- 7. Objetivos del área ----------------------------------------------------------------------------------------------------
  perform pg_temp.ok(pg_temp.error_de(u_s, format($q$select public.guardar_objetivo(%L, %s::smallint, %s::smallint, 'hallazgos', null, 0)$q$,
      a, extract(year from privado.hoy()), extract(quarter from privado.hoy()))) like '%los fija el jefe%', '7. el supervisor no fija objetivos');
  v := pg_temp.valor(u_j, format($q$select public.guardar_objetivo(%L, %s::smallint, %s::smallint, 'hallazgos', null, 0, 'Cero hallazgos')$q$,
      a, extract(year from privado.hoy()), extract(quarter from privado.hoy())));
  perform pg_temp.ok(v not like 'ERROR%', '7. el jefe fija cero hallazgos en el trimestre (' || v || ')');
  perform pg_temp.ok(pg_temp.error_de(u_j, format($q$select public.guardar_objetivo(%L, %s::smallint, %s::smallint, 'vencidas_pct', null, 150)$q$,
      a, extract(year from privado.hoy()), extract(quarter from privado.hoy()))) like '%porcentaje%', '7. un porcentaje no pasa de 100');
  v := pg_temp.valor(u_s, format($q$select actual || '|' || cumple from public.avance_objetivos(%L, %s::smallint, %s::smallint) where indicador = 'hallazgos'$q$,
      a, extract(year from privado.hoy()), extract(quarter from privado.hoy())));
  perform pg_temp.ok(v = '1|false', '7. el avance cuenta el hallazgo del trimestre y no se cumple (' || coalesce(v, 'nada') || ')');
  perform pg_temp.ok(pg_temp.error_de(u_e, format($q$select * from public.avance_objetivos(%L, 2026::smallint, 4::smallint)$q$, a)) is not null, '7. el empleado no ve los objetivos');
end $$;

do $$ begin raise notice 'CIERRE Y MEJORA CONTINUA: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
