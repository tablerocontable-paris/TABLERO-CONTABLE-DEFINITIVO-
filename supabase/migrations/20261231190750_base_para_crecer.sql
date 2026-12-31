-- Base para crecer (ideas técnicas, 31/12/2026): buscador que lee todo y acepta errores de tipeo, cambios en lote
-- todo o nada, descarga a Excel con permisos, interruptores de funciones por área o persona, tiempo máximo de espera
-- por bloqueos y sugerencias de índices para la auditoría mensual.

-- 1. Buscador: sin tildes (unaccent) y por parecido (pg_trgm), como el de Postgres que usan GitLab y Supabase ---------
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create or replace function privado.sin_tildes(p text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p, '')))
$$;
comment on function privado.sin_tildes(text) is 'Texto en minúsculas y sin tildes ni eñes, para buscar.';
revoke all on function privado.sin_tildes(text) from public, anon;
grant execute on function privado.sin_tildes(text) to authenticated;

create index if not exists tareas_nombre_parecido on public.tareas using gin (privado.sin_tildes(nombre) extensions.gin_trgm_ops);
create index if not exists comentarios_texto_parecido on public.comentarios using gin (privado.sin_tildes(texto) extensions.gin_trgm_ops);

-- Busca en el nombre, el detalle, los comentarios y los pasos del checklist de las tareas del área que la persona
-- puede ver (corre con los permisos de quien busca: las reglas de cada tabla siguen valiendo). Primero lo que
-- coincide exacto (sin tildes), después lo parecido (errores de tipeo: "conciliasion" encuentra "Conciliación").
create or replace function public.buscar_en_el_area(p_area uuid, p_texto text, p_limite integer default 12)
returns table (id uuid, nombre text, empresa_id uuid, mes_nombre text, periodo_id uuid, estado text, donde text, fragmento text, puntaje real)
language plpgsql stable set search_path = '' as $$
declare
  v_t text := privado.sin_tildes(btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g')));
  v_lim integer := least(greatest(coalesce(p_limite, 12), 1), 50);
begin
  if length(v_t) < 2 then return; end if;
  if length(v_t) > 100 then raise exception 'La búsqueda es demasiado larga (hasta 100 letras).' using errcode = '22023'; end if;
  return query
  with cand as (
    select t.id, 'nombre'::text as donde, null::text as fragmento,
           (case when privado.sin_tildes(t.nombre) like '%' || v_t || '%' then 2 else 0 end
            + extensions.word_similarity(v_t, privado.sin_tildes(t.nombre)))::real as puntaje
      from public.tareas t
     where t.area_id = p_area
       and (privado.sin_tildes(t.nombre) like '%' || v_t || '%' or extensions.word_similarity(v_t, privado.sin_tildes(t.nombre)) >= 0.45)
    union all
    select t.id, 'detalle', left(t.detalle, 120), 1.5::real
      from public.tareas t
     where t.area_id = p_area and t.detalle is not null and privado.sin_tildes(t.detalle) like '%' || v_t || '%'
    union all
    select c.tarea_id, 'comentario', left(c.texto, 120), 1.2::real
      from public.comentarios c join public.tareas t on t.id = c.tarea_id
     where t.area_id = p_area and privado.sin_tildes(c.texto) like '%' || v_t || '%'
    union all
    select p.tarea_id, 'paso', left(p.texto, 120), 1.0::real
      from public.tareas_pasos p join public.tareas t on t.id = p.tarea_id
     where t.area_id = p_area and privado.sin_tildes(p.texto) like '%' || v_t || '%'
  ), mejor as (
    select distinct on (c.id) c.id, c.donde, c.fragmento, c.puntaje from cand c order by c.id, c.puntaje desc
  )
  select v.id, v.nombre, v.empresa_id, v.mes_nombre, v.periodo_id, v.estado::text, m.donde, m.fragmento, m.puntaje
    from mejor m join public.tareas_con_mes v on v.id = m.id
   order by m.puntaje desc, v.creada_el desc
   limit v_lim;
end $$;
revoke all on function public.buscar_en_el_area(uuid, text, integer) from public, anon;
grant execute on function public.buscar_en_el_area(uuid, text, integer) to authenticated;
comment on function public.buscar_en_el_area(uuid, text, integer) is 'Buscador (Ctrl + K): nombre, detalle, comentarios y pasos de las tareas que la persona puede ver, sin tildes y aceptando errores de tipeo.';

-- 2. Cambios en lote: todo o nada ------------------------------------------------------------------------------------
-- Cada tarea pasa por la misma función de siempre (mismos permisos y controles). Si una falla, no cambia ninguna.
create or replace function public.cambiar_en_lote(p_tareas uuid[], p_accion text, p_valor text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_t uuid; v_n integer := 0; v_total integer := coalesce(cardinality(p_tareas), 0);
begin
  if privado.persona_actual() is null then raise exception 'Necesitás ingresar.' using errcode = '42501'; end if;
  if v_total = 0 then raise exception 'Elegí al menos una tarea.' using errcode = '22023'; end if;
  if v_total > 200 then raise exception 'Se pueden cambiar hasta 200 tareas juntas.' using errcode = '22023'; end if;
  if p_accion not in ('urgente', 'no_urgente', 'iniciar', 'pendiente', 'reasignar') then
    raise exception 'Cambio en lote desconocido.' using errcode = '22023';
  end if;
  if p_accion = 'reasignar' and (p_valor is null or p_valor !~ '^[0-9a-fA-F-]{36}$') then
    raise exception 'Elegí a quién pasarle las tareas.' using errcode = '22023';
  end if;
  foreach v_t in array (select array_agg(distinct x) from unnest(p_tareas) x) loop
    begin
      case p_accion
        when 'urgente' then perform public.marcar_urgente(v_t, true);
        when 'no_urgente' then perform public.marcar_urgente(v_t, false);
        when 'iniciar' then
          if (select estado from public.tareas where id = v_t) <> 'en_curso' then perform public.iniciar_tarea(v_t); end if;
        when 'pendiente' then
          if (select estado from public.tareas where id = v_t) <> 'pendiente' then perform public.volver_a_pendiente(v_t); end if;
        when 'reasignar' then perform public.reasignar_tarea(v_t, p_valor::uuid);
      end case;
    exception when others then
      raise exception '«%»: % No se cambió ninguna.', coalesce((select nombre from public.tareas where id = v_t), 'Una tarea'), sqlerrm
        using errcode = case when sqlstate = '42501' then '42501' else '22023' end;
    end;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.cambiar_en_lote(uuid[], text, text) from public, anon;
grant execute on function public.cambiar_en_lote(uuid[], text, text) to authenticated;
comment on function public.cambiar_en_lote(uuid[], text, text) is 'Cambia hasta 200 tareas juntas (urgente, no urgente, en curso, pendiente o reasignar) con los mismos controles de siempre: todo o nada.';

-- 3. Descargar a Excel: lo que la persona puede ver, con nombres en vez de códigos --------------------------------
create or replace function public.exportar_tareas(p_periodos uuid[], p_tareas uuid[] default null)
returns table (mes text, empresa text, tarea text, responsable text, estado text, vence date, terminada date,
               pasos_hechos integer, pasos_total integer, minutos integer, peso smallint, urgente boolean, origen text)
language sql stable set search_path = '' as $$
  select v.mes_nombre, e.nombre, v.nombre, p.nombre, v.estado::text, v.vence_el, (v.terminada_el at time zone 'America/Argentina/Buenos_Aires')::date,
         v.pasos_hechos::integer, v.pasos_total::integer, v.minutos::integer, v.peso::smallint, v.urgente, v.origen::text
    from public.tareas_con_mes v
    left join public.empresas e on e.id = v.empresa_id
    left join public.personas p on p.id = v.responsable_id
   where v.periodo_id = any (p_periodos) and v.estado <> 'anulada'
     and (p_tareas is null or v.id = any (p_tareas))
   order by e.nombre nulls last, v.nombre
   limit 20000
$$;
revoke all on function public.exportar_tareas(uuid[], uuid[]) from public, anon;
grant execute on function public.exportar_tareas(uuid[], uuid[]) to authenticated;
comment on function public.exportar_tareas(uuid[], uuid[]) is 'Filas para descargar a Excel: las tareas de esos meses (o las elegidas) que la persona puede ver, con nombres de empresa y responsable.';

-- 4. Interruptores: prender una función nueva solo para un área o una persona (como Fowler, "feature toggles") ----
create table if not exists public.interruptores_catalogo (
  clave text primary key check (clave ~ '^[a-z_]{3,40}$'),
  titulo text not null check (length(titulo) between 3 and 80),
  descripcion text not null check (length(descripcion) <= 300),
  encendido_por_defecto boolean not null default true
);
comment on table public.interruptores_catalogo is 'Funciones del tablero que se pueden prender o apagar por área o por persona, con su valor de siempre.';
alter table public.interruptores_catalogo enable row level security;
revoke all on public.interruptores_catalogo from public, anon, authenticated;
grant select on public.interruptores_catalogo to authenticated;
create policy ver on public.interruptores_catalogo for select to authenticated using (true);
create trigger historial after insert or update or delete on public.interruptores_catalogo for each row execute function privado.registrar_historial();

create table if not exists public.interruptores (
  id uuid primary key default gen_random_uuid(),
  clave text not null references public.interruptores_catalogo(clave),
  area_id uuid references public.areas(id),
  persona_id uuid references public.personas(id),
  encendido boolean not null,
  cambiado_por uuid references public.personas(id),
  cambiado_el timestamptz not null default now(),
  constraint interruptor_area_o_persona check ((area_id is null) <> (persona_id is null))
);
comment on table public.interruptores is 'Excepciones de un interruptor para un área o una persona (la persona gana sobre el área, y el área sobre el valor de siempre).';
create unique index if not exists interruptores_uno_por_area on public.interruptores (clave, area_id) where area_id is not null;
create unique index if not exists interruptores_uno_por_persona on public.interruptores (clave, persona_id) where persona_id is not null;
create index if not exists interruptores_area on public.interruptores (area_id);
create index if not exists interruptores_persona on public.interruptores (persona_id);
create index if not exists interruptores_cambiado_por on public.interruptores (cambiado_por);
alter table public.interruptores enable row level security;
revoke all on public.interruptores from public, anon, authenticated;
grant select on public.interruptores to authenticated;
create policy ver on public.interruptores for select to authenticated using (
  persona_id = privado.persona_actual() or privado.es_admin()
  or (area_id is not null and privado.rol_en_area(area_id) = 'jefe')
  or (persona_id is not null and privado.gestiono_persona(persona_id)));
create trigger historial after insert or update or delete on public.interruptores for each row execute function privado.registrar_historial();

insert into public.interruptores_catalogo (clave, titulo, descripcion, encendido_por_defecto) values
  ('seleccion_multiple', 'Elegir varias tareas', 'En el Tablero, elegir varias tarjetas y cambiarlas juntas (urgente, en curso, pendiente, reasignar o descargar).', true),
  ('descargar_excel', 'Descargar a Excel', 'Botón para bajar a Excel las tareas que se ven en el Tablero.', true),
  ('buscador_completo', 'Buscador completo', 'El buscador (Ctrl + K) también lee el detalle, los comentarios y los pasos, y acepta errores de tipeo.', true)
on conflict (clave) do nothing;

-- Lo que vale para mí en esta área: persona > área > valor de siempre.
create or replace function public.mis_interruptores(p_area uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(c.clave, coalesce(
           (select i.encendido from public.interruptores i where i.clave = c.clave and i.persona_id = privado.persona_actual()),
           (select i.encendido from public.interruptores i where i.clave = c.clave and i.area_id = p_area),
           c.encendido_por_defecto)), '{}'::jsonb)
    from public.interruptores_catalogo c
   where privado.persona_actual() is not null
$$;
revoke all on function public.mis_interruptores(uuid) from public, anon;
grant execute on function public.mis_interruptores(uuid) to authenticated;
comment on function public.mis_interruptores(uuid) is 'Qué funciones tengo prendidas en esta área (persona, si no área, si no el valor de siempre).';

-- Prender, apagar o volver al valor de siempre (p_encendido null). El jefe del área o el administrador.
create or replace function public.cambiar_interruptor(p_clave text, p_area uuid, p_persona uuid, p_encendido boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_area uuid := p_area;
begin
  if not exists (select 1 from public.interruptores_catalogo where clave = p_clave) then
    raise exception 'Esa función no existe.' using errcode = '22023';
  end if;
  if (p_area is null) = (p_persona is null) then raise exception 'Elegí un área o una persona.' using errcode = '22023'; end if;
  if p_persona is not null then
    select m.area_id into v_area from public.membresias m where m.persona_id = p_persona and m.hasta is null
      and (privado.rol_en_area(m.area_id) = 'jefe') limit 1;
  end if;
  if not privado.es_admin() and (v_area is null or privado.rol_en_area(v_area) is distinct from 'jefe') then
    raise exception 'Las funciones las prende o apaga el jefe del área.' using errcode = '42501';
  end if;
  if p_encendido is null then
    delete from public.interruptores where clave = p_clave and (area_id = p_area or persona_id = p_persona);
  elsif p_area is not null then
    insert into public.interruptores (clave, area_id, encendido, cambiado_por) values (p_clave, p_area, p_encendido, privado.persona_actual())
    on conflict (clave, area_id) where area_id is not null do update set encendido = excluded.encendido, cambiado_por = excluded.cambiado_por, cambiado_el = now();
  else
    insert into public.interruptores (clave, persona_id, encendido, cambiado_por) values (p_clave, p_persona, p_encendido, privado.persona_actual())
    on conflict (clave, persona_id) where persona_id is not null do update set encendido = excluded.encendido, cambiado_por = excluded.cambiado_por, cambiado_el = now();
  end if;
end $$;
revoke all on function public.cambiar_interruptor(text, uuid, uuid, boolean) from public, anon;
grant execute on function public.cambiar_interruptor(text, uuid, uuid, boolean) to authenticated;
comment on function public.cambiar_interruptor(text, uuid, uuid, boolean) is 'El jefe del área (o el administrador) prende o apaga una función para el área o para una persona; null la vuelve al valor de siempre.';

-- 5. Tiempo máximo esperando un bloqueo: un cambio que queda trabado detrás de otro se corta a los 3 segundos con
--    un aviso claro, en vez de esperar los 8 segundos del tope general (statement_timeout, que ya estaba).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    alter role authenticated set lock_timeout = '3s';
    alter role authenticated set statement_timeout = '8s';
  end if;
end $$;
notify pgrst, 'reload config';

-- 6. Sugerencias de índices (index_advisor de Supabase) para la auditoría mensual --------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'index_advisor') then
    create extension if not exists hypopg with schema extensions;
    create extension if not exists index_advisor with schema extensions;
  end if;
end $$;

create table if not exists privado.sugerencias_indices (
  id bigint generated always as identity primary key,
  revisada_el timestamptz not null default now(),
  consulta text not null,
  llamadas bigint not null,
  ms_total numeric not null,
  costo_antes numeric,
  costo_despues numeric,
  indices text[] not null
);
alter table privado.sugerencias_indices enable row level security;
revoke all on privado.sugerencias_indices from public, anon, authenticated;
comment on table privado.sugerencias_indices is 'Índices que index_advisor sugiere para las consultas más pesadas del mes (auditoría mensual).';

-- Revisa las 20 consultas que más tiempo sumaron y guarda los índices que bajarían su costo un 20 % o más.
create or replace function privado.revisar_indices() returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; s record; v_n integer := 0;
begin
  if not exists (select 1 from pg_extension where extname = 'index_advisor')
     or not exists (select 1 from pg_extension where extname = 'pg_stat_statements') then return 0; end if;
  for r in execute $q$
    select query, calls, total_exec_time from extensions.pg_stat_statements
     where calls >= 20 and query ~* '\m(select|update|delete)\M' and query ~* 'public\.'
       and query !~* '(pg_catalog|information_schema|extensions\.|privado\.sugerencias_indices)'
     order by total_exec_time desc limit 20 $q$ loop
    begin
      execute 'select * from extensions.index_advisor($1)' into s using r.query;
      if coalesce(cardinality(s.index_statements), 0) > 0 and (s.total_cost_after)::numeric < (s.total_cost_before)::numeric * 0.8 then
        insert into privado.sugerencias_indices (consulta, llamadas, ms_total, costo_antes, costo_despues, indices)
        values (left(r.query, 2000), r.calls, round(r.total_exec_time::numeric, 1), (s.total_cost_before)::numeric, (s.total_cost_after)::numeric, s.index_statements);
        v_n := v_n + 1;
      end if;
    exception when others then null; -- una consulta que no se puede analizar no frena las demás
    end;
  end loop;
  delete from privado.sugerencias_indices where revisada_el < now() - interval '13 months';
  return v_n;
end $$;
revoke all on function privado.revisar_indices() from public, anon, authenticated;
comment on function privado.revisar_indices() is 'Auditoría mensual: guarda los índices que index_advisor sugiere para las 20 consultas más pesadas.';

create or replace function public.sugerencias_de_indices() returns table (revisada_el timestamptz, consulta text, llamadas bigint, ms_total numeric, mejora_pct integer, indices text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not privado.es_admin() then raise exception 'Solo los administradores.' using errcode = '42501'; end if;
  return query
  select s.revisada_el, s.consulta, s.llamadas, s.ms_total,
         case when s.costo_antes > 0 then round(100 * (1 - s.costo_despues / s.costo_antes))::integer end, s.indices
    from privado.sugerencias_indices s
   where s.revisada_el >= (select max(x.revisada_el) from privado.sugerencias_indices x) - interval '1 day'
   order by s.ms_total desc;
end $$;
revoke all on function public.sugerencias_de_indices() from public, anon;
grant execute on function public.sugerencias_de_indices() to authenticated;
comment on function public.sugerencias_de_indices() is 'Administrador: índices sugeridos en la última revisión mensual (consulta, veces, tiempo total y cuánto bajaría su costo).';

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('tablero-revisar-indices', '0 9 1 * *', 'select privado.revisar_indices()');
  end if;
end $$;

-- 7. Velocidad que ve la gente (Core Web Vitals reales, como Google y Vercel) ---------------------------------------
-- La página manda, de cada visita, cuánto tardó en dibujarse (LCP), en responder a un toque (INP), cuánto se movió
-- (CLS), el primer dibujo (FCP) y la primera respuesta (TTFB). Sin datos de la persona más que quién es.
create table if not exists privado.velocidad_pagina (
  id bigint generated always as identity primary key,
  creada_el timestamptz not null default now(),
  persona_id uuid,
  metrica text not null check (metrica in ('LCP', 'INP', 'CLS', 'FCP', 'TTFB')),
  valor numeric not null check (valor >= 0 and valor < 600000),
  pantalla text not null check (length(pantalla) <= 40),
  equipo text not null check (equipo in ('celular', 'compu')),
  version text check (length(version) <= 40)
);
create index if not exists velocidad_pagina_creada_el on privado.velocidad_pagina (creada_el);
alter table privado.velocidad_pagina enable row level security;
revoke all on privado.velocidad_pagina from public, anon, authenticated;
comment on table privado.velocidad_pagina is 'Velocidad real de la página en cada visita (Core Web Vitals). Se borra a los 30 días.';
create trigger limite_por_minuto before insert on privado.velocidad_pagina for each row execute function privado.limitar_frecuencia('60');

create or replace function public.registrar_velocidad(p_metricas jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_persona uuid := privado.persona_actual(); m jsonb; v_n integer := 0;
begin
  if v_persona is null then raise exception 'Necesitás ingresar.' using errcode = '42501'; end if;
  if jsonb_typeof(p_metricas) <> 'array' or jsonb_array_length(p_metricas) > 10 then
    raise exception 'Hasta 10 medidas por envío.' using errcode = '22023';
  end if;
  for m in select * from jsonb_array_elements(p_metricas) loop
    insert into privado.velocidad_pagina (persona_id, metrica, valor, pantalla, equipo, version)
    values (v_persona, m ->> 'metrica', round((m ->> 'valor')::numeric, 3), left(coalesce(m ->> 'pantalla', ''), 40),
            case when m ->> 'equipo' = 'celular' then 'celular' else 'compu' end, left(m ->> 'version', 40));
    v_n := v_n + 1;
  end loop;
  if random() < 0.02 then delete from privado.velocidad_pagina where creada_el < now() - interval '30 days'; end if;
  return v_n;
end $$;
revoke all on function public.registrar_velocidad(jsonb) from public, anon;
grant execute on function public.registrar_velocidad(jsonb) to authenticated;
comment on function public.registrar_velocidad(jsonb) is 'La página anota la velocidad real de la visita (LCP, INP, CLS, FCP, TTFB), hasta 10 medidas por envío.';

-- Para el administrador: el percentil 75 de cada medida (lo que usa Google para decir si una página es rápida).
create or replace function public.velocidad_real(p_dias integer default 7)
returns table (metrica text, equipo text, p75 numeric, medidas bigint, buenas_pct integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not privado.es_admin() then raise exception 'Solo los administradores.' using errcode = '42501'; end if;
  return query
  select v.metrica, v.equipo, round((percentile_cont(0.75) within group (order by v.valor))::numeric, 3), count(*),
         round(100.0 * count(*) filter (where v.valor <= case v.metrica when 'LCP' then 2500 when 'INP' then 200 when 'CLS' then 0.1 when 'FCP' then 1800 else 800 end) / count(*))::integer
    from privado.velocidad_pagina v
   where v.creada_el >= now() - make_interval(days => least(greatest(coalesce(p_dias, 7), 1), 30))
   group by v.metrica, v.equipo
   order by v.equipo, array_position(array['LCP', 'INP', 'CLS', 'FCP', 'TTFB'], v.metrica);
end $$;
revoke all on function public.velocidad_real(integer) from public, anon;
grant execute on function public.velocidad_real(integer) to authenticated;
comment on function public.velocidad_real(integer) is 'Administrador: percentil 75 de la velocidad real (LCP, INP, CLS, FCP, TTFB) por equipo, y cuántas visitas fueron buenas.';
