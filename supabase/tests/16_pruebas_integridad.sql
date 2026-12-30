-- Integridad y consistencia de datos (30/12/2026, punto 5 de la revisión de vale).
-- Lo que se prueba con dos personas a la vez de verdad está en 16_carreras.sh. Corre dentro de una transacción que se deshace.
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
-- Como postgres, sin disparadores (lo que pasaría si dos cargas a la vez pasaran los controles): ¿lo frena la base?
create function pg_temp.frena_sin_controles(p_sql text) returns text language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
  return 'pasó';
exception when others then set local session_replication_role = origin; return sqlstate;
end $$;
create function pg_temp.error(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;
-- ¿Esta transacción tiene tomado el turno de este tema y esta persona?
create function pg_temp.turno(p_tema text, p uuid) returns boolean language sql as $$
  select exists (select 1 from pg_locks l where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted
    and l.classid::bigint = ((hashtextextended(p_tema || ':' || p::text, 0) >> 32) & 4294967295)
    and l.objid::bigint = (hashtextextended(p_tema || ':' || p::text, 0) & 4294967295))
$$;
create temp table ids (k text primary key, v uuid);
grant select on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select v from ids where k = p $$;
create function pg_temp.u(p text) returns uuid language sql stable as $$ select v from ids where k = 'u' || p $$;

do $$
declare x uuid; ua uuid; kk text; v text;
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
begin
  insert into public.areas (nombre) values ('Integridad A') returning id into x; insert into ids values ('A', x);
  insert into public.areas (nombre) values ('Integridad B') returning id into x; insert into ids values ('B', x);
  insert into public.empresas (nombre) values ('Empresa Integridad') returning id into x; insert into ids values ('EMP', x);
  foreach kk in array array['J', 'S', 'E', 'E2', 'JB'] loop
    insert into public.personas (nombre, correo) values ('Integridad ' || kk, 'integridad.' || lower(kk) || '@parisautos.com.ar') returning id into x;
    ua := gen_random_uuid();
    insert into ids values (kk, x), ('u' || kk, ua);
    insert into auth.users (id, email, encrypted_password, email_confirmed_at) values (ua, 'integridad.' || lower(kk) || '@parisautos.com.ar', '', now());
  end loop;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde)
  select pg_temp.id(t.p), pg_temp.id(t.ar), t.rol::public.rol_area, pg_temp.id(t.j), privado.hoy() - 30 from (values
    ('J', 'A', 'jefe', null), ('S', 'A', 'supervisor', 'J'), ('E', 'A', 'empleado', 'S'), ('E2', 'A', 'empleado', 'J'),
    ('JB', 'B', 'jefe', null)) t(p, ar, rol, j);
  perform privado.generar_periodo_interno(pg_temp.id('A'), v_anio, v_mes);
  insert into public.tareas_tipo (area_id, nombre, tipo, peso) values (pg_temp.id('A'), 'Definición integridad', 'comun', 1) returning id into x;
  insert into ids values ('TT', x);
  insert into public.tareas_tipo (area_id, nombre, tipo, peso) values (pg_temp.id('B'), 'Definición de B', 'comun', 1) returning id into x;
  insert into ids values ('TTB', x);
  v := pg_temp.valor(pg_temp.u('J'), format($q$select public.crear_tarea_suelta(%L, 'Conciliación integridad', %L, null, null, %L)$q$,
         pg_temp.id('A'), pg_temp.id('E'), pg_temp.id('EMP')));
  insert into ids values ('TC', v::uuid);
  update public.tareas set tipo = 'conciliacion' where id = v::uuid;
end $$;

-- 1. Superposiciones: la base las frena aunque dos cargas pasen los controles a la vez --------------------------
do $$ declare e uuid := pg_temp.id('E'); e2 uuid := pg_temp.id('E2'); a uuid := pg_temp.id('A'); begin
  insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (e, date '2027-04-05', date '2027-04-10', e2);
  perform pg_temp.ok(pg_temp.turno('ausencia', e) and pg_temp.turno('ausencia', e2),
    '1. cargar una ausencia toma el turno de la persona y de su reemplazo (la otra carga espera)');
  perform pg_temp.ok(pg_temp.frena_sin_controles(format($q$insert into public.ausencias (persona_id, desde, hasta) values (%L, '2027-04-08', '2027-04-12')$q$, e)) = '23P01',
    '1. dos ausencias de la misma persona que se pisan: la base la frena aun sin los controles');
  perform pg_temp.ok(pg_temp.frena_sin_controles(format($q$insert into public.ausencias (persona_id, desde, hasta) values (%L, '2027-04-11', '2027-04-12')$q$, e)) = 'pasó',
    '1. una ausencia en otras fechas sí entra');
  perform pg_temp.ok(pg_temp.frena_sin_controles(format($q$insert into public.traspasos (de_id, a_id, desde) values (%L, %L, '2027-05-01')$q$, e, e2)) = 'pasó'
    and pg_temp.frena_sin_controles(format($q$insert into public.traspasos (de_id, a_id, desde, hasta) values (%L, %L, '2027-06-01', '2027-06-30')$q$, e, e2)) = '23P01',
    '1. dos traspasos de la cartera que se pisan: la base los frena (uno sin fin y otro después)');
  perform pg_temp.ok(pg_temp.frena_sin_controles(format($q$insert into public.membresias (persona_id, area_id, rol, desde, hasta) values (%L, %L, 'empleado', privado.hoy(), privado.hoy() + 10)$q$, e, a)) = '23P01',
    '1. dos roles de la misma persona en la misma área a la vez: la base lo frena');
  perform pg_temp.ok(pg_temp.error(format($q$insert into public.ausencias (persona_id, desde, hasta) values (%L, '2027-04-09', '2027-04-09')$q$, e)) like '%ya tiene una ausencia%',
    '1. con los controles, el aviso sigue siendo el claro de siempre');
end $$;

-- 2 y 3. Jefes y cronómetro: toman su turno -------------------------------------------------------------------
do $$ begin
  perform privado.validar_jefe_directo(pg_temp.id('E'), pg_temp.id('A'), pg_temp.id('S'));
  perform pg_temp.ok(pg_temp.turno('jefes', pg_temp.id('A')), '2. revisar un jefe directo toma el turno del área (los cambios de jefe van de a uno)');
  perform pg_temp.ok(pg_temp.error(format('select privado.validar_jefe_directo(%L, %L, %L)', pg_temp.id('J'), pg_temp.id('A'), pg_temp.id('E'))) like '%depende%',
    '2. un jefe en círculo sigue frenado');
  perform pg_temp.ok(pg_temp.valor(pg_temp.u('E'), format('select public.iniciar_cronometro(%L)', pg_temp.id('TC'))) !~ '^ERROR', '3. el cronómetro arranca');
  perform pg_temp.ok(pg_temp.turno('cronometro', pg_temp.id('E')), '3. y toma el turno de la persona (dos pestañas a la vez no chocan)');
  perform pg_temp.valor(pg_temp.u('E'), 'select public.detener_cronometro()::text');
end $$;

-- 4. Nombres repetidos con otras mayúsculas, tildes o espacios ------------------------------------------------
do $$ begin
  perform pg_temp.ok(pg_temp.error($q$insert into public.empresas (nombre) values ('  empresa   INTEGRIDÁD ')$q$) like '%empresas_nombre_unico%',
    '4. una empresa que ya existe escrita de otra forma no entra');
  perform pg_temp.ok(pg_temp.error($q$insert into public.areas (nombre) values ('integridad a')$q$) like '%areas_nombre_unico%', '4. ni un área');
  perform pg_temp.ok(pg_temp.error($q$insert into public.sucursales (nombre) values ('Sucursal Única'), ('sucursal unica')$q$) like '%sucursales_nombre_unico%', '4. ni una sucursal');
  perform pg_temp.ok(pg_temp.error($q$insert into public.unidades (nombre) values ('Unidad Ñ'), ('UNIDAD Ñ')$q$) like '%unidades_nombre_unico%', '4. ni una unidad');
  perform pg_temp.ok(pg_temp.error(format($q$insert into public.marcas (empresa_id, nombre) values (%L, 'Citroën'), (%L, 'citroën ')$q$, pg_temp.id('EMP'), pg_temp.id('EMP'))) like '%marcas_nombre_unico%',
    '4. ni una marca de la misma empresa');
  perform pg_temp.ok(pg_temp.error(format($q$insert into public.obligaciones (empresa_id, organismo, impuesto) values (%L, 'ARCA', 'IVA'), (%L, 'arca', 'iva')$q$, pg_temp.id('EMP'), pg_temp.id('EMP'))) like '%obligaciones_unica%',
    '4. ni una obligación');
end $$;

-- 5. La misma tarea programada dos veces igual --------------------------------------------------------------
do $$ declare tt uuid := pg_temp.id('TT'); e uuid := pg_temp.id('E'); emp uuid := pg_temp.id('EMP'); begin
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia) values (tt, emp, e, 'dia_habil', 5);
  perform pg_temp.ok(pg_temp.error(format($q$insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia) values (%L, %L, %L, 'dia_habil', 5)$q$, tt, emp, e))
    like '%ya tiene esta tarea programada igual%', '5. la misma tarea programada dos veces igual no entra (y lo explica)');
  perform pg_temp.ok(pg_temp.error(format($q$insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, referencia) values (%L, %L, %L, 'dia_habil', 5, 'Banco Nación')$q$, tt, emp, e)) is null,
    '5. con una referencia distinta sí entra');
  perform pg_temp.ok(pg_temp.error(format($q$insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, meses) values (%L, %L, %L, 'dia_habil', 5, '{1}'), (%L, %L, %L, 'dia_habil', 5, '{1}')$q$, tt, emp, pg_temp.id('E2'), tt, emp, pg_temp.id('E2')))
    like '%ya tiene esta tarea programada igual%', '5. tampoco si los meses se pisan');
  perform pg_temp.ok(pg_temp.error(format($q$insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, meses) values (%L, %L, %L, 'dia_habil', 5, '{1}'), (%L, %L, %L, 'dia_habil', 5, '{7}')$q$, tt, emp, pg_temp.id('E2'), tt, emp, pg_temp.id('E2'))) is null,
    '5. en meses distintos sí (enero y julio)');
  perform pg_temp.ok(pg_temp.error(format($q$insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, activa) values (%L, %L, %L, 'dia_habil', 5, false)$q$, tt, emp, e)) is null,
    '5. una programación dada de baja no cuenta');
end $$;

-- 6. Relaciones entre áreas -----------------------------------------------------------------------------------
do $$ declare v_periodo uuid := privado.periodo_actual(pg_temp.id('A')); begin
  perform pg_temp.ok(pg_temp.error(format($q$insert into public.tareas (periodo_id, area_id, tarea_tipo_id, nombre, tipo, responsable_id, peso, origen) values (%L, %L, %L, 'Cruzada', 'comun', %L, 1, 'suelta')$q$,
    v_periodo, pg_temp.id('A'), pg_temp.id('TTB'), pg_temp.id('E'))) like '%de otra área%', '6. una tarea no puede usar una definición de otra área');
  perform pg_temp.ok(pg_temp.error(format($q$update public.tareas set tarea_tipo_id = %L where id = %L$q$, pg_temp.id('TTB'), pg_temp.id('TC'))) like '%de otra área%',
    '6. ni cambiarla después');
  perform pg_temp.ok(pg_temp.error(format($q$update public.tareas set tarea_tipo_id = %L where id = %L$q$, pg_temp.id('TT'), pg_temp.id('TC'))) is null,
    '6. con una definición de su área, sí');
end $$;

-- 7. Todo o nada ----------------------------------------------------------------------------------------------
do $$ declare tt uuid := pg_temp.id('TT'); v text; ver int; n_acc int; begin
  select version into ver from public.tareas_tipo where id = tt;
  v := pg_temp.valor(pg_temp.u('S'), format($q$select public.guardar_tarea_tipo(%L, 'Instructivo nuevo', 2::smallint, 30, null, false, false, array['Paso uno', repeat('x', 600)], %s)$q$, tt, ver));
  perform pg_temp.ok(v like 'ERROR%500 caracteres%' and (select instructivo is null and peso = 1 from public.tareas_tipo where id = tt),
    '7. catálogo: si el checklist falla, la definición tampoco se guarda (nada a medias)');
  v := pg_temp.valor(pg_temp.u('S'), format($q$select public.guardar_tarea_tipo(%L, 'Instructivo nuevo', 2::smallint, 30, null, false, false, array['Paso uno'], %s)$q$, tt, ver));
  perform pg_temp.ok(v !~ '^ERROR' and (select instructivo = 'Instructivo nuevo' and peso = 2 and version = ver + 1 from public.tareas_tipo where id = tt)
    and (select count(*) from public.tareas_tipo_pasos where tarea_tipo_id = tt) = 1, '7. catálogo: definición y checklist juntos');
  v := pg_temp.valor(pg_temp.u('J'), format($q$select public.guardar_tarea_tipo(%L, 'Otro', 3::smallint, null, null, false, false, array['Paso uno'], %s)$q$, tt, ver));
  perform pg_temp.ok(v like 'ERROR: Otra persona guardó cambios%' and (select instructivo from public.tareas_tipo where id = tt) = 'Instructivo nuevo',
    '8. catálogo: si otro guardó mientras estaba abierta, avisa y no pisa');
  perform pg_temp.ok(pg_temp.valor(pg_temp.u('E'), format($q$select public.guardar_tarea_tipo(%L, 'Empleado', 1::smallint, null, null, false, false, '{}', null)$q$, tt)) like 'ERROR%jefe o un supervisor%',
    '7. catálogo: el empleado no la cambia');
  perform pg_temp.ok(pg_temp.valor(pg_temp.u('JB'), format($q$select public.guardar_tarea_tipo(%L, 'De B', 1::smallint, null, null, false, false, '{}', null)$q$, tt)) like 'ERROR%',
    '7. catálogo: el jefe de otra área tampoco');

  select count(*) into n_acc from public.accesos;
  v := pg_temp.valor(pg_temp.u('J'), format($q$select public.crear_acceso(%L, 'ARCA', 'https://arca.gob.ar', 'usuario', null, array[%L, %L]::uuid[])$q$, pg_temp.id('A'), pg_temp.id('E'), pg_temp.id('JB')));
  perform pg_temp.ok(v like 'ERROR%no está en el área%' and (select count(*) from public.accesos) = n_acc,
    '7. accesos: si un titular no corresponde, no queda el acceso sin titulares');
  v := pg_temp.valor(pg_temp.u('J'), format($q$select public.crear_acceso(%L, 'ARCA', 'https://arca.gob.ar', 'usuario', null, array[%L, %L]::uuid[])$q$, pg_temp.id('A'), pg_temp.id('E'), pg_temp.id('E')));
  perform pg_temp.ok(v !~ '^ERROR' and (select count(*) from public.accesos_titulares where acceso_id = v::uuid) = 1, '7. accesos: acceso y titulares juntos (sin repetir)');
  perform pg_temp.ok(pg_temp.valor(pg_temp.u('E'), format($q$select public.crear_acceso(%L, 'Otro', null, null, null)$q$, pg_temp.id('A'))) like 'ERROR%',
    '7. accesos: el empleado no los carga');
end $$;

do $$ declare p1 uuid; p2 uuid; v text; begin
  insert into public.programaciones (tarea_tipo_id, responsable_id, regla, dia, referencia) values (pg_temp.id('TT'), pg_temp.id('E2'), 'dia_habil', 3, 'Pesos 1') returning id into p1;
  insert into public.programaciones (tarea_tipo_id, responsable_id, regla, dia, referencia) values (pg_temp.id('TT'), pg_temp.id('E2'), 'dia_habil', 3, 'Pesos 2') returning id into p2;
  v := pg_temp.valor(pg_temp.u('J'), format($q$select public.fijar_pesos('[{"programacion":"%s","peso":3,"minutos":40},{"programacion":"%s","peso":4}]')::text$q$, p1, p2));
  perform pg_temp.ok(v like 'ERROR%' and (select peso is null and minutos_estandar is null from public.programaciones where id = p1),
    '7. pesos del primer ingreso: si uno está mal, no queda ninguno a medias');
  v := pg_temp.valor(pg_temp.u('J'), format($q$select public.fijar_pesos('[{"programacion":"%s","peso":3,"minutos":40},{"programacion":"%s","peso":5}]')::text$q$, p1, p2));
  perform pg_temp.ok(v !~ '^ERROR' and (select peso = 3 and minutos_estandar = 40 from public.programaciones where id = p1)
    and (select peso = 5 from public.programaciones where id = p2), '7. pesos del primer ingreso: todos juntos');
  perform pg_temp.ok(pg_temp.valor(pg_temp.u('E'), format($q$select public.fijar_pesos('[{"programacion":"%s","peso":1}]')::text$q$, p1)) like 'ERROR%',
    '7. pesos: el empleado no los fija (los propone)');
end $$;

-- 8. Conciliación: aviso si otro guardó mientras estaba abierta --------------------------------------------------
do $$ declare tc uuid := pg_temp.id('TC'); v text; leida timestamptz; begin
  v := pg_temp.valor(pg_temp.u('E'), format($q$select public.guardar_conciliacion(%L, 100, 100, null, '-infinity')$q$, tc));
  perform pg_temp.ok(v ~ '^[0-9.-]+$' and v::numeric = 0, '8. conciliación nueva: se guarda');
  select actualizada_el into leida from public.conciliaciones where tarea_id = tc;
  v := pg_temp.valor(pg_temp.u('S'), format($q$select public.guardar_conciliacion(%L, 1234567.5, 100, 'Diferencia de cambio', '-infinity')$q$, tc));
  perform pg_temp.ok(v like 'ERROR: Otra persona guardó saldos a las %libros: $ 100,00%', '8. si la abrió sin saldos y otro ya guardó, avisa con los saldos del otro');
  v := pg_temp.valor(pg_temp.u('S'), format($q$select public.guardar_conciliacion(%L, 1234567.5, 100, 'Diferencia de cambio', '2026-01-01')$q$, tc));
  perform pg_temp.ok(v like 'ERROR: Otra persona%' and (select saldo_libros from public.conciliaciones where tarea_id = tc) = 100,
    '8. si la abrió antes del último guardado, avisa y no pisa');
  v := pg_temp.valor(pg_temp.u('S'), format($q$select public.guardar_conciliacion(%L, 1234567.5, 100, 'Diferencia de cambio', %L)$q$, tc, leida));
  perform pg_temp.ok(v ~ '^[0-9.-]+$' and v::numeric = 1234467.5, '8. con lo último guardado a la vista, guarda');
  v := pg_temp.valor(pg_temp.u('E'), format($q$select public.guardar_conciliacion(%L, 1, 1)$q$, tc));
  perform pg_temp.ok(v ~ '^[0-9.-]+$' and v::numeric = 0, '8. la página anterior (sin ese dato) guarda como siempre');
  perform pg_temp.ok(privado.importe(-1234567.891) = '-1.234.567,89' and privado.importe(0) = '0,00', '8. los importes del aviso van como en Argentina');
end $$;

do $$ begin raise notice 'INTEGRIDAD: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
