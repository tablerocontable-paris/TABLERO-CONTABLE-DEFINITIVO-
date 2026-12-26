-- 0005 · Apertura y cierre de mes
-- El mes nuevo nace de cero desde el catálogo y el calendario: no toma comentarios,
-- fechas, anotaciones ni tiempos del mes anterior. El cierre lo confirma el jefe:
-- congela el mes y pasa al mes siguiente las tareas sin terminar, marcadas con el
-- mes al que pertenecen para que no se confundan con las del mes actual.

-- Fechas hábiles -----------------------------------------------------------------
create or replace function privado.es_habil(p_fecha date, p_alcance public.alcance_feriado) returns boolean
language sql stable security definer set search_path = '' as $$
  select extract(isodow from p_fecha) < 6
     and not exists (select 1 from public.feriados f
                     where f.fecha = p_fecha and f.alcance in ('nacional', p_alcance))
$$;

create or replace function privado.habil_siguiente(p_fecha date, p_alcance public.alcance_feriado) returns date
language plpgsql stable security definer set search_path = '' as $$
declare d date := p_fecha;
begin
  while not privado.es_habil(d, p_alcance) loop d := d + 1; end loop;
  return d;
end $$;

create or replace function privado.habil_anterior(p_fecha date, p_alcance public.alcance_feriado) returns date
language plpgsql stable security definer set search_path = '' as $$
declare d date := p_fecha;
begin
  while not privado.es_habil(d, p_alcance) loop d := d - 1; end loop;
  return d;
end $$;

create or replace function privado.n_dia_habil(p_anio int, p_mes int, p_n int, p_alcance public.alcance_feriado) returns date
language plpgsql stable security definer set search_path = '' as $$
declare d date := make_date(p_anio, p_mes, 1); v_cuenta int := 0;
begin
  loop
    if privado.es_habil(d, p_alcance) then
      v_cuenta := v_cuenta + 1;
      if v_cuenta = p_n then return d; end if;
    end if;
    d := d + 1;
    if extract(month from d) <> p_mes then
      return privado.habil_anterior(d - 1, p_alcance); -- el mes no tiene tantos días hábiles
    end if;
  end loop;
end $$;

create or replace function privado.nombre_mes(p_anio int, p_mes int) returns text
language sql immutable set search_path = '' as $$
  select (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto',
                'septiembre','octubre','noviembre','diciembre'])[p_mes] || ' ' || p_anio
$$;

-- Fecha de vencimiento de una programación en un mes.
create or replace function privado.calcular_vence(p_programacion uuid, p_periodo uuid) returns date
language plpgsql stable security definer set search_path = '' as $$
declare
  pr public.programaciones; pe public.periodos;
  v_alcance public.alcance_feriado; v_base date; v_ultimo int;
begin
  select * into pr from public.programaciones where id = p_programacion;
  select * into pe from public.periodos where id = p_periodo;
  select coalesce((select s.alcance_feriados from public.sucursales s where s.id = pr.sucursal_id), 'san_luis')
    into v_alcance;
  case pr.regla
    when 'dia_fijo' then
      v_ultimo := extract(day from (make_date(pe.anio, pe.mes, 1) + interval '1 month - 1 day'));
      return privado.habil_siguiente(make_date(pe.anio, pe.mes, least(pr.dia, v_ultimo)), v_alcance);
    when 'dia_habil' then
      return privado.n_dia_habil(pe.anio, pe.mes, pr.dia, v_alcance);
    when 'vencimiento' then
      select v.fecha into v_base from public.vencimientos v
      where v.obligacion_id = pr.obligacion_id and v.confirmado_el is not null
        and date_trunc('month', v.fecha) = make_date(pe.anio, pe.mes, 1)
      order by v.fecha limit 1;
    when 'cierre_empresa' then
      select c.fecha_estimada into v_base from public.cierres_empresa c
      where c.periodo_id = pe.id and c.empresa_id = pr.empresa_id;
    else
      return null;
  end case;
  if v_base is null then return null; end if;
  return privado.habil_anterior(v_base - pr.dias_antes, v_alcance);
end $$;

-- Generar un mes (se puede correr las veces que haga falta: no duplica) ------------
create or replace function public.generar_periodo(p_area uuid, p_anio int, p_mes int) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_periodo public.periodos; pr record; v_tarea uuid; v_resp uuid; v_creadas int := 0; v_desde date;
begin
  if auth.uid() is not null and not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área abre un mes.' using errcode = '42501';
  end if;
  insert into public.periodos (area_id, anio, mes) values (p_area, p_anio, p_mes)
  on conflict (area_id, anio, mes) do nothing;
  select * into v_periodo from public.periodos where area_id = p_area and anio = p_anio and mes = p_mes for update;
  if v_periodo.estado = 'cerrado' then
    raise exception 'El mes % ya está cerrado.', privado.nombre_mes(p_anio, p_mes);
  end if;
  v_desde := greatest(make_date(p_anio, p_mes, 1), privado.hoy());

  for pr in
    select p.*, tt.nombre as tt_nombre, tt.tipo as tt_tipo, tt.peso as tt_peso, tt.doble_firma as tt_doble,
           tt.permite_en_cero as tt_cero, tt.ruta_papel as tt_ruta, tt.instructivo as tt_instructivo
    from public.programaciones p
    join public.tareas_tipo tt on tt.id = p.tarea_tipo_id
    where tt.area_id = p_area and tt.activa and p.activa
      and (p.meses is null or p_mes::smallint = any(p.meses))
  loop
    -- Responsable: el de la programación, salvo traspaso vigente al inicio del mes.
    select t.a_id into v_resp from public.traspasos t
    where t.de_id = pr.responsable_id and t.desde <= v_desde
      and (t.hasta is null or t.hasta >= v_desde)
      and (t.programacion_id is null or t.programacion_id = pr.id)
    order by (t.programacion_id is null), t.desde desc
    limit 1;

    v_tarea := null;
    insert into public.tareas (periodo_id, area_id, tarea_tipo_id, programacion_id, nombre, tipo, empresa_id,
                               sucursal_id, unidad_id, responsable_id, revisor_id, peso, doble_firma,
                               permite_en_cero, ruta_papel, vence_el, origen)
    values (v_periodo.id, p_area, pr.tarea_tipo_id, pr.id, pr.tt_nombre, pr.tt_tipo, pr.empresa_id,
            pr.sucursal_id, pr.unidad_id, coalesce(v_resp, pr.responsable_id), pr.revisor_id, pr.tt_peso,
            pr.tt_doble, pr.tt_cero, pr.tt_ruta, privado.calcular_vence(pr.id, v_periodo.id), 'programada')
    on conflict (programacion_id, periodo_id) where origen = 'programada' do nothing
    returning id into v_tarea;

    if v_tarea is not null then
      v_creadas := v_creadas + 1;
      insert into public.tareas_pasos (tarea_id, orden, texto, es_control, pide_respaldo)
      select v_tarea, s.orden, s.texto, s.es_control, s.pide_respaldo
      from public.tareas_tipo_pasos s where s.tarea_tipo_id = pr.tarea_tipo_id;
      if pr.tt_tipo = 'conciliacion' then
        insert into public.conciliaciones (tarea_id) values (v_tarea);
      end if;
    end if;
  end loop;
  return v_creadas;
end $$;

-- Apertura automática: todos los días se asegura de que exista el mes actual de cada área.
create or replace function public.abrir_meses_automatico() returns integer
language plpgsql security definer set search_path = '' as $$
declare a record; v_total int := 0;
begin
  for a in select id from public.areas where activa loop
    v_total := v_total + public.generar_periodo(a.id, extract(year from privado.hoy())::int,
                                                extract(month from privado.hoy())::int);
  end loop;
  return v_total;
end $$;

-- Cierre del mes (lo confirma el jefe; no tiene vuelta atrás) ----------------------
create or replace function public.cerrar_periodo(p_periodo uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.yo(); pe public.periodos; v_sig_anio int; v_sig_mes int; v_sig uuid;
  t public.tareas; v_nueva uuid; v_pasadas int := 0; v_origen uuid;
begin
  select * into pe from public.periodos where id = p_periodo for update;
  if not found then
    raise exception 'No existe el mes.';
  end if;
  if not (privado.es_admin() or privado.es_jefe_de(pe.area_id)) then
    raise exception 'Solo el jefe del área cierra el mes.' using errcode = '42501';
  end if;
  if pe.estado = 'cerrado' then
    raise exception 'El mes ya está cerrado.';
  end if;

  v_sig_anio := case when pe.mes = 12 then pe.anio + 1 else pe.anio end;
  v_sig_mes := case when pe.mes = 12 then 1 else pe.mes + 1 end;
  perform public.generar_periodo(pe.area_id, v_sig_anio, v_sig_mes);
  select id into v_sig from public.periodos where area_id = pe.area_id and anio = v_sig_anio and mes = v_sig_mes;

  -- Cronómetros que quedaron andando en este mes se detienen.
  update public.tiempos ti set fin = now()
  from public.tareas ta where ta.id = ti.tarea_id and ta.periodo_id = pe.id and ti.fin is null;

  -- Las tareas sin terminar pasan al mes siguiente, con el mes al que pertenecen.
  for t in select * from public.tareas where periodo_id = pe.id and estado not in ('terminada', 'anulada')
           order by creada_el loop
    v_origen := coalesce(t.periodo_origen_id, t.periodo_id);
    insert into public.tareas (periodo_id, area_id, tarea_tipo_id, programacion_id, nombre, detalle, tipo,
                               empresa_id, sucursal_id, unidad_id, responsable_id, revisor_id, peso, urgente,
                               doble_firma, permite_en_cero, ruta_papel, estado, vence_el, origen,
                               tarea_origen_id, periodo_origen_id, esperando_a, esperando_desde,
                               iniciada_el, creada_por)
    values (v_sig, pe.area_id, t.tarea_tipo_id, t.programacion_id, t.nombre, t.detalle, t.tipo,
            t.empresa_id, t.sucursal_id, t.unidad_id, t.responsable_id, t.revisor_id, t.peso, t.urgente,
            t.doble_firma, t.permite_en_cero, t.ruta_papel,
            case t.estado when 'pendiente' then 'pendiente'::public.estado_tarea
                          when 'esperando' then 'esperando'::public.estado_tarea
                          else 'en_curso'::public.estado_tarea end,
            t.vence_el, 'pasada_mes_anterior', t.id, v_origen,
            case when t.estado = 'esperando' then t.esperando_a end,
            case when t.estado = 'esperando' then t.esperando_desde end,
            t.iniciada_el, v_yo)
    returning id into v_nueva;

    -- El avance del checklist sigue con la tarea (es la misma obligación de su mes).
    insert into public.tareas_pasos (tarea_id, orden, texto, es_control, pide_respaldo, hecho, hecho_por, hecho_el, ruta_respaldo)
    select v_nueva, s.orden, s.texto, s.es_control, s.pide_respaldo, s.hecho, s.hecho_por, s.hecho_el, s.ruta_respaldo
    from public.tareas_pasos s where s.tarea_id = t.id;
    insert into public.conciliaciones (tarea_id, saldo_libros, saldo_otra_fuente, explicacion)
    select v_nueva, c.saldo_libros, c.saldo_otra_fuente, c.explicacion
    from public.conciliaciones c where c.tarea_id = t.id;
    insert into public.comentarios (tarea_id, autor_id, texto)
    select v_nueva, v_yo, 'Viene sin terminar de ' || privado.nombre_mes(o.anio, o.mes)
           || '. Los comentarios anteriores quedan en la tarea original.'
    from public.periodos o where o.id = v_origen;
    v_pasadas := v_pasadas + 1;
  end loop;

  -- Foto del cierre y mes congelado.
  update public.tareas set estado_al_cierre = estado where periodo_id = pe.id;
  update public.periodos set estado = 'cerrado', cerrado_el = now(), cerrado_por = v_yo where id = pe.id;
  return v_pasadas;
end $$;

-- Si el jefe carga o cambia la fecha de cierre de una empresa, se actualizan los
-- vencimientos de las tareas atadas a ese cierre.
create or replace function privado.recalcular_por_cierre() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.tareas ta set vence_el = privado.calcular_vence(ta.programacion_id, ta.periodo_id)
  from public.programaciones pr
  where pr.id = ta.programacion_id and pr.regla = 'cierre_empresa' and pr.empresa_id = new.empresa_id
    and ta.periodo_id = new.periodo_id and ta.origen = 'programada'
    and ta.estado not in ('terminada', 'anulada');
  return new;
end $$;
create trigger recalcular_por_cierre after insert or update of fecha_estimada on public.cierres_empresa
  for each row execute function privado.recalcular_por_cierre();

-- Cuando se confirma una fecha de vencimiento, se actualizan las tareas del mes abierto.
create or replace function privado.recalcular_por_vencimiento() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.tareas ta set vence_el = privado.calcular_vence(ta.programacion_id, ta.periodo_id)
  from public.programaciones pr, public.periodos pe
  where pr.id = ta.programacion_id and pr.regla = 'vencimiento' and pr.obligacion_id = new.obligacion_id
    and pe.id = ta.periodo_id and pe.estado = 'abierto' and ta.origen = 'programada'
    and ta.estado not in ('terminada', 'anulada');
  return new;
end $$;
create trigger recalcular_por_vencimiento after insert or update of fecha, confirmado_el on public.vencimientos
  for each row execute function privado.recalcular_por_vencimiento();

-- Vista para la pantalla: deja claro cuándo una tarea es de otro mes.
create view public.tareas_con_mes with (security_invoker = true) as
select ta.*,
       pe.anio, pe.mes,
       privado.nombre_mes(pe.anio, pe.mes) as mes_nombre,
       (ta.periodo_origen_id is not null) as de_otro_mes,
       case when ta.periodo_origen_id is not null then privado.nombre_mes(po.anio, po.mes) end as mes_origen_nombre
from public.tareas ta
join public.periodos pe on pe.id = ta.periodo_id
left join public.periodos po on po.id = ta.periodo_origen_id;
comment on view public.tareas_con_mes is 'Tareas con el nombre del mes; de_otro_mes marca las que pasaron sin terminar desde un mes anterior.';
revoke all on public.tareas_con_mes from anon, authenticated;
grant select on public.tareas_con_mes to authenticated;

-- Permisos.
revoke all on all functions in schema privado from public, anon;
grant execute on all functions in schema privado to authenticated, service_role;
revoke all on function public.generar_periodo(uuid, int, int) from public, anon;
grant execute on function public.generar_periodo(uuid, int, int) to authenticated, service_role;
revoke all on function public.cerrar_periodo(uuid) from public, anon;
grant execute on function public.cerrar_periodo(uuid) to authenticated, service_role;
revoke all on function public.abrir_meses_automatico() from public, anon, authenticated;
grant execute on function public.abrir_meses_automatico() to service_role;

-- Tarea programada diaria 00:30 hora Argentina (03:30 UTC), donde exista pg_cron.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('tablero-abrir-meses', '30 3 * * *', 'select public.abrir_meses_automatico()');
  end if;
end $$;
