-- Equipos y pedidos (brainstorming del 31/12/2026, vale: "vamos con todas"). Etapa 3:
--   1. Matriz de polivalencia: qué tareas del catálogo sabe hacer cada persona (aprendiendo, sabe, enseña) y cuáles dependen
--      de una sola, con su próxima ausencia, para ver el problema antes de que alguien falte.
--   2. Capacidad contra carga: horas disponibles en un rango (días hábiles menos ausencias, por las horas semanales que fija
--      el jefe) contra los minutos estándar de lo que cada uno tiene abierto; en rojo quien se pasa.
--   3. Pedidos con clasificación: aceptar, rechazar con motivo, marcar duplicado o posponer; responsable de turno rotativo que
--      saltea a quien está ausente.
--   4. Plazo de respuesta de pedidos: un plazo en días hábiles por tipo de pedido, con estado a tiempo, en riesgo o vencido, y
--      aviso antes de vencer.

-- Ajustes del equipo (los fija el jefe) -------------------------------------------------------------------------
alter table public.ajustes_area
  add column horas_semana numeric(4,1) not null default 40 check (horas_semana > 0 and horas_semana <= 60),
  add column plazo_pedidos smallint not null default 3 check (plazo_pedidos between 1 and 60);
comment on column public.ajustes_area.horas_semana is 'Horas de trabajo por semana de cada persona del área (si su membresía no dice otra cosa), para la capacidad.';
comment on column public.ajustes_area.plazo_pedidos is 'Días hábiles para responder un pedido que no tiene tipo.';
alter table public.membresias add column horas_semana numeric(4,1) check (horas_semana is null or (horas_semana > 0 and horas_semana <= 60));
comment on column public.membresias.horas_semana is 'Horas por semana de esta persona en el área, si no son las del área (por ejemplo, media jornada).';

create function public.guardar_ajustes_equipo(p_area uuid, p_horas_semana numeric, p_plazo_pedidos smallint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_jefe_de(p_area) and not privado.es_admin() then
    raise exception 'Los ajustes del área los cambia el jefe.' using errcode = '42501';
  end if;
  if p_horas_semana is null or p_horas_semana <= 0 or p_horas_semana > 60 then
    raise exception 'Las horas por semana van de más de 0 a 60.' using errcode = '22023';
  end if;
  if p_plazo_pedidos is null or p_plazo_pedidos < 1 or p_plazo_pedidos > 60 then
    raise exception 'El plazo de los pedidos va de 1 a 60 días hábiles.' using errcode = '22023';
  end if;
  insert into public.ajustes_area (area_id, horas_semana, plazo_pedidos, actualizado_el, actualizado_por)
  values (p_area, round(p_horas_semana, 1), p_plazo_pedidos, now(), privado.persona_actual())
  on conflict (area_id) do update set horas_semana = excluded.horas_semana, plazo_pedidos = excluded.plazo_pedidos,
    actualizado_el = now(), actualizado_por = excluded.actualizado_por;
end $$;
revoke all on function public.guardar_ajustes_equipo(uuid, numeric, smallint) from public, anon;
grant execute on function public.guardar_ajustes_equipo(uuid, numeric, smallint) to authenticated;
comment on function public.guardar_ajustes_equipo(uuid, numeric, smallint) is 'Jefe del área: horas por semana de cada persona (para la capacidad) y plazo de los pedidos sin tipo (días hábiles).';

create function public.fijar_horas_semana(p_area uuid, p_persona uuid, p_horas numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_jefe_de(p_area) and not privado.es_admin() then
    raise exception 'Las horas de cada persona las fija el jefe del área.' using errcode = '42501';
  end if;
  if p_horas is not null and (p_horas <= 0 or p_horas > 60) then
    raise exception 'Las horas por semana van de más de 0 a 60.' using errcode = '22023';
  end if;
  update public.membresias set horas_semana = round(p_horas, 1)
  where persona_id = p_persona and area_id = p_area and hasta is null;
  if not found then raise exception 'Esa persona no está en el área.' using errcode = '22023'; end if;
end $$;
revoke all on function public.fijar_horas_semana(uuid, uuid, numeric) from public, anon;
grant execute on function public.fijar_horas_semana(uuid, uuid, numeric) to authenticated;
comment on function public.fijar_horas_semana(uuid, uuid, numeric) is 'Jefe del área: horas por semana de una persona (vacío: las del área).';

/** El día hábil número p_n después de p_desde (feriados nacionales). */
create function privado.sumar_habiles(p_desde date, p_n integer) returns date
language plpgsql stable security definer set search_path = '' as $$
declare d date := p_desde; k integer := 0;
begin
  while k < greatest(p_n, 0) loop
    d := d + 1;
    if privado.es_habil(d, 'nacional') then k := k + 1; end if;
  end loop;
  return d;
end $$;
revoke all on function privado.sumar_habiles(date, integer) from public, anon, authenticated;

/** Si la persona está ausente ese día. */
create function privado.ausente(p_persona uuid, p_dia date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ausencias a where a.persona_id = p_persona and p_dia between a.desde and a.hasta)
$$;
revoke all on function privado.ausente(uuid, date) from public, anon, authenticated;

-- 1. Matriz de polivalencia ------------------------------------------------------------------------------------
create type public.nivel_habilidad as enum ('aprendiendo', 'sabe', 'ensena');
create table public.habilidades (
  persona_id uuid not null references public.personas(id),
  tarea_tipo_id uuid not null references public.tareas_tipo(id) on delete cascade,
  nivel public.nivel_habilidad not null,
  fijado_por uuid references public.personas(id),
  fijado_el timestamptz not null default now(),
  primary key (persona_id, tarea_tipo_id)
);
comment on table public.habilidades is 'Matriz de polivalencia: qué definiciones del catálogo sabe hacer cada persona (aprendiendo, sabe o enseña). La cargan el jefe o un supervisor.';
create index habilidades_tipo on public.habilidades (tarea_tipo_id);
create index habilidades_fijado_por on public.habilidades (fijado_por);
alter table public.habilidades enable row level security;
revoke all on public.habilidades from public, anon, authenticated;
grant select on public.habilidades to authenticated;
create policy ver on public.habilidades for select to authenticated
  using (persona_id = privado.persona_actual()
         or exists (select 1 from public.tareas_tipo tt where tt.id = habilidades.tarea_tipo_id
                    and privado.rol_en_area(tt.area_id) in ('jefe', 'supervisor')));
create trigger historial after insert or update or delete on public.habilidades for each row execute function privado.registrar_historial();

create function public.fijar_habilidad(p_persona uuid, p_tarea_tipo uuid, p_nivel public.nivel_habilidad) returns void
language plpgsql security definer set search_path = '' as $$
declare v_area uuid;
begin
  select area_id into v_area from public.tareas_tipo where id = p_tarea_tipo;
  if v_area is null then raise exception 'No encontramos esa definición.'; end if;
  if privado.rol_en_area(v_area) is distinct from 'jefe' and privado.rol_en_area(v_area) is distinct from 'supervisor' and not privado.es_admin() then
    raise exception 'La matriz de polivalencia la cargan el jefe o un supervisor.' using errcode = '42501';
  end if;
  if p_nivel is null then
    delete from public.habilidades where persona_id = p_persona and tarea_tipo_id = p_tarea_tipo;
    return;
  end if;
  perform privado.exigir_en_area(p_persona, v_area, 'la persona');
  insert into public.habilidades (persona_id, tarea_tipo_id, nivel, fijado_por)
  values (p_persona, p_tarea_tipo, p_nivel, privado.persona_actual())
  on conflict (persona_id, tarea_tipo_id) do update set nivel = excluded.nivel, fijado_por = excluded.fijado_por, fijado_el = now();
end $$;
revoke all on function public.fijar_habilidad(uuid, uuid, public.nivel_habilidad) from public, anon;
grant execute on function public.fijar_habilidad(uuid, uuid, public.nivel_habilidad) to authenticated;
comment on function public.fijar_habilidad(uuid, uuid, public.nivel_habilidad) is 'Jefe o supervisor: qué tan bien sabe hacer una persona una tarea del catálogo (vacío: lo saca de la matriz).';

/** Polivalencia de un área: por definición activa con casos activos y por persona del área, el nivel cargado y cuántas
 *  veces la terminó en los últimos 12 meses. Sin nivel cargado, haberla terminado cuenta como que sabe. */
create function public.matriz_polivalencia(p_area uuid)
returns table (tarea_tipo_id uuid, nombre text, persona_id uuid, nivel public.nivel_habilidad, terminadas integer, sabe boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if privado.rol_en_area(p_area) is distinct from 'jefe' and privado.rol_en_area(p_area) is distinct from 'supervisor' and not privado.es_admin() then
    raise exception 'La matriz de polivalencia la ven el jefe y los supervisores.' using errcode = '42501';
  end if;
  return query
  with tipos as (
    select tt.id, tt.nombre from public.tareas_tipo tt
    where tt.area_id = p_area and tt.activa and exists (select 1 from public.programaciones pr where pr.tarea_tipo_id = tt.id and pr.activa)
  ), gente as (
    select m.persona_id from public.membresias m where m.area_id = p_area and m.hasta is null
  ), hechas as (
    select t.tarea_tipo_id, coalesce(t.terminada_por, t.responsable_id) as persona_id, count(*)::integer as n
    from public.tareas t
    where t.area_id = p_area and t.estado = 'terminada' and t.terminada_el > now() - interval '12 months'
    group by 1, 2
  )
  select ti.id, ti.nombre, g.persona_id, h.nivel, coalesce(x.n, 0),
         case when h.nivel is not null then h.nivel in ('sabe', 'ensena') else coalesce(x.n, 0) > 0 end
  from tipos ti cross join gente g
  left join public.habilidades h on h.tarea_tipo_id = ti.id and h.persona_id = g.persona_id
  left join hechas x on x.tarea_tipo_id = ti.id and x.persona_id = g.persona_id
  order by ti.nombre, g.persona_id;
end $$;
revoke all on function public.matriz_polivalencia(uuid) from public, anon;
grant execute on function public.matriz_polivalencia(uuid) to authenticated;
comment on function public.matriz_polivalencia(uuid) is 'Jefe y supervisores: por tarea del catálogo (con casos activos) y persona del área, el nivel cargado, cuántas veces la terminó en 12 meses y si sabe hacerla.';

create function public.riesgos_polivalencia(p_area uuid, p_dias integer default 30)
returns table (tarea_tipo_id uuid, nombre text, saben integer, unica_persona_id uuid, ausente_desde date, ausente_hasta date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if privado.rol_en_area(p_area) is distinct from 'jefe' and privado.rol_en_area(p_area) is distinct from 'supervisor' and not privado.es_admin() then
    raise exception 'La matriz de polivalencia la ven el jefe y los supervisores.' using errcode = '42501';
  end if;
  return query
  with m as (select * from public.matriz_polivalencia(p_area)),
  r as (
    select m.tarea_tipo_id, min(m.nombre) as nombre, count(*) filter (where m.sabe)::integer as saben,
           case when count(*) filter (where m.sabe) = 1 then (array_agg(m.persona_id) filter (where m.sabe))[1] end as unica
    from m group by m.tarea_tipo_id
  )
  select r.tarea_tipo_id, r.nombre, r.saben, r.unica, a.desde, a.hasta
  from r
  left join lateral (
    select au.desde, au.hasta from public.ausencias au
    where au.persona_id = r.unica and au.hasta >= privado.hoy() and au.desde <= privado.hoy() + greatest(coalesce(p_dias, 30), 0)
    order by au.desde limit 1
  ) a on true
  where r.saben <= 1
  order by r.saben, a.desde nulls last, r.nombre;
end $$;
revoke all on function public.riesgos_polivalencia(uuid, integer) from public, anon;
grant execute on function public.riesgos_polivalencia(uuid, integer) to authenticated;
comment on function public.riesgos_polivalencia(uuid, integer) is 'Tareas que nadie sabe hacer o que dependen de una sola persona, con su próxima ausencia en los próximos días (30 si no se dice).';

-- 2. Capacidad contra carga ------------------------------------------------------------------------------------
create function public.capacidad_contra_carga(p_area uuid, p_desde date default null, p_hasta date default null)
returns table (persona_id uuid, horas_semana numeric, dias_habiles integer, dias_ausente integer, horas_disponibles numeric,
               tareas integer, sin_estandar integer, horas_carga numeric, porcentaje integer, se_pasa boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_desde date := coalesce(p_desde, privado.hoy());
  v_hasta date := coalesce(p_hasta, (date_trunc('month', coalesce(p_desde, privado.hoy())) + interval '1 month - 1 day')::date);
  v_jefe boolean := privado.es_jefe_de(p_area) or privado.es_admin();
  v_horas numeric;
begin
  if not v_jefe and privado.rol_en_area(p_area) is distinct from 'supervisor' then
    raise exception 'La capacidad la ven el jefe y los supervisores (de su equipo).' using errcode = '42501';
  end if;
  if v_hasta < v_desde or v_hasta > v_desde + 92 then
    raise exception 'Elegí un rango de hasta tres meses.' using errcode = '22023';
  end if;
  select coalesce((select a.horas_semana from public.ajustes_area a where a.area_id = p_area), 40) into v_horas;
  return query
  with gente as (
    select m.persona_id, coalesce(m.horas_semana, v_horas) as hs from public.membresias m
    where m.area_id = p_area and m.hasta is null
      and (v_jefe or m.persona_id = privado.persona_actual() or m.persona_id in (select privado.mi_equipo_en(p_area)))
  ), dias as (
    select d::date as dia from generate_series(v_desde, v_hasta, interval '1 day') d where privado.es_habil(d::date, 'nacional')
  ), disp as (
    select g.persona_id, g.hs, (select count(*) from dias)::integer as habiles,
           (select count(*) from dias where privado.ausente(g.persona_id, dias.dia))::integer as ausente
    from gente g
  ), carga as (
    select t.responsable_id as persona_id, count(*)::integer as n,
           count(*) filter (where coalesce(pr.minutos_estandar, tt.minutos_estandar) is null)::integer as sin_est,
           coalesce(sum(greatest(coalesce(pr.minutos_estandar, tt.minutos_estandar, 0) - coalesce(x.minutos, 0), 0)), 0) as minutos
    from public.tareas_con_mes x
    join public.tareas t on t.id = x.id
    join public.periodos pe on pe.id = t.periodo_id and pe.estado = 'abierto'
    left join public.programaciones pr on pr.id = t.programacion_id
    left join public.tareas_tipo tt on tt.id = t.tarea_tipo_id
    where t.area_id = p_area and t.estado not in ('terminada', 'anulada')
      and (t.vence_el is null or t.vence_el <= v_hasta)
    group by t.responsable_id
  )
  select d.persona_id, d.hs, d.habiles, d.ausente,
         round(greatest(d.habiles - d.ausente, 0) * d.hs / 5, 1),
         coalesce(c.n, 0), coalesce(c.sin_est, 0), round(coalesce(c.minutos, 0) / 60.0, 1),
         case when greatest(d.habiles - d.ausente, 0) = 0 then null
              else round(100 * coalesce(c.minutos, 0) / 60.0 / (greatest(d.habiles - d.ausente, 0) * d.hs / 5))::integer end,
         coalesce(c.minutos, 0) / 60.0 > greatest(d.habiles - d.ausente, 0) * d.hs / 5
  from disp d left join carga c on c.persona_id = d.persona_id
  order by 9 desc nulls last;
end $$;
revoke all on function public.capacidad_contra_carga(uuid, date, date) from public, anon;
grant execute on function public.capacidad_contra_carga(uuid, date, date) to authenticated;
comment on function public.capacidad_contra_carga(uuid, date, date) is 'Por persona: horas disponibles en el rango (días hábiles menos ausencias, por las horas semanales) contra los minutos estándar que le faltan a lo que tiene abierto y vence en el rango (o sin fecha). El jefe ve a todos; el supervisor, a su equipo.';

-- 3 y 4. Pedidos con clasificación, turno y plazo ----------------------------------------------------------------------
create table public.tipos_pedido (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id),
  nombre text not null check (length(trim(nombre)) between 2 and 80),
  plazo_habiles smallint not null check (plazo_habiles between 1 and 60),
  activo boolean not null default true,
  creado_el timestamptz not null default now()
);
comment on table public.tipos_pedido is 'Tipos de pedido que recibe un área, cada uno con su plazo de respuesta en días hábiles. Los fija el jefe.';
create unique index tipos_pedido_nombre on public.tipos_pedido (area_id, lower(trim(nombre))) where activo;
alter table public.tipos_pedido enable row level security;
revoke all on public.tipos_pedido from public, anon, authenticated;
grant select on public.tipos_pedido to authenticated;
create policy ver on public.tipos_pedido for select to authenticated using (activo or privado.rol_en_area(area_id) in ('jefe', 'supervisor'));
create trigger historial after insert or update or delete on public.tipos_pedido for each row execute function privado.registrar_historial();

create function public.guardar_tipo_pedido(p_area uuid, p_tipo uuid, p_nombre text, p_plazo smallint, p_activo boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_nombre text := privado.texto(p_nombre, 'el nombre del tipo', 2, 80, true);
begin
  if not privado.es_jefe_de(p_area) and not privado.es_admin() then
    raise exception 'Los tipos de pedido los fija el jefe del área.' using errcode = '42501';
  end if;
  if p_plazo is null or p_plazo < 1 or p_plazo > 60 then raise exception 'El plazo va de 1 a 60 días hábiles.' using errcode = '22023'; end if;
  if p_tipo is null then
    insert into public.tipos_pedido (area_id, nombre, plazo_habiles) values (p_area, v_nombre, p_plazo) returning id into v_id;
  else
    update public.tipos_pedido set nombre = v_nombre, plazo_habiles = p_plazo, activo = coalesce(p_activo, true)
    where id = p_tipo and area_id = p_area returning id into v_id;
    if v_id is null then raise exception 'No encontramos ese tipo de pedido en el área.'; end if;
  end if;
  return v_id;
end $$;
revoke all on function public.guardar_tipo_pedido(uuid, uuid, text, smallint, boolean) from public, anon;
grant execute on function public.guardar_tipo_pedido(uuid, uuid, text, smallint, boolean) to authenticated;
comment on function public.guardar_tipo_pedido(uuid, uuid, text, smallint, boolean) is 'Jefe del área: crea o cambia un tipo de pedido con su plazo en días hábiles (vale para los pedidos nuevos).';

create table public.turno_pedidos (
  area_id uuid not null references public.areas(id),
  persona_id uuid not null references public.personas(id),
  orden smallint not null,
  ultimo_asignado_el timestamptz,
  primary key (area_id, persona_id)
);
comment on table public.turno_pedidos is 'Quiénes reciben por turno los pedidos nuevos del área; se saltea a quien está ausente ese día.';
create index turno_pedidos_persona on public.turno_pedidos (persona_id);
alter table public.turno_pedidos enable row level security;
revoke all on public.turno_pedidos from public, anon, authenticated;
grant select on public.turno_pedidos to authenticated;
create policy ver on public.turno_pedidos for select to authenticated using (privado.estoy_en_area(area_id));
create trigger historial after insert or update or delete on public.turno_pedidos for each row execute function privado.registrar_historial();

create function public.guardar_turno_pedidos(p_area uuid, p_personas uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_p uuid; v_i integer := 0;
begin
  if not privado.es_jefe_de(p_area) and not privado.es_admin() then
    raise exception 'El turno de los pedidos lo arma el jefe del área.' using errcode = '42501';
  end if;
  foreach v_p in array coalesce(p_personas, '{}') loop
    perform privado.exigir_en_area(v_p, p_area, 'la persona del turno');
  end loop;
  delete from public.turno_pedidos where area_id = p_area and persona_id <> all (coalesce(p_personas, '{}'));
  foreach v_p in array coalesce(p_personas, '{}') loop
    v_i := v_i + 1;
    insert into public.turno_pedidos (area_id, persona_id, orden) values (p_area, v_p, v_i)
    on conflict (area_id, persona_id) do update set orden = excluded.orden;
  end loop;
  return v_i;
end $$;
revoke all on function public.guardar_turno_pedidos(uuid, uuid[]) from public, anon;
grant execute on function public.guardar_turno_pedidos(uuid, uuid[]) to authenticated;
comment on function public.guardar_turno_pedidos(uuid, uuid[]) is 'Jefe del área: quiénes reciben por turno los pedidos nuevos, en orden (vacío: sin turno).';

-- La tabla de pedidos es chica (en prueba, vacía): agregar las referencias y el control de una vez no traba nada.
alter table public.pedidos
  -- squawk-ignore adding-foreign-key-constraint
  add column tipo_id uuid references public.tipos_pedido(id),
  -- squawk-ignore adding-foreign-key-constraint
  add column responsable_id uuid references public.personas(id),
  add column vence_el date,
  add column motivo text check (motivo is null or length(motivo) <= 500),
  -- squawk-ignore adding-foreign-key-constraint
  add column duplicado_de uuid references public.pedidos(id),
  add column pospuesto_hasta date,
  add column clasificado_el timestamptz,
  add column avisado_vence_el date,
  add column avisado_vencido_el date,
  -- squawk-ignore constraint-missing-not-valid
  add check (duplicado_de is null or duplicado_de <> id);
comment on column public.pedidos.tipo_id is 'Tipo de pedido: fija el plazo de respuesta.';
comment on column public.pedidos.responsable_id is 'A quién le toca responder: lo pone el turno al entrar, o el jefe o un supervisor.';
comment on column public.pedidos.vence_el is 'Hasta cuándo hay para responder (días hábiles del tipo, o del área, desde que entró o desde que vuelve si se pospuso).';
comment on column public.pedidos.motivo is 'Por qué se rechazó, se marcó duplicado o se pospuso.';
comment on column public.pedidos.pospuesto_hasta is 'Pospuesto: no corre el plazo hasta esa fecha.';
create index pedidos_responsable on public.pedidos (responsable_id) where estado in ('recibido', 'en_curso');
create index pedidos_tipo on public.pedidos (tipo_id);
create index pedidos_duplicado on public.pedidos (duplicado_de);

create policy ver_responsable on public.pedidos for select to authenticated using (responsable_id = privado.persona_actual());

/** Al entrar un pedido: plazo según su tipo (o el del área) y responsable de turno, salteando a quien está ausente hoy. */
create function privado.preparar_pedido() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_plazo smallint; v_resp uuid;
begin
  if new.tipo_id is not null then
    select plazo_habiles into v_plazo from public.tipos_pedido where id = new.tipo_id and area_id = new.area_destino_id and activo;
    if v_plazo is null then raise exception 'Ese tipo de pedido no es del área que lo recibe.' using errcode = '23514'; end if;
  end if;
  v_plazo := coalesce(v_plazo, (select a.plazo_pedidos from public.ajustes_area a where a.area_id = new.area_destino_id), 3);
  new.vence_el := privado.sumar_habiles(privado.hoy(), v_plazo);
  new.motivo := null; new.duplicado_de := null; new.pospuesto_hasta := null; new.clasificado_el := null;
  new.avisado_vence_el := null; new.avisado_vencido_el := null;
  select tp.persona_id into v_resp from public.turno_pedidos tp
  join public.membresias m on m.persona_id = tp.persona_id and m.area_id = tp.area_id and m.hasta is null
  where tp.area_id = new.area_destino_id and not privado.ausente(tp.persona_id, privado.hoy())
  order by tp.ultimo_asignado_el nulls first, tp.orden
  limit 1 for update of tp;
  new.responsable_id := v_resp;
  if v_resp is not null then
    update public.turno_pedidos set ultimo_asignado_el = clock_timestamp() where area_id = new.area_destino_id and persona_id = v_resp;
  end if;
  return new;
end $$;
revoke all on function privado.preparar_pedido() from public, anon, authenticated;
create trigger preparar_pedido before insert on public.pedidos for each row execute function privado.preparar_pedido();

create function privado.avisar_pedido_nuevo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.responsable_id is not null and new.responsable_id is distinct from new.creado_por then
    insert into public.avisos (persona_id, motivo)
    values (new.responsable_id, 'Te toca un pedido nuevo de ' || coalesce(nullif(trim(new.pedido_por_texto), ''), 'otra área')
            || ': «' || left(new.detalle, 80) || '». Vence el ' || to_char(new.vence_el, 'DD/MM') || '.');
  end if;
  return new;
end $$;
revoke all on function privado.avisar_pedido_nuevo() from public, anon, authenticated;
create trigger avisar_pedido_nuevo after insert on public.pedidos for each row execute function privado.avisar_pedido_nuevo();

/** Estado del plazo de un pedido: cerrado, pospuesto, vencido, en riesgo (vence hoy o el próximo hábil) o a tiempo. */
create function public.plazo(p public.pedidos) returns text
language sql stable security definer set search_path = '' as $$
  select case when p.estado in ('resuelto', 'rechazado') then 'cerrado'
              when p.pospuesto_hasta is not null and p.pospuesto_hasta > privado.hoy() then 'pospuesto'
              when p.vence_el is null then 'sin_plazo'
              when p.vence_el < privado.hoy() then 'vencido'
              when privado.habiles_entre(privado.hoy(), p.vence_el) <= 1 then 'en_riesgo'
              else 'a_tiempo' end
$$;
revoke all on function public.plazo(public.pedidos) from public, anon;
grant execute on function public.plazo(public.pedidos) to authenticated;
comment on function public.plazo(public.pedidos) is 'Estado del plazo de respuesta de un pedido (se lee como columna "plazo"): cerrado, pospuesto, sin_plazo, vencido, en_riesgo o a_tiempo.';

create function public.clasificar_pedido(p_pedido uuid, p_accion text, p_motivo text default null, p_duplicado_de uuid default null, p_hasta date default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare p public.pedidos; v_gestor boolean; v_motivo text := nullif(trim(coalesce(p_motivo, '')), ''); v_plazo smallint;
begin
  select * into p from public.pedidos where id = p_pedido for update;
  if not found then raise exception 'No encontramos ese pedido.'; end if;
  v_gestor := coalesce(privado.rol_en_area(p.area_destino_id) in ('jefe', 'supervisor'), false) or privado.es_admin();
  if not v_gestor and p.responsable_id is distinct from privado.persona_actual() then
    raise exception 'Un pedido lo clasifican el jefe, un supervisor o quien lo tiene a cargo.' using errcode = '42501';
  end if;
  if v_motivo is not null and length(v_motivo) > 500 then raise exception 'El motivo va hasta 500 letras.' using errcode = '22023'; end if;
  if p_accion = 'reabrir' then
    if p.estado not in ('resuelto', 'rechazado') then raise exception 'El pedido ya está abierto.' using errcode = '22023'; end if;
  elsif p.estado in ('resuelto', 'rechazado') then
    raise exception 'El pedido ya está cerrado; reabrilo primero.' using errcode = '22023';
  end if;
  case p_accion
    when 'aceptar' then
      update public.pedidos set estado = 'en_curso', clasificado_el = now(), pospuesto_hasta = null where id = p.id;
    when 'resolver' then
      update public.pedidos set estado = 'resuelto', clasificado_el = coalesce(clasificado_el, now()) where id = p.id;
    when 'rechazar' then
      if v_motivo is null or length(v_motivo) < 3 then raise exception 'Para rechazar un pedido, escribí el motivo.' using errcode = '22023'; end if;
      update public.pedidos set estado = 'rechazado', motivo = v_motivo, clasificado_el = now() where id = p.id;
    when 'duplicado' then
      if p_duplicado_de is null or p_duplicado_de = p.id
         or not exists (select 1 from public.pedidos o where o.id = p_duplicado_de and o.area_destino_id = p.area_destino_id) then
        raise exception 'Elegí el pedido del área del que este es duplicado.' using errcode = '22023';
      end if;
      update public.pedidos set estado = 'rechazado', duplicado_de = p_duplicado_de, motivo = coalesce(v_motivo, 'Duplicado'), clasificado_el = now()
      where id = p.id;
    when 'posponer' then
      if p_hasta is null or p_hasta <= privado.hoy() or p_hasta > privado.hoy() + 180 then
        raise exception 'Posponé hasta una fecha de mañana en adelante (hasta seis meses).' using errcode = '22023';
      end if;
      select coalesce((select t.plazo_habiles from public.tipos_pedido t where t.id = p.tipo_id),
                      (select a.plazo_pedidos from public.ajustes_area a where a.area_id = p.area_destino_id), 3) into v_plazo;
      update public.pedidos set pospuesto_hasta = p_hasta, motivo = v_motivo, clasificado_el = now(),
             vence_el = privado.sumar_habiles(p_hasta - 1, v_plazo), avisado_vence_el = null, avisado_vencido_el = null
      where id = p.id;
    when 'reabrir' then
      if not v_gestor then raise exception 'Un pedido cerrado lo reabren el jefe o un supervisor.' using errcode = '42501'; end if;
      update public.pedidos set estado = 'recibido', motivo = null, duplicado_de = null where id = p.id;
    else
      raise exception 'No conocemos esa acción.' using errcode = '22023';
  end case;
end $$;
revoke all on function public.clasificar_pedido(uuid, text, text, uuid, date) from public, anon;
grant execute on function public.clasificar_pedido(uuid, text, text, uuid, date) to authenticated;
comment on function public.clasificar_pedido(uuid, text, text, uuid, date) is 'Clasifica un pedido: aceptar, resolver, rechazar (con motivo), duplicado (de otro pedido del área), posponer (hasta una fecha; el plazo vuelve a correr desde ahí) o reabrir (jefe o supervisor).';

create function public.asignar_pedido(p_pedido uuid, p_persona uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.pedidos;
begin
  select * into p from public.pedidos where id = p_pedido for update;
  if not found then raise exception 'No encontramos ese pedido.'; end if;
  if not coalesce(privado.rol_en_area(p.area_destino_id) in ('jefe', 'supervisor'), false) and not privado.es_admin() then
    raise exception 'A quién le toca un pedido lo cambian el jefe o un supervisor.' using errcode = '42501';
  end if;
  if p_persona is not null then perform privado.exigir_en_area(p_persona, p.area_destino_id, 'el responsable'); end if;
  update public.pedidos set responsable_id = p_persona where id = p.id;
  if p_persona is not null and p_persona is distinct from privado.persona_actual() then
    insert into public.avisos (persona_id, motivo)
    values (p_persona, 'Te pasaron un pedido: «' || left(p.detalle, 80) || '»' || coalesce('. Vence el ' || to_char(p.vence_el, 'DD/MM'), '') || '.');
  end if;
end $$;
revoke all on function public.asignar_pedido(uuid, uuid) from public, anon;
grant execute on function public.asignar_pedido(uuid, uuid) to authenticated;
comment on function public.asignar_pedido(uuid, uuid) is 'Jefe o supervisor: cambia a quién le toca un pedido y le avisa.';

create function public.avisar_pedidos_por_vencer() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer := 0; v_m integer;
begin
  -- Antes de vencer (vence hoy o el próximo hábil): a quien lo tiene a cargo, una vez.
  with por_vencer as (
    update public.pedidos p set avisado_vence_el = privado.hoy()
    where p.estado in ('recibido', 'en_curso') and p.responsable_id is not null and p.avisado_vence_el is null
      and p.vence_el >= privado.hoy() and privado.habiles_entre(privado.hoy(), p.vence_el) <= 1
      and (p.pospuesto_hasta is null or p.pospuesto_hasta <= privado.hoy())
    returning p.responsable_id, p.detalle, p.vence_el
  ), a as (
    insert into public.avisos (persona_id, motivo)
    select responsable_id, 'Vence el ' || to_char(vence_el, 'DD/MM') || ' el pedido «' || left(detalle, 80) || '».' from por_vencer
    returning 1
  )
  select count(*) into v_n from por_vencer;
  -- Vencido: al jefe del área (y a quien lo tiene a cargo), una vez.
  with vencidos as (
    update public.pedidos p set avisado_vencido_el = privado.hoy()
    where p.estado in ('recibido', 'en_curso') and p.avisado_vencido_el is null and p.vence_el < privado.hoy()
      and (p.pospuesto_hasta is null or p.pospuesto_hasta <= privado.hoy())
    returning p.id, p.area_destino_id, p.responsable_id, p.detalle, p.vence_el
  ), destinatarios as (
    select v.responsable_id as persona_id, v.detalle, v.vence_el from vencidos v where v.responsable_id is not null
    union
    select m.persona_id, v.detalle, v.vence_el from vencidos v
    join public.membresias m on m.area_id = v.area_destino_id and m.rol = 'jefe' and m.hasta is null
  ), a as (
    insert into public.avisos (persona_id, motivo)
    select persona_id, 'Venció el ' || to_char(vence_el, 'DD/MM') || ' el pedido «' || left(detalle, 80) || '» y sigue abierto.' from destinatarios
    returning 1
  )
  select count(*) into v_m from vencidos;
  return v_n + v_m;
end $$;
revoke all on function public.avisar_pedidos_por_vencer() from public, anon, authenticated;
comment on function public.avisar_pedidos_por_vencer() is 'Automática (todos los días, 8:30): avisa una vez antes de que venza un pedido y una vez cuando vence sin respuesta.';

-- Automáticas: pedidos por vencer todos los días a las 8:30, hora Argentina (11:30 UTC).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('tablero-pedidos-por-vencer', '30 11 * * *', 'select public.avisar_pedidos_por_vencer()');
  end if;
end $$;
