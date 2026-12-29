-- Revisión de la base de datos (29/12/2026): cada prueba fallaba antes de la migración
-- "revision_base_de_datos". Corre dentro de una transacción que SIEMPRE se deshace: los datos
-- de prueba no quedan en ninguna base. Junta todas las fallas y corta con error al final.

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

-- Error de una sentencia corrida como dueño de la base (sin las reglas por fila).
create function pg_temp.error_sql(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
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
  a uuid; emp uuid;
  u_j uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_s uuid := gen_random_uuid();
  p_j uuid; p_e uuid; p_s uuid; p_n uuid;
  v_ant date := (make_date(extract(year from privado.hoy())::int, extract(month from privado.hoy())::int, 1) - interval '1 month')::date;
  per_ant uuid; per_act uuid; t_ant uuid; t_nueva uuid; t_act uuid; h uuid; v_zona text; v text; e text; n int;
  v_hist public.historial;
begin
  -- Datos de prueba -----------------------------------------------------------------
  insert into public.areas (nombre) values ('Revisión base') returning id into a;
  insert into public.empresas (nombre) values ('Empresa revisión base') returning id into emp;
  insert into public.personas (nombre, correo) values ('J', 'bd.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('E', 'bd.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('S', 'bd.s@parisautos.com.ar') returning id into p_s;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 30), (p_s, a, 'supervisor', p_j, privado.hoy() - 30),
    (p_e, a, 'empleado', p_s, privado.hoy() - 30);
  insert into auth.users (id, email) values (u_j, 'bd.j@parisautos.com.ar'), (u_e, 'bd.e@parisautos.com.ar'),
    (u_s, 'bd.s@parisautos.com.ar');

  -- 1. Fechas en hora argentina ------------------------------------------------------------
  -- La base corre en UTC: entre las 21 y las 24 de Argentina, "hoy" en UTC ya es mañana. Un alta a esa
  -- hora quedaba con "desde" de mañana y la persona no entraba a su área hasta la medianoche.
  -- Se prueba con dos zonas extremas: a cualquier hora del día, en al menos una de las dos la fecha
  -- es distinta de la de Argentina.
  foreach v_zona in array array['Etc/GMT-14', 'Etc/GMT+12'] loop
    perform set_config('TimeZone', v_zona, true);
    e := pg_temp.error_de(u_j, format($q$select public.dar_de_alta('Nueva %s', 'bd.n%s@parisautos.com.ar', %L, 'empleado', %L)$q$,
                                      v_zona, lower(translate(v_zona, '/+-', '_pm')), a, p_j));
    select persona_id into p_n from public.membresias m join public.personas p on p.id = m.persona_id
    where p.correo = 'bd.n' || lower(translate(v_zona, '/+-', '_pm')) || '@parisautos.com.ar';
    perform pg_temp.ok(e is null and (select desde from public.membresias where persona_id = p_n and area_id = a) = privado.hoy(),
                       '1. un alta queda vigente desde hoy en Argentina, a cualquier hora (zona ' || v_zona || coalesce(': ' || e, '') || ')');
    insert into public.traspasos (de_id, a_id) values (p_e, p_s);
    perform pg_temp.ok((select desde from public.traspasos where de_id = p_e order by creado_el desc limit 1) = privado.hoy(),
                       '1. un traspaso empieza hoy en Argentina, a cualquier hora (zona ' || v_zona || ')');
    delete from public.traspasos where de_id = p_e;
  end loop;
  perform set_config('TimeZone', 'UTC', true);

  -- 2. Un mes cerrado no se reabre, ni desde una función ni a mano ------------------------
  insert into public.periodos (area_id, anio, mes) values (a, extract(year from v_ant), extract(month from v_ant))
  returning id into per_ant;
  insert into public.tareas (periodo_id, area_id, nombre, responsable_id, origen)
  values (per_ant, a, 'Conciliación con hallazgo', p_e, 'suelta') returning id into t_ant;
  insert into public.tareas_pasos (tarea_id, orden, texto) values (t_ant, 1, 'Paso uno');
  perform pg_temp.ok(pg_temp.error_sql(format('update public.periodos set anio = anio - 1 where id = %L', per_ant)) is not null,
                     '2. el mes y el año de un período no se cambian');

  -- 3. Un hallazgo sin corregir pasa con la tarea al mes siguiente ---------------------------
  -- Antes quedaba solo en la tarea del mes cerrado, donde ya no se puede marcar como corregido.
  e := pg_temp.error_de(u_j, format($q$select public.cargar_hallazgo(%L, 'omision', 'Falta el asiento de ajuste')$q$, t_ant));
  perform pg_temp.ok(e is null, '3. el jefe carga un hallazgo (' || coalesce(e, 'ok') || ')');
  perform pg_temp.como(null);
  perform privado.cerrar_periodo_interno(per_ant, p_j);
  select id into t_nueva from public.tareas where tarea_origen_id = t_ant and origen = 'pasada_mes_anterior';
  perform pg_temp.ok((select count(*) from public.hallazgos where tarea_id = t_nueva and not corregido
                      and detalle = 'Falta el asiento de ajuste' and cargado_por = p_j) = 1,
                     '3. el hallazgo pendiente pasa con la tarea al mes nuevo, con quién lo cargó');
  select id into h from public.hallazgos where tarea_id = t_nueva;
  e := pg_temp.error_de(u_e, format('select public.corregir_hallazgo(%L)', h));
  perform pg_temp.ok(e is null and (select corregido from public.hallazgos where id = h),
                     '3. y el responsable lo puede marcar corregido en el mes nuevo');
  perform pg_temp.ok((select count(*) from public.hallazgos where tarea_id = t_ant and not corregido) = 1,
                     '3. la tarea del mes cerrado queda como estaba (foto del cierre)');

  -- 2 (sigue). Con el mes ya cerrado:
  perform pg_temp.ok(pg_temp.error_sql(format($q$update public.periodos set estado = 'abierto', cerrado_el = null, cerrado_por = null where id = %L$q$, per_ant)) is not null,
                     '2. un mes cerrado no vuelve a abierto (los períodos cerrados no se reabren)');
  e := pg_temp.error_sql(format('update public.periodos set cerrado_el = now() - interval ''1 day'' where id = %L', per_ant));
  perform pg_temp.ok(e is not null,
                     '2. la fecha de cierre no se cambia');
  select periodo_id into per_act from public.tareas where id = t_nueva;
  t_act := t_nueva;

  -- 4. Programación con lista de meses vacía: no se generaba nunca --------------------------
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Tipo para meses');
  perform pg_temp.ok(pg_temp.error_sql(format($q$insert into public.programaciones (tarea_tipo_id, responsable_id, meses)
      select id, %L, '{}' from public.tareas_tipo where area_id = %L$q$, p_e, a)) is not null,
    '4. una programación no se guarda con la lista de meses vacía');

  -- 5. Las fechas de alta las pone la base, no la pantalla -----------------------------------
  e := pg_temp.error_de(u_e, format($q$insert into public.comentarios (tarea_id, autor_id, texto, creado_el)
                                      values (%L, %L, 'Comentario con fecha vieja', '2026-01-01')$q$, t_act, p_e));
  perform pg_temp.ok(e is null and (select creado_el from public.comentarios where texto = 'Comentario con fecha vieja') > now() - interval '1 minute',
                     '5. un comentario no se puede antedatar (' || coalesce(e, 'ok') || ')');
  e := pg_temp.error_de(u_e, format($q$insert into public.pedidos (area_destino_id, pedido_por_id, detalle, creado_por, creado_el)
                                      values (%L, %L, 'Pedido antedatado', %L, '2026-01-01')$q$, a, p_e, p_e));
  perform pg_temp.ok(e is null and (select creado_el from public.pedidos where detalle = 'Pedido antedatado') > now() - interval '1 minute',
                     '5. un pedido no se puede antedatar (' || coalesce(e, 'ok') || ')');
  e := pg_temp.error_de(u_e, format($q$insert into public.anotador (persona_id, texto) values (%L, 'Nota')$q$, p_e));
  e := pg_temp.error_de(u_e, $q$update public.anotador set creado_el = '2026-01-01' where texto = 'Nota'$q$);
  perform pg_temp.ok((select creado_el from public.anotador where texto = 'Nota') > now() - interval '1 minute',
                     '5. la fecha de una nota del anotador no se cambia');
  e := pg_temp.error_de(u_j, format($q$insert into public.ausencias (persona_id, desde, hasta, creada_por, creada_el)
                                      values (%L, %L, %L, %L, '2026-01-01')$q$, p_e, privado.hoy() + 40, privado.hoy() + 41, p_j));
  perform pg_temp.ok(e is null and (select creada_el from public.ausencias where persona_id = p_e) > now() - interval '1 minute',
                     '5. una ausencia no se puede antedatar (' || coalesce(e, 'ok') || ')');

  -- 6. Historial: guarda lo que cambió, sin repetir la fila entera ----------------------------
  e := pg_temp.error_de(u_j, format('select public.marcar_urgente(%L, true)', t_act));
  select * into v_hist from public.historial where tabla = 'tareas' and tarea_id = t_act and accion = 'cambio'
  order by id desc limit 1;
  perform pg_temp.ok(v_hist.despues = '{"urgente": true}'::jsonb and v_hist.antes = '{"urgente": false}'::jsonb
                     and v_hist.fila_id = t_act::text,
                     '6. un cambio guarda solo los campos que cambiaron, con su antes y su después');
  perform pg_temp.ok((select despues ? 'nombre' and despues ? 'responsable_id' from public.historial
                      where tabla = 'tareas' and fila_id = t_act::text and accion = 'alta'),
                     '6. el alta sigue guardando la fila completa');
  insert into public.feriados (fecha, alcance, nombre) values ('2099-01-02', 'san_juan', 'Feriado de prueba');
  perform pg_temp.ok((select fila_id from public.historial where tabla = 'feriados' order by id desc limit 1) = '2099-01-02|san_juan',
                     '6. las tablas sin id también dicen qué fila cambió (feriados)');
  perform pg_temp.ok((select fila_id from public.historial where tabla = 'conciliaciones' or tabla = 'hallazgos' order by id desc limit 1) is not null,
                     '6. y las que cuelgan de una tarea');

  -- 7. Baja y alta el mismo día: una sola membresía vigente -----------------------------------
  -- Antes quedaban dos vigentes hasta la medianoche y la persona no podía usar nada en el área
  -- (la consulta de su rol devolvía dos filas y daba error).
  e := pg_temp.error_de(u_j, format('select public.dar_de_baja(%L, %L)', p_e, a));
  perform pg_temp.ok(e is null, '7. el jefe da de baja (' || coalesce(e, 'ok') || ')');
  e := pg_temp.error_de(u_j, format($q$select public.dar_de_alta('E', 'bd.e@parisautos.com.ar', %L, 'supervisor', %L)$q$, a, p_j));
  perform pg_temp.ok(e is null, '7. y la vuelve a dar de alta el mismo día con otro rol (' || coalesce(e, 'ok') || ')');
  select count(*) into n from public.membresias where persona_id = p_e and area_id = a and privado.membresia_vigente(desde, hasta);
  perform pg_temp.ok(n = 1, '7. queda una sola membresía vigente (había ' || n || ')');
  v := pg_temp.valor(u_e, format('select privado.rol_en_area(%L)::text', a));
  perform pg_temp.ok(v = 'supervisor', '7. y la persona entra con su rol nuevo (dio ' || coalesce(v, 'nada') || ')');
  -- Alta, baja y otra alta en el mismo día: se reabre la misma membresía con el rol nuevo.
  e := pg_temp.error_de(u_j, format($q$select public.dar_de_alta('Mismo día', 'bd.mismo@parisautos.com.ar', %L, 'empleado', %L)$q$, a, p_j));
  select id into p_n from public.personas where correo = 'bd.mismo@parisautos.com.ar';
  e := coalesce(e, pg_temp.error_de(u_j, format('select public.dar_de_baja(%L, %L)', p_n, a)));
  e := coalesce(e, pg_temp.error_de(u_j, format($q$select public.dar_de_alta('Mismo día', 'bd.mismo@parisautos.com.ar', %L, 'supervisor', %L)$q$, a, p_j)));
  perform pg_temp.ok(e is null and (select count(*) from public.membresias where persona_id = p_n and area_id = a) = 1
                     and (select rol from public.membresias where persona_id = p_n and area_id = a and hasta is null) = 'supervisor',
                     '7. alta, baja y alta el mismo día: una sola membresía, con el rol nuevo (' || coalesce(e, 'ok') || ')');
  perform pg_temp.ok(pg_temp.error_sql(format($q$insert into public.membresias (persona_id, area_id, rol, desde, hasta)
      values (%L, %L, 'empleado', %L, %L)$q$, p_j, a, privado.hoy() - 60, privado.hoy() - 10)) is not null,
    '7. no se carga una membresía que se superpone con otra de la misma persona y área');

  -- 8. Catálogo sin duplicados por mayúsculas -------------------------------------------------
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Conciliación Banco Prueba');
  perform pg_temp.ok(pg_temp.error_sql(format($q$insert into public.tareas_tipo (area_id, nombre) values (%L, 'conciliación banco prueba')$q$, a)) is not null,
                     '8. no hay dos definiciones con el mismo nombre en distinta mayúscula (una conciliación es un solo instructivo)');

  -- 9. Índices para lo que la pantalla busca por persona o por área ---------------------------
  perform pg_temp.ok((select count(*) from pg_indexes where schemaname = 'public'
                      and indexname in ('anotador_persona', 'pedidos_area_destino', 'pedidos_area_origen', 'mejoras_area',
                                        'accesos_area', 'avisos_tarea', 'programaciones_tipo')) = 7,
                     '9. índices para el anotador, pedidos, mejoras, accesos, avisos y programaciones');

  -- 10. Copia de respaldo: trae todas las tablas y nadie del tablero la puede pedir ----------
  perform pg_temp.ok(pg_temp.error_de(u_j, 'select public.copia_de_respaldo()') is not null
                     and pg_temp.error_de(null, 'select public.copia_de_respaldo()') is not null,
                     '10. ni un jefe ni alguien sin sesión pueden sacar la copia de respaldo');
  perform pg_temp.ok((select count(*) from jsonb_object_keys(public.copia_de_respaldo() -> 'copia') k
                      where k in (select tablename from pg_tables where schemaname = 'public') or k = 'auth.users')
                     = (select count(*) + 1 from pg_tables where schemaname = 'public'),
                     '10. la copia trae todas las tablas y los usuarios de ingreso');
  perform pg_temp.ok(not (public.copia_de_respaldo() -> 'copia' -> 'auth.users' -> 0 ? 'encrypted_password'),
                     '10. de los usuarios de ingreso guarda solo id y correo');

  if exists (select 1 from fallas) then
    raise exception 'PRUEBAS FALLIDAS (%): %', (select count(*) from fallas), (select string_agg(prueba, ' | ' order by fallas.n) from fallas);
  end if;
  raise notice 'REVISIÓN DE LA BASE: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
