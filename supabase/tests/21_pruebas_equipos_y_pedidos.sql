-- Equipos y pedidos (31/12/2026, brainstorming, vale: "vamos con todas"): matriz de polivalencia, capacidad contra carga,
-- pedidos con clasificación y turno rotativo, y plazo de respuesta de pedidos.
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

do $$
declare
  a uuid; emp uuid; p_j uuid; p_s uuid; p_e uuid; p_f uuid; e text; v text; n int;
  u_j uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_f uuid := gen_random_uuid();
  tt_iva uuid; tt_banco uuid; pr_iva uuid; pr_banco uuid; per uuid; t uuid; tipo uuid; ped1 uuid; ped2 uuid; ped3 uuid;
  m0 date := date_trunc('month', privado.hoy())::date;
begin
  insert into public.areas (nombre) values ('Equipo A') returning id into a;
  insert into public.empresas (nombre) values ('Empresa equipo') returning id into emp;
  insert into public.personas (nombre, correo) values ('EJ', 'equipo.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('ES', 'equipo.s@parisautos.com.ar') returning id into p_s;
  insert into public.personas (nombre, correo) values ('EE', 'equipo.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('EF', 'equipo.f@parisautos.com.ar') returning id into p_f;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 200), (p_s, a, 'supervisor', p_j, privado.hoy() - 200),
    (p_e, a, 'empleado', p_s, privado.hoy() - 200), (p_f, a, 'empleado', p_s, privado.hoy() - 200);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
    (u_j, 'equipo.j@parisautos.com.ar', '', now()), (u_s, 'equipo.s@parisautos.com.ar', '', now()),
    (u_e, 'equipo.e@parisautos.com.ar', '', now()), (u_f, 'equipo.f@parisautos.com.ar', '', now());

  insert into public.tareas_tipo (area_id, nombre, minutos_estandar) values (a, 'Liquidación de IVA', 600) returning id into tt_iva;
  insert into public.tareas_tipo (area_id, nombre, tipo, minutos_estandar) values (a, 'Conciliación bancaria', 'conciliacion', 120) returning id into tt_banco;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt_iva, emp, p_e) returning id into pr_iva;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id) values (tt_banco, emp, p_f) returning id into pr_banco;
  perform privado.generar_periodo_interno(a, extract(year from m0)::int, extract(month from m0)::int);
  select id into per from public.periodos where area_id = a and make_date(anio, mes, 1) = m0;

  -- 1. Matriz de polivalencia -----------------------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('select public.fijar_habilidad(%L, %L, %L)', p_e, tt_iva, 'sabe'));
  perform pg_temp.ok(e like '%jefe o un supervisor%', '1. un empleado no carga la matriz de polivalencia');
  e := pg_temp.error_de(u_s, format('select public.fijar_habilidad(%L, %L, %L)', p_e, tt_iva, 'ensena'));
  perform pg_temp.ok(e is null, '1. el supervisor marca que una persona enseña una tarea');
  e := pg_temp.error_de(u_s, format('select public.fijar_habilidad(%L, %L, %L)', p_f, tt_iva, 'aprendiendo'));
  v := pg_temp.valor(u_j, format('select string_agg(saben || ''|'' || coalesce(unica_persona_id::text, ''-''), '','' order by nombre) from public.riesgos_polivalencia(%L)', a));
  perform pg_temp.ok(v = '0|-,1|' || p_e, '1. Conciliación bancaria no la sabe nadie; IVA depende de una sola persona (quien aprende no cuenta): ' || v);
  update public.tareas set estado = 'terminada', resultado = 'con_movimiento', terminada_el = now(), terminada_por = p_f
  where programacion_id = pr_banco and periodo_id = per;
  v := pg_temp.valor(u_j, format('select string_agg(saben::text, '','' order by nombre) from public.riesgos_polivalencia(%L)', a));
  perform pg_temp.ok(v = '1,1', '1. haberla terminado sin nivel cargado cuenta como que sabe: ' || v);
  update public.tareas set estado = 'pendiente', resultado = null, terminada_el = null, terminada_por = null
  where programacion_id = pr_banco and periodo_id = per;
  insert into public.ausencias (persona_id, desde, hasta) values (p_e, privado.hoy() + 5, privado.hoy() + 9);
  v := pg_temp.valor(u_j, format('select ausente_desde::text from public.riesgos_polivalencia(%L) where tarea_tipo_id = %L', a, tt_iva));
  perform pg_temp.ok(v = (privado.hoy() + 5)::text, '1. avisa la próxima ausencia de la única persona que sabe');
  v := pg_temp.valor(u_e, format('select count(*)::text from public.matriz_polivalencia(%L)', a));
  perform pg_temp.ok(v like 'ERROR:%', '1. un empleado no ve la matriz');
  v := pg_temp.valor(u_e, 'select count(*)::text from public.habilidades');
  perform pg_temp.ok(v = '1', '1. un empleado ve solo su propia fila de habilidades');

  -- 2. Capacidad contra carga ------------------------------------------------------------------------------
  v := pg_temp.valor(u_j, format($q$select string_agg(persona_id::text || '|' || horas_carga || '|' || se_pasa, ',' order by persona_id)
    from public.capacidad_contra_carga(%L, %L, %L) where persona_id in (%L, %L)$q$, a, privado.hoy(), privado.hoy() + 13, p_e, p_f));
  perform pg_temp.ok(v like '%' || p_e || '|10.0|%' and v like '%' || p_f || '|2.0|false%', '2. la carga sale de los minutos estándar de lo abierto: ' || v);
  e := pg_temp.error_de(u_j, format('select public.fijar_horas_semana(%L, %L, 1)', a, p_e));
  v := pg_temp.valor(u_j, format('select se_pasa::text from public.capacidad_contra_carga(%L, %L, %L) where persona_id = %L', a, privado.hoy(), privado.hoy() + 13, p_e));
  perform pg_temp.ok(e is null and v = 'true', '2. con pocas horas por semana y una ausencia, se pasa');
  v := pg_temp.valor(u_s, format('select count(*)::text from public.capacidad_contra_carga(%L)', a));
  perform pg_temp.ok(v = '3', '2. el supervisor ve su capacidad y la de su equipo, no la del jefe');
  v := pg_temp.valor(u_e, format('select count(*)::text from public.capacidad_contra_carga(%L)', a));
  perform pg_temp.ok(v like 'ERROR:%', '2. un empleado no ve la capacidad');
  e := pg_temp.error_de(u_s, format('select public.fijar_horas_semana(%L, %L, 20)', a, p_e));
  perform pg_temp.ok(e like '%jefe%', '2. las horas de cada persona las fija el jefe');

  -- 3. Turno y plazo -------------------------------------------------------------------------------------------
  e := pg_temp.error_de(u_j, format('select public.guardar_ajustes_equipo(%L, 45, 2::smallint)', a));
  perform pg_temp.ok(e is null, '3. el jefe fija las horas por semana y el plazo de los pedidos sin tipo');
  v := pg_temp.valor(u_j, format('select public.guardar_tipo_pedido(%L, null, %L, 5::smallint)::text', a, 'Informe para gerencia'));
  tipo := v::uuid;
  e := pg_temp.error_de(u_s, format('select public.guardar_turno_pedidos(%L, array[%L, %L]::uuid[])', a, p_e, p_f));
  perform pg_temp.ok(e like '%jefe%', '3. el turno lo arma el jefe');
  e := pg_temp.error_de(u_j, format('select public.guardar_turno_pedidos(%L, array[%L, %L]::uuid[])', a, p_e, p_f));
  perform pg_temp.ok(e is null, '3. el jefe arma el turno');
  insert into public.ausencias (persona_id, desde, hasta) values (p_f, privado.hoy(), privado.hoy());
  e := pg_temp.error_de(u_s, format($q$insert into public.pedidos (area_destino_id, canal, pedido_por_texto, detalle, creado_por, tipo_id, responsable_id)
    values (%L, 'mail', 'Gerencia', 'Informe de ventas', %L, %L, %L)$q$, a, p_s, tipo, p_s));
  select id, responsable_id into ped1 from public.pedidos where area_destino_id = a and detalle = 'Informe de ventas';
  perform pg_temp.ok(e is null and (select responsable_id from public.pedidos where id = ped1) = p_e,
    '3. el turno pone al primero que no está ausente, aunque el pedido traiga otro responsable');
  perform pg_temp.ok((select vence_el from public.pedidos where id = ped1) = privado.sumar_habiles(privado.hoy(), 5), '3. el plazo sale del tipo de pedido (5 hábiles)');
  perform pg_temp.ok(exists (select 1 from public.avisos where persona_id = p_e and motivo like 'Te toca un pedido nuevo%'), '3. se le avisa a quien le toca');
  e := pg_temp.error_de(u_s, format($q$insert into public.pedidos (area_destino_id, canal, pedido_por_texto, detalle, creado_por)
    values (%L, 'llamada', 'Ventas', 'Copia de factura', %L)$q$, a, p_s));
  select id into ped2 from public.pedidos where area_destino_id = a and detalle = 'Copia de factura';
  perform pg_temp.ok((select responsable_id from public.pedidos where id = ped2) = p_e and (select vence_el from public.pedidos where id = ped2) = privado.sumar_habiles(privado.hoy(), 2),
    '3. con la otra persona ausente le vuelve a tocar al mismo; sin tipo, vale el plazo del área');
  delete from public.ausencias where persona_id = p_f and desde = privado.hoy();
  e := pg_temp.error_de(u_s, format($q$insert into public.pedidos (area_destino_id, canal, pedido_por_texto, detalle, creado_por)
    values (%L, 'mail', 'Ventas', 'Copia de factura otra vez', %L)$q$, a, p_s));
  select id into ped3 from public.pedidos where area_destino_id = a and detalle = 'Copia de factura otra vez';
  perform pg_temp.ok((select responsable_id from public.pedidos where id = ped3) = p_f, '3. de vuelta en el trabajo, el turno sigue con la otra persona');
  v := pg_temp.valor(u_e, format('select count(*)::text from public.pedidos where area_destino_id = %L', a));
  perform pg_temp.ok(v = '2', '3. un empleado ve los pedidos que tiene a cargo');
  v := pg_temp.valor(u_j, format('select p.plazo from public.pedidos p where id = %L', ped1));
  perform pg_temp.ok(v = 'a_tiempo', '3. con 5 hábiles por delante, el pedido va a tiempo');
  update public.pedidos set vence_el = privado.hoy() where id = ped2;
  v := pg_temp.valor(u_j, format('select p.plazo from public.pedidos p where id = %L', ped2));
  perform pg_temp.ok(v = 'en_riesgo', '3. si vence hoy, está en riesgo');

  -- 4. Clasificación -------------------------------------------------------------------------------------------
  e := pg_temp.error_de(u_f, format('select public.clasificar_pedido(%L, %L)', ped1, 'aceptar'));
  perform pg_temp.ok(e like '%quien lo tiene a cargo%', '4. otro empleado no clasifica un pedido que no tiene a cargo');
  e := pg_temp.error_de(u_e, format('select public.clasificar_pedido(%L, %L)', ped1, 'aceptar'));
  perform pg_temp.ok(e is null and (select estado from public.pedidos where id = ped1) = 'en_curso', '4. quien lo tiene a cargo lo acepta');
  e := pg_temp.error_de(u_f, format('select public.clasificar_pedido(%L, %L)', ped3, 'rechazar'));
  perform pg_temp.ok(e like '%motivo%', '4. rechazar pide el motivo');
  e := pg_temp.error_de(u_f, format('select public.clasificar_pedido(%L, %L, null, %L)', ped3, 'duplicado', ped2));
  perform pg_temp.ok(e is null and (select duplicado_de from public.pedidos where id = ped3) = ped2
                     and (select estado from public.pedidos where id = ped3) = 'rechazado', '4. se marca duplicado de otro pedido del área');
  e := pg_temp.error_de(u_e, format('select public.clasificar_pedido(%L, %L, %L, null, %L)', ped2, 'posponer', 'Espera la factura', privado.hoy() + 7));
  perform pg_temp.ok(e is null and (select vence_el from public.pedidos where id = ped2) = privado.sumar_habiles(privado.hoy() + 6, 2), '4. al posponer, el plazo vuelve a correr desde la fecha');
  v := pg_temp.valor(u_j, format('select p.plazo from public.pedidos p where id = %L', ped2));
  perform pg_temp.ok(v = 'pospuesto', '4. un pedido pospuesto no corre');
  e := pg_temp.error_de(u_f, format('select public.clasificar_pedido(%L, %L)', ped3, 'reabrir'));
  perform pg_temp.ok(e like '%jefe o un supervisor%', '4. un empleado no reabre un pedido cerrado');
  e := pg_temp.error_de(u_s, format('select public.asignar_pedido(%L, %L)', ped1, p_f));
  perform pg_temp.ok(e is null and exists (select 1 from public.avisos where persona_id = p_f and motivo like 'Te pasaron un pedido%'), '4. el supervisor pasa un pedido a otra persona y le avisa');

  -- 5. Avisos de plazo ------------------------------------------------------------------------------------------
  update public.pedidos set vence_el = privado.hoy() where id = ped1;
  n := public.avisar_pedidos_por_vencer();
  perform pg_temp.ok(exists (select 1 from public.avisos where persona_id = p_f and motivo like 'Vence el%'), '5. aviso a quien lo tiene a cargo antes de vencer');
  perform pg_temp.ok(public.avisar_pedidos_por_vencer() = 0, '5. el aviso sale una sola vez');
  update public.pedidos set vence_el = privado.hoy() - 1 where id = ped1;
  n := public.avisar_pedidos_por_vencer();
  perform pg_temp.ok(exists (select 1 from public.avisos where persona_id = p_j and motivo like 'Venció el%'), '5. vencido, se le avisa al jefe');

  raise notice 'EQUIPOS Y PEDIDOS: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
