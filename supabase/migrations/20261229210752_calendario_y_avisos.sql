-- Calendario de vencimientos, ausencias con sus tareas y avisos de calendario (29/12/2026).
--
-- 1. privado.fecha_prevista: la fecha que va a tener una programación en un mes que todavía no se
--    abrió (misma regla que calcular_vence). Sirve para anticipar qué toma un reemplazo.
-- 2. public.tareas_de_ausencia: qué tareas toma quien reemplaza durante una ausencia. Las del mes
--    abierto que vencen en esos días (y, si la ausencia ya empezó, las atrasadas) más las previstas
--    de los meses que todavía no se abrieron, según el catálogo. Solo la ve quien puede ver la ausencia.
-- 3. public.calendario: vencimientos impositivos (Ganancias aparte), cierres de mes por empresa,
--    cierres de ejercicio (mes de cierre de cada empresa, el mismo que usa Ganancias DDJJ), ausencias
--    y feriados. Empleado: los impuestos de sus tareas y sus ausencias. Supervisor: su equipo. Jefe: todo.
-- 4. Avisos de calendario: cada persona elige qué recordatorios quiere y con cuántos días de
--    anticipación (no son obligatorios). Se generan todos los días a las 8 (hora Argentina) en la
--    Bandeja y quedan marcados para salir por correo cuando el correo esté encendido
--    (ajustes_correo.activo, apagado hasta que haya un servidor de correo propio).

-- 1. Fecha prevista de una programación en un mes ---------------------------------------------
create or replace function privado.fecha_prevista(p_programacion uuid, p_anio int, p_mes int) returns date
language plpgsql stable security definer set search_path = '' as $$
declare
  pr public.programaciones; v_area uuid; v_periodo uuid;
  v_alcance public.alcance_feriado; v_base date; v_ultimo int;
begin
  select * into pr from public.programaciones where id = p_programacion;
  if pr.id is null or not pr.activa then return null; end if;
  if pr.meses is not null and cardinality(pr.meses) > 0 and not (p_mes::smallint = any (pr.meses)) then return null; end if;
  select tt.area_id into v_area from public.tareas_tipo tt where tt.id = pr.tarea_tipo_id;
  select pe.id into v_periodo from public.periodos pe where pe.area_id = v_area and pe.anio = p_anio and pe.mes = p_mes;
  if v_periodo is not null then return privado.calcular_vence(p_programacion, v_periodo); end if;
  select coalesce((select s.alcance_feriados from public.sucursales s where s.id = pr.sucursal_id), 'san_luis') into v_alcance;
  v_ultimo := extract(day from (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day'));
  case pr.regla
    when 'dia_fijo' then
      return privado.habil_siguiente(make_date(p_anio, p_mes, least(pr.dia, v_ultimo)), v_alcance);
    when 'dia_habil' then
      return privado.n_dia_habil(p_anio, p_mes, pr.dia, v_alcance);
    when 'vencimiento' then
      select v.fecha into v_base from public.vencimientos v
      where v.obligacion_id = pr.obligacion_id and v.confirmado_el is not null
        and date_trunc('month', v.fecha) = make_date(p_anio, p_mes, 1)
      order by v.fecha limit 1;
      if v_base is null and pr.dia is not null then
        return privado.habil_siguiente(make_date(p_anio, p_mes, least(pr.dia, v_ultimo)), v_alcance);
      end if;
    else
      return null;
  end case;
  if v_base is null then return null; end if;
  return privado.habil_anterior(v_base - pr.dias_antes, v_alcance);
end $$;

-- 2. Qué toma un reemplazo ----------------------------------------------------------------------
create or replace function privado.tareas_de_ausencia(p_ausencia uuid)
returns table (origen text, tarea_id uuid, nombre text, empresa_id uuid, fecha date, estado text, peso smallint)
language plpgsql stable security definer set search_path = '' as $$
declare a public.ausencias; m date; v_hoy date := privado.hoy();
begin
  select * into a from public.ausencias where id = p_ausencia;
  if a.id is null then return; end if;
  -- Tareas que ya existen (meses abiertos o ya cerrados): las que vencen en esos días y, si la
  -- ausencia está en curso, las que quedaron sin terminar de antes.
  return query
    select 'tarea'::text, t.id, t.nombre, t.empresa_id, t.vence_el, t.estado::text, t.peso
    from public.tareas t
    where t.responsable_id = a.persona_id and t.estado <> 'anulada'
      and (t.vence_el between a.desde and a.hasta
           or (a.desde <= v_hoy and a.hasta >= v_hoy and t.estado not in ('terminada', 'anulada')
               and (t.vence_el is null or t.vence_el < a.desde)
               and exists (select 1 from public.periodos pe where pe.id = t.periodo_id and pe.estado = 'abierto')));
  -- Meses que todavía no se abrieron: lo que el catálogo va a crear en esos días.
  m := date_trunc('month', a.desde)::date;
  while m <= a.hasta loop
    return query
      select 'prevista'::text, null::uuid, tt.nombre || coalesce(' · ' || nullif(trim(pr.referencia), ''), ''), pr.empresa_id, f.fecha,
             'pendiente'::text, coalesce(pr.peso, tt.peso)
      from public.programaciones pr
      join public.tareas_tipo tt on tt.id = pr.tarea_tipo_id and tt.activa
      cross join lateral (select privado.fecha_prevista(pr.id, extract(year from m)::int, extract(month from m)::int) as fecha) f
      where pr.responsable_id = a.persona_id and pr.activa
        and not exists (select 1 from public.periodos pe where pe.area_id = tt.area_id
                        and pe.anio = extract(year from m) and pe.mes = extract(month from m))
        and f.fecha between a.desde and a.hasta;
    m := (m + interval '1 month')::date;
  end loop;
end $$;

create or replace function public.tareas_de_ausencia(p_ausencia uuid)
returns table (origen text, tarea_id uuid, nombre text, empresa_id uuid, fecha date, estado text, peso smallint)
language plpgsql stable security definer set search_path = '' as $$
declare a public.ausencias; v_yo uuid := privado.persona_actual();
begin
  select * into a from public.ausencias where id = p_ausencia;
  if a.id is null or v_yo is null
     or not (a.persona_id = v_yo or a.reemplazo_id = v_yo or privado.gestiono_persona(a.persona_id)) then
    raise exception 'No encontramos esa ausencia o no la podés ver.' using errcode = '42501';
  end if;
  return query select * from privado.tareas_de_ausencia(p_ausencia) x order by x.fecha nulls first, x.nombre;
end $$;

-- 3. Calendario -----------------------------------------------------------------------------
-- p_usuario: true cuando lo pide la pantalla (ve también las ausencias de la gente a su cargo).
create or replace function privado.eventos_calendario(p_persona uuid, p_desde date, p_hasta date, p_usuario boolean)
returns table (tipo text, fecha date, hasta date, titulo text, detalle text, empresa_id uuid, persona_id uuid, ref uuid)
language plpgsql stable security definer set search_path = '' as $$
declare v_gestor boolean; v_hoy date := privado.hoy();
begin
  if p_persona is null or p_hasta < p_desde or p_hasta - p_desde > 400 then return; end if;
  select coalesce(p.es_admin or p.ve_todas_las_areas, false)
         or exists (select 1 from public.membresias mm where mm.persona_id = p.id and mm.rol in ('jefe', 'supervisor')
                    and mm.desde <= v_hoy and (mm.hasta is null or mm.hasta >= v_hoy))
    into v_gestor from public.personas p where p.id = p_persona and p.activa;
  if v_gestor is null then return; end if;

  -- Vencimientos impositivos. Empleado: los de las obligaciones de sus tareas (propias o cubiertas hoy).
  return query
    select case when o.impuesto ilike 'ganancias%' then 'ganancias' else 'impuesto' end,
           v.fecha, v.fecha, o.impuesto || ' · ' || e.nombre,
           o.organismo || ' · período ' || to_char(v.periodo_fiscal, 'MM/YYYY') || case when v.confirmado_el is null then ' · a confirmar' else '' end,
           e.id, null::uuid, v.id
    from public.vencimientos v
    join public.obligaciones o on o.id = v.obligacion_id and o.activa
    join public.empresas e on e.id = o.empresa_id and e.activa
    where v.fecha between p_desde and p_hasta
      and (v_gestor or exists (
        select 1 from public.programaciones pr
        where pr.obligacion_id = o.id and pr.activa
          and (pr.responsable_id = p_persona or pr.revisor_id = p_persona
               or pr.responsable_id in (select au.persona_id from public.ausencias au
                                        where au.reemplazo_id = p_persona and v_hoy between au.desde and au.hasta))));

  -- Cierres de mes por empresa (fecha real o, si todavía no cerró, la estimada) de sus áreas.
  return query
    select 'cierre_mes'::text, coalesce(c.fecha_real, c.fecha_estimada), coalesce(c.fecha_real, c.fecha_estimada),
           'Cierre de mes · ' || e.nombre,
           case when c.fecha_real is not null then 'Cerrado' else 'Fecha estimada' end || ' · ' || to_char(make_date(pe.anio, pe.mes, 1), 'MM/YYYY'),
           e.id, null::uuid, c.id
    from public.cierres_empresa c
    join public.periodos pe on pe.id = c.periodo_id
    join public.empresas e on e.id = c.empresa_id
    where coalesce(c.fecha_real, c.fecha_estimada) between p_desde and p_hasta
      and (exists (select 1 from public.personas p where p.id = p_persona and (p.ve_todas_las_areas or p.es_admin))
           or pe.area_id in (select mm.area_id from public.membresias mm where mm.persona_id = p_persona
                             and mm.desde <= v_hoy and (mm.hasta is null or mm.hasta >= v_hoy)));

  -- Cierre de ejercicio (balance anual): último día del mes de cierre de cada empresa.
  return query
    select distinct 'cierre_ejercicio'::text, f.d, f.d, 'Cierre de ejercicio · ' || e.nombre,
           'Balance anual: preparar y revisar los ajustes pendientes'::text, e.id, null::uuid, e.id
    from public.obligaciones o
    join public.empresas e on e.id = o.empresa_id and e.activa
    cross join lateral unnest(o.periodos) as mes(n)
    cross join lateral generate_series(extract(year from p_desde)::int, extract(year from p_hasta)::int) as an(y)
    cross join lateral (select (make_date(an.y, mes.n, 1) + interval '1 month - 1 day')::date as d) f
    where o.activa and o.impuesto = 'Ganancias DDJJ presentación' and f.d between p_desde and p_hasta;

  -- Ausencias: las propias, las que cubre y (desde la pantalla) las de la gente a su cargo.
  return query
    select 'ausencia'::text, greatest(au.desde, p_desde), least(au.hasta, p_hasta),
           'Ausencia de ' || privado.nombre_persona(au.persona_id),
           case when au.reemplazo_id is null then 'Sin reemplazo cargado' else 'Lo reemplaza ' || privado.nombre_persona(au.reemplazo_id) end
             || ' · del ' || to_char(au.desde, 'DD/MM') || ' al ' || to_char(au.hasta, 'DD/MM'),
           null::uuid, au.persona_id, au.id
    from public.ausencias au
    where au.desde <= p_hasta and au.hasta >= p_desde
      and (au.persona_id = p_persona or au.reemplazo_id = p_persona or (p_usuario and privado.gestiono_persona(au.persona_id)));

  -- Feriados (nacionales y de San Luis).
  return query
    select 'feriado'::text, fe.fecha, fe.fecha, fe.nombre, 'Feriado'::text, null::uuid, null::uuid, null::uuid
    from public.feriados fe where fe.fecha between p_desde and p_hasta;
end $$;

create or replace function public.calendario(p_desde date, p_hasta date)
returns table (tipo text, fecha date, hasta date, titulo text, detalle text, empresa_id uuid, persona_id uuid, ref uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'Elegí un rango de fechas válido.' using errcode = '22023';
  end if;
  if p_hasta - p_desde > 400 then
    raise exception 'El calendario se pide de a un año como máximo.' using errcode = '22023';
  end if;
  return query select * from privado.eventos_calendario(privado.persona_actual(), p_desde, p_hasta, true) x
    order by x.fecha, x.tipo, x.titulo;
end $$;

-- 4. Avisos de calendario -------------------------------------------------------------------
create table public.avisos_calendario (
  persona_id uuid primary key references public.personas(id) on delete cascade,
  impuestos smallint default 3 check (impuestos between 0 and 60),
  ganancias smallint default 7 check (ganancias between 0 and 60),
  cierre_mes smallint default 3 check (cierre_mes between 0 and 60),
  cierre_ejercicio smallint default 15 check (cierre_ejercicio between 0 and 60),
  ausencias smallint default 3 check (ausencias between 0 and 60),
  actualizado_el timestamptz not null default now()
);
comment on table public.avisos_calendario is 'Recordatorios de calendario que quiere cada persona: días de anticipación por tipo; vacío = no lo quiere. Sin fila = valores de fábrica.';
alter table public.avisos_calendario enable row level security;
create policy propios on public.avisos_calendario for all to authenticated
  using (persona_id = privado.persona_actual()) with check (persona_id = privado.persona_actual());
revoke all on public.avisos_calendario from public, anon, authenticated;
grant select, insert, update on public.avisos_calendario to authenticated;
create trigger historial after insert or update or delete on public.avisos_calendario
  for each row execute function privado.registrar_historial();

alter table public.avisos add column clave text check (clave is null or length(clave) <= 200);
comment on column public.avisos.clave is 'Recordatorio de calendario: evita que el mismo aviso salga dos veces.';
create unique index avisos_clave on public.avisos (persona_id, clave) where clave is not null;

create or replace function public.generar_avisos_calendario(p_hoy date default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_hoy date := coalesce(p_hoy, privado.hoy());
  p record; aj public.avisos_calendario; ev record; n integer := 0; k integer;
  v_dias smallint; v_cuando text;
begin
  for p in select pe.id from public.personas pe where pe.activa and pe.auth_user_id is not null
           and (pe.ve_todas_las_areas or exists (select 1 from public.membresias mm where mm.persona_id = pe.id
                and mm.desde <= v_hoy and (mm.hasta is null or mm.hasta >= v_hoy))) loop
    select * into aj from public.avisos_calendario a where a.persona_id = p.id;
    if aj.persona_id is null then
      aj.impuestos := 3; aj.ganancias := 7; aj.cierre_mes := 3; aj.cierre_ejercicio := 15; aj.ausencias := 3;
    end if;
    -- Un aviso por tipo y fecha (todas las empresas juntas), el día que toca o, si ese día no corrió, después.
    for ev in
      select x.tipo, x.fecha, string_agg(x.titulo, ', ' order by x.titulo) as titulos, count(*) as cuantos
      from privado.eventos_calendario(p.id, v_hoy, v_hoy + 60, false) x
      where x.tipo in ('impuesto', 'ganancias', 'cierre_mes', 'cierre_ejercicio')
      group by x.tipo, x.fecha
    loop
      v_dias := case ev.tipo when 'impuesto' then aj.impuestos when 'ganancias' then aj.ganancias
                             when 'cierre_mes' then aj.cierre_mes else aj.cierre_ejercicio end;
      continue when v_dias is null or ev.fecha - v_dias > v_hoy;
      v_cuando := case ev.fecha - v_hoy when 0 then 'Hoy' when 1 then 'Mañana' else 'El ' || to_char(ev.fecha, 'DD/MM') end;
      insert into public.avisos (persona_id, motivo, pide_correo, clave)
      values (p.id,
              case ev.tipo
                when 'cierre_ejercicio' then format('%s: %s. Es buen momento para preparar el balance y revisar los ajustes pendientes.', v_cuando, ev.titulos)
                when 'cierre_mes' then format('%s: %s. Revisá lo que falta antes de cerrar.', v_cuando, ev.titulos)
                else format('%s vence: %s.', v_cuando, ev.titulos)
              end, true, format('cal:%s:%s', ev.tipo, ev.fecha))
      on conflict (persona_id, clave) where clave is not null do nothing;
      get diagnostics k = row_count; n := n + k;
    end loop;
    -- Ausencias: a quien falta y a quien lo reemplaza, con cuántas tareas toma.
    continue when aj.ausencias is null;
    for ev in
      select au.id, au.persona_id, au.reemplazo_id, au.desde, au.hasta
      from public.ausencias au
      where (au.persona_id = p.id or au.reemplazo_id = p.id)
        and au.desde >= v_hoy and au.desde - aj.ausencias <= v_hoy
    loop
      v_cuando := case ev.desde - v_hoy when 0 then 'Hoy' when 1 then 'Mañana' else 'El ' || to_char(ev.desde, 'DD/MM') end;
      insert into public.avisos (persona_id, motivo, pide_correo, clave)
      values (p.id,
              case when ev.reemplazo_id = p.id then
                format('%s empezás a reemplazar a %s (hasta el %s): tomás %s. Las ves en Ausencias y traspasos.',
                       v_cuando, privado.nombre_persona(ev.persona_id), to_char(ev.hasta, 'DD/MM'),
                       privado.cantidad((select count(*)::int from privado.tareas_de_ausencia(ev.id)), 'tarea', 'tareas'))
              else
                format('%s empieza tu ausencia (hasta el %s). %s', v_cuando, to_char(ev.hasta, 'DD/MM'),
                       case when ev.reemplazo_id is null then 'Todavía no tiene reemplazo cargado.'
                            else 'Te reemplaza ' || privado.nombre_persona(ev.reemplazo_id) || '.' end)
              end, true, format('cal:ausencia:%s', ev.id))
      on conflict (persona_id, clave) where clave is not null do nothing;
      get diagnostics k = row_count; n := n + k;
    end loop;
  end loop;
  return n;
end $$;

-- El correo usa un asunto propio para los recordatorios de calendario.
create or replace function public.correos_por_enviar(p_limite integer default 50)
returns table (aviso_id uuid, para text, nombre text, asunto text, texto text)
language sql stable security definer set search_path = '' as $$
  select a.id, p.correo, p.nombre,
         case when a.baja_id is not null then 'Tablero: cambios por una baja en el área'
              when a.clave like 'cal:%' then 'Tablero: recordatorio de calendario'
              else 'Tablero: tenés un aviso nuevo' end,
         a.motivo
  from public.avisos a join public.personas p on p.id = a.persona_id and p.activa
  where a.pide_correo and a.enviado_correo_el is null and a.creado_el > now() - interval '7 days'
    and (select ac.activo from public.ajustes_correo ac)
  order by a.creado_el
  limit greatest(1, least(coalesce(p_limite, 50), 200))
$$;

-- Permisos ------------------------------------------------------------------------------
revoke all on function privado.fecha_prevista(uuid, int, int), privado.tareas_de_ausencia(uuid),
  privado.eventos_calendario(uuid, date, date, boolean) from public, anon, authenticated;
revoke all on function public.tareas_de_ausencia(uuid), public.calendario(date, date) from public, anon;
grant execute on function public.tareas_de_ausencia(uuid), public.calendario(date, date) to authenticated, service_role;
revoke all on function public.generar_avisos_calendario(date) from public, anon, authenticated;
grant execute on function public.generar_avisos_calendario(date) to service_role;
revoke all on function public.correos_por_enviar(integer) from public, anon, authenticated;
grant execute on function public.correos_por_enviar(integer) to service_role;

-- Todos los días a las 8 de la mañana, hora Argentina (11 UTC), donde exista pg_cron.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('tablero-avisos-calendario', '0 11 * * *', 'select public.generar_avisos_calendario()');
  end if;
end $$;
