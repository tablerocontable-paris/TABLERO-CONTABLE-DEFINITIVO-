-- Pruebas del cobro de cada facturación (31/12/2026), migraciones "seguimiento_de_cobro_completo" y
-- "cobro_en_el_checklist": el cobro es un paso opcional del checklist de la propia facturación.
--   1. Las definiciones de facturación llevan 15 días; las demás, nada. Una definición nueva "FACTURACION..." nace con 15.
--   2. Cada facturación del mes trae al final el paso COBRADO; una conciliación no.
--   3. El paso de cobro no frena el terminar ni cuenta en el avance. Al terminar con factura vence a los 15 días
--      corridos (o el hábil anterior) y aparece en cobros_por_seguir(). No se crea ninguna tarea aparte.
--   4. Se tilda con la tarea terminada, y también con el mes cerrado (lo único que se puede cambiar ahí).
--   5. En cero no hay cobro: no vence y no se puede tildar.
--   6. Con doble firma, la fecha se pone cuando el revisor la aprueba.
--   7. Una tarea nueva lleva un solo paso de cobro.
--   8. Otra persona del área (sin cubrirla) no tilda el cobro ajeno.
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
create function pg_temp.cuenta_de(p_uid uuid, p_sql text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.como(p_uid); execute 'set local role authenticated'; execute p_sql into n; execute 'reset role'; return n;
end $$;

do $$
declare
  a uuid; emp uuid; p_j uuid; p_e uuid; p_r uuid; p_o uuid; tt_fac uuid; tt_otra uuid; tt_df uuid; tt_nueva uuid; tt_vacia uuid;
  per uuid; t_fac uuid; t_cero uuid; t_otra uuid; t_df uuid; t_vacia uuid; s uuid;
  u_j uuid := gen_random_uuid(); u_e uuid := gen_random_uuid(); u_r uuid := gen_random_uuid(); u_o uuid := gen_random_uuid();
  v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
  v_esperado date; e text; r record;
begin
  insert into public.areas (nombre) values ('Cobros A') returning id into a;
  insert into public.empresas (nombre) values ('Empresa cobros') returning id into emp;
  insert into public.personas (nombre, correo) values ('CJ', 'cob.j@parisautos.com.ar') returning id into p_j;
  insert into public.personas (nombre, correo) values ('CE', 'cob.e@parisautos.com.ar') returning id into p_e;
  insert into public.personas (nombre, correo) values ('CR', 'cob.r@parisautos.com.ar') returning id into p_r;
  insert into public.personas (nombre, correo) values ('CO', 'cob.o@parisautos.com.ar') returning id into p_o;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_j, a, 'jefe', null, privado.hoy() - 30), (p_e, a, 'empleado', p_j, privado.hoy() - 30),
    (p_r, a, 'empleado', p_j, privado.hoy() - 30), (p_o, a, 'empleado', p_j, privado.hoy() - 30);
  insert into auth.users (id, email, encrypted_password, email_confirmed_at)
    values (u_j, 'cob.j@parisautos.com.ar', '', now()), (u_e, 'cob.e@parisautos.com.ar', '', now()),
           (u_r, 'cob.r@parisautos.com.ar', '', now()), (u_o, 'cob.o@parisautos.com.ar', '', now());

  -- 1 -------------------------------------------------------------------------------------------------
  insert into public.tareas_tipo (area_id, nombre) values (a, 'FACTURACION INCENTIVOS') returning id into tt_fac;
  insert into public.tareas_tipo (area_id, nombre) values (a, 'CONCILIACION BANCARIA') returning id into tt_otra;
  insert into public.tareas_tipo (area_id, nombre, doble_firma) values (a, 'Facturacion pedidos', true) returning id into tt_df;
  insert into public.tareas_tipo (area_id, nombre) values (a, 'FACTURACION OBJETIVOS') returning id into tt_vacia;
  perform pg_temp.ok((select seguimiento_cobro_dias from public.tareas_tipo where id = tt_fac) = 15,
    '1. una definición nueva de facturación nace con 15 días de cobro');
  perform pg_temp.ok((select seguimiento_cobro_dias from public.tareas_tipo where id = tt_df) = 15, '1. también escrita en minúsculas');
  perform pg_temp.ok((select seguimiento_cobro_dias from public.tareas_tipo where id = tt_otra) is null, '1. una conciliación no lleva cobro');
  insert into public.tareas_tipo (area_id, nombre, seguimiento_cobro_dias) values (a, 'FACTURACION ALQUILER', 20) returning id into tt_nueva;
  perform pg_temp.ok((select seguimiento_cobro_dias from public.tareas_tipo where id = tt_nueva) = 20, '1. si se carga otro plazo, queda ese');
  insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto) values (tt_fac, 1, 'EMITIR FACTURA'), (tt_fac, 2, 'REGISTRAR EN QUITER');

  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, referencia) values
    (tt_fac, emp, p_e, 'sin_fecha', 'Chevrolet'), (tt_fac, emp, p_e, 'sin_fecha', 'Peugeot'),
    (tt_otra, emp, p_e, 'sin_fecha', 'Banco'), (tt_df, emp, p_e, 'sin_fecha', 'Citroën'),
    (tt_vacia, emp, p_e, 'sin_fecha', 'Objetivos');
  perform privado.generar_periodo_interno(a, v_anio, v_mes);
  select id into per from public.periodos where area_id = a and anio = v_anio and mes = v_mes;
  select t.id into t_fac from public.tareas t join public.programaciones p on p.id = t.programacion_id where t.periodo_id = per and p.referencia = 'Chevrolet';
  select t.id into t_cero from public.tareas t join public.programaciones p on p.id = t.programacion_id where t.periodo_id = per and p.referencia = 'Peugeot';
  select t.id into t_otra from public.tareas t where t.periodo_id = per and t.tarea_tipo_id = tt_otra;
  select t.id into t_df from public.tareas t where t.periodo_id = per and t.tarea_tipo_id = tt_df;
  select t.id into t_vacia from public.tareas t where t.periodo_id = per and t.tarea_tipo_id = tt_vacia;
  perform pg_temp.ok(t_fac is not null and t_cero is not null and t_otra is not null and t_df is not null and t_vacia is not null, '0. el mes tiene las tareas');

  -- 2 -------------------------------------------------------------------------------------------------
  select * into r from public.tareas_pasos where tarea_id = t_fac and es_cobro;
  perform pg_temp.ok(r.id is not null and r.texto = 'COBRADO' and r.vence_el is null and not r.hecho,
    '2. la facturación trae el paso COBRADO, sin fecha hasta terminarla');
  perform pg_temp.ok((select count(*) from public.tareas_pasos where tarea_id = t_fac) = 3, '2. además de sus 2 pasos del catálogo');
  perform pg_temp.ok(not exists (select 1 from public.tareas_pasos where tarea_id = t_otra and es_cobro), '2. la conciliación no lo trae');
  perform pg_temp.ok((select pasos_total from public.tareas_con_mes where id = t_fac) = 2, '3. el cobro no cuenta en el avance del checklist');

  -- 3 -------------------------------------------------------------------------------------------------
  for r in select id from public.tareas_pasos where tarea_id = t_fac and not es_cobro loop
    e := pg_temp.error_de(u_e, format('select public.marcar_paso(%L, true)', r.id));
    perform pg_temp.ok(e is null, '3. tilda un paso común (' || coalesce(e, '') || ')');
  end loop;
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t_fac));
  perform pg_temp.ok(e is null and (select estado from public.tareas where id = t_fac) = 'terminada',
    '3. termina la facturación con el cobro sin tildar (' || coalesce(e, '') || ')');
  v_esperado := privado.habil_anterior(privado.hoy() + 15, 'san_luis');
  select * into r from public.tareas_pasos where tarea_id = t_fac and es_cobro;
  perform pg_temp.ok(r.vence_el = v_esperado and r.vence_el <= privado.hoy() + 15 and privado.es_habil(r.vence_el, 'san_luis'),
    '3. el cobro vence a los 15 días como máximo, en día hábil (' || r.vence_el || ')');
  perform pg_temp.ok(not exists (select 1 from public.tareas where seguimiento_de = t_fac), '3. no se crea ninguna tarea aparte');
  perform pg_temp.ok(pg_temp.cuenta_de(u_e, 'select count(*)::int from public.cobros_por_seguir()') = 1, '3. aparece en mis cobros por seguir');
  perform pg_temp.ok(pg_temp.cuenta_de(u_o, 'select count(*)::int from public.cobros_por_seguir()') = 0, '3. a otra persona no le aparece');
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t_vacia));
  perform pg_temp.ok(e is null, '3. una facturación sin checklist del catálogo también termina (' || coalesce(e, '') || ')');

  -- 8 -------------------------------------------------------------------------------------------------
  e := pg_temp.error_de(u_o, format('select public.marcar_cobro(%L, true)', t_fac));
  perform pg_temp.ok(e is not null, '8. otra persona no tilda un cobro ajeno (' || coalesce(e, 'pasó') || ')');

  -- 4 -------------------------------------------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('select public.marcar_cobro(%L, true)', t_fac));
  perform pg_temp.ok(e is null and (select hecho from public.tareas_pasos where tarea_id = t_fac and es_cobro),
    '4. tilda el cobro con la tarea terminada (' || coalesce(e, '') || ')');
  perform pg_temp.ok(pg_temp.cuenta_de(u_e, 'select count(*)::int from public.cobros_por_seguir()') = 1, '4. ya no está la de Chevrolet (queda la de objetivos)');
  perform pg_temp.ok((select estado from public.tareas where id = t_fac) = 'terminada', '4. la tarea sigue terminada');
  e := pg_temp.error_de(u_e, format('select public.marcar_cobro(%L, false)', t_fac));
  perform pg_temp.ok(e is null and not (select hecho from public.tareas_pasos where tarea_id = t_fac and es_cobro),
    '4. y lo puede destildar si se equivocó (' || coalesce(e, '') || ')');

  -- 5 -------------------------------------------------------------------------------------------------
  e := pg_temp.error_de(u_e, format('select public.terminar_en_cero(%L, %L)', t_cero, 'No se cumplió el objetivo'));
  perform pg_temp.ok(e is null, '5. termina en cero la otra facturación (' || coalesce(e, '') || ')');
  perform pg_temp.ok((select vence_el from public.tareas_pasos where tarea_id = t_cero and es_cobro) is null, '5. en cero el cobro no vence');
  e := pg_temp.error_de(u_e, format('select public.marcar_cobro(%L, true)', t_cero));
  perform pg_temp.ok(e like '%nada que cobrar%', '5. y no se puede tildar (' || coalesce(e, 'pasó') || ')');

  -- 6 -------------------------------------------------------------------------------------------------
  update public.tareas set revisor_id = p_r where id = t_df;
  e := pg_temp.error_de(u_e, format('select public.terminar_tarea(%L)', t_df));
  perform pg_temp.ok(e is null and (select estado from public.tareas where id = t_df) = 'en_revision', '6. con doble firma queda en revisión (' || coalesce(e, '') || ')');
  perform pg_temp.ok((select vence_el from public.tareas_pasos where tarea_id = t_df and es_cobro) is null, '6. todavía sin fecha de cobro');
  e := pg_temp.error_de(u_r, format('select public.revisar_tarea(%L, true)', t_df));
  perform pg_temp.ok(e is null and (select vence_el from public.tareas_pasos where tarea_id = t_df and es_cobro) is not null,
    '6. al aprobarla el revisor, el cobro tiene fecha (' || coalesce(e, '') || ')');

  -- 7 -------------------------------------------------------------------------------------------------
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, referencia) values (tt_vacia, emp, p_e, 'sin_fecha', 'Otra');
  perform privado.generar_periodo_interno(a, v_anio, v_mes);
  select t.id into s from public.tareas t join public.programaciones p on p.id = t.programacion_id where t.periodo_id = per and p.referencia = 'Otra';
  perform pg_temp.ok(s is null or (select count(*) from public.tareas_pasos where tarea_id = s and es_cobro) = 1, '7. una tarea nueva lleva un solo paso de cobro');

  -- 4 (mes cerrado) -----------------------------------------------------------------------------------
  update public.periodos set estado = 'cerrado', cerrado_el = now() where id = per;
  e := pg_temp.error_de(u_e, format('select public.marcar_cobro(%L, true)', t_fac));
  perform pg_temp.ok(e is null and (select hecho from public.tareas_pasos where tarea_id = t_fac and es_cobro),
    '4. con el mes cerrado igual se tilda el cobro (' || coalesce(e, '') || ')');
  begin
    update public.tareas_pasos set texto = 'otra cosa' where tarea_id = t_fac and es_cobro;
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e like '%cerrado%', '4. pero nada más del paso cambia en un mes cerrado (' || coalesce(e, 'pasó') || ')');
  begin
    update public.tareas_pasos set hecho = false, hecho_el = null, hecho_por = null where tarea_id = t_fac and orden = 1;
    e := null;
  exception when others then e := sqlerrm;
  end;
  perform pg_temp.ok(e like '%cerrado%', '4. ni los pasos comunes (' || coalesce(e, 'pasó') || ')');
end $$;

do $$ begin raise notice 'COBRO DE FACTURACIONES: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
