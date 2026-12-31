-- El cobro de una facturación va en su propio checklist (31/12/2026). Reemplaza la tarea aparte de
-- 20261231144022_seguimiento_de_cobro_completo.
-- vale: "no es obligatorio, debería ser algo estandar la fecha de 15 días, con un checklist con parametro diferente
-- al checklist comun [...] en facturacion debería ser un check opcional que deja cerrar la tarea pero marcarla cuando
-- se cobra por mas cerrada que esté la tarea."
--   1. Paso de cobro: toda tarea de una definición con seguimiento de cobro (las "FACTURACION...", 15 días) lleva al
--      final de su checklist el paso "COBRADO" (orden 999, tareas_pasos.es_cobro). Es opcional: no frena el
--      terminar y no cuenta en el avance del checklist.
--   2. Al terminar la facturación con factura, el paso de cobro vence a los 15 días corridos (si no es hábil, el hábil
--      anterior). En cero no vence: no hay nada que cobrar.
--   3. marcar_cobro(): se tilda (o destilda) aunque la tarea esté terminada y aunque su mes ya esté cerrado. Es lo
--      único que se puede cambiar de un mes cerrado, y queda en el historial como cualquier cambio.
--   4. cobros_por_seguir(): los cobros sin tildar de las facturaciones terminadas de la persona (para Hoy).
--   5. Ya no se crea la tarea aparte "SEGUIMIENTO COBRO" (tareas.seguimiento_de queda sin uso).
--   6. Las tareas abiertas de facturación que ya existen reciben su paso de cobro.

-- 1 ----------------------------------------------------------------------------------------------
alter table public.tareas_pasos add column es_cobro boolean generated always as (orden = 999) stored;
alter table public.tareas_pasos add column vence_el date;
comment on column public.tareas_pasos.es_cobro is
  'Paso de cobro de una facturación (orden 999): opcional, no frena el terminar y se tilda aunque la tarea o el mes estén cerrados.';
comment on column public.tareas_pasos.vence_el is
  'Paso de cobro: cuándo vence el seguimiento del cobro (se fija al terminar la facturación con factura).';
comment on column public.tareas.seguimiento_de is
  'Sin uso desde el 31/12/2026: el seguimiento del cobro pasó a ser un paso del checklist (tareas_pasos.es_cobro).';
create index tareas_pasos_cobros_pendientes on public.tareas_pasos (tarea_id) where orden = 999 and not hecho;

create or replace function privado.poner_paso_cobro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.tarea_tipo_id is not null and new.origen not in ('pasada_mes_anterior', 'anexa')
     and exists (select 1 from public.tareas_tipo tt where tt.id = new.tarea_tipo_id and tt.seguimiento_cobro_dias is not null) then
    insert into public.tareas_pasos (tarea_id, orden, texto) values (new.id, 999, 'COBRADO') on conflict do nothing;
  end if;
  return null;
end $$;
revoke all on function privado.poner_paso_cobro() from public, anon, authenticated;
create trigger poner_paso_cobro after insert on public.tareas
  for each row execute function privado.poner_paso_cobro();

-- El paso de cobro no frena el terminar ni cuenta en el avance.
create or replace function privado.exigir_para_terminar(t public.tareas) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.conciliaciones; v_faltan integer;
begin
  select count(*) into v_faltan from public.tareas_pasos where tarea_id = t.id and not hecho and not es_cobro;
  if v_faltan > 0 then
    raise exception 'Faltan % paso(s) del checklist. Si no hubo movimiento, terminala en cero.', v_faltan;
  end if;
  if t.tipo = 'conciliacion' then
    select * into c from public.conciliaciones where tarea_id = t.id;
    if not found or c.saldo_libros is null or c.saldo_otra_fuente is null then
      raise exception 'Cargá los dos saldos de la conciliación antes de terminar.';
    end if;
    if c.diferencia <> 0 and length(trim(coalesce(c.explicacion, ''))) = 0 then
      raise exception 'La conciliación tiene una diferencia de % sin explicar.', c.diferencia;
    end if;
  end if;
end $$;

create or replace function privado.pasos_total(p_tarea uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.tareas_pasos s where s.tarea_id = p_tarea and not s.es_cobro
$$;
create or replace function privado.pasos_hechos(p_tarea uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.tareas_pasos s where s.tarea_id = p_tarea and s.hecho and not s.es_cobro
$$;

-- Un checklist nuevo del catálogo también llega a las tareas abiertas que solo tienen el paso de cobro.
create or replace function public.guardar_checklist(p_tarea_tipo uuid, p_pasos text[])
 returns integer language plpgsql security definer set search_path to '' as $$
declare tt public.tareas_tipo; v_pasos text[]; v_n int := 0;
begin
  select * into tt from public.tareas_tipo where id = p_tarea_tipo for update;
  if not found or not coalesce(privado.es_admin() or privado.rol_en_area(tt.area_id) in ('jefe', 'supervisor'), false) then
    raise exception 'Solo el jefe o un supervisor del área cambian el checklist.' using errcode = '42501';
  end if;
  v_pasos := privado.pasos_validos(p_pasos);

  delete from public.tareas_tipo_pasos where tarea_tipo_id = tt.id;
  insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto)
  select tt.id, u.ord, u.x from unnest(v_pasos) with ordinality as u(x, ord);

  if cardinality(v_pasos) > 0 then
    with destino as (
      select t.id from public.tareas t join public.periodos pe on pe.id = t.periodo_id
      where t.tarea_tipo_id = tt.id and pe.estado = 'abierto' and t.estado in ('pendiente', 'en_curso', 'esperando')
        and not exists (select 1 from public.tareas_pasos s where s.tarea_id = t.id and not s.es_cobro)
      for update of t
    ), puestos as (
      insert into public.tareas_pasos (tarea_id, orden, texto)
      select d.id, u.ord, u.x from destino d cross join unnest(v_pasos) with ordinality as u(x, ord)
      returning tarea_id
    )
    select count(distinct tarea_id) into v_n from puestos;
  end if;
  return v_n;
end $$;

-- 2 y 5 ------------------------------------------------------------------------------------------
-- El mismo disparador de la migración anterior: ya no crea una tarea, le pone la fecha al paso de cobro.
create or replace function privado.crear_seguimiento_cobro() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_dias smallint; v_alcance public.alcance_feriado; v_desde date;
begin
  if new.estado <> 'terminada' or old.estado = 'terminada' or new.tarea_tipo_id is null then
    return null;
  end if;
  select tt.seguimiento_cobro_dias into v_dias from public.tareas_tipo tt where tt.id = new.tarea_tipo_id;
  if v_dias is null then return null; end if;
  if new.resultado is distinct from 'con_movimiento' then
    update public.tareas_pasos set vence_el = null where tarea_id = new.id and es_cobro and not hecho;
    return null;
  end if;
  select coalesce((select s.alcance_feriados from public.sucursales s where s.id = new.sucursal_id), 'san_luis')
    into v_alcance;
  v_desde := coalesce((new.terminada_el at time zone 'America/Argentina/Buenos_Aires')::date, privado.hoy());
  insert into public.tareas_pasos (tarea_id, orden, texto) values (new.id, 999, 'COBRADO') on conflict do nothing;
  update public.tareas_pasos set vence_el = privado.habil_anterior(v_desde + v_dias, v_alcance)
  where tarea_id = new.id and es_cobro and not hecho;
  return null;
end $$;

-- 3 ----------------------------------------------------------------------------------------------
-- Un mes cerrado no acepta cambios, salvo tildar o destildar el paso de cobro (solo esas columnas).
create or replace function privado.bloquear_mes_cerrado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_periodo uuid; v_tarea uuid;
begin
  if tg_table_name = 'tareas' then
    if tg_op in ('UPDATE', 'DELETE') and not privado.periodo_abierto(old.periodo_id) then
      raise exception 'El mes de esta tarea está cerrado: la corrección va como tarea anexa en el mes abierto.' using errcode = '42501';
    end if;
    if tg_op in ('INSERT', 'UPDATE') and not privado.periodo_abierto(new.periodo_id) then
      raise exception 'Ese mes está cerrado.' using errcode = '42501';
    end if;
  else
    v_tarea := case when tg_op = 'DELETE' then old.tarea_id else new.tarea_id end;
    select ta.periodo_id into v_periodo from public.tareas ta where ta.id = v_tarea;
    if not privado.periodo_abierto(v_periodo) then
      if not (tg_table_name = 'tareas_pasos' and tg_op = 'UPDATE' and old.orden = 999
              and (to_jsonb(new) - array['hecho', 'hecho_por', 'hecho_el', 'es_cobro']) = (to_jsonb(old) - array['hecho', 'hecho_por', 'hecho_el', 'es_cobro'])) then
        raise exception 'El mes de esta tarea está cerrado: la corrección va como tarea anexa en el mes abierto.' using errcode = '42501';
      end if;
    end if;
    if tg_op = 'UPDATE' and new.tarea_id <> old.tarea_id then
      raise exception 'No se puede mover a otra tarea.' using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create or replace function public.marcar_cobro(p_tarea uuid, p_cobrado boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; s public.tareas_pasos;
begin
  select * into t from public.tareas where id = p_tarea;
  if not found or not privado.puede_ver_tarea(t.area_id, t.responsable_id, t.revisor_id, t.programacion_id) then
    raise exception 'No existe la tarea o no la podés ver.' using errcode = '42501';
  end if;
  if not privado.puede_trabajar_tarea(t.area_id, t.responsable_id, t.programacion_id) then
    raise exception 'Esta tarea no está a tu cargo.' using errcode = '42501';
  end if;
  if p_cobrado is null then
    raise exception 'Indicá si está cobrado o no.' using errcode = '22023';
  end if;
  if t.estado = 'anulada' or t.resultado = 'en_cero' then
    raise exception 'Esta tarea no tiene nada que cobrar (está %).', case when t.estado = 'anulada' then 'anulada' else 'terminada en cero' end;
  end if;
  select * into s from public.tareas_pasos where tarea_id = t.id and es_cobro for update;
  if not found then
    raise exception 'Esta tarea no lleva seguimiento de cobro.' using errcode = '22023';
  end if;
  update public.tareas_pasos set
    hecho = p_cobrado,
    hecho_por = case when p_cobrado then privado.persona_actual() end,
    hecho_el = case when p_cobrado then now() end
  where id = s.id;
end $$;
revoke all on function public.marcar_cobro(uuid, boolean) from public, anon;
grant execute on function public.marcar_cobro(uuid, boolean) to authenticated;
comment on function public.marcar_cobro(uuid, boolean) is
  'Tilda o destilda el paso de cobro de una facturación, aunque la tarea esté terminada o su mes cerrado.';

-- El paso de cobro también se tilda desde el checklist de una tarea abierta.
create or replace function public.marcar_paso(p_paso uuid, p_hecho boolean, p_ruta_respaldo text DEFAULT NULL::text)
 returns void language plpgsql security definer set search_path to '' as $$
declare v_tarea uuid; t public.tareas; s public.tareas_pasos;
  v_ruta text := privado.texto(p_ruta_respaldo, 'la ruta del respaldo', 0, 500, false);
begin
  select * into s from public.tareas_pasos where id = p_paso;
  if found and s.es_cobro then
    perform public.marcar_cobro(s.tarea_id, p_hecho);
    return;
  end if;
  t := privado.tarea_para_cambiar(s.tarea_id);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  if p_hecho is null then
    raise exception 'Indicá si el paso está hecho o no.' using errcode = '22023';
  end if;
  if p_hecho and s.pide_respaldo and coalesce(v_ruta, nullif(trim(s.ruta_respaldo), '')) is null then
    raise exception 'Este paso pide el respaldo: escribí la ruta donde quedó el papel de trabajo.' using errcode = '22023';
  end if;
  update public.tareas_pasos set
    hecho = p_hecho,
    hecho_por = case when p_hecho then privado.persona_actual() end,
    hecho_el = case when p_hecho then now() end,
    ruta_respaldo = coalesce(v_ruta, ruta_respaldo)
  where id = p_paso;
  update public.tareas set estado = 'en_curso', iniciada_el = coalesce(iniciada_el, now())
  where id = t.id and estado = 'pendiente';
end $$;

-- 4 ----------------------------------------------------------------------------------------------
create or replace function public.cobros_por_seguir()
returns table (tarea_id uuid, nombre text, empresa_id uuid, responsable_id uuid, terminada_el timestamptz, vence_el date, mes_nombre text)
language sql stable security invoker set search_path = '' as $$
  select t.id, t.nombre, t.empresa_id, t.responsable_id, t.terminada_el, s.vence_el, t.mes_nombre
  from public.tareas_con_mes t
  join public.tareas_pasos s on s.tarea_id = t.id and s.orden = 999 and not s.hecho
  where t.estado = 'terminada' and t.resultado = 'con_movimiento' and t.responsable_id = privado.persona_actual()
  order by s.vence_el nulls last, t.nombre
$$;
revoke all on function public.cobros_por_seguir() from public, anon;
grant execute on function public.cobros_por_seguir() to authenticated;
comment on function public.cobros_por_seguir() is
  'Mis facturaciones terminadas con el cobro sin tildar, de cualquier mes, por vencimiento del cobro (pantalla Hoy).';

-- 6 ----------------------------------------------------------------------------------------------
insert into public.tareas_pasos (tarea_id, orden, texto)
select t.id, 999, 'COBRADO'
from public.tareas t
join public.tareas_tipo tt on tt.id = t.tarea_tipo_id and tt.seguimiento_cobro_dias is not null
join public.periodos pe on pe.id = t.periodo_id and pe.estado = 'abierto'
where t.estado in ('pendiente', 'en_curso', 'esperando', 'en_revision')
on conflict do nothing;
