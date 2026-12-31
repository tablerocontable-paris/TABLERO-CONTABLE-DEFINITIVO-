-- Pruebas de la base para crecer (31/12/2026), migración "base_para_crecer".
--   1. Buscador: sin tildes, con errores de tipeo, en detalle, comentarios y pasos; solo lo que la persona puede ver.
--   2. Cambios en lote: todo o nada; los mismos permisos de cada acción; tope de 200.
--   3. Descargar a Excel: solo lo que la persona puede ver, con nombres; las anuladas no.
--   4. Interruptores: persona > área > valor de siempre; los cambia solo el jefe del área o el administrador.
--   5. Tiempo máximo esperando un bloqueo (3 s) y tope general (8 s) para quien usa la página.
--   6. Sugerencias de índices: sin index_advisor no falla; las ve solo el administrador.
-- Corre dentro de una transacción que se deshace al final.
begin;

create function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true); end $$;
create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'PRUEBA FALLIDA: %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;
create function pg_temp.error_de(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform pg_temp.como(p_uid); execute 'set local role authenticated'; execute p_sql; execute 'reset role'; return null;
exception when others then execute 'reset role'; return sqlerrm;
end $$;
create function pg_temp.cuenta_de(p_uid uuid, p_sql text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.como(p_uid); execute 'set local role authenticated'; execute p_sql into n; execute 'reset role'; return n;
end $$;
create function pg_temp.texto_de(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.como(p_uid); execute 'set local role authenticated'; execute p_sql into v; execute 'reset role'; return v;
end $$;

do $$
declare
  a uuid; b uuid; emp uuid; p_j uuid; p_e uuid; p_e2 uuid; p_x uuid; p_adm uuid; tt uuid; tt2 uuid; per uuid;
  t1 uuid; t2 uuid; t3 uuid; t_an uuid; e text; n int; v text; j jsonb;
  u_j uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_e2 uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); u_adm uuid := gen_random_uuid();
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
begin
  insert into public.areas (nombre) values ('Crecer A') returning id into a;
  insert into public.areas (nombre) values ('Crecer B') returning id into b;
  insert into public.empresas (nombre) values ('Empresa crecer') returning id into emp;
  insert into public.personas (nombre, correo) values ('Jefa Crecer', 'cre.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('Empleada Crecer', 'cre.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('Empleado Dos Crecer', 'cre.e2@parisautos.com.ar') returning id into p_e2;
  insert into public.personas (nombre, correo) values ('Otra área', 'cre.x@parisautos.com.ar') returning id into p_x;
  insert into public.personas (nombre, correo, es_admin) values ('Admin Crecer', 'cre.adm@parisautos.com.ar', true) returning id into p_adm;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 30), (p_e, a, 'empleado', p_j, privado.hoy() - 30),
    (p_e2, a, 'empleado', p_j, privado.hoy() - 30), (p_x, b, 'jefe', null, privado.hoy() - 30);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
    (u_j, 'cre.j@parisautos.com.ar', '', now()), (u_e, 'cre.e@parisautos.com.ar', '', now()), (u_e2, 'cre.e2@parisautos.com.ar', '', now()),
    (u_x, 'cre.x@parisautos.com.ar', '', now()), (u_adm, 'cre.adm@parisautos.com.ar', '', now());

  insert into public.tareas_tipo (area_id, nombre) values (a, 'CONCILIACIÓN BANCARIA GALICIA') returning id into tt;
  insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto) values (tt, 1, 'Bajar el extracto del homebanking');
  insert into public.tareas_tipo (area_id, nombre) values (a, 'Liquidación de Ingresos Brutos') returning id into tt2;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla) values (tt, emp, p_e, 'sin_fecha'), (tt2, emp, p_e2, 'sin_fecha');
  perform privado.generar_periodo_interno(a, v_anio, v_mes);
  select id into per from public.periodos where area_id = a and anio = v_anio and mes = v_mes;
  select id into t1 from public.tareas where periodo_id = per and tarea_tipo_id = tt;
  select id into t2 from public.tareas where periodo_id = per and tarea_tipo_id = tt2;
  update public.tareas set detalle = 'Revisar la cuenta del Banco Nación también' where id = t2;
  insert into public.comentarios (tarea_id, autor_id, texto) values (t1, p_e, 'Falta el cheque rechazado de Mendoza');
  insert into public.tareas (periodo_id, area_id, nombre, responsable_id, origen, estado) values (per, a, 'Anulada de prueba crecer', p_e, 'suelta', 'anulada') returning id into t_an;
  perform pg_temp.ok(t1 is not null and t2 is not null, '0. el mes tiene las tareas');

  -- 1. Buscador ---------------------------------------------------------------------------------------------------
  perform pg_temp.ok(pg_temp.texto_de(u_j, format($q$select string_agg(id::text, ',') from public.buscar_en_el_area(%L, 'conciliacion')$q$, a)) = t1::text,
    '1. sin tildes: "conciliacion" encuentra "CONCILIACIÓN"');
  perform pg_temp.ok(pg_temp.texto_de(u_j, format($q$select string_agg(id::text, ',') from public.buscar_en_el_area(%L, 'conciliasion bancaria')$q$, a)) = t1::text,
    '1. con error de tipeo: "conciliasion bancaria" también');
  perform pg_temp.ok(pg_temp.texto_de(u_j, format($q$select donde from public.buscar_en_el_area(%L, 'banco nacion')$q$, a)) = 'detalle', '1. lee el detalle');
  perform pg_temp.ok(pg_temp.texto_de(u_j, format($q$select donde || '|' || fragmento from public.buscar_en_el_area(%L, 'cheque rechazado')$q$, a)) like 'comentario|Falta el cheque%', '1. lee los comentarios (y muestra el pedazo)');
  perform pg_temp.ok(pg_temp.texto_de(u_j, format($q$select donde from public.buscar_en_el_area(%L, 'homebanking')$q$, a)) = 'paso', '1. lee los pasos del checklist');
  perform pg_temp.ok(pg_temp.cuenta_de(u_x, format($q$select count(*) from public.buscar_en_el_area(%L, 'conciliacion')$q$, a)) = 0, '1. alguien de otra área no encuentra nada');
  perform pg_temp.ok(pg_temp.cuenta_de(u_e2, format($q$select count(*) from public.buscar_en_el_area(%L, 'cheque')$q$, a))
    = pg_temp.cuenta_de(u_e2, format($q$select count(*) from public.tareas where id = %L$q$, t1)), '1. un empleado encuentra solo lo que puede ver');
  perform pg_temp.ok(pg_temp.cuenta_de(u_j, format($q$select count(*) from public.buscar_en_el_area(%L, 'c')$q$, a)) = 0, '1. con menos de 2 letras no busca');
  e := pg_temp.error_de(u_j, format($q$select * from public.buscar_en_el_area(%L, repeat('x', 101))$q$, a));
  perform pg_temp.ok(e like 'La búsqueda es demasiado larga%', '1. una búsqueda de más de 100 letras se rechaza');

  -- 2. Cambios en lote ---------------------------------------------------------------------------------------------
  n := pg_temp.cuenta_de(u_j, format($q$select public.cambiar_en_lote(array[%L, %L]::uuid[], 'urgente')$q$, t1, t2));
  perform pg_temp.ok(n = 2 and (select bool_and(urgente) from public.tareas where id in (t1, t2)), '2. el jefe marca urgentes dos tareas juntas');
  e := pg_temp.error_de(u_e, format($q$select public.cambiar_en_lote(array[%L]::uuid[], 'no_urgente')$q$, t1));
  perform pg_temp.ok(e is not null and (select urgente from public.tareas where id = t1), '2. un empleado no cambia lo que la acción de siempre no le deja (' || coalesce(e, '') || ')');
  e := pg_temp.error_de(u_e, format($q$select public.cambiar_en_lote(array[%L, %L]::uuid[], 'iniciar')$q$, t1, t2));
  perform pg_temp.ok(e like '%No se cambió ninguna.%' and (select estado from public.tareas where id = t1) = 'pendiente',
    '2. todo o nada: si una no se puede (la de otro), no cambia ninguna (' || coalesce(e, '') || ')');
  n := pg_temp.cuenta_de(u_e, format($q$select public.cambiar_en_lote(array[%L, %L]::uuid[], 'iniciar')$q$, t1, t1));
  perform pg_temp.ok(n = 1 and (select estado from public.tareas where id = t1) = 'en_curso', '2. las suyas sí, y una repetida cuenta una vez');
  n := pg_temp.cuenta_de(u_j, format($q$select public.cambiar_en_lote(array[%L]::uuid[], 'reasignar', %L)$q$, t2, p_e));
  perform pg_temp.ok(n = 1 and (select responsable_id from public.tareas where id = t2) = p_e, '2. el jefe reasigna en lote');
  e := pg_temp.error_de(u_j, $q$select public.cambiar_en_lote(array(select gen_random_uuid() from generate_series(1, 201)), 'urgente')$q$);
  perform pg_temp.ok(e like 'Se pueden cambiar hasta 200%', '2. más de 200 juntas se rechaza');
  e := pg_temp.error_de(u_j, format($q$select public.cambiar_en_lote(array[%L]::uuid[], 'borrar')$q$, t1));
  perform pg_temp.ok(e like 'Cambio en lote desconocido%', '2. una acción desconocida se rechaza');

  -- 3. Descargar a Excel ---------------------------------------------------------------------------------------------
  perform pg_temp.ok(pg_temp.cuenta_de(u_j, format($q$select count(*) from public.exportar_tareas(array[%L]::uuid[])$q$, per)) = 2, '3. el jefe baja las tareas del mes (sin la anulada)');
  perform pg_temp.ok(pg_temp.texto_de(u_j, format($q$select empresa || '|' || responsable from public.exportar_tareas(array[%L]::uuid[], array[%L]::uuid[])$q$, per, t1)) = 'Empresa crecer|Empleada Crecer',
    '3. con nombres de empresa y responsable, y solo las elegidas');
  perform pg_temp.ok(pg_temp.cuenta_de(u_x, format($q$select count(*) from public.exportar_tareas(array[%L]::uuid[])$q$, per)) = 0, '3. alguien de otra área no baja nada');

  -- 4. Interruptores -----------------------------------------------------------------------------------------------
  j := pg_temp.texto_de(u_e, format('select public.mis_interruptores(%L)::text', a))::jsonb;
  perform pg_temp.ok((j ->> 'seleccion_multiple')::boolean and (j ->> 'descargar_excel')::boolean, '4. sin excepciones vale el valor de siempre');
  e := pg_temp.error_de(u_e, format($q$select public.cambiar_interruptor('seleccion_multiple', %L, null, false)$q$, a));
  perform pg_temp.ok(e like 'Las funciones las prende o apaga el jefe%', '4. un empleado no las cambia');
  e := pg_temp.error_de(u_x, format($q$select public.cambiar_interruptor('seleccion_multiple', %L, null, false)$q$, a));
  perform pg_temp.ok(e is not null, '4. el jefe de otra área tampoco');
  e := pg_temp.error_de(u_j, format($q$select public.cambiar_interruptor('seleccion_multiple', %L, null, false)$q$, a));
  perform pg_temp.ok(e is null and not (pg_temp.texto_de(u_e, format('select public.mis_interruptores(%L)::text', a))::jsonb ->> 'seleccion_multiple')::boolean,
    '4. el jefe la apaga para el área');
  e := pg_temp.error_de(u_j, format($q$select public.cambiar_interruptor('seleccion_multiple', null, %L, true)$q$, p_e));
  perform pg_temp.ok(e is null and (pg_temp.texto_de(u_e, format('select public.mis_interruptores(%L)::text', a))::jsonb ->> 'seleccion_multiple')::boolean
    and not (pg_temp.texto_de(u_e2, format('select public.mis_interruptores(%L)::text', a))::jsonb ->> 'seleccion_multiple')::boolean,
    '4. y la prende solo para una persona (la persona gana sobre el área)');
  e := pg_temp.error_de(u_j, format($q$select public.cambiar_interruptor('seleccion_multiple', %L, null, null)$q$, a));
  perform pg_temp.ok(e is null and (pg_temp.texto_de(u_e2, format('select public.mis_interruptores(%L)::text', a))::jsonb ->> 'seleccion_multiple')::boolean,
    '4. con null vuelve al valor de siempre');
  e := pg_temp.error_de(u_adm, format($q$select public.cambiar_interruptor('descargar_excel', %L, null, false)$q$, b));
  perform pg_temp.ok(e is null, '4. el administrador puede en cualquier área');
  perform pg_temp.ok(pg_temp.cuenta_de(u_e2, 'select count(*) from public.interruptores') = 0, '4. un empleado no ve las excepciones de otros');
  perform pg_temp.ok(privado.historial_sin_cobertura() is null, '4. las tablas nuevas quedan con historial');

  -- 6. Sugerencias de índices --------------------------------------------------------------------------------------
  perform pg_temp.ok(privado.revisar_indices() >= 0, '6. la revisión de índices corre aunque no esté index_advisor');
  e := pg_temp.error_de(u_j, 'select count(*) from public.sugerencias_de_indices()');
  perform pg_temp.ok(e like 'Solo los administradores%', '6. las sugerencias las ve solo el administrador');
  perform pg_temp.ok(pg_temp.error_de(u_adm, 'select count(*) from public.sugerencias_de_indices()') is null, '6. el administrador sí');

  -- 7. Velocidad real ------------------------------------------------------------------------------------------------
  n := pg_temp.cuenta_de(u_e, $q$select public.registrar_velocidad('[{"metrica":"LCP","valor":1800,"pantalla":"hoy","equipo":"compu"},{"metrica":"LCP","valor":3200,"pantalla":"tablero","equipo":"compu"},{"metrica":"INP","valor":120,"pantalla":"hoy","equipo":"celular"},{"metrica":"CLS","valor":0.02,"pantalla":"hoy","equipo":"compu"}]'::jsonb)$q$);
  perform pg_temp.ok(n = 4, '7. la página anota la velocidad de la visita');
  e := pg_temp.error_de(u_e, $q$select public.registrar_velocidad('[{"metrica":"OTRA","valor":1,"pantalla":"hoy","equipo":"compu"}]'::jsonb)$q$);
  perform pg_temp.ok(e is not null, '7. una medida desconocida se rechaza');
  e := pg_temp.error_de(u_e, $q$select public.registrar_velocidad((select jsonb_agg(jsonb_build_object('metrica','LCP','valor',1,'pantalla','hoy','equipo','compu')) from generate_series(1, 11)))$q$);
  perform pg_temp.ok(e like 'Hasta 10 medidas%', '7. más de 10 por envío se rechaza');
  e := pg_temp.error_de(u_e, 'select count(*) from public.velocidad_real()');
  perform pg_temp.ok(e like 'Solo los administradores%', '7. el resumen lo ve solo el administrador');
  perform pg_temp.ok(pg_temp.texto_de(u_adm, $q$select p75::text || '|' || medidas || '|' || buenas_pct from public.velocidad_real() where metrica = 'LCP' and equipo = 'compu'$q$) = '2850.000|2|50',
    '7. el administrador ve el percentil 75 y cuántas visitas fueron buenas');
  e := pg_temp.error_de(u_e, 'select count(*) from privado.velocidad_pagina');
  perform pg_temp.ok(e like 'permission denied%', '7. nadie de la página lee la tabla de velocidad');
end $$;

-- 5. Tiempos máximos del rol de la página
do $$
declare c text[];
begin
  select setconfig into c from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticated' and s.setdatabase = 0;
  if not ('lock_timeout=3s' = any (c) and 'statement_timeout=8s' = any (c)) then
    raise exception 'PRUEBA FALLIDA: 5. el rol de la página tiene que esperar un bloqueo 3 s como mucho y 8 s cada consulta (%)', c;
  end if;
  raise notice 'ok - 5. un bloqueo se espera 3 s como mucho y cada consulta 8 s';
end $$;

rollback;
