-- Cierre y mejora continua (brainstorming del 31/12/2026, vale: "vamos con todas"). Etapa 2:
--   1. Duración del cierre por empresa: en qué día hábil del mes se terminó la última tarea de cierre, contra la fecha
--      estimada que pone el jefe, mes a mes, con estado a tiempo, en riesgo, atrasado o cerrado.
--   2. Tareas después del cierre: la regla "cierre de empresa" también cuenta días después (reporte a fábrica, ajustes).
--   3. Estándar contra real: minutos estándar del catálogo contra el promedio real del cronómetro; marca desvíos de más del 30 %.
--   4. Instructivo verificado con vencimiento: dueño y fecha de "revisado hasta"; al vencer avisa al dueño; un hallazgo en
--      una tarea lo marca para revisar.
--   5. Ordenar la semana (Seiri): propone qué sobra con datos (casos siempre en cero, casos que nadie termina, instructivos
--      que nadie abre). Se mantiene (por 90 días) o se quita.
--   6. Kaizen medido: cada mejora se ata a sus tareas y se comparan minutos reales y hallazgos de los tres meses antes y
--      después de adoptarla.
--   7. Objetivos del área por trimestre, con el avance calculado con los datos del tablero.

-- Días hábiles -------------------------------------------------------------------------------------------------
/** Cuántos días hábiles (feriados nacionales) hay después de p_desde y hasta p_hasta inclusive (negativo si p_hasta es anterior). */
create function privado.habiles_entre(p_desde date, p_hasta date) returns integer
language sql stable security definer set search_path = '' as $$
  select case when p_hasta >= p_desde
    then (select count(*)::integer from generate_series(p_desde + 1, p_hasta, interval '1 day') d where privado.es_habil(d::date, 'nacional'))
    else -(select count(*)::integer from generate_series(p_hasta + 1, p_desde, interval '1 day') d where privado.es_habil(d::date, 'nacional')) end
$$;
revoke all on function privado.habiles_entre(date, date) from public, anon, authenticated;

-- 1. Duración del cierre ----------------------------------------------------------------------------------------
/** Cierres por mes y empresa de un área entre dos meses (inclusive): tareas de cierre (tipo cierre o que vencen con el
 *  cierre de la empresa), cuántas siguen abiertas, la última terminada y su día hábil del mes. */
create function privado.cierres_del_area(p_area uuid, p_desde date, p_hasta date)
returns table (anio smallint, mes smallint, empresa_id uuid, fecha_estimada date, tareas integer, abiertas integer, ultima_terminada date,
               dia_habil_cierre integer, dias_contra_estimada integer, estado text)
language sql stable security definer set search_path = '' as $$
  with base as (
    select pe.anio, pe.mes, t.empresa_id, t.estado, (t.terminada_el at time zone 'America/Argentina/Buenos_Aires')::date as terminada,
           pe.id as periodo_id
    from public.tareas t
    join public.periodos pe on pe.id = coalesce(t.periodo_origen_id, t.periodo_id)
    left join public.programaciones pr on pr.id = t.programacion_id
    where t.area_id = p_area and t.empresa_id is not null and t.estado <> 'anulada'
      and (t.tipo = 'cierre' or pr.regla = 'cierre_empresa')
      and make_date(pe.anio, pe.mes, 1) between date_trunc('month', p_desde)::date and date_trunc('month', p_hasta)::date
  ), g as (
    select b.anio, b.mes, b.empresa_id, min(b.periodo_id::text)::uuid as periodo_id, count(*)::integer as tareas,
           count(*) filter (where b.estado <> 'terminada')::integer as abiertas, max(b.terminada) as ultima
    from base b group by b.anio, b.mes, b.empresa_id
  )
  select g.anio, g.mes, g.empresa_id, ce.fecha_estimada, g.tareas, g.abiertas,
         case when g.abiertas = 0 then g.ultima end,
         case when g.abiertas = 0 then privado.habiles_entre((make_date(g.anio, g.mes, 1) - 1), g.ultima) end,
         case when g.abiertas = 0 and ce.fecha_estimada is not null then privado.habiles_entre(ce.fecha_estimada, g.ultima) end,
         case when g.abiertas = 0 then 'cerrado'
              when ce.fecha_estimada is not null and privado.hoy() > ce.fecha_estimada then 'atrasado'
              when ce.fecha_estimada is not null and privado.habiles_entre(privado.hoy(), ce.fecha_estimada) <= 2 then 'en_riesgo'
              else 'a_tiempo' end
  from g
  left join public.periodos pe2 on pe2.area_id = p_area and pe2.anio = g.anio and pe2.mes = g.mes
  left join public.cierres_empresa ce on ce.periodo_id = pe2.id and ce.empresa_id = g.empresa_id
$$;
revoke all on function privado.cierres_del_area(uuid, date, date) from public, anon, authenticated;

create function public.duracion_cierres(p_area uuid, p_meses integer default 6)
returns table (anio smallint, mes smallint, empresa_id uuid, fecha_estimada date, tareas integer, abiertas integer, ultima_terminada date,
               dia_habil_cierre integer, dias_contra_estimada integer, estado text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not privado.es_jefe_de(p_area) and not privado.es_admin() then
    raise exception 'La duración del cierre por empresa la ve el jefe del área.' using errcode = '42501';
  end if;
  return query select * from privado.cierres_del_area(p_area,
    (date_trunc('month', privado.hoy()) - make_interval(months => greatest(1, least(coalesce(p_meses, 6), 24)) - 1))::date, privado.hoy())
  order by 1 desc, 2 desc;
end $$;
revoke all on function public.duracion_cierres(uuid, integer) from public, anon;
grant execute on function public.duracion_cierres(uuid, integer) to authenticated;
comment on function public.duracion_cierres(uuid, integer) is 'Jefe: por mes y empresa, en qué día hábil se terminó la última tarea de cierre, contra la fecha estimada, y si va a tiempo, en riesgo (faltan 2 días hábiles o menos), atrasado o cerrado.';

-- 2. Tareas después del cierre ----------------------------------------------------------------------------------
alter table public.programaciones
  add column dias_despues smallint not null default 0 check (dias_despues between 0 and 30);
alter table public.programaciones add constraint programaciones_antes_o_despues check (dias_antes = 0 or dias_despues = 0);
comment on column public.programaciones.dias_despues is 'Regla cierre de empresa: vence tantos días después de la fecha de cierre (el hábil siguiente), para lo que se hace después del cierre.';

create or replace function privado.calcular_vence(p_programacion uuid, p_periodo uuid) returns date
language plpgsql stable security definer set search_path = '' as $$
declare
  pr public.programaciones; pe public.periodos;
  v_alcance public.alcance_feriado; v_base date; v_ultimo int; v_fin date; v_dia date;
begin
  select * into pr from public.programaciones where id = p_programacion;
  select * into pe from public.periodos where id = p_periodo;
  select coalesce((select s.alcance_feriados from public.sucursales s where s.id = pr.sucursal_id), 'san_luis')
    into v_alcance;
  v_fin := (make_date(pe.anio, pe.mes, 1) + interval '1 month - 1 day')::date;
  v_ultimo := extract(day from v_fin);
  case pr.regla
    when 'dia_fijo' then
      v_dia := privado.habil_siguiente(make_date(pe.anio, pe.mes, least(pr.dia, v_ultimo)), v_alcance);
      return case when v_dia > v_fin then privado.habil_anterior(v_fin, v_alcance) else v_dia end;
    when 'dia_habil' then
      return privado.n_dia_habil(pe.anio, pe.mes, pr.dia, v_alcance);
    when 'vencimiento' then
      select v.fecha into v_base from public.vencimientos v
      where v.obligacion_id = pr.obligacion_id and v.confirmado_el is not null
        and date_trunc('month', v.fecha) = make_date(pe.anio, pe.mes, 1)
      order by v.fecha limit 1;
      if v_base is null and pr.dia is not null then
        -- Sin fecha oficial cargada: su día de antes, con la misma regla que un día fijo.
        v_dia := privado.habil_siguiente(make_date(pe.anio, pe.mes, least(pr.dia, v_ultimo)), v_alcance);
        return case when v_dia > v_fin then privado.habil_anterior(v_fin, v_alcance) else v_dia end;
      end if;
    when 'cierre_empresa' then
      select c.fecha_estimada into v_base from public.cierres_empresa c
      where c.periodo_id = pe.id and c.empresa_id = pr.empresa_id;
      -- Después del cierre: tantos días después, el hábil siguiente.
      if v_base is not null and pr.dias_despues > 0 then
        return privado.habil_siguiente(v_base + pr.dias_despues, v_alcance);
      end if;
    else
      return null;
  end case;
  if v_base is null then return null; end if;
  return privado.habil_anterior(v_base - pr.dias_antes, v_alcance);
end $$;
revoke all on function privado.calcular_vence(uuid, uuid) from public, anon, authenticated;

-- 3. Estándar contra real ----------------------------------------------------------------------------------------
create function public.estandar_contra_real(p_area uuid, p_meses integer default 3)
returns table (tarea_tipo_id uuid, programacion_id uuid, nombre text, empresa_id uuid, minutos_estandar integer, promedio_real numeric,
               tareas integer, desvio_pct integer, fuera boolean)
language sql stable set search_path = '' as $$
  with t as (
    select x.tarea_tipo_id, x.programacion_id, x.nombre, x.empresa_id, x.minutos::numeric as minutos,
           coalesce(pr.minutos_estandar, tt.minutos_estandar) as estandar
    from public.tareas_con_mes x
    join public.periodos pe on pe.id = x.mes_trabajo_id
    left join public.programaciones pr on pr.id = x.programacion_id
    left join public.tareas_tipo tt on tt.id = x.tarea_tipo_id
    where x.area_id = p_area and x.estado = 'terminada' and x.minutos > 0
      and make_date(pe.anio, pe.mes, 1) >= (date_trunc('month', privado.hoy()) - make_interval(months => greatest(1, least(coalesce(p_meses, 3), 12)) - 1))::date
  )
  select t.tarea_tipo_id, t.programacion_id, min(t.nombre), t.empresa_id, max(t.estandar)::integer,
         round(avg(t.minutos), 1), count(*)::integer,
         round(100 * (avg(t.minutos) - max(t.estandar)) / max(t.estandar))::integer,
         abs(avg(t.minutos) - max(t.estandar)) > 0.3 * max(t.estandar)
  from t where t.estandar is not null
  group by t.tarea_tipo_id, t.programacion_id, t.empresa_id
  order by abs(avg(t.minutos) - max(t.estandar)) / max(t.estandar) desc
$$;
revoke all on function public.estandar_contra_real(uuid, integer) from public, anon;
grant execute on function public.estandar_contra_real(uuid, integer) to authenticated;
comment on function public.estandar_contra_real(uuid, integer) is 'Minutos estándar del catálogo (o del caso) contra el promedio real del cronómetro en las tareas terminadas de los últimos meses; marca desvíos de más del 30 %. Cada persona ve lo de las tareas que puede ver.';

-- 4. Instructivo verificado con vencimiento ---------------------------------------------------------------------------
alter table public.tareas_tipo
  add column instructivo_dueno_id uuid references public.personas(id),
  add column instructivo_revisado_hasta date,
  add column instructivo_para_revisar text check (instructivo_para_revisar is null or length(instructivo_para_revisar) <= 500),
  add column instructivo_avisado_el date;
comment on column public.tareas_tipo.instructivo_dueno_id is 'Quién mantiene el instructivo al día.';
comment on column public.tareas_tipo.instructivo_revisado_hasta is 'Hasta cuándo vale la última revisión del instructivo; al pasar, se le avisa al dueño.';
comment on column public.tareas_tipo.instructivo_para_revisar is 'Por qué hay que revisar el instructivo (por ejemplo, un hallazgo en una tarea). Se borra al marcarlo revisado.';
create index tareas_tipo_instructivo_dueno on public.tareas_tipo (instructivo_dueno_id);

create function public.verificar_instructivo(p_tarea_tipo uuid, p_dueno uuid, p_meses integer default 6) returns date
language plpgsql security definer set search_path = '' as $$
declare tt public.tareas_tipo; v_yo uuid := privado.persona_actual(); v_gestiona boolean; v_hasta date;
begin
  select * into tt from public.tareas_tipo where id = p_tarea_tipo for update;
  if not found then raise exception 'No encontramos esa definición.'; end if;
  v_gestiona := privado.rol_en_area(tt.area_id) in ('jefe', 'supervisor') or privado.es_admin();
  if not coalesce(v_gestiona, false) and v_yo is distinct from tt.instructivo_dueno_id then
    raise exception 'El instructivo lo marcan revisado su dueño, el supervisor o el jefe.' using errcode = '42501';
  end if;
  if p_dueno is distinct from tt.instructivo_dueno_id and not coalesce(v_gestiona, false) then
    raise exception 'El dueño del instructivo lo cambian el jefe o un supervisor.' using errcode = '42501';
  end if;
  if p_dueno is not null then perform privado.exigir_en_area(p_dueno, tt.area_id, 'el dueño del instructivo'); end if;
  if p_meses is null or p_meses < 1 or p_meses > 24 then
    raise exception 'La revisión vale de 1 a 24 meses.' using errcode = '22023';
  end if;
  v_hasta := (privado.hoy() + make_interval(months => p_meses))::date;
  update public.tareas_tipo set instructivo_dueno_id = p_dueno, instructivo_revisado_hasta = v_hasta,
         instructivo_para_revisar = null, instructivo_avisado_el = null
  where id = tt.id;
  return v_hasta;
end $$;
revoke all on function public.verificar_instructivo(uuid, uuid, integer) from public, anon;
grant execute on function public.verificar_instructivo(uuid, uuid, integer) to authenticated;
comment on function public.verificar_instructivo(uuid, uuid, integer) is 'Marca revisado el instructivo de una definición por unos meses (6 si no se dice) y fija su dueño. Lo hacen el dueño, el supervisor o el jefe.';

create function privado.instructivo_a_revisar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; tt public.tareas_tipo;
begin
  select * into t from public.tareas where id = new.tarea_id;
  select * into tt from public.tareas_tipo where id = t.tarea_tipo_id;
  if tt.id is null or tt.instructivo is null then return new; end if;
  update public.tareas_tipo set instructivo_para_revisar =
    'Hallazgo de ' || new.tipo || ' en «' || t.nombre || '» el ' || to_char(privado.hoy(), 'DD/MM/YYYY')
  where id = tt.id;
  if tt.instructivo_dueno_id is not null and tt.instructivo_para_revisar is null then
    insert into public.avisos (persona_id, motivo, tarea_id)
    values (tt.instructivo_dueno_id, 'Revisá el instructivo de «' || tt.nombre || '»: hubo un hallazgo de ' || new.tipo || ' en «' || t.nombre || '».', t.id);
  end if;
  return new;
end $$;
revoke all on function privado.instructivo_a_revisar() from public, anon, authenticated;
create trigger instructivo_a_revisar after insert on public.hallazgos for each row execute function privado.instructivo_a_revisar();

create function public.avisar_instructivos_vencidos() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  with vencidos as (
    update public.tareas_tipo set instructivo_avisado_el = privado.hoy()
    where activa and instructivo is not null and instructivo_dueno_id is not null
      and instructivo_revisado_hasta < privado.hoy() and instructivo_avisado_el is null
    returning id, nombre, instructivo_dueno_id
  ), avisos as (
    insert into public.avisos (persona_id, motivo)
    select instructivo_dueno_id, 'Venció la revisión del instructivo de «' || nombre || '»: revisalo y marcalo revisado en el catálogo.' from vencidos
    returning 1
  )
  select count(*) into v_n from vencidos;
  return v_n;
end $$;
revoke all on function public.avisar_instructivos_vencidos() from public, anon, authenticated;
comment on function public.avisar_instructivos_vencidos() is 'Automática (todos los días, 8:20): avisa una vez al dueño de cada instructivo con la revisión vencida.';

-- 5. Ordenar la semana (Seiri) ------------------------------------------------------------------------------------
create table privado.instructivo_lecturas (
  tarea_tipo_id uuid not null references public.tareas_tipo(id) on delete cascade,
  mes date not null,
  cantidad integer not null default 1,
  primary key (tarea_tipo_id, mes)
);
comment on table privado.instructivo_lecturas is 'Cuántas veces se abrió el "¿Cómo se hace?" de cada definición por mes (sin quién), para Ordenar la semana.';
revoke all on privado.instructivo_lecturas from public, anon, authenticated;

create function public.leer_instructivo(p_tarea_tipo uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_area uuid;
begin
  select area_id into v_area from public.tareas_tipo where id = p_tarea_tipo;
  if v_area is null or not privado.estoy_en_area(v_area) then return; end if;
  insert into privado.instructivo_lecturas as l (tarea_tipo_id, mes) values (p_tarea_tipo, date_trunc('month', privado.hoy())::date)
  on conflict (tarea_tipo_id, mes) do update set cantidad = l.cantidad + 1;
end $$;
revoke all on function public.leer_instructivo(uuid) from public, anon;
grant execute on function public.leer_instructivo(uuid) to authenticated;
comment on function public.leer_instructivo(uuid) is 'Anota que alguien abrió el "¿Cómo se hace?" de una definición (solo cuántas veces por mes, no quién).';

create table public.seiri_decisiones (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id),
  tipo text not null check (tipo in ('siempre_en_cero', 'nadie_la_termina', 'instructivo_sin_uso')),
  objeto_id uuid not null,
  decision text not null check (decision in ('mantener', 'quitar', 'revisar')),
  hasta date,
  decidido_por uuid references public.personas(id),
  decidido_el timestamptz not null default now()
);
comment on table public.seiri_decisiones is 'Ordenar la semana: qué se decidió con cada propuesta (mantener por 90 días, quitar el caso o revisar el instructivo).';
create index seiri_decisiones_objeto on public.seiri_decisiones (objeto_id, tipo);
create index seiri_decisiones_area on public.seiri_decisiones (area_id);
create index seiri_decisiones_por on public.seiri_decisiones (decidido_por);
alter table public.seiri_decisiones enable row level security;
revoke all on public.seiri_decisiones from public, anon, authenticated;
grant select on public.seiri_decisiones to authenticated;
create policy ver on public.seiri_decisiones for select to authenticated using (privado.rol_en_area(area_id) in ('jefe', 'supervisor') or privado.es_admin());
create trigger historial after insert or update or delete on public.seiri_decisiones for each row execute function privado.registrar_historial();

create function public.ordenar_la_semana(p_area uuid)
returns table (tipo text, objeto_id uuid, nombre text, empresa_id uuid, detalle text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if privado.rol_en_area(p_area) is distinct from 'jefe' and privado.rol_en_area(p_area) is distinct from 'supervisor' and not privado.es_admin() then
    raise exception 'Ordenar la semana es para el jefe y los supervisores.' using errcode = '42501';
  end if;
  return query
  with ultimas as (
    select t.programacion_id, t.estado, t.resultado,
           row_number() over (partition by t.programacion_id order by pe.anio desc, pe.mes desc) as n
    from public.tareas t join public.periodos pe on pe.id = t.periodo_id
    join public.programaciones pr on pr.id = t.programacion_id and pr.activa
    where t.area_id = p_area and t.origen = 'programada'
      and make_date(pe.anio, pe.mes, 1) < date_trunc('month', privado.hoy())::date
  ), resumen as (
    select u.programacion_id, count(*) as meses,
           count(*) filter (where u.estado = 'terminada' and u.resultado = 'en_cero') as en_cero,
           count(*) filter (where u.estado = 'terminada') as terminadas
    from ultimas u where u.n <= 3 group by u.programacion_id having count(*) = 3
  ), propuestas as (
    select case when r.en_cero = 3 then 'siempre_en_cero' else 'nadie_la_termina' end as tipo, r.programacion_id as objeto_id,
           tt.nombre || coalesce(' · ' || nullif(trim(pr.referencia), ''), '') as nombre, pr.empresa_id,
           case when r.en_cero = 3 then 'Los últimos tres meses terminó en cero.' else 'Los últimos tres meses nadie la terminó.' end as detalle
    from resumen r join public.programaciones pr on pr.id = r.programacion_id join public.tareas_tipo tt on tt.id = pr.tarea_tipo_id
    where r.en_cero = 3 or r.terminadas = 0
    union all
    select 'instructivo_sin_uso', tt.id, tt.nombre, null::uuid, 'Tiene instructivo y nadie lo abrió en tres meses.'
    from public.tareas_tipo tt
    where tt.area_id = p_area and tt.activa and tt.instructivo is not null
      and exists (select 1 from public.tareas t where t.tarea_tipo_id = tt.id and t.creada_el > now() - interval '3 months')
      and tt.creada_el < now() - interval '3 months'
      and not exists (select 1 from privado.instructivo_lecturas l where l.tarea_tipo_id = tt.id
                      and l.mes >= (date_trunc('month', privado.hoy()) - interval '2 months')::date)
  )
  select p.* from propuestas p
  where not exists (select 1 from public.seiri_decisiones d where d.objeto_id = p.objeto_id and d.tipo = p.tipo
                    and (d.hasta is null or d.hasta >= privado.hoy()))
  order by p.tipo, p.nombre;
end $$;
revoke all on function public.ordenar_la_semana(uuid) from public, anon;
grant execute on function public.ordenar_la_semana(uuid) to authenticated;
comment on function public.ordenar_la_semana(uuid) is 'Seiri: propone qué sobra con datos (casos que terminaron en cero o que nadie terminó los últimos tres meses, instructivos que nadie abrió en tres meses), sin lo que ya se decidió mantener.';

create function public.decidir_seiri(p_area uuid, p_tipo text, p_objeto uuid, p_decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.persona_actual(); v_area uuid;
begin
  if privado.rol_en_area(p_area) is distinct from 'jefe' and privado.rol_en_area(p_area) is distinct from 'supervisor' and not privado.es_admin() then
    raise exception 'Ordenar la semana es para el jefe y los supervisores.' using errcode = '42501';
  end if;
  if p_tipo in ('siempre_en_cero', 'nadie_la_termina') then
    select tt.area_id into v_area from public.programaciones pr join public.tareas_tipo tt on tt.id = pr.tarea_tipo_id where pr.id = p_objeto;
    if p_decision not in ('mantener', 'quitar') then raise exception 'Un caso se mantiene o se quita.' using errcode = '22023'; end if;
    if p_decision = 'quitar' and not privado.es_jefe_de(p_area) then
      raise exception 'Quitar un caso lo hace el jefe del área.' using errcode = '42501';
    end if;
  elsif p_tipo = 'instructivo_sin_uso' then
    select area_id into v_area from public.tareas_tipo where id = p_objeto;
    if p_decision not in ('mantener', 'revisar') then raise exception 'Un instructivo se mantiene o se marca para revisar.' using errcode = '22023'; end if;
  else
    raise exception 'No conocemos ese tipo de propuesta.' using errcode = '22023';
  end if;
  if v_area is distinct from p_area then raise exception 'Esa propuesta no es de esta área.' using errcode = '42501'; end if;
  if p_decision = 'quitar' then
    update public.programaciones set activa = false where id = p_objeto;
  elsif p_decision = 'revisar' then
    update public.tareas_tipo set instructivo_para_revisar = 'Nadie lo abrió en tres meses (Ordenar la semana)' where id = p_objeto;
  end if;
  insert into public.seiri_decisiones (area_id, tipo, objeto_id, decision, hasta, decidido_por)
  values (p_area, p_tipo, p_objeto, p_decision, case when p_decision = 'mantener' then privado.hoy() + 90 end, v_yo);
end $$;
revoke all on function public.decidir_seiri(uuid, text, uuid, text) from public, anon;
grant execute on function public.decidir_seiri(uuid, text, uuid, text) to authenticated;
comment on function public.decidir_seiri(uuid, text, uuid, text) is 'Ordenar la semana: mantener una propuesta (no vuelve en 90 días), quitar el caso (solo el jefe; no se abre más desde el mes siguiente) o marcar el instructivo para revisar.';

-- 6. Kaizen medido ----------------------------------------------------------------------------------------------
alter table public.mejoras add column adoptada_el timestamptz;
comment on column public.mejoras.adoptada_el is 'Cuándo se adoptó: desde ahí se comparan los tres meses antes y después.';
create function privado.fecha_de_adopcion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.estado = 'adoptada' and (tg_op = 'INSERT' or old.estado is distinct from 'adoptada') then
    new.adoptada_el := now();
  elsif new.estado <> 'adoptada' then
    new.adoptada_el := null;
  end if;
  return new;
end $$;
revoke all on function privado.fecha_de_adopcion() from public, anon, authenticated;
create trigger fecha_de_adopcion before insert or update of estado on public.mejoras for each row execute function privado.fecha_de_adopcion();

create table public.mejoras_tareas (
  mejora_id uuid not null references public.mejoras(id) on delete cascade,
  tarea_tipo_id uuid not null references public.tareas_tipo(id),
  primary key (mejora_id, tarea_tipo_id)
);
comment on table public.mejoras_tareas is 'A qué definiciones del catálogo afecta cada mejora (para medir su impacto).';
create index mejoras_tareas_tipo on public.mejoras_tareas (tarea_tipo_id);
alter table public.mejoras_tareas enable row level security;
revoke all on public.mejoras_tareas from public, anon, authenticated;
grant select on public.mejoras_tareas to authenticated;
create policy ver on public.mejoras_tareas for select to authenticated
  using (exists (select 1 from public.mejoras m where m.id = mejoras_tareas.mejora_id));
create trigger historial after insert or update or delete on public.mejoras_tareas for each row execute function privado.registrar_historial();

create function public.atar_mejora(p_mejora uuid, p_tareas_tipo uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare m public.mejoras; v_n integer;
begin
  select * into m from public.mejoras where id = p_mejora for update;
  if not found then raise exception 'No encontramos esa mejora.'; end if;
  if privado.rol_en_area(m.area_id) is distinct from 'jefe' and privado.rol_en_area(m.area_id) is distinct from 'supervisor' then
    raise exception 'A qué tareas afecta una mejora lo eligen el jefe o un supervisor.' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(coalesce(p_tareas_tipo, '{}')) x left join public.tareas_tipo tt on tt.id = x
             where tt.id is null or tt.area_id <> m.area_id) then
    raise exception 'Las tareas tienen que ser del catálogo del área.' using errcode = '22023';
  end if;
  delete from public.mejoras_tareas where mejora_id = m.id and tarea_tipo_id <> all (coalesce(p_tareas_tipo, '{}'));
  insert into public.mejoras_tareas (mejora_id, tarea_tipo_id)
  select m.id, x from unnest(coalesce(p_tareas_tipo, '{}')) x on conflict do nothing;
  select count(*) into v_n from public.mejoras_tareas where mejora_id = m.id;
  return v_n;
end $$;
revoke all on function public.atar_mejora(uuid, uuid[]) from public, anon;
grant execute on function public.atar_mejora(uuid, uuid[]) to authenticated;
comment on function public.atar_mejora(uuid, uuid[]) is 'Fija a qué definiciones del catálogo afecta una mejora (jefe o supervisor).';

create function public.impacto_mejora(p_mejora uuid)
returns table (tarea_tipo_id uuid, nombre text, antes_tareas integer, antes_minutos numeric, antes_hallazgos integer,
               despues_tareas integer, despues_minutos numeric, despues_hallazgos integer)
language sql stable set search_path = '' as $$
  with m as (select id, adoptada_el from public.mejoras where id = p_mejora and adoptada_el is not null),
  t as (
    select mt.tarea_tipo_id, x.id, x.minutos::numeric as minutos, x.terminada_el < m.adoptada_el as antes,
           (select count(*) from public.hallazgos h where h.tarea_id = x.id) as hallazgos
    from m join public.mejoras_tareas mt on mt.mejora_id = m.id
    join public.tareas_con_mes x on x.tarea_tipo_id = mt.tarea_tipo_id and x.estado = 'terminada'
    where x.terminada_el between m.adoptada_el - interval '3 months' and m.adoptada_el + interval '3 months'
  )
  select mt.tarea_tipo_id, tt.nombre,
         count(t.id) filter (where t.antes)::integer, round(avg(t.minutos) filter (where t.antes and t.minutos > 0), 1),
         coalesce(sum(t.hallazgos) filter (where t.antes), 0)::integer,
         count(t.id) filter (where not t.antes)::integer, round(avg(t.minutos) filter (where not t.antes and t.minutos > 0), 1),
         coalesce(sum(t.hallazgos) filter (where not t.antes), 0)::integer
  from public.mejoras_tareas mt join public.tareas_tipo tt on tt.id = mt.tarea_tipo_id
  left join t on t.tarea_tipo_id = mt.tarea_tipo_id
  where mt.mejora_id = p_mejora
  group by mt.tarea_tipo_id, tt.nombre
  order by tt.nombre
$$;
revoke all on function public.impacto_mejora(uuid) from public, anon;
grant execute on function public.impacto_mejora(uuid) to authenticated;
comment on function public.impacto_mejora(uuid) is 'Kaizen medido: para cada tarea a la que afecta una mejora adoptada, tareas terminadas, minutos promedio del cronómetro y hallazgos de los tres meses antes y después de adoptarla.';

-- 7. Objetivos del área -------------------------------------------------------------------------------------------
create type public.indicador_objetivo as enum ('dia_habil_cierre', 'hallazgos', 'hallazgos_periodo', 'vencidas_pct', 'muestras_con_observaciones_pct');
create table public.objetivos (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id),
  anio smallint not null check (anio between 2024 and 2100),
  trimestre smallint not null check (trimestre between 1 and 4),
  indicador public.indicador_objetivo not null,
  empresa_id uuid references public.empresas(id),
  meta numeric(12,2) not null check (meta >= 0),
  descripcion text check (descripcion is null or length(descripcion) <= 300),
  creado_por uuid references public.personas(id),
  creado_el timestamptz not null default now()
);
comment on table public.objetivos is 'Objetivos del área por trimestre: indicador, empresa (o todas) y meta (en todos, menos es mejor). El avance lo calcula el tablero.';
create unique index objetivos_uno_por_indicador on public.objetivos (area_id, anio, trimestre, indicador, coalesce(empresa_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index objetivos_empresa on public.objetivos (empresa_id);
create index objetivos_creado_por on public.objetivos (creado_por);
alter table public.objetivos enable row level security;
revoke all on public.objetivos from public, anon, authenticated;
grant select on public.objetivos to authenticated;
create policy ver on public.objetivos for select to authenticated using (privado.rol_en_area(area_id) in ('jefe', 'supervisor') or privado.es_admin());
create trigger historial after insert or update or delete on public.objetivos for each row execute function privado.registrar_historial();

create function public.guardar_objetivo(p_area uuid, p_anio smallint, p_trimestre smallint, p_indicador public.indicador_objetivo,
  p_empresa uuid, p_meta numeric, p_descripcion text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_desc text := privado.texto(p_descripcion, 'la descripción', 0, 300, false);
begin
  if not privado.es_jefe_de(p_area) and not privado.es_admin() then
    raise exception 'Los objetivos del área los fija el jefe.' using errcode = '42501';
  end if;
  if p_meta is null or p_meta < 0 or p_meta >= 1e10 then raise exception 'La meta va desde 0.' using errcode = '22023'; end if;
  if p_trimestre not between 1 and 4 or p_anio not between 2024 and 2100 then raise exception 'Elegí un trimestre válido.' using errcode = '22023'; end if;
  if p_indicador in ('vencidas_pct', 'muestras_con_observaciones_pct') and p_meta > 100 then
    raise exception 'Un porcentaje va de 0 a 100.' using errcode = '22023';
  end if;
  insert into public.objetivos (area_id, anio, trimestre, indicador, empresa_id, meta, descripcion, creado_por)
  values (p_area, p_anio, p_trimestre, p_indicador, p_empresa, round(p_meta, 2), v_desc, privado.persona_actual())
  on conflict (area_id, anio, trimestre, indicador, coalesce(empresa_id, '00000000-0000-0000-0000-000000000000'::uuid))
  do update set meta = excluded.meta, descripcion = excluded.descripcion
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.guardar_objetivo(uuid, smallint, smallint, public.indicador_objetivo, uuid, numeric, text) from public, anon;
grant execute on function public.guardar_objetivo(uuid, smallint, smallint, public.indicador_objetivo, uuid, numeric, text) to authenticated;
comment on function public.guardar_objetivo(uuid, smallint, smallint, public.indicador_objetivo, uuid, numeric, text) is 'Jefe: fija (o cambia) la meta de un indicador para un trimestre y una empresa (o todas).';

create function public.quitar_objetivo(p_objetivo uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_area uuid;
begin
  select area_id into v_area from public.objetivos where id = p_objetivo;
  if v_area is null then raise exception 'No encontramos ese objetivo.'; end if;
  if not privado.es_jefe_de(v_area) and not privado.es_admin() then
    raise exception 'Los objetivos del área los fija el jefe.' using errcode = '42501';
  end if;
  delete from public.objetivos where id = p_objetivo;
end $$;
revoke all on function public.quitar_objetivo(uuid) from public, anon;
grant execute on function public.quitar_objetivo(uuid) to authenticated;
comment on function public.quitar_objetivo(uuid) is 'Jefe: quita un objetivo (queda en el historial).';

/** Valor de un indicador en un área, empresa (o todas) y rango de meses. En todos, menos es mejor. */
create function privado.valor_indicador(p_area uuid, p_indicador public.indicador_objetivo, p_empresa uuid, p_desde date, p_hasta date) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare v numeric;
begin
  case p_indicador
    when 'dia_habil_cierre' then
      select round(avg(c.dia_habil_cierre), 1) into v from privado.cierres_del_area(p_area, p_desde, p_hasta) c
      where c.estado = 'cerrado' and (p_empresa is null or c.empresa_id = p_empresa);
    when 'hallazgos', 'hallazgos_periodo' then
      select count(*) into v from public.hallazgos h join public.tareas t on t.id = h.tarea_id
      join public.periodos pe on pe.id = coalesce(t.periodo_origen_id, t.periodo_id)
      where t.area_id = p_area and make_date(pe.anio, pe.mes, 1) between p_desde and p_hasta
        and (p_empresa is null or t.empresa_id = p_empresa)
        and (p_indicador = 'hallazgos' or h.tipo = 'periodo');
    when 'vencidas_pct' then
      select round(100.0 * count(*) filter (where (t.terminada_el at time zone 'America/Argentina/Buenos_Aires')::date > t.vence_el) / nullif(count(*), 0), 1)
      into v from public.tareas t join public.periodos pe on pe.id = coalesce(t.periodo_origen_id, t.periodo_id)
      where t.area_id = p_area and t.estado = 'terminada' and t.vence_el is not null
        and make_date(pe.anio, pe.mes, 1) between p_desde and p_hasta and (p_empresa is null or t.empresa_id = p_empresa);
    when 'muestras_con_observaciones_pct' then
      select round(100.0 * count(*) filter (where m.resultado = 'con_observaciones') / nullif(count(*), 0), 1)
      into v from public.muestreos m join public.tareas t on t.id = m.tarea_id
      where m.area_id = p_area and m.resultado is not null
        and (m.elegida_el at time zone 'America/Argentina/Buenos_Aires')::date between p_desde and (p_hasta + interval '1 month - 1 day')::date
        and (p_empresa is null or t.empresa_id = p_empresa);
  end case;
  return v;
end $$;
revoke all on function privado.valor_indicador(uuid, public.indicador_objetivo, uuid, date, date) from public, anon, authenticated;

create function public.avance_objetivos(p_area uuid, p_anio smallint, p_trimestre smallint)
returns table (id uuid, indicador public.indicador_objetivo, empresa_id uuid, meta numeric, descripcion text, actual numeric, anterior numeric, cumple boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_desde date := make_date(p_anio, (p_trimestre - 1) * 3 + 1, 1);
begin
  if privado.rol_en_area(p_area) is distinct from 'jefe' and privado.rol_en_area(p_area) is distinct from 'supervisor' and not privado.es_admin() then
    raise exception 'Los objetivos del área los ven el jefe y los supervisores.' using errcode = '42501';
  end if;
  return query
  select o.id, o.indicador, o.empresa_id, o.meta, o.descripcion,
         privado.valor_indicador(p_area, o.indicador, o.empresa_id, v_desde, (v_desde + interval '2 months')::date) as actual,
         privado.valor_indicador(p_area, o.indicador, o.empresa_id, (v_desde - interval '3 months')::date, (v_desde - interval '1 month')::date),
         privado.valor_indicador(p_area, o.indicador, o.empresa_id, v_desde, (v_desde + interval '2 months')::date) <= o.meta
  from public.objetivos o where o.area_id = p_area and o.anio = p_anio and o.trimestre = p_trimestre
  order by o.indicador, o.empresa_id nulls first;
end $$;
revoke all on function public.avance_objetivos(uuid, smallint, smallint) from public, anon;
grant execute on function public.avance_objetivos(uuid, smallint, smallint) to authenticated;
comment on function public.avance_objetivos(uuid, smallint, smallint) is 'Objetivos de un trimestre con su valor actual, el del trimestre anterior y si se cumple (menos es mejor), calculados con los datos del tablero.';

-- Automáticas: instructivos vencidos todos los días a las 8:20, hora Argentina (11:20 UTC).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('tablero-instructivos-vencidos', '20 11 * * *', 'select public.avisar_instructivos_vencidos()');
  end if;
end $$;
