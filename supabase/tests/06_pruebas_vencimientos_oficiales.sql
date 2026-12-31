-- Vencimientos oficiales (29/12/2026): las tareas impositivas toman la fecha del calendario
-- oficial por terminación de CUIT en lugar de un día fijo. Corre dentro de una transacción que
-- SIEMPRE se deshace: los datos de prueba no quedan en ninguna base.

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
  a uuid; emp uuid; emp_cm uuid; emp_sin uuid;
  u_j uuid := gen_random_uuid(); u_e uuid := gen_random_uuid();
  p_j uuid; p_e uuid;
  tt_iva uuid; tt_cm uuid; tt_libre uuid; tt_hab uuid;
  pr_iva uuid; pr_sin uuid; pr_libre uuid; pr_hab uuid; pr_cm uuid; pr_sl uuid; tt_sl uuid;
  per_feb uuid; per_mar uuid; per_ene uuid;
  t uuid; t2 uuid; e text; v text; n int; o_gan uuid;
begin
  insert into public.areas (nombre) values ('Vencimientos A') returning id into a;
  insert into public.empresas (nombre, cuit) values ('Empresa terminación 8', '30000000008') returning id into emp;
  insert into public.empresas (nombre, cuit) values ('Empresa CM terminación 6', '30000000006') returning id into emp_cm;
  insert into public.empresas (nombre) values ('Empresa sin CUIT') returning id into emp_sin;
  insert into public.personas (nombre, correo) values ('J', 'ven.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('E', 'ven.e@parisautos.com.ar') returning id into p_e;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id) values (p_j, a, 'jefe', null), (p_e, a, 'empleado', p_j);
  insert into auth.users (id, email) values (u_j, 'ven.j@parisautos.com.ar'), (u_e, 'ven.e@parisautos.com.ar');
  insert into public.periodos (area_id, anio, mes) values (a, 2027, 1) returning id into per_ene;
  insert into public.periodos (area_id, anio, mes) values (a, 2027, 2) returning id into per_feb;
  insert into public.periodos (area_id, anio, mes) values (a, 2027, 3) returning id into per_mar;

  -- 1. El calendario oficial está cargado y nunca tiene fines de semana ------------------------
  perform pg_temp.ok((select count(*) from public.calendario_fiscal where organismo = 'ARCA' and impuesto = 'IVA') = 120,
                     '1. IVA 2027 cargado: 12 períodos x 10 terminaciones');
  perform pg_temp.ok(not exists (select 1 from public.calendario_fiscal where extract(isodow from fecha) > 5),
                     '1. ningún vencimiento cargado cae sábado o domingo');
  perform pg_temp.ok((select fecha from public.calendario_fiscal where impuesto = 'IVA' and periodo = '2027-02-01' and terminacion = 8) = '2027-03-29',
                     '1. IVA febrero, terminación 8: 29/03/2027 como publica ARCA (no el 25, que es Jueves Santo)');
  begin
    insert into public.calendario_fiscal (organismo, impuesto, periodo, terminacion, fecha, fuente)
    values ('ARCA', 'Prueba', '2027-01-01', 0, '2027-02-20', 'prueba');
    perform pg_temp.ok(false, '1. la tabla rechaza un vencimiento en sábado');
  exception when check_violation then
    perform pg_temp.ok(true, '1. la tabla rechaza un vencimiento en sábado');
  end;

  -- 2. Con el CUIT, la obligación de la empresa recibe sus vencimientos confirmados ------------
  insert into public.obligaciones (empresa_id, organismo, impuesto) values (emp, 'ARCA', 'IVA'), (emp_sin, 'ARCA', 'IVA');
  perform pg_temp.ok((select v.fecha from public.vencimientos v join public.obligaciones o on o.id = v.obligacion_id
                      where o.empresa_id = emp and v.periodo_fiscal = '2026-12-01') = '2027-01-22',
                     '2. IVA diciembre 2026 de una empresa con CUIT terminado en 8: 22/01/2027');
  perform pg_temp.ok((select count(*) from public.vencimientos v join public.obligaciones o on o.id = v.obligacion_id
                      where o.empresa_id = emp and v.confirmado_el is null) = 0, '2. quedan confirmados, con su fuente');
  perform pg_temp.ok((select count(*) from public.vencimientos v join public.obligaciones o on o.id = v.obligacion_id
                      where o.empresa_id = emp_sin) = 0, '2. una empresa sin CUIT no recibe fechas inventadas');
  update public.empresas set cuit = '30111111110' where id = emp_sin;
  perform pg_temp.ok((select v.fecha from public.vencimientos v join public.obligaciones o on o.id = v.obligacion_id
                      where o.empresa_id = emp_sin and v.periodo_fiscal = '2026-12-01') = '2027-01-18',
                     '2. al cargar el CUIT (terminación 0) aparecen sus fechas: 18/01/2027');

  -- Ganancias: solo los meses que corresponden a la empresa
  insert into public.obligaciones (empresa_id, organismo, impuesto, periodos) values (emp, 'ARCA', 'Ganancias DDJJ presentación', '{11}') returning id into o_gan;
  perform pg_temp.ok((select count(*) from public.vencimientos where obligacion_id = o_gan) = 1
                     and (select fecha from public.vencimientos where obligacion_id = o_gan) = '2027-04-15',
                     '2. Ganancias DDJJ: solo el mes de cierre (noviembre, terminación 8: 15/04/2027)');

  -- 3. La definición atada a IVA ata sus programaciones ---------------------------------------
  insert into public.tareas_tipo (area_id, nombre) values (a, 'ASIENTO IVA prueba') returning id into tt_iva;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia)
    values (tt_iva, emp, p_e, 'dia_fijo', 20) returning id into pr_iva;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt_iva, emp_cm, p_e) returning id into pr_sin;
  perform pg_temp.ok((select regla from public.programaciones where id = pr_iva) = 'dia_fijo', '3. antes de atar la definición, sigue con día fijo');
  update public.tareas_tipo set vence_con_organismo = 'ARCA', vence_con_impuesto = 'IVA' where id = tt_iva;
  perform pg_temp.ok((select regla = 'vencimiento' and obligacion_id is not null and dia = 20 from public.programaciones where id = pr_iva),
                     '3. al atar la definición, la programación pasa al vencimiento oficial y guarda el día 20 de respaldo');
  perform pg_temp.ok((select regla from public.programaciones where id = pr_sin) = 'sin_fecha',
                     '3. si la empresa no tiene esa obligación, la programación queda como estaba');
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia)
    values (tt_iva, emp_sin, p_e, 'dia_fijo', 20) returning id into pr_libre;
  perform pg_temp.ok((select regla from public.programaciones where id = pr_libre) = 'vencimiento',
                     '3. una programación nueva de esa definición nace atada');
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia)
    values (tt_iva, emp, p_e, 'dia_habil', 3) returning id into pr_hab;
  perform pg_temp.ok((select regla from public.programaciones where id = pr_hab) = 'dia_habil',
                     '3. una regla elegida a propósito (día hábil) no se toca');

  -- 4. Las tareas del mes nacen con la fecha oficial -------------------------------------------
  t := privado.crear_tarea_de_programacion(pr_iva, per_feb);
  perform pg_temp.ok((select vence_el from public.tareas where id = t) = '2027-02-24',
                     '4. febrero: vence el 24/02 (IVA enero, terminación 8), no el lunes 22 que daba el día 20');
  t2 := privado.crear_tarea_de_programacion(pr_iva, per_mar);
  perform pg_temp.ok((select vence_el from public.tareas where id = t2) = '2027-03-29',
                     '4. marzo: vence el 29/03, la fecha que publica ARCA');
  perform pg_temp.ok((select vencimiento_oficial from public.tareas_origen_vencimiento where tarea_id = t2) = '2027-03-29'
                     and (select impuesto from public.tareas_origen_vencimiento where tarea_id = t2) = 'IVA',
                     '4. la pantalla puede mostrar de qué impuesto y fuente sale la fecha');

  -- 5. Sin fecha oficial cargada, la tarea usa su día de respaldo -------------------------------
  insert into public.obligaciones (empresa_id, organismo, impuesto) values (emp, 'DPIP San Luis', 'Ingresos Brutos San Luis');
  insert into public.tareas_tipo (area_id, nombre, vence_con_organismo, vence_con_impuesto)
    values (a, 'DDJJ IIBB prueba', 'DPIP San Luis', 'Ingresos Brutos San Luis') returning id into tt_sl;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia)
    values (tt_sl, emp, p_e, 'dia_fijo', 14) returning id into pr_sl;
  perform pg_temp.ok((select regla from public.programaciones where id = pr_sl) = 'vencimiento', '5. DDJJ IIBB atada a Ingresos Brutos San Luis');
  t := privado.crear_tarea_de_programacion(pr_sl, per_ene);
  perform pg_temp.ok((select vence_el from public.tareas where id = t) = '2027-01-14'
                     and (select fuente from public.tareas_origen_vencimiento where tarea_id = t) like '%VIII-0254-2025%anticipo 11%',
                     '5. enero: anticipo 11/2026, grupo 7/8/9 de la ley impositiva 2026 de San Luis: 14/01 (fecha oficial)');
  -- Sin la fecha oficial (se borra dentro de esta prueba), una tarea usa su día de respaldo
  delete from public.calendario_fiscal where organismo = 'DPIP San Luis' and periodo = '2026-11-01';
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, referencia)
    values (tt_sl, emp, p_e, 'dia_fijo', 12, 'respaldo') returning id into pr_sl;
  t := privado.crear_tarea_de_programacion(pr_sl, per_ene);
  perform pg_temp.ok((select vence_el from public.tareas where id = t) = '2027-01-12',
                     '5. sin fecha oficial cargada: usa su día de respaldo (12/01)');
  t := privado.crear_tarea_de_programacion(pr_sl, per_mar);
  perform pg_temp.ok((select vence_el from public.tareas where id = t) = '2027-03-18',
                     '5. marzo: anticipo 1 de 2027, grupo 7/8/9 de la ley de San Luis: 18/03');

  -- 6. Cargar o corregir una fecha oficial -------------------------------------------------------
  e := pg_temp.error_de(u_e, $q$select public.cargar_fecha_oficial('ARCA', 'IVA', '2027-01-01', '{8,9}', '2027-02-25', 'prueba')$q$);
  perform pg_temp.ok(e is not null, '6. un empleado no carga fechas oficiales');
  e := pg_temp.error_de(u_j, $q$select public.cargar_fecha_oficial('ARCA', 'IVA', '2027-01-01', '{8,9}', '2027-02-27', 'prueba')$q$);
  perform pg_temp.ok(e like '%sábado ni domingo%', '6. tampoco el jefe puede cargar un sábado');
  v := pg_temp.valor(u_j, $q$select public.cargar_fecha_oficial('ARCA', 'IVA', '2027-01-01', '{8,9}', '2027-02-25', 'ARCA, prórroga de prueba')$q$);
  perform pg_temp.ok(v = '2', '6. el jefe corrige una fecha publicada (2 terminaciones)');
  t := (select id from public.tareas where programacion_id = pr_iva and periodo_id = per_feb);
  perform pg_temp.ok((select vence_el from public.tareas where id = t) = '2027-02-25',
                     '6. la tarea abierta de febrero se corre sola al 25/02');
  perform pg_temp.ok((select fuente from public.vencimientos v join public.obligaciones o on o.id = v.obligacion_id
                      where o.empresa_id = emp and o.impuesto = 'IVA' and v.periodo_fiscal = '2027-01-01') = 'ARCA, prórroga de prueba',
                     '6. el vencimiento guarda la fuente nueva');

  -- 7. Si se borra una fecha del calendario, la tarea vuelve a su respaldo ----------------------
  delete from public.calendario_fiscal where impuesto = 'IVA' and periodo = '2027-01-01' and terminacion = 8;
  perform pg_temp.ok((select vence_el from public.tareas where id = t) = '2027-02-22',
                     '7. sin fecha oficial, la tarea de febrero vuelve al día 20 corrido al lunes 22');

  -- 8. Convenio Multilateral por grupo de terminación ------------------------------------------
  insert into public.obligaciones (empresa_id, organismo, impuesto) values (emp_cm, 'Comisión Arbitral', 'Convenio Multilateral');
  insert into public.tareas_tipo (area_id, nombre, vence_con_organismo, vence_con_impuesto)
    values (a, 'PROVISION Y DDJJ CM prueba', 'Comisión Arbitral', 'Convenio Multilateral') returning id into tt_cm;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt_cm, emp_cm, p_e) returning id into pr_cm;
  t := privado.crear_tarea_de_programacion(pr_cm, per_ene);
  perform pg_temp.ok((select vence_el from public.tareas where id = t) = '2027-01-19',
                     '8. Convenio anticipo 12/2026, terminación 6 (grupo 6-7): 19/01/2027, aunque no tenía día');

  if exists (select 1 from fallas) then
    raise exception 'PRUEBAS FALLIDAS (%): %', (select count(*) from fallas), (select string_agg(prueba, ' | ' order by fallas.n) from fallas);
  end if;
  raise notice 'VENCIMIENTOS OFICIALES: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
