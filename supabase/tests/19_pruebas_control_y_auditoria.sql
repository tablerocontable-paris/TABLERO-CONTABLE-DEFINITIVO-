-- Control y auditoría (31/12/2026, brainstorming, vale: "vamos con todas"): firma que se cae si cambian los números,
-- tolerancia de la conciliación, nivel de riesgo, evidencia obligatoria, revisión por muestreo, hallazgos con
-- tendencia, cinco porqués y partidas abiertas de la conciliación. Corre dentro de una transacción que se deshace al final.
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
  a uuid; emp uuid; per uuid; p_j uuid; p_s uuid; p_e uuid; e text; v text;
  u_j uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_e uuid := gen_random_uuid();
  tt_c uuid; tt_a uuid; pr_c uuid; pr_c2 uuid; pr_a uuid; t1 uuid; t2 uuid; t3 uuid; m uuid; an uuid; mej uuid;
  per1 uuid; per2 uuid; t_m1 uuid; t_m2 uuid; t_m3 uuid; n int;
  tt_b uuid; pr_b uuid; tb1 uuid; tb0 uuid; pa_dep uuid; pa_viejo uuid;
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
begin
  insert into public.areas (nombre) values ('Control A') returning id into a;
  insert into public.empresas (nombre) values ('Empresa control') returning id into emp;
  insert into public.personas (nombre, correo) values ('CJ', 'control.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('CS', 'control.s@parisautos.com.ar') returning id into p_s;
  insert into public.personas (nombre, correo) values ('CE', 'control.e@parisautos.com.ar') returning id into p_e;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 30), (p_s, a, 'supervisor', p_j, privado.hoy() - 30), (p_e, a, 'empleado', p_s, privado.hoy() - 30);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
    (u_j, 'control.j@parisautos.com.ar', '', now()), (u_s, 'control.s@parisautos.com.ar', '', now()), (u_e, 'control.e@parisautos.com.ar', '', now());

  insert into public.tareas_tipo (area_id, nombre, tipo) values (a, 'Conciliación de control', 'conciliacion') returning id into tt_c;
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Asiento de control') returning id into tt_a;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, referencia) values (tt_c, emp, p_e, 'Banco 1') returning id into pr_c;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, referencia) values (tt_c, emp, p_e, 'Banco 2') returning id into pr_c2;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt_a, emp, p_e) returning id into pr_a;
  perform privado.generar_periodo_interno(a, v_anio, v_mes);
  select id into per from public.periodos where area_id = a and anio = v_anio and mes = v_mes;
  select id into t1 from public.tareas where programacion_id = pr_c;
  select id into t2 from public.tareas where programacion_id = pr_c2;
  select id into t3 from public.tareas where programacion_id = pr_a;

  -- 1. Ajustes del área: solo el jefe ------------------------------------------------------------------------
  perform pg_temp.ok(pg_temp.error_de(u_s, format('select public.guardar_ajustes_area(%L, 100, 10::smallint)', a)) is not null,
    '1. un supervisor no cambia los ajustes del área');
  perform pg_temp.ok(pg_temp.error_de(u_j, format('select public.guardar_ajustes_area(%L, -1, 10::smallint)', a)) like '%desde 0%',
    '1. la tolerancia no puede ser negativa');
  perform pg_temp.ok(pg_temp.error_de(u_j, format('select public.guardar_ajustes_area(%L, 100, 101::smallint)', a)) like '%0 a 100%',
    '1. el porcentaje de muestreo va de 0 a 100');
  e := pg_temp.error_de(u_j, format('select public.guardar_ajustes_area(%L, 100, 0::smallint)', a));
  perform pg_temp.ok(e is null, '1. el jefe fija tolerancia de $ 100 y muestreo apagado (' || coalesce(e, '') || ')');
  perform pg_temp.ok(pg_temp.valor(u_e, format('select tolerancia_conciliacion from public.ajustes_area where area_id = %L', a)) = '100.00',
    '1. cualquiera del área ve los ajustes');

  -- 2. Tolerancia de la conciliación -------------------------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('select public.guardar_conciliacion(%L, 1000, 950)', t1));
  perform pg_temp.ok(e is null, '2. el empleado carga una diferencia de $ 50');
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t1));
  perform pg_temp.ok(e is null and (select estado from public.tareas where id = t1) = 'terminada',
    '2. dentro de la tolerancia termina sin explicación (' || coalesce(e, '') || ')');
  perform pg_temp.error_de(u_e, format('select public.guardar_conciliacion(%L, 1000, 850)', t2));
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t2));
  perform pg_temp.ok(e like '%supera la tolerancia de $ 100,00%', '2. con $ 150 de diferencia pide explicar las partidas (' || coalesce(e, 'pasó') || ')');
  -- La definición puede tener su propia tolerancia (0 = toda diferencia se explica).
  e := pg_temp.error_de(u_s, format($q$select public.guardar_tarea_tipo(%L, null, 1::smallint, null, null, true, false, '{}', null, null, null, null, 200)$q$, tt_c));
  perform pg_temp.ok(e is null, '2. el supervisor le pone $ 200 de tolerancia a la definición (' || coalesce(e, '') || ')');
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t2));
  perform pg_temp.ok(e is null, '2. con la tolerancia propia de la definición, $ 150 termina (' || coalesce(e, '') || ')');
  perform pg_temp.error_de(u_s, format($q$select public.guardar_tarea_tipo(%L, null, 1::smallint, null, null, true, false, '{}', null, null, null, null, -1)$q$, tt_c));
  perform pg_temp.ok((select tolerancia is null from public.tareas_tipo where id = tt_c), '2. una tolerancia negativa vuelve a la del área');

  -- 3. Riesgo: lo fija el jefe; alto = doble firma, evidencia y tolerancia cero ------------------------------------------
  e := pg_temp.error_de(u_s, format($q$select public.guardar_tarea_tipo(%L, null, 1::smallint, null, null, true, false, '{}', null, 'alto')$q$, tt_a));
  perform pg_temp.ok(e like '%lo fija el jefe%', '3. un supervisor no cambia el riesgo (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_j, format($q$select public.guardar_tarea_tipo(%L, null, 1::smallint, null, null, true, false, '{}', null, 'alto')$q$, tt_a));
  perform pg_temp.ok(e is null and (select riesgo = 'alto' and doble_firma from public.tareas_tipo where id = tt_a),
    '3. el jefe la pone en riesgo alto y la definición pasa a doble firma (' || coalesce(e, '') || ')');
  perform pg_temp.ok((select not doble_firma from public.tareas where id = t3), '3. (la tarea del mes había nacido sin doble firma)');
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t3));
  perform pg_temp.ok(e like '%riesgo alto%Evidencia%', '3. riesgo alto no termina sin evidencia (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_e, format($q$select public.guardar_evidencia(%L, null, 'AS-1001')$q$, t3));
  perform pg_temp.ok(e is null, '3. el empleado carga el asiento de Quiter (' || coalesce(e, '') || ')');
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t3));
  perform pg_temp.ok(e is null and (select estado = 'en_revision' and doble_firma and revisor_id = p_s from public.tareas where id = t3),
    '3. y pasa sola a revisión con su supervisor, aunque la tarea no tenía doble firma (' || coalesce(e, '') || ')');

  -- 4. La firma se cae si cambian los números ---------------------------------------------------------------------------
  e := pg_temp.error_de(u_s, format('select public.revisar_tarea(%L, true)', t3));
  perform pg_temp.ok(e is null and (select count(*) from public.firmas where tarea_id = t3) = 2, '4. el supervisor aprueba: dos firmas');
  perform pg_temp.error_de(u_e, format($q$select public.reabrir_tarea(%L, 'corrijo el asiento')$q$, t3));
  e := pg_temp.error_de(u_e, format($q$select public.guardar_evidencia(%L, null, 'AS-1002')$q$, t3));
  perform pg_temp.ok(e is null and (select count(*) from public.firmas_anuladas where tarea_id = t3) = 2,
    '4. al cambiar el asiento después de firmar, se caen las dos firmas (' || coalesce(e, '') || ')');
  perform pg_temp.ok((select count(*) from public.avisos where tarea_id = t3 and persona_id = p_s and motivo like 'Se cayó tu firma%') = 1,
    '4. y se le avisa al que firmó la revisión');
  perform pg_temp.ok((select count(*) from public.avisos where tarea_id = t3 and persona_id = p_e and motivo like 'Se cayó tu firma%') = 0,
    '4. a quien hizo el cambio no se le avisa su propio cambio');
  perform pg_temp.ok(pg_temp.error_de(u_j, format('delete from public.firmas_anuladas where tarea_id = %L', t3)) is not null,
    '4. una firma anulada no se borra');
  -- Conciliación: si cambia un saldo, también.
  update public.tareas_tipo set doble_firma = true where id = tt_c;
  perform pg_temp.error_de(u_e, format($q$select public.reabrir_tarea(%L, 'reviso')$q$, t1));
  update public.tareas set doble_firma = true where id = t1;
  perform pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t1));
  perform pg_temp.error_de(u_s, format('select public.revisar_tarea(%L, true)', t1));
  perform pg_temp.error_de(u_e, format($q$select public.reabrir_tarea(%L, 'cambia el extracto')$q$, t1));
  perform pg_temp.error_de(u_e, format('select public.guardar_conciliacion(%L, 1000, 990)', t1));
  perform pg_temp.ok((select count(*) from public.firmas_anuladas where tarea_id = t1) = 2, '4. si cambia un saldo de la conciliación firmada, las firmas se caen');
  perform pg_temp.error_de(u_e, format($q$select public.guardar_conciliacion(%L, 1000, 990, 'sin cambios')$q$, t1));
  perform pg_temp.ok((select count(*) from public.firmas_anuladas where tarea_id = t1) = 2, '4. cambiar solo la explicación no toca las firmas');
  perform pg_temp.ok(pg_temp.valor(u_e, format('select count(*) from public.firmas_anuladas where tarea_id = %L', t1)) = '2', '4. quien tiene la tarea ve las firmas anuladas');

  -- 5. Evidencia obligatoria por definición ------------------------------------------------------------------------------
  perform pg_temp.error_de(u_j, format($q$select public.guardar_tarea_tipo(%L, null, 1::smallint, null, null, true, true, '{}', null, 'medio', true, true)$q$, tt_c));
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t1));
  perform pg_temp.ok(e like '%ruta del archivo del papel de trabajo%', '5. pide la ruta del papel de trabajo (' || coalesce(e, 'pasó') || ')');
  perform pg_temp.error_de(u_e, format($q$select public.guardar_evidencia(%L, '\\servidor\contable\conc.xlsx', null)$q$, t1));
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t1));
  perform pg_temp.ok(e like '%asiento de Quiter%', '5. y el asiento (' || coalesce(e, 'pasó') || ')');
  perform pg_temp.error_de(u_e, format($q$select public.guardar_evidencia(%L, '\\servidor\contable\conc.xlsx', 'AS-77')$q$, t1));
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t1));
  perform pg_temp.ok(e is null, '5. con las dos termina (' || coalesce(e, '') || ')');
  e := pg_temp.error_de(u_j, format($q$select public.guardar_evidencia(%L, repeat('x', 600), null)$q$, t2));
  perform pg_temp.ok(e is not null, '5. una ruta demasiado larga se rechaza');

  -- 6. Revisión por muestreo ---------------------------------------------------------------------------------------------
  perform pg_temp.ok(privado.elegir_muestras(now() - interval '1 day', now() + interval '1 minute') = 0, '6. con el muestreo en 0 % no elige ninguna');
  perform pg_temp.error_de(u_j, format('select public.guardar_ajustes_area(%L, 100, 100::smallint)', a));
  n := privado.elegir_muestras(now() - interval '1 day', now() + interval '1 minute');
  perform pg_temp.ok(n >= 1 and exists (select 1 from public.muestreos where tarea_id = t2 and revisor_id = p_s),
    '6. con 100 % elige las terminadas y la revisa el superior del responsable (' || n || ')');
  perform pg_temp.ok(privado.elegir_muestras(now() - interval '1 day', now() + interval '1 minute') = 0, '6. una tarea no se elige dos veces');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_s and tarea_id = t2 and motivo like 'Revisión por muestreo%') = 1,
    '6. quien revisa recibe el aviso');
  select id into m from public.muestreos where tarea_id = t2;
  perform pg_temp.ok(pg_temp.error_de(u_e, format($q$select public.registrar_muestreo(%L, 'sin_observaciones')$q$, m)) is not null,
    '6. quien hizo la tarea no revisa su muestra');
  perform pg_temp.ok(pg_temp.valor(u_e, format('select count(*) from public.muestreos where id = %L', m)) = '0', '6. ni la ve');
  perform pg_temp.ok(pg_temp.error_de(u_s, format($q$select public.registrar_muestreo(%L, 'con_observaciones')$q$, m)) like '%qué observaste%',
    '6. con observaciones pide escribirlas');
  e := pg_temp.error_de(u_s, format($q$select public.registrar_muestreo(%L, 'con_observaciones', 'Falta el extracto del banco')$q$, m));
  perform pg_temp.ok(e is null and (select resultado = 'con_observaciones' and revisada_por = p_s from public.muestreos where id = m),
    '6. el supervisor registra el resultado (' || coalesce(e, '') || ')');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_e and tarea_id = t2 and motivo like '%muestreo%observaciones%') = 1,
    '6. y se le avisa al responsable');
  perform pg_temp.ok(pg_temp.error_de(u_j, format($q$select public.registrar_muestreo(%L, 'sin_observaciones')$q$, m)) like '%ya está revisada%',
    '6. una muestra revisada no se vuelve a revisar');

  -- 7. Hallazgos con tendencia y cinco porqués -------------------------------------------------------------------------------
  perform privado.generar_periodo_interno(a, extract(year from privado.hoy() - interval '2 month')::int, extract(month from privado.hoy() - interval '2 month')::int);
  perform privado.generar_periodo_interno(a, extract(year from privado.hoy() - interval '1 month')::int, extract(month from privado.hoy() - interval '1 month')::int);
  select id into per2 from public.periodos where area_id = a and make_date(anio, mes, 1) = date_trunc('month', privado.hoy() - interval '2 month')::date;
  select id into per1 from public.periodos where area_id = a and make_date(anio, mes, 1) = date_trunc('month', privado.hoy() - interval '1 month')::date;
  select id into t_m2 from public.tareas where programacion_id = pr_c and periodo_id = per2;
  select id into t_m1 from public.tareas where programacion_id = pr_c and periodo_id = per1;
  t_m3 := t2;
  e := pg_temp.error_de(u_s, format($q$select public.cargar_hallazgo(%L, 'imputacion', 'Cuenta equivocada en el ajuste')$q$, t_m2));
  perform pg_temp.ok(e is null, '7. hallazgo de imputación hace dos meses (' || coalesce(e, '') || ')');
  perform pg_temp.error_de(u_s, format($q$select public.cargar_hallazgo(%L, 'imputacion', 'Otra vez la cuenta')$q$, t_m1));
  perform pg_temp.ok(not exists (select 1 from public.analisis_causa where tarea_tipo_id = tt_c), '7. con dos hallazgos todavía no pide el análisis');
  perform pg_temp.error_de(u_s, format($q$select public.cargar_hallazgo(%L, 'imputacion', 'Y este mes también')$q$, t_m3));
  perform pg_temp.ok(pg_temp.valor(u_j, format('select meses_seguidos from public.hallazgos_repetidos(%L)', a)) = '3',
    '7. el patrón de tres meses seguidos aparece en los repetidos');
  perform pg_temp.ok(pg_temp.valor(u_j, format($q$select sum(cantidad) from public.tendencia_hallazgos(%L, 6) where tipo = 'imputacion'$q$, a)) = '3',
    '7. la tendencia cuenta los tres por mes');
  perform pg_temp.ok(pg_temp.valor(u_e, format('select count(*) from public.tendencia_hallazgos(%L, 6)', a))::int >= 1,
    '7. el empleado ve la tendencia de sus propias tareas');
  select id into an from public.analisis_causa where tarea_tipo_id = tt_c and tipo = 'imputacion' and hecho_el is null;
  perform pg_temp.ok(an is not null, '7. al tercer hallazgo del mismo tipo en la definición se abre el análisis de cinco porqués');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_j and motivo like 'Tercer hallazgo%') = 1, '7. y se le avisa al jefe');
  perform pg_temp.ok(pg_temp.valor(u_e, format('select count(*) from public.analisis_causa where id = %L', an)) = '0', '7. el empleado no ve el análisis');
  perform pg_temp.ok(pg_temp.error_de(u_e, format($q$select public.completar_analisis(%L, '{"a"}', 'Una causa', 'Una mejora')$q$, an)) is not null,
    '7. ni lo completa');
  perform pg_temp.ok(pg_temp.error_de(u_s, format($q$select public.completar_analisis(%L, '{"", " "}', 'Una causa', 'Una mejora')$q$, an)) like '%al menos un porqué%',
    '7. sin porqués no se completa');
  v := pg_temp.valor(u_s, format($q$select public.completar_analisis(%L, '{"Se imputa a mano","No hay tabla de cuentas","Nunca se armó"}', 'Falta una tabla de imputación', 'Armar la tabla de imputación del ajuste')$q$, an));
  perform pg_temp.ok(v not like 'ERROR%', '7. el supervisor completa el análisis (' || v || ')');
  mej := v::uuid;
  perform pg_temp.ok((select estado = 'propuesta' and titulo = 'Armar la tabla de imputación del ajuste' from public.mejoras where id = mej)
    and (select mejora_id = mej and cardinality(porques) = 3 from public.analisis_causa where id = an), '7. y termina en una mejora propuesta');
  perform pg_temp.error_de(u_s, format($q$select public.cargar_hallazgo(%L, 'imputacion', 'Cuarto')$q$, t_m3));
  perform pg_temp.ok((select count(*) from public.analisis_causa where tarea_tipo_id = tt_c) = 1, '7. después del análisis se vuelve a contar desde cero');

  -- 8. Partidas abiertas con antigüedad (ejemplo de vale: depósito en tránsito, cheque no cobrado, comisión sin registrar) --
  insert into public.tareas_tipo (area_id, nombre, tipo) values (a, 'Conciliación bancaria de partidas', 'conciliacion') returning id into tt_b;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, referencia) values (tt_b, emp, p_e, 'Banco partidas') returning id into pr_b;
  tb1 := privado.crear_tarea_de_programacion(pr_b, per1);
  tb0 := privado.crear_tarea_de_programacion(pr_b, per);
  perform pg_temp.error_de(u_e, format('select public.guardar_conciliacion(%L, 1250000, 1180000)', tb1));
  v := pg_temp.valor(u_e, format($q$select public.agregar_partida(%L, %L, 'Cupón 30', 'Depósito en tránsito', 80000, 'temporaria')$q$, tb1, privado.fin_de_mes_de((select x from public.tareas x where id = tb1))));
  perform pg_temp.ok(v not like 'ERROR%', '8. el empleado carga el depósito en tránsito (' || v || ')');
  pa_dep := v::uuid;
  perform pg_temp.error_de(u_e, format($q$select public.agregar_partida(%L, %L, 'Cheque 1234', 'Cheque no cobrado', -30000, 'temporaria')$q$, tb1, privado.fin_de_mes_de((select x from public.tareas x where id = tb1)) - 21));
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', tb1));
  perform pg_temp.ok(e like '%no explican $ 20.000,00%', '8. si las partidas no explican toda la diferencia, no termina (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_e, format($q$select public.agregar_partida(%L, %L, null, 'Comisión sin registrar en Quiter', 20000, 'registracion')$q$, tb1, privado.fin_de_mes_de((select x from public.tareas x where id = tb1)) - 46));
  perform pg_temp.ok(e is null, '8. carga la comisión sin registrar (' || coalesce(e, '') || ')');
  perform pg_temp.ok(pg_temp.error_de(u_e, format($q$select public.agregar_partida(%L, %L, null, 'Del mes que viene', 10, 'temporaria')$q$, tb1, privado.fin_de_mes_de((select x from public.tareas x where id = tb1)) + 1)) like '%mes de la conciliación o anterior%',
    '8. una partida con fecha posterior al mes se rechaza');
  perform pg_temp.ok(pg_temp.error_de(u_e, format($q$select public.agregar_partida(%L, current_date, null, 'Sin importe', 0, 'temporaria')$q$, tb1)) is not null,
    '8. una partida en cero se rechaza');
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', tb1));
  perform pg_temp.ok(e is null, '8. las tres partidas suman la diferencia: queda cuadrada y termina sin explicación (' || coalesce(e, '') || ')');
  -- Mes siguiente: aparecen las abiertas para cerrarlas.
  perform pg_temp.ok(pg_temp.valor(u_e, format('select count(*) from public.partidas_de_conciliacion(%L) where not de_este_mes and explica and cerrada_el is null', tb0)) = '3',
    '8. en el mes siguiente aparecen las tres partidas abiertas de la misma cuenta');
  perform pg_temp.ok(pg_temp.valor(u_e, format($q$select count(*) from public.partidas_de_conciliacion(%L) where tipo = 'registracion' and asiento_sugerido like 'Asiento sugerido: Debe la contrapartida%%Haber la cuenta conciliada por $ 20.000,00'$q$, tb0)) = '1',
    '8. la comisión trae su asiento sugerido');
  perform pg_temp.ok(pg_temp.error_de(u_e, format('select public.cerrar_partida(%L, %L, %L)', pa_dep, tb0, privado.fin_de_mes_de((select x from public.tareas x where id = tb1)))) like '%va desde el%',
    '8. no se cierra con fecha del mes anterior (ese mes no cambia)');
  e := pg_temp.error_de(u_e, format('select public.cerrar_partida(%L, %L, %L)', pa_dep, tb0, date_trunc('month', privado.hoy())::date));
  perform pg_temp.ok(e is null, '8. el depósito acreditado se cierra con su fecha (' || coalesce(e, '') || ')');
  perform pg_temp.ok(pg_temp.error_de(u_e, format('select public.quitar_partida(%L)', pa_dep)) is not null, '8. una partida cerrada no se quita');
  perform pg_temp.error_de(u_e, format('select public.guardar_conciliacion(%L, 1000000, 1010000)', tb0));
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', tb0));
  perform pg_temp.ok(e is null, '8. el cheque y la comisión que siguen abiertos explican la diferencia del mes nuevo (' || coalesce(e, '') || ')');
  perform pg_temp.ok((select privado.explicado_por_partidas(x) from public.tareas x where id = tb1) = 70000,
    '8. el mes anterior sigue explicado igual aunque el depósito se haya cerrado después');
  -- Más de 100 días: aviso al supervisor, una sola vez.
  insert into public.partidas_conciliacion (area_id, tarea_id, programacion_id, fecha, descripcion, importe, tipo)
  values (a, tb1, pr_b, privado.hoy() - 120, 'Débito sin identificar', 5000, 'temporaria') returning id into pa_viejo;
  n := public.avisar_partidas_viejas();
  perform pg_temp.ok(n = 1 and (select count(*) from public.avisos where persona_id = p_s and motivo like 'Partida abierta hace más de 100 días%Débito sin identificar%Asiento sugerido%') = 1,
    '8. pasados 100 días se avisa al supervisor con el asiento sugerido (' || n || ')');
  perform pg_temp.ok(public.avisar_partidas_viejas() = 0, '8. y no se repite el aviso');
end $$;

do $$ begin raise notice 'CONTROL Y AUDITORÍA: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
