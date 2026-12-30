-- Roles, permisos y aislamiento entre áreas (30/12/2026, punto 3 de la revisión de vale).
-- Dos áreas (A y B) con jefe, supervisor y empleados; una persona en las dos áreas (empleada en A, supervisora en B);
-- un administrador sin área y una persona de gerencia que ve todas las áreas. Corre dentro de una transacción que se deshace.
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
create temp table ids (k text primary key, v uuid);
grant select on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select v from ids where k = p $$;
create function pg_temp.u(p text) returns uuid language sql stable as $$ select v from ids where k = 'u' || p $$;
-- ¿La acción fue rechazada?
create function pg_temp.rechaza(p text, q text) returns boolean language sql as $$ select pg_temp.valor(pg_temp.u(p), q) like 'ERROR%' $$;
-- Cuántas filas de un área ve una persona en una tabla con area_id.
create function pg_temp.ve(p text, tabla text, area text) returns int language sql as $$
  select pg_temp.valor(pg_temp.u(p), format('select count(*) from public.%I where area_id = %L', tabla, pg_temp.id(area)))::int $$;

do $$
declare x uuid; ua uuid; kk text; r record; v text;
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
begin
  insert into public.areas (nombre) values ('Roles A') returning id into x; insert into ids values ('A', x);
  insert into public.areas (nombre) values ('Roles B') returning id into x; insert into ids values ('B', x);
  insert into public.empresas (nombre) values ('Empresa roles') returning id into x; insert into ids values ('EMP', x);
  foreach kk in array array['JA', 'SA', 'EA1', 'EA2', 'M', 'JB', 'SB', 'EB', 'EB2', 'AD', 'GER'] loop
    insert into public.personas (nombre, correo, es_admin, ve_todas_las_areas)
    values ('Roles ' || kk, 'roles.' || lower(kk) || '@parisautos.com.ar', kk = 'AD', kk = 'GER') returning id into x;
    ua := gen_random_uuid();
    insert into ids values (kk, x), ('u' || kk, ua);
    insert into auth.users (id, email, encrypted_password, email_confirmed_at) values (ua, 'roles.' || lower(kk) || '@parisautos.com.ar', '', now());
  end loop;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde)
  select pg_temp.id(t.p), pg_temp.id(t.ar), t.rol::public.rol_area, pg_temp.id(t.j), privado.hoy() - 30 from (values
    ('JA', 'A', 'jefe', null), ('SA', 'A', 'supervisor', 'JA'), ('EA1', 'A', 'empleado', 'SA'), ('EA2', 'A', 'empleado', 'JA'),
    ('M', 'A', 'empleado', 'JA'), ('JB', 'B', 'jefe', null), ('SB', 'B', 'supervisor', 'JB'), ('EB', 'B', 'empleado', 'SB'),
    ('M', 'B', 'supervisor', 'JB'), ('EB2', 'B', 'empleado', 'M')) t(p, ar, rol, j);
  perform privado.generar_periodo_interno(pg_temp.id('A'), v_anio, v_mes);
  perform privado.generar_periodo_interno(pg_temp.id('B'), v_anio, v_mes);
  -- Una tarea por persona, creada por su jefe.
  for r in select * from (values ('JA', 'A', 'SA'), ('JA', 'A', 'EA1'), ('JA', 'A', 'EA2'), ('JA', 'A', 'M'), ('JA', 'A', 'JA'),
                                 ('JB', 'B', 'SB'), ('JB', 'B', 'EB'), ('JB', 'B', 'M'), ('JB', 'B', 'EB2'), ('JB', 'B', 'JB')) t(j, ar, resp) loop
    v := pg_temp.valor(pg_temp.u(r.j), format($q$select public.crear_tarea_suelta(%L, %L, %L, null, null, %L)$q$,
           pg_temp.id(r.ar), 'Tarea de ' || r.resp, pg_temp.id(r.resp), pg_temp.id('EMP')));
    insert into ids values ('T' || r.ar || r.resp, v::uuid);
  end loop;
end $$;

-- 1. Qué ve cada uno -----------------------------------------------------------------------------------------
do $$ begin
  perform pg_temp.ok(pg_temp.ve('JA', 'tareas', 'A') = 5 and pg_temp.ve('JA', 'tareas', 'B') = 0, '1. el jefe ve todo su área y nada de la otra');
  perform pg_temp.ok(pg_temp.ve('SA', 'tareas', 'A') = 2, '1. el supervisor ve lo suyo y su equipo (2 tareas)');
  perform pg_temp.ok(pg_temp.ve('EA1', 'tareas', 'A') = 1, '1. el empleado ve solo lo suyo');
  perform pg_temp.ok(pg_temp.ve('M', 'tareas', 'A') = 1 and pg_temp.ve('M', 'tareas', 'B') = 2,
    '1. quien está en dos áreas: en A (empleada) lo suyo, en B (supervisora) lo suyo y su equipo');
  perform pg_temp.ok(pg_temp.ve('GER', 'tareas', 'A') = 5 and pg_temp.ve('GER', 'tareas', 'B') = 5, '1. gerencia ve todas las áreas');
  perform pg_temp.ok(pg_temp.ve('AD', 'tareas', 'A') = 0, '1. el administrador sin área no ve el trabajo de las áreas');
  perform pg_temp.ok(pg_temp.ve('SB', 'membresias', 'A') = 0 and pg_temp.ve('SB', 'periodos', 'A') = 0 and pg_temp.ve('SB', 'historial', 'A') = 0,
    '1. nadie de B ve personas, meses ni historial de A');
  perform pg_temp.ok(pg_temp.valor(pg_temp.u('JB'), format('select count(*) from public.personas where id = %L', pg_temp.id('EA1'))) = '0',
    '1. el jefe de B no ve a las personas de A');
  perform pg_temp.ok(pg_temp.valor(pg_temp.u('JA'), format('select count(*) from public.tareas where id = %L', pg_temp.id('TBEB'))) = '0',
    '1. ni pidiendo una tarea de otra área por su número');
end $$;

-- 2. Acciones administrativas protegidas -------------------------------------------------------------------
do $$ declare a uuid := pg_temp.id('A'); b uuid := pg_temp.id('B'); begin
  perform pg_temp.ok(pg_temp.rechaza('SA', format($q$select public.dar_de_alta('X', 'roles.x@parisautos.com.ar', %L, 'empleado')$q$, a)),
    '2. el supervisor no da altas');
  perform pg_temp.ok(pg_temp.rechaza('JA', format($q$select public.dar_de_alta('X', 'roles.x@parisautos.com.ar', %L, 'jefe')$q$, a)),
    '2. un jefe no nombra a otro jefe (lo hace un administrador)');
  perform pg_temp.ok(pg_temp.rechaza('JA', format($q$select public.dar_de_alta('X', 'roles.x@parisautos.com.ar', %L, 'empleado')$q$, b)),
    '2. el jefe de A no da altas en B');
  perform pg_temp.ok(pg_temp.rechaza('JA', format($q$select public.cambiar_membresia(%L, %L, 'supervisor', %L)$q$, pg_temp.id('EB'), b, pg_temp.id('JB'))),
    '2. el jefe de A no cambia roles en B');
  perform pg_temp.ok(pg_temp.rechaza('JA', format('select public.dar_de_baja(%L, %L)', pg_temp.id('EB'), b)), '2. el jefe de A no da bajas en B');
  perform pg_temp.ok(pg_temp.rechaza('SA', format('select count(*) from public.bajas_del_area(%L)', a)), '2. el supervisor no ve las bajas');
  perform pg_temp.ok(pg_temp.rechaza('JA', format('select count(*) from public.bajas_del_area(%L)', b)), '2. el jefe de A no ve las bajas de B');
  perform pg_temp.ok(not pg_temp.rechaza('AD', format('select count(*) from public.bajas_del_area(%L)', a)), '2. el administrador sí ve las bajas');
  perform pg_temp.ok(pg_temp.rechaza('JA', 'select public.estado_sistema()::text') and pg_temp.rechaza('JA', 'select public.revision_de_accesos()::text'),
    '2. estado del sistema y revisión de accesos: solo administrador');
  perform pg_temp.ok(pg_temp.rechaza('SA', format('select public.cerrar_periodo((select id from public.periodos where area_id = %L limit 1))', a)),
    '2. el supervisor no cierra el mes');
  perform pg_temp.ok(pg_temp.rechaza('JA', format('select public.generar_periodo(%L, 2027, 3)', b)), '2. el jefe de A no abre meses de B');
  perform pg_temp.ok(pg_temp.rechaza('EA1', $q$select public.cargar_fecha_oficial('ARCA', 'IVA', date '2027-01-01', array[0]::smallint[], date '2027-02-18', 'x')$q$),
    '2. un empleado no carga fechas oficiales');
  perform pg_temp.ok(pg_temp.rechaza('EA1', format($q$update public.personas set es_admin = true where id = %L returning id$q$, pg_temp.id('EA1'))),
    '2. nadie se hace administrador escribiendo en la tabla');
end $$;

-- 3. Trabajo entre áreas y entre equipos ---------------------------------------------------------------------
do $$ declare a uuid := pg_temp.id('A'); b uuid := pg_temp.id('B'); begin
  perform pg_temp.ok(pg_temp.rechaza('JA', format($q$select public.crear_tarea_suelta(%L, 'Intrusa', %L)$q$, b, pg_temp.id('EB'))),
    '3. el jefe de A no crea tareas en B');
  perform pg_temp.ok(pg_temp.rechaza('JA', format($q$select public.crear_tarea_suelta(%L, 'Intrusa', %L)$q$, a, pg_temp.id('EB'))),
    '3. ni le asigna una tarea de A a alguien de B');
  perform pg_temp.ok(pg_temp.rechaza('JA', format('select public.reasignar_tarea(%L, %L)', pg_temp.id('TAEA1'), pg_temp.id('EB'))),
    '3. ni le pasa una tarea de A a alguien de B');
  perform pg_temp.ok(pg_temp.rechaza('JA', format($q$select public.anular_tarea(%L, 'motivo de la prueba')$q$, pg_temp.id('TBEB'))),
    '3. ni anula tareas de B');
  perform pg_temp.ok(pg_temp.rechaza('JA', format('select public.pedir_revision(%L, %L)', pg_temp.id('TAJA'), pg_temp.id('EB'))),
    '3. el revisor tiene que ser del área');
  perform pg_temp.ok(pg_temp.rechaza('SA', format('select public.reasignar_tarea(%L, %L)', pg_temp.id('TAEA2'), pg_temp.id('EA1'))),
    '3. el supervisor no mueve tareas de otro equipo');
  perform pg_temp.ok(pg_temp.rechaza('M', format('select public.reasignar_tarea(%L, %L)', pg_temp.id('TAEA1'), pg_temp.id('M'))),
    '3. ser supervisora en B no da permisos en A, donde es empleada');
  perform pg_temp.ok(pg_temp.rechaza('EA1', format('select public.reasignar_tarea(%L, %L)', pg_temp.id('TAEA1'), pg_temp.id('EA2'))),
    '3. el empleado no reasigna ni su propia tarea');
  perform pg_temp.ok(pg_temp.rechaza('EA1', format('select public.iniciar_tarea(%L)', pg_temp.id('TAEA2'))), '3. ni trabaja la tarea de un compañero');
  perform pg_temp.ok(pg_temp.rechaza('SA', format($q$insert into public.ausencias (persona_id, desde, hasta, creada_por) values (%L, current_date + 1, current_date + 2, %L) returning id$q$,
    pg_temp.id('EB'), pg_temp.id('SA'))), '3. el supervisor no carga ausencias de otra área');
  perform pg_temp.ok(pg_temp.rechaza('SA', format($q$insert into public.traspasos (de_id, a_id, desde, creado_por) values (%L, %L, current_date, %L) returning id$q$,
    pg_temp.id('EA1'), pg_temp.id('EB'), pg_temp.id('SA'))), '3. ni traspasa tareas a alguien de otra área');
  perform pg_temp.ok(pg_temp.rechaza('SA', format($q$insert into public.tareas_tipo (area_id, nombre) values (%L, 'Ajena') returning id$q$, b)),
    '3. ni suma tareas al catálogo de otra área');
end $$;

-- 4. Correcciones de esta revisión ---------------------------------------------------------------------------
do $$ declare a uuid := pg_temp.id('A'); b uuid := pg_temp.id('B'); tta uuid; ttb uuid; v text; aus uuid; pr uuid; begin
  -- 4.1 Checklist del catálogo de otra área.
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Tipo roles A') returning id into tta;
  insert into public.tareas_tipo (area_id, nombre) values (b, 'Tipo roles B') returning id into ttb;
  insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto) values (ttb, 1, 'Paso de B');
  perform pg_temp.ok(pg_temp.rechaza('JA', format($q$select public.guardar_checklist(%L, array['Pisado'])$q$, ttb)),
    '4.1 el jefe de A no cambia el checklist de una tarea de B');
  perform pg_temp.ok((select string_agg(texto, ',') from public.tareas_tipo_pasos where tarea_tipo_id = ttb) = 'Paso de B',
    '4.1 el checklist de B queda como estaba');
  perform pg_temp.ok(not pg_temp.rechaza('SA', format($q$select public.guardar_checklist(%L, array['Propio'])$q$, tta)),
    '4.1 el supervisor de A sí cambia el de su área');

  -- 4.2 Tareas de una ausencia sin reemplazo.
  v := pg_temp.valor(pg_temp.u('JB'), format($q$insert into public.ausencias (persona_id, desde, hasta, creada_por) values (%L, current_date, current_date + 3, %L) returning id$q$,
         pg_temp.id('EB'), pg_temp.id('JB')));
  aus := v::uuid;
  perform pg_temp.ok(pg_temp.rechaza('EA1', format('select count(*) from public.tareas_de_ausencia(%L)', aus)),
    '4.2 un empleado de otra área no ve las tareas de una ausencia sin reemplazo');
  perform pg_temp.ok(pg_temp.rechaza('EB2', format('select count(*) from public.tareas_de_ausencia(%L)', aus)),
    '4.2 ni un compañero que no la gestiona');
  perform pg_temp.ok(not pg_temp.rechaza('SB', format('select count(*) from public.tareas_de_ausencia(%L)', aus)),
    '4.2 su supervisor sí');

  -- 4.3 Pedidos a nombre de otro.
  perform pg_temp.ok(pg_temp.rechaza('EA1', format($q$insert into public.pedidos (area_destino_id, area_origen_id, detalle, creado_por, pedido_por_id) values (%L, %L, 'Necesito X', %L, %L) returning id$q$,
    b, a, pg_temp.id('EA1'), pg_temp.id('EA2'))), '4.3 un empleado no carga un pedido a otra área a nombre de otra persona');
  perform pg_temp.ok(not pg_temp.rechaza('EA1', format($q$insert into public.pedidos (area_destino_id, area_origen_id, detalle, creado_por, pedido_por_id) values (%L, %L, 'Necesito Y', %L, %L) returning id$q$,
    b, a, pg_temp.id('EA1'), pg_temp.id('EA1'))), '4.3 a su nombre y desde su área, sí');
  perform pg_temp.ok(pg_temp.rechaza('EA1', format($q$insert into public.pedidos (area_destino_id, area_origen_id, detalle, creado_por, pedido_por_id) values (%L, %L, 'Necesito Z', %L, %L) returning id$q$,
    a, b, pg_temp.id('EA1'), pg_temp.id('EA1'))), '4.3 ni lo carga como si viniera de un área donde no está');
  perform pg_temp.ok(not pg_temp.rechaza('SB', format($q$insert into public.pedidos (area_destino_id, detalle, creado_por, pedido_por_id) values (%L, 'Por teléfono', %L, %L) returning id$q$,
    b, pg_temp.id('SB'), pg_temp.id('EA1'))), '4.3 el supervisor del área que recibe lo carga a nombre de quien llamó');

  -- 4.4 Peso de una tarea mensual de otra área.
  insert into public.programaciones (tarea_tipo_id, regla, dia, responsable_id) values (ttb, 'dia_fijo', 10, pg_temp.id('EB')) returning id into pr;
  perform pg_temp.ok(pg_temp.rechaza('JA', format('select public.fijar_peso(%L, 5::smallint)', pr)), '4.4 el jefe de A no fija pesos en B');
  perform pg_temp.ok(not pg_temp.rechaza('SB', format('select public.fijar_peso(%L, 5::smallint)', pr)), '4.4 el supervisor de la persona sí');

  -- 4.5 Dependencias entre áreas.
  perform pg_temp.ok(pg_temp.rechaza('JA', format('insert into public.dependencias values (%L, %L) returning tarea_tipo_id', tta, ttb)),
    '4.5 una tarea de A no puede depender de una de B');
end $$;

do $$ begin raise notice 'ROLES Y AISLAMIENTO: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
