-- Trazabilidad (30/12/2026, punto 6 de la revisión de vale): historial completo, imborrable, sellado y consultable.
-- Corre dentro de una transacción que se deshace.
begin;

create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'PRUEBA FALLIDA: %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;
create function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true); end $$;
create function pg_temp.valor(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como(p_uid); execute 'set local role authenticated'; execute p_sql into v; execute 'reset role';
  perform set_config('request.jwt.claims', '', true); return v;
exception when others then execute 'reset role'; perform set_config('request.jwt.claims', '', true); return 'ERROR: ' || sqlerrm;
end $$;
create function pg_temp.error(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;
-- Lo que haría alguien con acceso total a la base que apaga los disparadores para tocar el historial.
create function pg_temp.sin_disparadores(p_sql text) returns void language plpgsql as $$
begin set local session_replication_role = replica; execute p_sql; set local session_replication_role = origin; end $$;
create temp table ids (k text primary key, v uuid);
grant select on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select v from ids where k = p $$;
create function pg_temp.u(p text) returns uuid language sql stable as $$ select v from ids where k = 'u' || p $$;

do $$
declare x uuid; ua uuid; kk text;
begin
  insert into public.areas (nombre) values ('Trazabilidad A') returning id into x; insert into ids values ('A', x);
  insert into public.areas (nombre) values ('Trazabilidad B') returning id into x; insert into ids values ('B', x);
  insert into public.empresas (nombre) values ('Empresa Trazabilidad') returning id into x; insert into ids values ('EMP', x);
  foreach kk in array array['J', 'E', 'E2', 'JB', 'AD'] loop
    insert into public.personas (nombre, correo, es_admin) values ('Traza ' || kk, 'traza.' || lower(kk) || '@parisautos.com.ar', kk = 'AD')
      returning id into x;
    ua := gen_random_uuid();
    insert into ids values (kk, x), ('u' || kk, ua);
    insert into auth.users (id, email, encrypted_password, email_confirmed_at) values (ua, 'traza.' || lower(kk) || '@parisautos.com.ar', '', now());
  end loop;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde)
  select pg_temp.id(t.p), pg_temp.id(t.ar), t.rol::public.rol_area, pg_temp.id(t.j), privado.hoy() - 30 from (values
    ('J', 'A', 'jefe', null), ('E', 'A', 'empleado', 'J'), ('E2', 'A', 'empleado', 'J'), ('JB', 'B', 'jefe', null)) t(p, ar, rol, j);
  perform privado.generar_periodo_interno(pg_temp.id('A'), extract(year from privado.hoy())::int, extract(month from privado.hoy())::int);
  perform privado.generar_periodo_interno(pg_temp.id('B'), extract(year from privado.hoy())::int, extract(month from privado.hoy())::int);
  x := pg_temp.valor(pg_temp.u('J'), format($q$select public.crear_tarea_suelta(%L, 'Conciliación trazable', %L, null, null, %L)$q$,
         pg_temp.id('A'), pg_temp.id('E'), pg_temp.id('EMP')))::uuid;
  insert into ids values ('T', x);
  x := pg_temp.valor(pg_temp.u('JB'), format($q$select public.crear_tarea_suelta(%L, 'Tarea de B', %L, null, null, %L)$q$,
         pg_temp.id('B'), pg_temp.id('JB'), pg_temp.id('EMP')))::uuid;
  insert into ids values ('TB', x);
end $$;

-- 1. Todo queda registrado --------------------------------------------------------------------------------
do $$ declare b uuid; n int; begin
  perform pg_temp.ok(privado.historial_sin_cobertura() is null,
    '1. todas las tablas tienen historial y sus protecciones están encendidas (una tabla nueva sin historial hace fallar esta prueba)');
  insert into public.bajas (persona_id, area_id, rol, dada_por, efectiva_el)
  values (pg_temp.id('E2'), pg_temp.id('A'), 'empleado', pg_temp.id('J'), privado.hoy()) returning id into b;
  insert into public.reasignaciones_baja (baja_id, que, objeto_id, descripcion, a_id, por_id)
  values (b, 'tarea', pg_temp.id('T'), 'Conciliación trazable', pg_temp.id('E'), pg_temp.id('J'));
  select count(*) into n from public.historial where tabla = 'reasignaciones_baja' and area_id = pg_temp.id('A');
  perform pg_temp.ok(n = 1, '1. el reparto de una baja queda en el historial, con su área');
  perform pg_temp.valor(pg_temp.u('E'), format('select public.iniciar_tarea(%L)::text', pg_temp.id('T')));
  perform pg_temp.ok(exists (select 1 from public.historial h where h.tarea_id = pg_temp.id('T') and h.accion = 'cambio'
                             and h.despues ? 'estado' and h.quien_persona_id = pg_temp.id('E')),
    '1. un cambio de estado queda con quién lo hizo, el antes y el después');
end $$;

-- 2. Imborrable ------------------------------------------------------------------------------------------
do $$ begin
  perform pg_temp.ok(pg_temp.error('update public.historial set tabla = ''x'' where id = (select max(id) from public.historial)') like '%solo admite agregar%',
    '2. el historial no se edita, ni siquiera con acceso total (sin apagar disparadores)');
  perform pg_temp.ok(pg_temp.error('delete from public.historial') like '%solo admite agregar%', '2. ni se borra');
  perform pg_temp.ok(pg_temp.error('truncate public.historial') like '%solo admite agregar%', '2. ni se vacía');
  perform pg_temp.ok(pg_temp.valor(pg_temp.u('J'), 'with x as (delete from public.historial returning 1) select count(*) from x') like 'ERROR%'
                     or pg_temp.valor(pg_temp.u('J'), 'with x as (delete from public.historial returning 1) select count(*) from x') = '0',
    '2. un jefe desde la página tampoco puede borrar');
  perform pg_temp.ok(pg_temp.valor(pg_temp.u('AD'), 'select count(*) from public.historial_sellos') like 'ERROR%',
    '2. los sellos no se leen ni se tocan desde la página (ni el administrador)');
end $$;

-- 3. Sellos: lo que se toca a escondidas se detecta ----------------------------------------------------------
do $$ declare n int; v_id bigint; v_txt text; begin
  n := privado.sellar_historial(now() + interval '2 hours');
  perform pg_temp.ok(n > 0 and (select count(*) from public.historial_sellos) = 1, '3. sellar cubre todo lo registrado hace más de una hora');
  perform pg_temp.ok(privado.sellar_historial(now() + interval '2 hours') = 0, '3. volver a sellar sin nada nuevo no hace nada');
  perform pg_temp.ok(not exists (select 1 from privado.verificar_historial()), '3. recién sellado, todo coincide');
  perform pg_temp.ok(pg_temp.error('update public.historial_sellos set huella = ''x''') like '%solo admite agregar%'
                     and pg_temp.error('delete from public.historial_sellos') like '%solo admite agregar%',
    '3. los sellos tampoco se editan ni se borran');
  -- Con la hora de la sesión en otra zona la huella es la misma.
  set local timezone = 'Asia/Tokyo';
  perform pg_temp.ok(not exists (select 1 from privado.verificar_historial()), '3. la huella no depende de la zona horaria');
  reset timezone;

  insert into public.comentarios (tarea_id, autor_id, texto) values (pg_temp.id('T'), pg_temp.id('J'), 'Nuevo después del sello');
  perform privado.sellar_historial(now() + interval '2 hours');
  perform pg_temp.ok((select count(*) from public.historial_sellos) = 2 and not exists (select 1 from privado.verificar_historial()),
    '3. un segundo sello se encadena al primero');

  select min(id) into v_id from public.historial where tabla = 'tareas' and tarea_id = pg_temp.id('T');
  perform pg_temp.sin_disparadores(format($q$update public.historial set quien_persona_id = null where id = %s$q$, v_id));
  select string_agg(motivo, '; ') into v_txt from privado.verificar_historial();
  perform pg_temp.ok(v_txt like '%se cambió el contenido%', '3. cambiar una fila sellada apagando los disparadores se detecta');

  select max(id) into v_id from public.historial where tabla = 'comentarios';
  perform pg_temp.sin_disparadores(format('delete from public.historial where id = %s', v_id));
  select string_agg(motivo, '; ') into v_txt from privado.verificar_historial();
  perform pg_temp.ok(v_txt like '%faltan 1 fila%', '3. borrar una fila sellada se detecta');

  perform privado.revisar_salud(now() + interval '2 hours');
  perform pg_temp.ok(exists (select 1 from privado.alertas where tipo = 'historial' and cerrada_el is null),
    '3. la revisión de cada hora abre la alerta "el historial de cambios tiene un problema"');
  perform pg_temp.ok(exists (select 1 from public.avisos a where a.persona_id = pg_temp.id('AD') and a.motivo like 'Alerta del sistema: el historial%'),
    '3. y avisa en la Bandeja del administrador');
end $$;

-- 4. Una tabla que deja de registrar se detecta --------------------------------------------------------------
do $$ begin
  alter table public.tareas disable trigger historial;
  perform pg_temp.ok(privado.historial_sin_cobertura() like '%tablas sin historial: tareas%', '4. apagar el historial de una tabla se detecta');
  alter table public.tareas enable trigger historial;
  alter table public.historial disable trigger solo_agregar;
  perform pg_temp.ok(privado.historial_sin_cobertura() like '%disparadores apagados: historial.solo_agregar%', '4. apagar la protección del historial también');
  alter table public.historial enable trigger solo_agregar;
  perform pg_temp.ok(privado.historial_sin_cobertura() is null, '4. vuelto a encender, todo en orden');
end $$;

-- 5. El historial en palabras: quién lo ve y cómo se lee ----------------------------------------------------
do $$ declare v text; begin
  v := pg_temp.valor(pg_temp.u('J'), format($q$select string_agg(detalle, ' | ') from public.historial_de_cambios(p_tarea => %L)$q$, pg_temp.id('T')));
  perform pg_temp.ok(v like '%estado:%→%', '5. el jefe ve los cambios de una tarea de su área en palabras (estado: antes → después)');
  v := pg_temp.valor(pg_temp.u('J'), format($q$select string_agg(distinct nombre, ' | ') from public.historial_de_cambios(p_tarea => %L)$q$, pg_temp.id('T')));
  perform pg_temp.ok(v like '%Conciliación trazable%', '5. cada cambio dice de qué tarea es, aunque el cambio no traiga el nombre');
  v := pg_temp.valor(pg_temp.u('J'), format($q$select string_agg(distinct quien, ' | ') from public.historial_de_cambios(p_tarea => %L, p_persona => %L)$q$,
         pg_temp.id('T'), pg_temp.id('E')));
  perform pg_temp.ok(v = 'Traza E', '5. se filtra por quién hizo el cambio');
  v := pg_temp.valor(pg_temp.u('J'), format($q$select count(*) from public.historial_de_cambios(p_tarea => %L)$q$, pg_temp.id('TB')));
  perform pg_temp.ok(v = '0', '5. el jefe de un área no ve el historial de otra');
  v := pg_temp.valor(pg_temp.u('J'), $q$select string_agg(distinct objeto, ' | ') from public.historial_de_cambios(p_tipo => 'personas')$q$);
  perform pg_temp.ok(v like '%Reparto de una baja%', '5. los repartos de una baja se ven en el grupo de personas');
  v := pg_temp.valor(pg_temp.u('E'), 'select count(*) from public.historial_de_cambios()');
  perform pg_temp.ok(v like 'ERROR%jefe del área y el administrador%', '5. un empleado no consulta el historial completo');
  v := pg_temp.valor(pg_temp.u('AD'), format($q$select count(*) from public.historial_de_cambios(p_tarea => %L)$q$, pg_temp.id('TB')));
  perform pg_temp.ok(v::int > 0, '5. el administrador ve todas las áreas');
  v := pg_temp.valor(pg_temp.u('AD'), $q$select string_agg(distinct quien, ' | ') from public.historial_de_cambios(p_tipo => 'configuracion')$q$);
  perform pg_temp.ok(v like '%Automático%', '5. lo que hizo la base sola (sin persona) figura como Automático');
  v := pg_temp.valor(pg_temp.u('J'), $q$select count(*) from public.historial_de_cambios(p_desde => '2027-02-10', p_hasta => '2027-02-01')$q$);
  perform pg_temp.ok(v like 'ERROR%anterior%', '5. un rango de fechas al revés se explica');
  v := pg_temp.valor(pg_temp.u('AD'), 'select count(*) from public.historial_de_cambios(p_limite => 5)');
  perform pg_temp.ok(v = '5', '5. trae de a páginas (límite)');
end $$;

-- 6. Auditoría del administrador y permisos ------------------------------------------------------------------
do $$ declare v text; begin
  v := pg_temp.valor(pg_temp.u('AD'), $q$select (public.auditoria_del_historial() ->> 'sellos')$q$);
  perform pg_temp.ok(v = '2', '6. el administrador ve el resumen de sellos');
  v := pg_temp.valor(pg_temp.u('AD'), $q$select jsonb_array_length(public.auditoria_del_historial() -> 'problemas')$q$);
  perform pg_temp.ok(v::int >= 1, '6. y la verificación completa muestra lo que se tocó');
  v := pg_temp.valor(pg_temp.u('J'), 'select public.auditoria_del_historial()::text');
  perform pg_temp.ok(v like 'ERROR%Solo un administrador%', '6. un jefe que no es administrador no ve la auditoría');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.historial_de_cambios(date,date,uuid,text,uuid,bigint,integer)', 'execute')
                     and not has_function_privilege('anon', 'public.auditoria_del_historial()', 'execute'),
    '6. sin sesión no se puede usar ninguna de las dos');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'privado.sellar_historial(timestamptz)', 'execute')
                     and not has_function_privilege('authenticated', 'privado.verificar_historial(timestamptz)', 'execute'),
    '6. sellar y verificar solo lo hace la base');
end $$;

rollback;
