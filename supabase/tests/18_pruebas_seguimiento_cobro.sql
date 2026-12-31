-- Pruebas del seguimiento del cobro de cada facturación (31/12/2026), migración "seguimiento_de_cobro".
--   1. Las definiciones de facturación llevan 15 días; las demás, nada. Una definición nueva "FACTURACION..." nace con 15.
--   2. Terminar una facturación con factura crea el seguimiento: misma persona y empresa, vence a los 15 días
--      corridos (o el hábil anterior), con su checklist y un aviso en la Bandeja.
--   3. Terminarla en cero (sin factura) no crea nada.
--   4. Reabrirla y volver a terminarla no crea un segundo seguimiento.
--   5. Una tarea que no es de facturación no crea nada, y el seguimiento al terminarse no crea otro.
--   6. Con doble firma, el seguimiento nace cuando el revisor la aprueba, no antes.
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
exception when others then return sqlerrm;
end $$;

do $$
declare
  a uuid; emp uuid; p_j uuid; p_e uuid; p_r uuid; tt_fac uuid; tt_otra uuid; tt_df uuid; tt_nueva uuid;
  per uuid; t_fac uuid; t_cero uuid; t_otra uuid; t_df uuid; s uuid; s2 uuid;
  u_j uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_r uuid := gen_random_uuid();
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
  v_esperado date; e text; n int; r record;
begin
  insert into public.areas (nombre) values ('Cobros A') returning id into a;
  insert into public.empresas (nombre) values ('Empresa cobros') returning id into emp;
  insert into public.personas (nombre, correo) values ('CJ', 'cob.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('CE', 'cob.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('CR', 'cob.r@parisautos.com.ar') returning id into p_r;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 30), (p_e, a, 'empleado', p_j, privado.hoy() - 30),
    (p_r, a, 'empleado', p_j, privado.hoy() - 30);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at)
    values (u_j, 'cob.j@parisautos.com.ar', '', now()), (u_e, 'cob.e@parisautos.com.ar', '', now()),
           (u_r, 'cob.r@parisautos.com.ar', '', now());

  -- 1 -------------------------------------------------------------------------------------------------
  insert into public.tareas_tipo (area_id, nombre) values (a, 'FACTURACION INCENTIVOS') returning id into tt_fac;
  insert into public.tareas_tipo (area_id, nombre) values (a, 'CONCILIACION BANCARIA') returning id into tt_otra;
  insert into public.tareas_tipo (area_id, nombre, doble_firma) values (a, 'Facturacion pedidos', true) returning id into tt_df;
  perform pg_temp.ok((select seguimiento_cobro_dias from public.tareas_tipo where id = tt_fac) = 15,
    '1. una definición nueva de facturación nace con 15 días de seguimiento');
  perform pg_temp.ok((select seguimiento_cobro_dias from public.tareas_tipo where id = tt_df) = 15,
    '1. también escrita en minúsculas');
  perform pg_temp.ok((select seguimiento_cobro_dias from public.tareas_tipo where id = tt_otra) is null,
    '1. una conciliación no lleva seguimiento');
  insert into public.tareas_tipo (area_id, nombre, seguimiento_cobro_dias) values (a, 'FACTURACION ALQUILER', 20) returning id into tt_nueva;
  perform pg_temp.ok((select seguimiento_cobro_dias from public.tareas_tipo where id = tt_nueva) = 20,
    '1. si se carga otro plazo, queda ese');

  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, referencia) values
    (tt_fac, emp, p_e, 'sin_fecha', 'Chevrolet'), (tt_fac, emp, p_e, 'sin_fecha', 'Peugeot'),
    (tt_otra, emp, p_e, 'sin_fecha', 'Banco'), (tt_df, emp, p_e, 'sin_fecha', 'Citroën');
  perform privado.generar_periodo_interno(a, v_anio, v_mes);
  select id into per from public.periodos where area_id = a and anio = v_anio and mes = v_mes;
  select t.id into t_fac from public.tareas t join public.programaciones p on p.id = t.programacion_id
    where t.periodo_id = per and p.referencia = 'Chevrolet';
  select t.id into t_cero from public.tareas t join public.programaciones p on p.id = t.programacion_id
    where t.periodo_id = per and p.referencia = 'Peugeot';
  select t.id into t_otra from public.tareas t where t.periodo_id = per and t.tarea_tipo_id = tt_otra;
  select t.id into t_df from public.tareas t where t.periodo_id = per and t.tarea_tipo_id = tt_df;
  perform pg_temp.ok(t_fac is not null and t_cero is not null and t_otra is not null and t_df is not null, '0. el mes tiene las cuatro tareas');

  -- 2 -------------------------------------------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t_fac));
  perform pg_temp.ok(e is null, '2. la persona termina la facturación (' || coalesce(e, '') || ')');
  select * into r from public.tareas where seguimiento_de = t_fac;
  perform pg_temp.ok(r.id is not null, '2. se crea sola la tarea de seguimiento del cobro');
  v_esperado := privado.habil_anterior(privado.hoy() + 15, 'san_luis');
  perform pg_temp.ok(r.vence_el = v_esperado and r.vence_el <= privado.hoy() + 15,
    '2. vence a los 15 días como máximo (' || r.vence_el || ', esperado ' || v_esperado || ')');
  perform pg_temp.ok(privado.es_habil(r.vence_el, 'san_luis'), '2. y cae en día hábil');
  perform pg_temp.ok(r.responsable_id = p_e and r.empresa_id = emp and r.periodo_id = per and r.estado = 'pendiente',
    '2. misma persona, misma empresa, mismo mes, pendiente');
  perform pg_temp.ok(r.nombre like 'SEGUIMIENTO COBRO - %' and not r.permite_en_cero, '2. se llama SEGUIMIENTO COBRO y no se puede terminar en cero');
  perform pg_temp.ok((select count(*) from public.tareas_pasos where tarea_id = r.id) = 2, '2. trae su checklist de 2 pasos');
  perform pg_temp.ok(exists (select 1 from public.avisos where persona_id = p_e and tarea_id = r.id), '2. le llega el aviso a la Bandeja');
  s := r.id;
  e := pg_temp.error_de(u_e, format('select 1 / (select count(*) from public.tareas where id = %L)::int', s));
  perform pg_temp.ok(e is null, '2. la persona la puede ver (' || coalesce(e, '') || ')');

  -- 3 -------------------------------------------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('select public.terminar_en_cero(%L, %L)', t_cero, 'No se cumplió el objetivo'));
  perform pg_temp.ok(e is null, '3. termina en cero la otra facturación (' || coalesce(e, '') || ')');
  perform pg_temp.ok(not exists (select 1 from public.tareas where seguimiento_de = t_cero), '3. sin factura no hay seguimiento');

  -- 4 -------------------------------------------------------------------------------------------------
  e := pg_temp.error_de(u_j, format('select public.reabrir_tarea(%L, %L)', t_fac, 'Faltaba una nota de crédito'));
  perform pg_temp.ok(e is null, '4. el jefe la reabre (' || coalesce(e, '') || ')');
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t_fac));
  perform pg_temp.ok(e is null, '4. se vuelve a terminar (' || coalesce(e, '') || ')');
  perform pg_temp.ok((select count(*) from public.tareas where seguimiento_de = t_fac) = 1, '4. sigue habiendo un solo seguimiento');

  -- 5 -------------------------------------------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t_otra));
  perform pg_temp.ok(e is null, '5. termina la conciliación (' || coalesce(e, '') || ')');
  perform pg_temp.ok(not exists (select 1 from public.tareas where seguimiento_de = t_otra), '5. una conciliación no crea seguimiento');
  for r in select id from public.tareas_pasos where tarea_id = s loop
    e := pg_temp.error_de(u_e, format('select public.marcar_paso(%L, true)', r.id));
    perform pg_temp.ok(e is null, '5. marca un paso del seguimiento (' || coalesce(e, '') || ')');
  end loop;
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', s));
  perform pg_temp.ok(e is null, '5. termina el seguimiento cuando cobra (' || coalesce(e, '') || ')');
  perform pg_temp.ok(not exists (select 1 from public.tareas where seguimiento_de = s), '5. el seguimiento no crea otro seguimiento');

  -- 6 -------------------------------------------------------------------------------------------------
  update public.tareas set revisor_id = p_r where id = t_df;
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t_df));
  perform pg_temp.ok(e is null and (select estado from public.tareas where id = t_df) = 'en_revision',
    '6. con doble firma queda en revisión (' || coalesce(e, '') || ')');
  perform pg_temp.ok(not exists (select 1 from public.tareas where seguimiento_de = t_df), '6. todavía sin seguimiento');
  e := pg_temp.error_de(u_r, format('select public.revisar_tarea(%L, true)', t_df));
  perform pg_temp.ok(e is null and (select estado from public.tareas where id = t_df) = 'terminada',
    '6. el revisor la aprueba (' || coalesce(e, '') || ')');
  select id into s2 from public.tareas where seguimiento_de = t_df;
  perform pg_temp.ok(s2 is not null and (select responsable_id from public.tareas where id = s2) = p_e,
    '6. ahora sí se crea, para quien preparó la factura');
end $$;

do $$ begin raise notice 'SEGUIMIENTO DE COBRO: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
