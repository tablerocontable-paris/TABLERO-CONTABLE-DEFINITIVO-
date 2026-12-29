-- Validaciones del servidor, APIs y comunicación con la base (29/12/2026): cada prueba fallaba antes de
-- la migración 20261229 "validaciones_y_api". Corre dentro de una transacción que SIEMPRE se deshace.
-- Junta todas las fallas y, si hay alguna, corta con error al final mostrando la lista.

begin;

create function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

-- Devuelve el mensaje de error (o null si anduvo) de ejecutar p_sql como esa persona.
create function pg_temp.error_de(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform pg_temp.como(p_uid);
  execute 'set local role authenticated';
  execute p_sql;
  execute 'reset role';
  return null;
exception when others then
  execute 'reset role';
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

-- Un error "claro": en castellano y sin los textos técnicos de Postgres.
create function pg_temp.claro(e text) returns boolean language sql as $$
  select e is not null and e !~* '(violates|constraint|null value|permission denied for|out of range|relation|syntax)'
$$;

do $$
declare
  a uuid; b uuid; emp uuid; per uuid; tt uuid; pr uuid; pr2 uuid; t uuid; t2 uuid; paso uuid; acc uuid;
  u_j uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_e uuid := gen_random_uuid();
  u_e2 uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  p_j uuid; p_s uuid; p_e uuid; p_e2 uuid; p_x uuid;
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
  e text; v text;
begin
  -- Datos de prueba -----------------------------------------------------------------------
  insert into public.areas (nombre) values ('Validaciones A') returning id into a;
  insert into public.areas (nombre) values ('Validaciones B') returning id into b;
  insert into public.empresas (nombre) values ('Empresa validaciones') returning id into emp;
  insert into public.personas (nombre, correo) values ('VJ', 'val.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('VS', 'val.s@parisautos.com.ar') returning id into p_s;
  insert into public.personas (nombre, correo) values ('VE', 'val.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('VE2', 'val.e2@parisautos.com.ar') returning id into p_e2;
  insert into public.personas (nombre, correo) values ('VX', 'val.x@parisautos.com.ar') returning id into p_x;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 30), (p_s, a, 'supervisor', p_j, privado.hoy() - 30),
    (p_e, a, 'empleado', p_s, privado.hoy() - 30), (p_e2, a, 'empleado', p_s, privado.hoy() - 30),
    (p_x, b, 'jefe', null, privado.hoy() - 30);
  insert into auth.users (id, email) values (u_j, 'val.j@parisautos.com.ar'), (u_s, 'val.s@parisautos.com.ar'),
    (u_e, 'val.e@parisautos.com.ar'), (u_e2, 'val.e2@parisautos.com.ar'), (u_x, 'val.x@parisautos.com.ar');
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Con respaldo') returning id into tt;
  insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto, pide_respaldo) values (tt, 1, 'Guardar el extracto', true);
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt, emp, p_e) returning id into pr;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, referencia) values (tt, emp, p_e2, 'otra') returning id into pr2;
  perform public.generar_periodo(a, v_anio, v_mes);
  select id into per from public.periodos where area_id = a and anio = v_anio and mes = v_mes;
  select id into t from public.tareas where programacion_id = pr and periodo_id = per;
  select id into paso from public.tareas_pasos where tarea_id = t;

  -- 1. Funciones internas cerradas ----------------------------------------------------------
  e := pg_temp.error_de(u_x, format($q$select privado.cerrar_tarea(jsonb_populate_record(null::public.tareas,
                                     jsonb_build_object('id', %L::uuid, 'area_id', %L::uuid, 'responsable_id', %L::uuid)), 'con_movimiento', null)$q$, t, a, p_e));
  perform pg_temp.ok(e is not null and (select estado from public.tareas where id = t) = 'pendiente',
                     '1. alguien de otra área no termina una tarea llamando a la función interna cerrar_tarea');
  e := pg_temp.error_de(u_e, format('select privado.crear_tarea_de_programacion(%L, %L, null)', pr, per));
  perform pg_temp.ok(e is not null, '1. tampoco crea tareas con la función interna crear_tarea_de_programacion');
  e := pg_temp.error_de(u_x, format('select privado.nombre_persona(%L)', p_e));
  perform pg_temp.ok(e is not null, '1. ni lee nombres de personas de otra área con una función interna');
  -- Las funciones internas que cambian datos o muestran datos de otros no se ejecutan con sesión de usuario.
  v := (select string_agg(p.proname, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'privado' and has_function_privilege('authenticated', p.oid, 'execute')
          and p.proname in ('cerrar_tarea', 'crear_tarea_de_programacion', 'cerrar_periodo_interno', 'generar_periodo_interno',
                            'tarea_para_cambiar', 'exigir_gestion', 'exigir_trabajo', 'exigir_para_terminar', 'exigir_en_area',
                            'nombre_persona', 'superiores_de', 'calcular_vence', 'mi_equipo', 'mi_equipo_en', 'comparto_area',
                            'puede_gestionar_tarea', 'puede_trabajar_tarea', 'puede_ver_tarea', 'la_cubro_hoy', 'yo',
                            'validar_jefe_directo', 'registrar_historial', 'recalcular_por_cierre', 'recalcular_por_feriado',
                            'recalcular_por_vencimiento', 'validar_vence', 'validar_ubicacion'));
  perform pg_temp.ok(v is null, '1. las funciones internas que cambian o muestran datos quedan cerradas (abiertas: ' || coalesce(v, 'ninguna') || ')');
  perform pg_temp.ok(not exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'privado') and has_function_privilege('anon', p.oid, 'execute')),
                     '1. sin sesión no se ejecuta ninguna función del tablero');

  -- 2. Titular de un acceso de otra área -----------------------------------------------------
  insert into public.accesos (area_id, sitio) values (a, 'ARCA') returning id into acc;
  e := pg_temp.error_de(u_j, format('insert into public.accesos_titulares values (%L, %L)', acc, p_x));
  perform pg_temp.ok(e is not null and pg_temp.claro(e), '2. el jefe no pone de titular a alguien de otra área (' || coalesce(e, 'pasó') || ')');
  perform pg_temp.ok(pg_temp.valor(u_x, 'select count(*) from public.accesos') = '0', '2. y esa persona no ve el acceso');
  e := pg_temp.error_de(u_j, format('insert into public.accesos_titulares values (%L, %L)', acc, p_e));
  perform pg_temp.ok(e is null, '2. un titular del área sí');

  -- 3. Textos sin límite --------------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('insert into public.comentarios (tarea_id, autor_id, texto) values (%L, %L, repeat(%L, 6000))', t, p_e, 'a'));
  perform pg_temp.ok(e like 'El comentario es demasiado largo%', '3. un comentario de 6.000 caracteres se rechaza con un mensaje claro (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_e, format('insert into public.comentarios (tarea_id, autor_id, texto) values (%L, %L, repeat(%L, 5000))', t, p_e, 'a'));
  perform pg_temp.ok(e is null, '3. uno de 5.000 sí entra');
  e := pg_temp.error_de(u_e, format($q$insert into public.vistas_guardadas (persona_id, nombre, filtros) values (%L, 'v', jsonb_build_object('x', repeat('z', 20000)))$q$, p_e));
  perform pg_temp.ok(e like 'Los filtros de la vista%', '3. una vista guardada de 20.000 caracteres se rechaza');
  e := pg_temp.error_de(u_e, format('insert into public.anotador (persona_id, texto) values (%L, repeat(%L, 6000))', p_e, 'n'));
  perform pg_temp.ok(pg_temp.claro(e), '3. una nota gigante se rechaza');
  e := pg_temp.error_de(u_e, format('select public.crear_tarea_suelta(%L, repeat(%L, 300))', a, 'x'));
  perform pg_temp.ok(e like 'El nombre de la tarea es demasiado largo%', '3. un nombre de tarea de 300 caracteres se rechaza');
  e := pg_temp.error_de(u_e, format('select public.crear_tarea(%L, %L, 1::smallint, p_pasos => array_fill(%L::text, array[150]))', a, 'Muchos pasos', 'paso'));
  perform pg_temp.ok(e like 'El checklist tiene 150 pasos%', '3. un checklist de 150 pasos se rechaza');

  -- 4. Mensajes claros en las acciones de todos los días --------------------------------------
  e := pg_temp.error_de(u_e, format('select public.marcar_paso(%L, true)', paso));
  perform pg_temp.ok(e like 'Este paso pide el respaldo%', '4. marcar un paso que pide respaldo sin la ruta da un mensaje claro (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_e, format('select public.marcar_paso(%L, true, %L)', paso, '\\servidor\conciliaciones\dic.xlsx'));
  perform pg_temp.ok(e is null and (select hecho from public.tareas_pasos where id = paso), '4. con la ruta sí se marca');
  e := pg_temp.error_de(u_e, format('select public.marcar_paso(%L, null)', paso));
  perform pg_temp.ok(pg_temp.claro(e), '4. marcar un paso sin decir si está hecho da un mensaje claro');
  e := pg_temp.error_de(u_e, format('select public.crear_tarea_suelta(%L, null)', a));
  perform pg_temp.ok(e = 'Completá el nombre de la tarea.', '4. una tarea suelta sin nombre pide el nombre (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_e, format('select public.crear_tarea_suelta(%L, %L)', a, 'x'));
  perform pg_temp.ok(pg_temp.claro(e), '4. una tarea suelta pide al menos 3 letras, como la tarea nueva');
  e := pg_temp.error_de(u_e, format('select public.crear_tarea_suelta(%L, %L, p_peso => 4::smallint)', a, 'Tarea con peso'));
  perform pg_temp.ok(e like 'Elegí el peso%', '4. una tarea suelta con peso 4 da un mensaje claro (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_e, format('select public.crear_tarea_suelta(%L, %L, p_empresa => %L)', a, 'Tarea empresa', gen_random_uuid()));
  perform pg_temp.ok(e like 'La empresa elegida%', '4. una empresa que no existe da un mensaje claro');
  e := pg_temp.error_de(u_j, format('select public.marcar_urgente(%L, null)', t));
  perform pg_temp.ok(pg_temp.claro(e), '4. urgente sin valor da un mensaje claro');
  e := pg_temp.error_de(u_j, format($q$select public.dar_de_alta(null, 'val.n@parisautos.com.ar', %L, 'empleado')$q$, a));
  perform pg_temp.ok(e = 'Completá el nombre.', '4. un alta sin nombre pide el nombre (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_j, format($q$select public.dar_de_alta('N', 'val.n@parisautos', %L, 'empleado')$q$, a));
  perform pg_temp.ok(e like 'El correo%no es válido%', '4. un correo mal escrito da un mensaje claro (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_j, format('select public.generar_periodo(%L, 2026, 13)', a));
  perform pg_temp.ok(pg_temp.claro(e), '4. el mes 13 da un mensaje claro (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_j, format($q$select public.cargar_hallazgo(%L, 'omision', null)$q$, t));
  perform pg_temp.ok(e = 'Completá el detalle del hallazgo.', '4. un hallazgo sin detalle pide el detalle');
  e := pg_temp.error_de(u_e, format('select public.guardar_conciliacion(%L, 1e20, 0)', t));
  perform pg_temp.ok(pg_temp.claro(e), '4. un saldo imposible da un mensaje claro');

  -- 5. Fechas imposibles ----------------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('select public.crear_tarea_suelta(%L, %L, p_vence_el => %L)', a, 'Tarea vieja', '1900-01-01'));
  perform pg_temp.ok(e like 'La fecha de vencimiento%', '5. una tarea que vence en 1900 se rechaza');
  e := pg_temp.error_de(u_e, format('select public.crear_tarea(%L, %L, 1::smallint, p_vence_el => %L)', a, 'Tarea lejana', '9999-12-31'));
  perform pg_temp.ok(e like 'La fecha de vencimiento%', '5. una tarea que vence en 9999 se rechaza');
  e := pg_temp.error_de(u_e, format('select public.crear_tarea_suelta(%L, %L, p_vence_el => %L)', a, 'Vence el mes que viene',
                                    (date_trunc('month', privado.hoy()) + interval '1 month 10 days')::date));
  perform pg_temp.ok(e is null, '5. una que vence el mes que viene sí (ej.: IVA de diciembre que vence en enero)');
  e := pg_temp.error_de(u_j, format('insert into public.cierres_empresa (periodo_id, empresa_id, fecha_estimada) values (%L, %L, %L)', per, emp, '1900-01-01'));
  perform pg_temp.ok(pg_temp.claro(e), '5. un cierre de empresa de otro año se rechaza');
  e := pg_temp.error_de(u_j, format('insert into public.cierres_empresa (periodo_id, empresa_id, fecha_estimada) values (%L, %L, %L)', per, emp,
                                    make_date(v_anio, v_mes, 20)));
  perform pg_temp.ok(e is null, '5. un cierre el 20 del mes sí');
  e := pg_temp.error_de(u_s, format('insert into public.ausencias (persona_id, desde, hasta, creada_por) values (%L, %L, %L, %L)',
                                    p_e, privado.hoy(), privado.hoy() + 400, p_s));
  perform pg_temp.ok(pg_temp.claro(e), '5. una ausencia de más de un año se rechaza');
  e := pg_temp.error_de(u_s, format('insert into public.ausencias (persona_id, desde, hasta, creada_por) values (%L, %L, %L, %L)',
                                    p_e, '2000-01-01', '2000-01-10', p_s));
  perform pg_temp.ok(pg_temp.claro(e), '5. una ausencia del año 2000 se rechaza');
  e := pg_temp.error_de(u_s, format('insert into public.traspasos (de_id, a_id, desde, creado_por) values (%L, %L, %L, %L)',
                                    p_e, p_e2, '2099-01-01', p_s));
  perform pg_temp.ok(pg_temp.claro(e), '5. un traspaso que empieza en 2099 se rechaza');

  -- 6. Estados ----------------------------------------------------------------------------------
  perform pg_temp.valor(u_e, format('select public.terminar_tarea(%L)', t));
  perform pg_temp.ok((select estado from public.tareas where id = t) = 'terminada', '6. (la tarea quedó terminada)');
  e := pg_temp.error_de(u_j, format($q$select public.anular_tarea(%L, 'no va')$q$, t));
  perform pg_temp.ok(e is not null and (select estado from public.tareas where id = t) = 'terminada',
                     '6. una tarea terminada no se anula sin reabrirla (no sale del avance del mes)');
  t2 := (pg_temp.valor(u_e, format('select public.crear_tarea_suelta(%L, %L)', a, 'Para anular')))::uuid;
  perform pg_temp.valor(u_j, format($q$select public.anular_tarea(%L, 'duplicada')$q$, t2));
  e := pg_temp.error_de(u_j, format($q$select public.anular_tarea(%L, 'otra vez')$q$, t2));
  perform pg_temp.ok(e is not null and (select count(*) from public.comentarios where tarea_id = t2 and texto like 'Anulada:%') = 1,
                     '6. una tarea anulada no se anula dos veces');
  perform pg_temp.valor(u_j, format($q$select public.reabrir_tarea(%L, 'hay que revisarla')$q$, t));
  perform pg_temp.valor(u_e, format('select public.pedir_revision(%L)', t));
  perform pg_temp.ok((select estado from public.tareas where id = t) = 'en_revision', '6. (la tarea quedó en revisión)');
  e := pg_temp.error_de(u_e, format('select public.iniciar_cronometro(%L)', t));
  perform pg_temp.ok(e is not null and not exists (select 1 from public.tiempos where tarea_id = t and fin is null),
                     '6. no se arranca el cronómetro de una tarea en revisión');
  e := pg_temp.error_de(u_s, format($q$select public.revisar_tarea(%L, null, 'algo')$q$, t));
  perform pg_temp.ok(e is not null and (select estado from public.tareas where id = t) = 'en_revision',
                     '6. revisar sin decir si se aprueba no la devuelve');

  -- 7. Datos que no cuadran ------------------------------------------------------------------
  e := pg_temp.error_de(u_s, format('insert into public.traspasos (de_id, a_id, programacion_id, creado_por) values (%L, %L, %L, %L)',
                                    p_e2, p_s, pr, p_s));
  perform pg_temp.ok(pg_temp.claro(e), '7. no se traspasa una tarea que no es de quien la pasa');
  e := pg_temp.error_de(u_s, format('insert into public.traspasos (de_id, a_id, programacion_id, creado_por) values (%L, %L, %L, %L)',
                                    p_e2, p_s, pr2, p_s));
  perform pg_temp.ok(e is null, '7. una tarea propia sí');
  e := pg_temp.error_de(u_j, format($q$insert into public.programaciones (tarea_tipo_id, responsable_id, regla, dia) values (%L, %L, 'dia_habil', 31)$q$, tt, p_s));
  perform pg_temp.ok(pg_temp.claro(e), '7. no hay programación en el día hábil 31');
  e := pg_temp.error_de(u_e, format($q$insert into public.pedidos (area_destino_id, pedido_por_id, detalle, creado_por) values (%L, %L, 'necesito X', %L)$q$, a, p_j, p_e));
  perform pg_temp.ok(e is not null, '7. un empleado no carga un pedido a nombre del jefe');
  e := pg_temp.error_de(u_e, format($q$insert into public.pedidos (area_destino_id, area_origen_id, pedido_por_texto, detalle, creado_por) values (%L, %L, 'yo', 'necesito X', %L)$q$, a, b, p_e));
  perform pg_temp.ok(e is not null, '7. ni desde un área que no es la suya');
  e := pg_temp.error_de(u_s, format($q$insert into public.pedidos (area_destino_id, pedido_por_id, pedido_por_texto, canal, detalle, creado_por) values (%L, %L, 'VJ', 'llamada', 'me pidió por teléfono', %L)$q$, a, p_j, p_s));
  perform pg_temp.ok(e is null, '7. el supervisor sí lo carga a nombre de quien llamó');
  e := pg_temp.error_de(u_e, format('insert into public.anotador (persona_id, texto, tarea_id) values (%L, %L, %L)', p_e, 'nota', t2));
  perform pg_temp.ok(e is null, '7. una nota apunta a una tarea que la persona ve');
  e := pg_temp.error_de(u_x, format('insert into public.anotador (persona_id, texto, tarea_id) values (%L, %L, %L)', p_x, 'nota', t2));
  perform pg_temp.ok(e is not null, '7. pero no a una tarea que no ve');

  -- 8. Pedido vinculado a la tarea creada ---------------------------------------------------------
  e := pg_temp.error_de(u_s, format($q$update public.pedidos set tarea_id = %L, estado = 'en_curso' where area_destino_id = %L$q$, t2, a));
  perform pg_temp.ok(e is null and (select count(*) from public.pedidos where area_destino_id = a and tarea_id = t2) = 1,
                     '8. el supervisor vincula el pedido con la tarea que lo resuelve (' || coalesce(e, 'ok') || ')');
  e := pg_temp.error_de(u_s, format($q$update public.pedidos set tarea_id = gen_random_uuid() where area_destino_id = %L$q$, a));
  perform pg_temp.ok(e is not null, '8. no con una tarea que no es del área del pedido');

  -- 9. Comunicación con la base: avance y minutos en la vista ---------------------------------------
  v := pg_temp.valor(u_e, format('select pasos_total || %L || pasos_hechos from public.tareas_con_mes where id = %L', '/', t));
  perform pg_temp.ok(v = '1/1', '9. la vista de tareas trae el avance del checklist (dio ' || coalesce(v, 'nada') || ')');
  v := pg_temp.valor(u_x, format('select count(*) from public.tareas_con_mes where id = %L', t));
  perform pg_temp.ok(v = '0', '9. y sigue respetando quién ve qué');

  -- 10. Catálogo sin duplicados por tildes ----------------------------------------------------------
  e := pg_temp.error_de(u_j, format($q$insert into public.tareas_tipo (area_id, nombre) values (%L, 'Conciliacion Banco Nación')$q$, a));
  perform pg_temp.ok(e is null, '10. (se carga «Conciliacion Banco Nación»)');
  e := pg_temp.error_de(u_j, format($q$insert into public.tareas_tipo (area_id, nombre) values (%L, 'Conciliación  banco nacion')$q$, a));
  perform pg_temp.ok(e like 'Ya existe%', '10. «Conciliación  banco nacion» es la misma tarea y se avisa claro (' || coalesce(e, 'pasó') || ')');
  e := pg_temp.error_de(u_e, format($q$select public.crear_tarea(%L, 'CONCILIACIÓN BANCO NACIÓN', 1::smallint, true)$q$, a));
  perform pg_temp.ok(e is null and (select count(*) from public.tareas_tipo where area_id = a and nombre ilike 'concilia%') = 1,
                     '10. al crear una tarea que se repite con otra escritura, usa la definición que ya existe (' || coalesce(e, 'ok') || ')');
  perform pg_temp.ok(pg_temp.error_de(u_j, format($q$update public.tareas_tipo set instructivo = 'Paso a paso' where area_id = %L and nombre = 'Conciliacion Banco Nación'$q$, a)) is null,
                     '10. editar el instructivo de esa definición sigue andando');

  if exists (select 1 from fallas) then
    raise exception 'PRUEBAS FALLIDAS (%): %', (select count(*) from fallas), (select string_agg(prueba, ' | ' order by fallas.n) from fallas);
  end if;
  raise notice 'VALIDACIONES Y API: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
