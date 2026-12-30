-- Pruebas automáticas de seguridad, cierre de mes y tareas en cero.
-- Corren dentro de una transacción que SIEMPRE se deshace al final: los datos de
-- prueba no quedan en ninguna base. Si una prueba falla, el script corta con error.

begin;

create function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

-- Ejecuta una sentencia como un usuario y devuelve el error (o null si anduvo).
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

-- Devuelve el primer valor de una consulta hecha como un usuario.
create function pg_temp.valor(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como(p_uid);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  return v;
end $$;

create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then
    raise exception 'PRUEBA FALLIDA: %', p_msg;
  end if;
  raise notice 'ok - %', p_msg;
end $$;

do $$
declare
  a_cont uuid; a_otra uuid; emp uuid;
  u_j uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_e1 uuid := gen_random_uuid();
  u_e2 uuid := gen_random_uuid(); u_r uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  p_j uuid; p_s uuid; p_e1 uuid; p_e2 uuid; p_r uuid; p_x uuid;
  tt1 uuid; tt2 uuid; tt3 uuid; pr1 uuid; pr2 uuid; pr3 uuid;
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
  v_sig_anio int; v_sig_mes int;
  per uuid; per_sig uuid; t1 uuid; t2 uuid; t3 uuid; ts uuid; t2_nueva uuid; acc uuid;
  p_j2 uuid; t1b uuid; t3b uuid; hz uuid;
  v text; e text; n int;
begin
  v_sig_anio := case when v_mes = 12 then v_anio + 1 else v_anio end;
  v_sig_mes := case when v_mes = 12 then 1 else v_mes + 1 end;

  -- Estructura de seguridad -------------------------------------------------------
  select count(*) into n from pg_tables where schemaname = 'public' and not rowsecurity;
  perform pg_temp.ok(n = 0, 'todas las tablas tienen seguridad por fila');

  select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind in ('r', 'v')
      and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert'));
  perform pg_temp.ok(n = 0, 'sin sesión no se puede leer ni escribir ninguna tabla');

  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname in ('public', 'privado') and has_function_privilege('anon', p.oid, 'execute');
  perform pg_temp.ok(n = 0, 'sin sesión no se puede llamar ninguna función');

  -- Datos de prueba (solo viven en esta transacción) -------------------------------
  insert into public.areas (nombre) values ('Área de prueba A') returning id into a_cont;
  insert into public.areas (nombre) values ('Área de prueba B') returning id into a_otra;
  insert into public.empresas (nombre) values ('Empresa de prueba') returning id into emp;

  insert into public.personas (nombre, correo) values ('J', 'prueba.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('S', 'prueba.s@parisautos.com.ar') returning id into p_s;
  insert into public.personas (nombre, correo) values ('E1', 'prueba.e1@parisautos.com.ar') returning id into p_e1;
  insert into public.personas (nombre, correo) values ('E2', 'prueba.e2@parisautos.com.ar') returning id into p_e2;
  insert into public.personas (nombre, correo) values ('R', 'prueba.r@parischevrolet.com.ar') returning id into p_r;
  insert into public.personas (nombre, correo) values ('X', 'prueba.x@parisautos.com.ar') returning id into p_x;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id) values
    (p_j, a_cont, 'jefe', null), (p_s, a_cont, 'supervisor', p_j), (p_e1, a_cont, 'empleado', p_s),
    (p_e2, a_cont, 'empleado', p_j), (p_r, a_cont, 'empleado', p_j), (p_x, a_otra, 'empleado', null);

  begin
    insert into public.personas (nombre, correo) values ('Z', 'alguien@gmail.com');
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e is not null, 'no se puede cargar un correo de fuera de la empresa');

  insert into auth.users (id, email) values (u_j, 'prueba.j@parisautos.com.ar'), (u_s, 'prueba.s@parisautos.com.ar'),
    (u_e1, 'prueba.e1@parisautos.com.ar'), (u_e2, 'prueba.e2@parisautos.com.ar'),
    (u_r, 'prueba.r@parischevrolet.com.ar'), (u_x, 'prueba.x@parisautos.com.ar');
  select count(*) into n from public.personas where auth_user_id is not null and correo like 'prueba.%';
  perform pg_temp.ok(n = 6, 'el ingreso queda vinculado a la persona por su correo');

  begin
    insert into auth.users (id, email) values (gen_random_uuid(), 'desconocido@parisautos.com.ar');
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e is not null, 'un correo que nadie dio de alta no puede entrar');

  -- Catálogo: lo arma el jefe -------------------------------------------------------
  perform pg_temp.como(u_j);
  set local role authenticated;
  insert into public.tareas_tipo (area_id, nombre, tipo) values (a_cont, 'Facturación por objetivo', 'comun') returning id into tt1;
  insert into public.tareas_tipo (area_id, nombre, tipo) values (a_cont, 'Conciliación bancaria', 'conciliacion') returning id into tt2;
  insert into public.tareas_tipo (area_id, nombre, tipo, doble_firma) values (a_cont, 'Liquidación con revisión', 'comun', true) returning id into tt3;
  insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto) values (tt1, 1, 'Paso 1'), (tt1, 2, 'Paso 2'), (tt3, 1, 'Preparar');
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia) values (tt1, emp, p_e1, 'dia_fijo', 10) returning id into pr1;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia) values (tt2, emp, p_e2, 'dia_habil', 3) returning id into pr2;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, revisor_id) values (tt3, emp, p_e1, p_r) returning id into pr3;
  reset role;

  e := pg_temp.error_de(u_e1, format($q$insert into public.programaciones (tarea_tipo_id, responsable_id) values (%L, %L)$q$, tt1, p_e1));
  perform pg_temp.ok(e is not null, 'un empleado no puede crear programaciones');

  -- Apertura del mes ---------------------------------------------------------------
  e := pg_temp.error_de(u_e1, format('select public.generar_periodo(%L, %s, %s)', a_cont, v_anio, v_mes));
  perform pg_temp.ok(e is not null, 'un empleado no puede abrir el mes');
  v := pg_temp.valor(u_j, format('select public.generar_periodo(%L, %s, %s)', a_cont, v_anio, v_mes));
  perform pg_temp.ok(v = '3', 'abrir el mes crea una tarea por programación');
  v := pg_temp.valor(u_j, format('select public.generar_periodo(%L, %s, %s)', a_cont, v_anio, v_mes));
  perform pg_temp.ok(v = '0', 'abrir el mes dos veces no duplica');

  select id into per from public.periodos where area_id = a_cont and anio = v_anio and mes = v_mes;
  select id into t1 from public.tareas where periodo_id = per and programacion_id = pr1;
  select id into t2 from public.tareas where periodo_id = per and programacion_id = pr2;
  select id into t3 from public.tareas where periodo_id = per and programacion_id = pr3;
  perform pg_temp.ok((select vence_el from public.tareas where id = t1) is not null, 'la fecha se calcula sola desde la programación');
  perform pg_temp.ok((select count(*) from public.tareas_pasos where tarea_id = t1) = 2, 'la tarea nace con el checklist del catálogo');

  -- Quién ve qué -------------------------------------------------------------------
  e := pg_temp.error_de(null, 'select count(*) from public.tareas');
  perform pg_temp.ok(e is not null, 'sin sesión no se ve ninguna tarea');
  perform pg_temp.ok(pg_temp.valor(u_e1, 'select count(*) from public.tareas') = '2', 'el empleado ve solo las suyas');
  perform pg_temp.ok(pg_temp.valor(u_e2, 'select count(*) from public.tareas') = '1', 'otro empleado ve solo la suya');
  perform pg_temp.ok(pg_temp.valor(u_s, 'select count(*) from public.tareas') = '2', 'el supervisor ve las de su equipo');
  perform pg_temp.ok(pg_temp.valor(u_j, 'select count(*) from public.tareas') = '3', 'el jefe ve todas las del área');
  perform pg_temp.ok(pg_temp.valor(u_r, 'select count(*) from public.tareas') = '1', 'el revisor ve la que tiene que revisar');
  perform pg_temp.ok(pg_temp.valor(u_x, 'select count(*) from public.tareas') = '0', 'alguien de otra área no ve nada');
  perform pg_temp.ok(pg_temp.valor(u_x, 'select count(*) from public.tareas_tipo') = '0', 'otra área no ve el catálogo');
  perform pg_temp.ok(pg_temp.valor(u_e1, format('select count(*) from public.tareas_pasos where tarea_id = %L', t2)) = '0', 'no se ve el checklist de una tarea ajena');

  -- Nadie cambia una tarea por fuera de las acciones -------------------------------
  e := pg_temp.error_de(u_e1, format($q$update public.tareas set estado = 'terminada' where id = %L$q$, t1));
  perform pg_temp.ok(e is not null, 'no se puede cambiar una tarea directo en la tabla');
  e := pg_temp.error_de(u_e2, format('select public.iniciar_tarea(%L)', t1));
  perform pg_temp.ok(e is not null, 'no se puede trabajar una tarea ajena');
  e := pg_temp.error_de(u_s, format('select public.reasignar_tarea(%L, %L)', t1, p_e2));
  perform pg_temp.ok(e is not null, 'el supervisor no reasigna fuera de su equipo');
  e := pg_temp.error_de(u_j, format('select public.reasignar_tarea(%L, %L)', t1, p_e1));
  perform pg_temp.ok(e is null, 'el jefe reasigna en el área');

  -- Reemplazo durante una ausencia -------------------------------------------------
  insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_e1, privado.hoy(), privado.hoy(), p_e2);
  perform pg_temp.ok(pg_temp.valor(u_e2, 'select count(*) from public.tareas') = '3', 'el reemplazo ve las tareas de quien falta');
  delete from public.ausencias where persona_id = p_e1;

  -- Terminar en cero ----------------------------------------------------------------
  e := pg_temp.error_de(u_e1, format('select public.terminar_tarea(%L)', t1));
  perform pg_temp.ok(e is not null, 'no se termina con el checklist incompleto');
  e := pg_temp.error_de(u_e1, format($q$select public.terminar_en_cero(%L, '')$q$, t1));
  perform pg_temp.ok(e is not null, 'terminar en cero exige el motivo');
  e := pg_temp.error_de(u_e1, format($q$select public.terminar_en_cero(%L, 'No se cumplió el objetivo del mes, no se factura')$q$, t1));
  perform pg_temp.ok(e is null, 'se puede terminar en cero con motivo');
  perform pg_temp.ok((select estado = 'terminada' and resultado = 'en_cero' from public.tareas where id = t1), 'queda terminada y marcada en cero');
  perform pg_temp.ok((select count(*) from public.comentarios where tarea_id = t1 and texto like 'Terminada en cero:%') = 1, 'el motivo queda como constancia en la conversación');

  -- Conciliación: no cierra con diferencia sin explicar ----------------------------
  perform pg_temp.valor(u_e2, format('select public.guardar_conciliacion(%L, 100, 90)', t2));
  e := pg_temp.error_de(u_e2, format('select public.terminar_tarea(%L)', t2));
  perform pg_temp.ok(e is not null, 'una conciliación con diferencia sin explicar no se termina');

  -- Doble firma -----------------------------------------------------------------------
  perform pg_temp.valor(u_e1, format('select public.marcar_paso(id, true) from public.tareas_pasos where tarea_id = %L', t3));
  perform pg_temp.ok(pg_temp.valor(u_e1, format('select public.terminar_tarea(%L)', t3)) = 'en_revision', 'con doble firma pasa a revisión');
  e := pg_temp.error_de(u_e1, format('select public.revisar_tarea(%L, true)', t3));
  perform pg_temp.ok(e is not null, 'quien preparó no puede revisar');
  perform pg_temp.ok(pg_temp.valor(u_r, format('select public.revisar_tarea(%L, true)', t3)) = 'terminada', 'el revisor aprueba');
  perform pg_temp.ok((select count(*) from public.firmas where tarea_id = t3) = 2, 'quedan las firmas de preparó y revisó');

  -- Lo que solo se agrega -----------------------------------------------------------
  begin
    update public.comentarios set texto = 'cambiado' where tarea_id = t1;
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e is not null, 'los comentarios no se editan, ni con permisos de dueño');
  begin
    delete from public.historial;
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e is not null, 'el historial no se borra, ni con permisos de dueño');
  perform pg_temp.ok((select count(*) from public.historial where tarea_id = t1) > 0, 'el historial registra los cambios de la tarea');
  perform pg_temp.ok(pg_temp.valor(u_x, 'select count(*) from public.historial') = '0', 'otra área no ve el historial');

  -- Accesos sin claves --------------------------------------------------------------
  perform pg_temp.como(u_j);
  set local role authenticated;
  insert into public.accesos (area_id, sitio, usuario) values (a_cont, 'Sitio de prueba', 'usuario') returning id into acc;
  insert into public.accesos_titulares (acceso_id, persona_id) values (acc, p_e1), (acc, p_e2);
  reset role;
  perform pg_temp.ok(pg_temp.valor(u_e1, 'select count(*) from public.accesos') = '1', 'el titular ve su acceso');
  perform pg_temp.ok(pg_temp.valor(u_s, 'select count(*) from public.accesos') = '0', 'quien no es titular no lo ve');
  e := pg_temp.error_de(u_e1, format('insert into public.accesos_cambios (acceso_id, persona_id) values (%L, %L)', acc, p_e1));
  perform pg_temp.ok(e is null, 'el titular registra que cambió la clave');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_e2) = 1, 'los demás titulares reciben el aviso');

  -- Altas -----------------------------------------------------------------------------
  e := pg_temp.error_de(u_e1, format($q$select public.dar_de_alta('N', 'prueba.n@parisautos.com.ar', %L, 'empleado')$q$, a_cont));
  perform pg_temp.ok(e is not null, 'un empleado no da altas');
  e := pg_temp.error_de(u_j, format($q$select public.dar_de_alta('N', 'prueba.n@parisautos.com.ar', %L, 'jefe')$q$, a_cont));
  perform pg_temp.ok(e is not null, 'un jefe de área no nombra otro jefe');
  e := pg_temp.error_de(u_j, format($q$select public.dar_de_alta('N', 'prueba.n@parisautos.com.ar', %L, 'empleado', %L)$q$, a_cont, p_s));
  perform pg_temp.ok(e is null, 'el jefe da de alta en su área');

  -- Cierre de mes ----------------------------------------------------------------------
  ts := pg_temp.valor(u_e1, format($q$select public.crear_tarea_suelta(%L, 'Tarea suelta pendiente')$q$, a_cont))::uuid;
  perform pg_temp.valor(u_e1, format($q$select public.poner_esperando(%L, 'Respuesta del banco')$q$, ts));
  e := pg_temp.error_de(u_e1, format('select public.cerrar_periodo(%L)', per));
  perform pg_temp.ok(e is not null, 'un empleado no cierra el mes');
  e := pg_temp.error_de(u_s, format('select public.cerrar_periodo(%L)', per));
  perform pg_temp.ok(e is not null, 'un supervisor no cierra el mes');
  e := pg_temp.error_de(u_j, format('select public.cerrar_periodo(%L)', per));
  perform pg_temp.ok(e like '%todavía no terminó%', 'el jefe no puede cerrar el mes antes de que termine');
  -- Desde acá la prueba simula que ya es el primer día del mes siguiente (se deshace al final).
  execute format($f$create or replace function privado.hoy() returns date language sql stable set search_path = '' as $b$select %L::date$b$ $f$,
                 make_date(v_sig_anio, v_sig_mes, 1));
  v := pg_temp.valor(u_j, format('select public.cerrar_periodo(%L)', per));
  perform pg_temp.ok(v = '2', 'al cerrar pasan las 2 tareas sin terminar');

  select id into per_sig from public.periodos where area_id = a_cont and anio = v_sig_anio and mes = v_sig_mes;
  perform pg_temp.ok(per_sig is not null, 'el cierre deja abierto el mes siguiente');
  perform pg_temp.ok((select count(*) from public.tareas where periodo_id = per_sig and origen = 'programada') = 3, 'el mes nuevo trae sus propias tareas del catálogo');
  perform pg_temp.ok((select count(*) from public.tareas_con_mes where periodo_id = per_sig and de_otro_mes
                      and mes_origen_nombre = privado.nombre_mes(v_anio, v_mes)) = 2,
                     'las que pasaron dicen claramente de qué mes son');
  select id into t2_nueva from public.tareas where periodo_id = per_sig and tarea_origen_id = t2;
  perform pg_temp.ok((select saldo_libros = 100 from public.conciliaciones where tarea_id = t2_nueva), 'la conciliación sin terminar pasa con sus saldos');
  perform pg_temp.ok((select estado = 'esperando' and esperando_a is not null from public.tareas where periodo_id = per_sig and tarea_origen_id = ts), 'la que estaba esperando a otro sigue esperando');
  perform pg_temp.ok((select count(*) from public.comentarios c join public.tareas ta on ta.id = c.tarea_id
                      where ta.periodo_id = per_sig and ta.origen = 'programada') = 0,
                     'el mes nuevo no arrastra comentarios');
  perform pg_temp.ok((select count(*) from public.tareas_pasos s join public.tareas ta on ta.id = s.tarea_id
                      where ta.periodo_id = per_sig and ta.origen = 'programada' and s.hecho) = 0,
                     'el mes nuevo arranca con el checklist sin marcar');
  perform pg_temp.ok((select count(*) from public.tareas where periodo_id = per and estado_al_cierre is null) = 0, 'queda la foto del cierre');

  e := pg_temp.error_de(u_e1, format($q$insert into public.comentarios (tarea_id, autor_id, texto) values (%L, %L, 'tarde')$q$, t1, p_e1));
  perform pg_temp.ok(e is not null, 'un mes cerrado no acepta comentarios');
  e := pg_temp.error_de(u_j, format($q$select public.reabrir_tarea(%L, 'probar')$q$, t1));
  perform pg_temp.ok(e is not null, 'el jefe tampoco cambia un mes cerrado');
  begin
    update public.tareas set nombre = 'cambiado' where id = t1;
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e is not null, 'ni con permisos de dueño se cambia un mes cerrado');
  e := pg_temp.error_de(u_e1, format($q$select public.crear_tarea_anexa(%L, 'Corrección')$q$, t1));
  perform pg_temp.ok(e is null, 'la corrección va como tarea anexa en el mes abierto');

  -- Ajustes de seguridad del 28/12 ---------------------------------------------------
  insert into public.personas (nombre, correo) values ('J2', 'prueba.j2@parisautos.com.ar') returning id into p_j2;
  insert into public.membresias (persona_id, area_id, rol) values (p_j2, a_cont, 'jefe');
  e := pg_temp.error_de(u_j, format($q$select public.dar_de_alta('Otro', 'prueba.x@parisautos.com.ar', %L, 'empleado')$q$, a_cont));
  perform pg_temp.ok(e like '%otra área%', 'un jefe no suma ni renombra a alguien de otra área');
  e := pg_temp.error_de(u_j, format('select public.dar_de_baja(%L, %L)', p_j2, a_cont));
  perform pg_temp.ok(e like '%administrador%', 'un jefe no da de baja a otro jefe');
  e := pg_temp.error_de(u_j, format($q$select public.cambiar_membresia(%L, %L, 'empleado', null)$q$, p_j2, a_cont));
  perform pg_temp.ok(e like '%administrador%', 'un jefe no cambia el rol de otro jefe');
  e := pg_temp.error_de(u_j, format($q$select public.cambiar_membresia(%L, %L, 'empleado', %L)$q$, p_e2, a_cont, p_x));
  perform pg_temp.ok(e like '%misma área%', 'el jefe directo tiene que ser de la misma área');

  select id into t3b from public.tareas where periodo_id = per_sig and programacion_id = pr3 and origen = 'programada';
  perform pg_temp.valor(u_j, format('select public.marcar_paso(id, true) from public.tareas_pasos where tarea_id = %L', t3b));
  perform pg_temp.ok(pg_temp.valor(u_j, format('select public.terminar_tarea(%L)', t3b)) = 'en_revision', 'el jefe puede preparar una tarea de su área');
  e := pg_temp.error_de(u_j, format('select public.revisar_tarea(%L, true)', t3b));
  perform pg_temp.ok(e like '%preparó%', 'quien firmó preparó no firma revisó, aunque sea el jefe');
  e := pg_temp.error_de(u_e1, format($q$select public.poner_esperando(%L, 'alguien')$q$, t3b));
  perform pg_temp.ok(e like '%revisión%', 'en revisión no se pone en espera');

  select id into t1b from public.tareas where periodo_id = per_sig and programacion_id = pr1 and origen = 'programada';
  perform pg_temp.valor(u_e1, format($q$select public.terminar_en_cero(%L, 'Sin objetivo cumplido este mes')$q$, t1b));
  hz := pg_temp.valor(u_j, format($q$select public.cargar_hallazgo(%L, 'imputacion', 'Revisar cuenta')$q$, t1b))::uuid;
  e := pg_temp.error_de(u_e1, format('select public.corregir_hallazgo(%L)', hz));
  perform pg_temp.ok(e is null, 'un hallazgo se marca corregido aunque la tarea esté terminada');

  -- Primera ronda de correcciones (28/12) -------------------------------------------
  -- Reabrir una tarea terminada, con aviso al superior.
  e := pg_temp.error_de(u_e1, format($q$select public.reabrir_tarea(%L, '')$q$, t1b));
  perform pg_temp.ok(e like '%motivo%', 'reabrir exige el motivo');
  e := pg_temp.error_de(u_e2, format($q$select public.reabrir_tarea(%L, 'no es mía')$q$, t1b));
  perform pg_temp.ok(e is not null, 'no se reabre una tarea ajena');
  e := pg_temp.error_de(u_e1, format($q$select public.reabrir_tarea(%L, 'Faltó registrar una factura')$q$, t1b));
  perform pg_temp.ok(e is null, 'quien hizo la tarea la puede reabrir');
  perform pg_temp.ok((select estado = 'en_curso' and resultado is null from public.tareas where id = t1b), 'la tarea reabierta vuelve a en curso');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_s and tarea_id = t1b and motivo like '%reabrió%') = 1,
                     'al reabrir le llega un aviso al superior');
  perform pg_temp.ok((select count(*) from public.comentarios where tarea_id = t1b and texto like 'Reabierta:%') = 1, 'el motivo queda en la conversación');
  perform pg_temp.valor(u_e1, format($q$select public.terminar_en_cero(%L, 'Sin objetivo cumplido este mes')$q$, t1b));
  e := pg_temp.error_de(u_j, format($q$select public.reabrir_tarea(%L, 'Lo reviso yo', true)$q$, t1b));
  perform pg_temp.ok(e is null and (select estado = 'pendiente' from public.tareas where id = t1b), 'el jefe la reabre y la deja pendiente');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_e1 and tarea_id = t1b and motivo like '%reabrió%') = 1,
                     'si la reabre otro, el responsable se entera');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_j2 and tarea_id = t1b and motivo like '%reabrió%') = 1,
                     'si el jefe no tiene superior, avisa a los otros jefes del área');

  -- Volver a pendiente y pedir revisión.
  perform pg_temp.valor(u_e1, format('select public.iniciar_tarea(%L)', t1b));
  e := pg_temp.error_de(u_e1, format('select public.volver_a_pendiente(%L)', t1b));
  perform pg_temp.ok(e is null and (select estado = 'pendiente' from public.tareas where id = t1b), 'una tarea en curso vuelve a pendiente');
  e := pg_temp.error_de(u_e1, format('select public.pedir_revision(%L)', t1b));
  perform pg_temp.ok(e like '%checklist%', 'no se pide revisión con el checklist incompleto');
  perform pg_temp.valor(u_e1, format('select public.marcar_paso(id, true) from public.tareas_pasos where tarea_id = %L', t1b));
  perform pg_temp.ok(pg_temp.valor(u_e1, format('select public.pedir_revision(%L)', t1b)) = 'en_revision', 'se puede pedir revisión sin doble firma en el catálogo');
  perform pg_temp.ok((select revisor_id = p_s and doble_firma from public.tareas where id = t1b), 'la revisa el jefe directo del responsable');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_s and tarea_id = t1b and motivo like '%revisión%') = 1,
                     'al revisor le llega el aviso');
  perform pg_temp.valor(u_s, format($q$select public.revisar_tarea(%L, false, 'Revisar el importe')$q$, t1b));
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_e1 and tarea_id = t1b and motivo like '%devolvió%') = 1,
                     'si la devuelven, el responsable recibe el aviso');

  -- Peso por programación.
  e := pg_temp.error_de(u_e1, format('select public.fijar_peso(%L, 3::smallint, 45)', pr1));
  perform pg_temp.ok(e is not null, 'un empleado no fija el peso');
  e := pg_temp.error_de(u_s, format('select public.fijar_peso(%L, 3::smallint, 45)', pr1));
  perform pg_temp.ok(e is null, 'el supervisor fija el peso de alguien de su equipo');
  perform pg_temp.ok((select peso = 3 and minutos_estandar = 45 from public.programaciones where id = pr1), 'el peso queda en la programación');
  perform pg_temp.ok((select peso = 3 from public.tareas where id = t1b), 'y se aplica a la tarea abierta del mes');

  -- Tarea nueva: de una sola vez o mensual, peso elegido, checklist.
  e := pg_temp.error_de(u_e1, format($q$select public.crear_tarea(%L, 'Tarea sin peso', null)$q$, a_cont));
  perform pg_temp.ok(e like '%peso%', 'una tarea nueva exige elegir el peso');
  ts := pg_temp.valor(u_e1, format($q$select public.crear_tarea(%L, 'Tarea de una vez', 5::smallint, false, array['Uno', ' ', 'Dos'])$q$, a_cont))::uuid;
  perform pg_temp.ok((select peso = 5 and origen = 'suelta' from public.tareas where id = ts), 'la tarea de una vez queda con el peso elegido');
  perform pg_temp.ok((select count(*) from public.tareas_pasos where tarea_id = ts) = 2, 'y con su checklist (sin renglones vacíos)');
  ts := pg_temp.valor(u_e1, format($q$select public.crear_tarea(%L, 'Control mensual', 2::smallint, true, array['Bajar extracto'], null, %L, null, 5::smallint, null, 'Banco A')$q$, a_cont, emp))::uuid;
  -- El peso que elige un empleado en una tarea mensual queda propuesto hasta que lo confirme el superior (decisión de vale, 30/12).
  perform pg_temp.ok((select nombre = 'Control mensual · Banco A' and origen = 'programada' and peso = 1 and vence_el is not null
                      from public.tareas where id = ts), 'la tarea mensual nace en el mes con nombre, vencimiento y el peso de la definición');
  perform pg_temp.ok((select pr.peso is null and pr.peso_propuesto = 2 from public.programaciones pr join public.tareas t on t.programacion_id = pr.id where t.id = ts),
                     'el peso que eligió el empleado queda propuesto, sin aplicar');
  perform pg_temp.ok((select count(*) from public.tareas_pasos where tarea_id = ts) = 1, 'la tarea mensual trae el checklist de su definición');
  perform pg_temp.ok((select count(*) from public.avisos where persona_id = p_s and tarea_id = ts) = 1, 'el superior se entera de la tarea mensual nueva');
  e := pg_temp.error_de(u_e1, format($q$select public.crear_tarea(%L, 'Control mensual', 2::smallint, true, null, null, %L, null, null, null, 'Banco A')$q$, a_cont, emp));
  perform pg_temp.ok(e like '%ya se repite%', 'no se duplica una tarea mensual');
  e := pg_temp.error_de(u_e1, format($q$select public.crear_tarea(%L, 'CONTROL MENSUAL', 1::smallint, true, null, null, %L, null, null, null, 'Banco B')$q$, a_cont, emp));
  perform pg_temp.ok(e is null and (select count(*) from public.tareas_tipo where area_id = a_cont and lower(nombre) = 'control mensual') = 1,
                     'otro banco reutiliza la misma definición del catálogo');

  -- Ausencias: sin superposiciones.
  insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_e1, date '2030-01-10', date '2030-01-20', p_e2);
  begin
    insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_e1, date '2030-01-15', date '2030-01-25', p_r);
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e like '%superpone%', 'una persona no tiene dos ausencias superpuestas');
  begin
    insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_r, date '2030-01-18', date '2030-01-22', p_e1);
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e like '%está ausente%', 'el reemplazo no puede estar ausente en esas fechas');
  begin
    insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_e2, date '2030-01-12', date '2030-01-14', p_r);
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e like '%reemplaza a%', 'quien reemplaza no puede tomarse ausencia en esas fechas');
  begin
    insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_r, date '2030-03-01', date '2030-03-05', p_x);
    e := null;
  exception when others then e := sqlerrm; end;
  perform pg_temp.ok(e like '%misma área%', 'el reemplazo tiene que ser de la misma área');
  insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values (p_e2, date '2030-01-21', date '2030-01-31', p_e1);
  perform pg_temp.ok(true, 'ausencias encadenadas sin superposición se cargan bien');

  -- Cierre seguro (simulación del 28/12 → enero) ---------------------------------------
  declare
    ts_rev uuid; t_copia uuid; per2 uuid; per3 uuid;
    y2 int := extract(year from make_date(v_sig_anio, v_sig_mes, 1) + interval '1 month');
    m2 int := extract(month from make_date(v_sig_anio, v_sig_mes, 1) + interval '1 month');
    y3 int := extract(year from make_date(v_sig_anio, v_sig_mes, 1) + interval '2 months');
    m3 int := extract(month from make_date(v_sig_anio, v_sig_mes, 1) + interval '2 months');
  begin
    ts_rev := pg_temp.valor(u_e1, format($q$select public.crear_tarea_suelta(%L, 'Para revisar al cierre')$q$, a_cont))::uuid;
    perform pg_temp.ok((select periodo_id from public.tareas where id = ts_rev) = per_sig, 'una tarea nueva después del cierre va al mes abierto');
    perform pg_temp.valor(u_e1, format('select public.pedir_revision(%L)', ts_rev));
    -- Desde la pantalla solo se abre el mes actual o el siguiente: este lo abre la base, como la tarea programada.
    perform pg_temp.como(null);
    perform public.generar_periodo(a_cont, y2, m2);
    select id into per2 from public.periodos where area_id = a_cont and anio = y2 and mes = m2;
    execute format($f$create or replace function privado.hoy() returns date language sql stable set search_path = '' as $b$select %L::date$b$ $f$, make_date(y3, m3, 1));
    e := pg_temp.error_de(u_j, format('select public.cerrar_periodo(%L)', per2));
    perform pg_temp.ok(e like 'Primero hay que cerrar%', 'no se cierra un mes si el anterior sigue abierto (antes quedaba trabado para siempre)');
    perform pg_temp.valor(u_j, format('select public.cerrar_periodo(%L)', per_sig));
    select id into t_copia from public.tareas where tarea_origen_id = ts_rev and origen = 'pasada_mes_anterior';
    perform pg_temp.ok((select estado = 'en_revision' and revisor_id = p_s and resultado is not null from public.tareas where id = t_copia),
                       'la que estaba en revisión pasa al mes siguiente en revisión, con el mismo revisor');
    perform pg_temp.ok(exists (select 1 from public.firmas where tarea_id = t_copia and tipo = 'preparo'), 'y conserva la firma de quien la preparó');
    perform pg_temp.ok((select mes_trabajo_id from public.tareas_con_mes where id = t_copia) = per_sig, 'la copia dice a qué mes pertenece');
    perform pg_temp.ok((select sum(total) from public.avance_del_mes(per)) = (select count(*) from public.tareas where periodo_id = per and periodo_origen_id is null),
                       'el avance de un mes cuenta cada tarea una sola vez, aunque haya pasado a otro mes');
    perform pg_temp.valor(u_s, format('select public.revisar_tarea(%L, true, null)', t_copia));
    perform pg_temp.ok((select terminadas_despues from public.avance_del_mes(per_sig) where empresa_id is null) >= 1,
                       'una tarea terminada después del cierre cuenta para su mes');
    perform pg_temp.como(null);
    perform pg_temp.ok(pg_temp.error_de(u_j, 'select public.cerrar_meses_vencidos()') is not null, 'el cierre automático no lo puede llamar un usuario');
    perform public.abrir_meses_automatico();
    select id into per3 from public.periodos where area_id = a_cont and anio = y3 and mes = m3;
    perform pg_temp.ok(per3 is not null, 'la apertura diaria abre el mes actual');
    n := public.cerrar_meses_vencidos();
    perform pg_temp.ok((select estado from public.periodos where id = per2) = 'cerrado' and (select estado from public.periodos where id = per3) = 'abierto',
                       'el cierre automático cierra solo los meses que terminaron');
    perform pg_temp.ok(public.cerrar_meses_vencidos() = 0 and public.abrir_meses_automatico() = 0, 'correr de nuevo el cierre y la apertura no hace nada');
  end;

  -- Checklist guardado en el catálogo: llega a las tareas abiertas sin checklist ---------------
  declare
    tt_c uuid; pr_c uuid; pr_d uuid; t_sin uuid; t_con uuid; t_fin uuid; per3 uuid;
  begin
    per3 := privado.periodo_actual(a_cont);
    insert into public.tareas_tipo (area_id, nombre) values (a_cont, 'Definición para checklist') returning id into tt_c;
    insert into public.programaciones (tarea_tipo_id, responsable_id) values (tt_c, p_e1) returning id into pr_c;
    insert into public.programaciones (tarea_tipo_id, responsable_id) values (tt_c, p_e2) returning id into pr_d;
    t_sin := privado.crear_tarea_de_programacion(pr_c, per3);
    t_fin := privado.crear_tarea_de_programacion(pr_d, per3);
    insert into public.tareas (periodo_id, area_id, tarea_tipo_id, nombre, responsable_id, origen) values (per3, a_cont, tt_c, 'Ya tiene checklist', p_e1, 'suelta') returning id into t_con;
    insert into public.tareas_pasos (tarea_id, orden, texto) values (t_con, 1, 'Paso propio');
    update public.tareas set estado = 'terminada', resultado = 'con_movimiento', terminada_el = now() where id = t_fin;
    e := pg_temp.error_de(u_e1, format($q$select public.guardar_checklist(%L, array['A'])$q$, tt_c));
    perform pg_temp.ok(e is not null, 'un empleado no cambia el checklist de una definición');
    v := pg_temp.valor(u_j, format($q$select public.guardar_checklist(%L, array['Primero', ' ', 'Segundo'])$q$, tt_c));
    perform pg_temp.ok(v = '1', 'el checklist se agrega a la tarea abierta que no tenía');
    perform pg_temp.ok((select string_agg(texto, '|' order by orden) from public.tareas_pasos where tarea_id = t_sin) = 'Primero|Segundo', 'con los pasos en orden y sin renglones vacíos');
    perform pg_temp.ok((select count(*) from public.tareas_pasos where tarea_id = t_con) = 1, 'no toca la tarea que ya tenía su checklist');
    perform pg_temp.ok((select count(*) from public.tareas_pasos where tarea_id = t_fin) = 0, 'no toca la tarea terminada');
    perform pg_temp.ok((select count(*) from public.tareas_tipo_pasos where tarea_tipo_id = tt_c) = 2, 'queda en la definición para las tareas que nazcan después');
    v := pg_temp.valor(u_j, format($q$select public.guardar_checklist(%L, array['Primero', 'Segundo', 'Tercero'])$q$, tt_c));
    perform pg_temp.ok(v = '0' and (select count(*) from public.tareas_pasos where tarea_id = t_sin) = 2, 'guardar de nuevo no pisa el checklist que la tarea ya tiene');
  end;

  raise notice 'TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
