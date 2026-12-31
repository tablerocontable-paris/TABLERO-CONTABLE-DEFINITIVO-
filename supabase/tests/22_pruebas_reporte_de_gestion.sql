-- Reporte de gestión para dirección (31/12/2026): los ocho indicadores salen de los datos del tablero, por empresa y por
-- equipo, y solo los ve el jefe. Corre dentro de una transacción que se deshace al final.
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
create function pg_temp.terminar(p_tarea uuid, p_dia date) returns void language sql as $$
  update public.tareas set estado = 'terminada', resultado = 'con_movimiento',
    terminada_el = p_dia::timestamp at time zone 'America/Argentina/Buenos_Aires' + interval '12 hours' where id = p_tarea
$$;

do $$
declare
  a uuid; a2 uuid; emp1 uuid; emp2 uuid; p_j uuid; p_s uuid; p_e uuid; p_d uuid; p_j2 uuid;
  u_j uuid := gen_random_uuid(); u_s uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_j2 uuid := gen_random_uuid();
  tt uuid; tt_conc uuid; obl uuid; pr1 uuid; pr2 uuid; pr3 uuid; pr4 uuid; per1 uuid;
  t1 uuid; t2 uuid; t3 uuid; t4 uuid; r jsonb; v text;
  m0 date := date_trunc('month', privado.hoy())::date;
  m1 date := (date_trunc('month', privado.hoy()) - interval '1 month')::date;
  q text;
begin
  insert into public.areas (nombre) values ('Reporte A') returning id into a;
  insert into public.areas (nombre) values ('Reporte B') returning id into a2;
  insert into public.empresas (nombre) values ('Empresa reporte uno') returning id into emp1;
  insert into public.empresas (nombre) values ('Empresa reporte dos') returning id into emp2;
  insert into public.personas (nombre, correo) values ('RJ', 'rep.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('Sofía Sup', 'rep.s@parisautos.com.ar') returning id into p_s;
  insert into public.personas (nombre, correo) values ('RE', 'rep.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('RD', 'rep.d@parisautos.com.ar') returning id into p_d;
  insert into public.personas (nombre, correo) values ('RJ2', 'rep.j2@parisautos.com.ar') returning id into p_j2;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 200), (p_s, a, 'supervisor', p_j, privado.hoy() - 200),
    (p_e, a, 'empleado', p_s, privado.hoy() - 200), (p_d, a, 'empleado', p_j, privado.hoy() - 200),
    (p_j2, a2, 'jefe', null, privado.hoy() - 200);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at) values
    (u_j, 'rep.j@parisautos.com.ar', '', now()), (u_s, 'rep.s@parisautos.com.ar', '', now()),
    (u_e, 'rep.e@parisautos.com.ar', '', now()), (u_j2, 'rep.j2@parisautos.com.ar', '', now());

  insert into public.tareas_tipo (area_id, nombre) values (a, 'Registración de compras') returning id into tt;
  insert into public.tareas_tipo (area_id, nombre, tipo) values (a, 'Conciliación banco', 'conciliacion') returning id into tt_conc;
  insert into public.obligaciones (empresa_id, organismo, impuesto) values (emp1, 'ARCA', 'IVA') returning id into obl;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia) values (tt, emp1, p_e, 'dia_fijo', 10) returning id into pr1;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia) values (tt, emp2, p_d, 'dia_fijo', 10) returning id into pr2;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, obligacion_id, dia) values (tt, emp1, p_e, 'vencimiento', obl, 15) returning id into pr3;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia) values (tt_conc, emp1, p_e, 'dia_fijo', 20) returning id into pr4;
  perform privado.generar_periodo_interno(a, extract(year from m1)::int, extract(month from m1)::int);
  select id into per1 from public.periodos where area_id = a and make_date(anio, mes, 1) = m1;
  select id into t1 from public.tareas where programacion_id = pr1 and periodo_id = per1;
  select id into t2 from public.tareas where programacion_id = pr2 and periodo_id = per1;
  select id into t3 from public.tareas where programacion_id = pr3 and periodo_id = per1;
  select id into t4 from public.tareas where programacion_id = pr4 and periodo_id = per1;
  -- Fechas fijas para que la prueba no dependa del calendario.
  update public.tareas set vence_el = m1 + 9 where id in (t1, t2);
  update public.tareas set vence_el = m1 + 14 where id = t3;
  update public.tareas set vence_el = m1 + 19 where id = t4;
  perform pg_temp.terminar(t1, m1 + 7);   -- a tiempo
  perform pg_temp.terminar(t2, m1 + 14);  -- 5 días tarde
  perform pg_temp.terminar(t4, m1 + 19);  -- conciliación a tiempo y sin diferencia
  update public.conciliaciones set saldo_libros = 1000, saldo_otra_fuente = 1000 where tarea_id = t4;
  insert into public.hallazgos (tarea_id, tipo, detalle, cargado_por) values (t1, 'omision', 'Faltó una factura', p_s);
  insert into public.mejoras (area_id, propuesta_por, titulo) values (a, p_e, 'Plantilla de compras');
  insert into public.tiempos (tarea_id, persona_id, inicio, fin)
    values (t1, p_e, (m1 + 5)::timestamp at time zone 'America/Argentina/Buenos_Aires' + interval '10 hours',
                     (m1 + 5)::timestamp at time zone 'America/Argentina/Buenos_Aires' + interval '11 hours 30 minutes');
  insert into public.partidas_conciliacion (area_id, tarea_id, programacion_id, fecha, descripcion, importe, tipo, creada_por)
    values (a, t4, pr4, privado.hoy() - 45, 'Depósito en tránsito', -250, 'temporaria', p_e);

  q := format('select public.reporte_de_gestion(%L, %L, %L)::text', a, m1, m0);

  -- 1. Solo el jefe del área ----------------------------------------------------------------------------------------
  perform pg_temp.ok(pg_temp.error_de(u_s, q) like '%lo ve el jefe%', '1. el supervisor no ve el reporte de gestión');
  perform pg_temp.ok(pg_temp.error_de(u_e, q) like '%lo ve el jefe%', '1. el empleado tampoco');
  perform pg_temp.ok(pg_temp.error_de(u_j2, q) like '%lo ve el jefe%', '1. el jefe de otra área tampoco');
  perform pg_temp.ok(pg_temp.error_de(u_j, format('select public.reporte_de_gestion(%L, %L, %L)', a, m0, m1)) like '%rango de meses%', '1. desde después de hasta: error claro');
  perform pg_temp.ok(pg_temp.error_de(u_j, format('select public.reporte_de_gestion(%L, %L, %L)', a, m0 - interval '24 months', m0)) like '%24 meses%', '1. más de 24 meses: error claro');

  v := pg_temp.valor(u_j, q);
  perform pg_temp.ok(v not like 'ERROR%', '1. el jefe lo ve (' || left(v, 200) || ')');
  r := v::jsonb;
  perform pg_temp.ok(jsonb_array_length(r->'meses') = 2, '1. trae los dos meses del rango');

  -- 2. Cumplimiento a tiempo --------------------------------------------------------------------------------------
  perform pg_temp.ok((select (c->>'total')::int = 3 and (c->>'a_tiempo')::int = 2 and (c->>'vencidas')::int = 1 and (c->>'tarde')::int = 0
                      from jsonb_array_elements(r->'cumplimiento') c where c->>'empresa_id' = emp1::text and (c->>'mes')::int = extract(month from m1)),
    '2. empresa uno: 3 tareas, 2 a tiempo y 1 vencida sin terminar');
  perform pg_temp.ok((select (c->>'tarde')::int = 1 from jsonb_array_elements(r->'cumplimiento') c where c->>'empresa_id' = emp2::text),
    '2. empresa dos: 1 terminada tarde');
  perform pg_temp.ok((select (c->>'tarde')::int from jsonb_array_elements(r->'equipos') c where c->>'equipo' = 'Directo del jefe') = 1
                     and (select (c->>'a_tiempo')::int from jsonb_array_elements(r->'equipos') c where c->>'equipo' = 'Equipo de Sofía Sup') = 2,
    '2. por equipo: el empleado del supervisor cuenta en su equipo y el que depende del jefe, aparte');
  perform pg_temp.ok(jsonb_array_length(r->'personas') = 2, '2. el detalle por persona viene aparte (para la pantalla)');

  -- 3. Vencimientos impositivos -------------------------------------------------------------------------------------
  perform pg_temp.ok((select (c->>'vencidas')::int = 1 and (c->>'en_termino')::int = 0 from jsonb_array_elements(r->'impuestos') c
                      where c->>'impuesto' = 'IVA' and c->>'empresa_id' = emp1::text),
    '3. el IVA de la empresa uno figura vencido sin presentar');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(r->'impuestos_fuera') c where c->>'situacion' = 'vencida') = 1,
    '3. y aparece en la lista de lo que no se presentó en término');

  -- 4. Atrasos ------------------------------------------------------------------------------------------------------
  perform pg_temp.ok((select (r->'mas_atrasadas'->0->>'dias')::int) = privado.hoy() - (m1 + 14), '4. la más atrasada lleva los días correctos');
  perform pg_temp.ok((select (c->>'hasta_7')::int + (c->>'de_8_a_30')::int + (c->>'mas_de_30')::int from jsonb_array_elements(r->'atrasos') c
                      where c->>'empresa_id' = emp1::text) = 1, '4. la vencida cae en un solo tramo de antigüedad');

  -- 5. Conciliaciones -----------------------------------------------------------------------------------------------
  perform pg_temp.ok((select (c->>'sin_diferencia')::int from jsonb_array_elements(r->'conciliaciones') c where c->>'empresa_id' = emp1::text) = 1,
    '5. la conciliación terminada sin diferencia cuenta como tal');
  perform pg_temp.ok((select (c->>'cantidad')::int = 1 and (c->>'importe')::numeric = 250 and (c->>'de_31_a_90')::int = 1
                      from jsonb_array_elements(r->'partidas_abiertas') c where c->>'empresa_id' = emp1::text),
    '5. la partida abierta de hace 45 días suma su importe y cae entre 31 y 90 días');

  -- 6. Calidad ------------------------------------------------------------------------------------------------------
  perform pg_temp.ok((select (c->>'cantidad')::int = 1 and (c->>'corregidos')::int = 0 from jsonb_array_elements(r->'hallazgos') c where c->>'tipo' = 'omision'),
    '6. el hallazgo de omisión cuenta en su mes, sin corregir');

  -- 7. Kaizen -------------------------------------------------------------------------------------------------------
  perform pg_temp.ok((select sum((c->>'propuestas')::int) from jsonb_array_elements(r->'mejoras_mes') c) = 1, '7. la mejora propuesta cuenta en su mes');
  perform pg_temp.ok(jsonb_array_length(r->'mejoras_efecto') = 0, '7. sin mejoras adoptadas no muestra efecto inventado');

  -- 8. Horas --------------------------------------------------------------------------------------------------------
  perform pg_temp.ok((select (c->>'minutos')::int from jsonb_array_elements(r->'horas') c where c->>'equipo' = 'Equipo de Sofía Sup') = 90,
    '8. la hora y media del cronómetro cuenta para el equipo');

  -- 9. Las anuladas no cuentan ------------------------------------------------------------------------------------
  update public.tareas set estado = 'anulada', resultado = null, terminada_el = null where id = t2;
  r := pg_temp.valor(u_j, q)::jsonb;
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(r->'cumplimiento') c where c->>'empresa_id' = emp2::text),
    '9. una tarea anulada no cuenta en el cumplimiento');
end $$;

do $$ begin raise notice 'REPORTE DE GESTIÓN: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
