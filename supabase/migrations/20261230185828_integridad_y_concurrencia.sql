-- Integridad y consistencia de datos (revisión del 30/12/2026, punto 5).
--
-- Los datos de prueba están limpios (sin duplicados, relaciones cruzadas ni huérfanos). Lo que se corrige acá
-- es lo que podía romperlos más adelante:
--   1. Superposiciones con dos personas a la vez: las reglas "una ausencia/traspaso/rol por persona en las mismas
--      fechas" se controlaban leyendo antes de grabar. Si dos cargaban a la vez, las dos lecturas pasaban y
--      quedaban dos filas que se pisan (probado: dos ausencias superpuestas de la misma persona). Ahora la base
--      atiende de a una por persona (turno) y, además, una restricción de exclusión lo frena siempre.
--   2. Jefes en círculo: dos cambios de jefe directo a la vez (A jefe de B y B jefe de A) pasaban el control.
--      Ahora los cambios de jefe de un área van de a uno.
--   3. Cronómetro desde dos pestañas a la vez: el segundo chocaba con "un cronómetro por persona" y mostraba un
--      error técnico. Ahora espera su turno y cierra el anterior.
--   4. Nombres repetidos que solo difieren en mayúsculas, tildes o espacios (empresas, sucursales, unidades,
--      áreas, marcas, obligaciones), como ya pasaba con el catálogo de tareas.
--   5. Una misma tarea programada dos veces igual (misma persona, empresa, referencia, regla y día, con meses que
--      se pisan) generaba dos tareas iguales cada mes.
--   6. Una tarea no puede quedar atada a una definición, a una tarea de origen o a una programación de otra área.
--   7. Pasos en dos partes que podían quedar a medias (si fallaba la segunda): definición del catálogo + checklist,
--      acceso + titulares, y los pesos del primer ingreso. Ahora cada uno es una sola función: todo o nada.
--   8. Dos personas guardando lo mismo: la conciliación y la definición del catálogo avisan si otro guardó
--      mientras la pantalla estaba abierta, en vez de pisarlo sin avisar.

create extension if not exists btree_gist with schema extensions;

-- 1. Superposiciones a prueba de dos personas a la vez ------------------------------------------------------
-- Turno por persona: antes de los controles, la carga espera a que termine otra de la misma persona.
-- tg_argv[0] = tema; el resto, las columnas que nombran personas (se toman también los valores anteriores).
create or replace function privado.turno_por_persona() returns trigger
language plpgsql security definer set search_path to '' as $$
declare v_nuevo jsonb := to_jsonb(new); v_viejo jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_ids uuid[]; v uuid;
begin
  select array_agg(distinct x order by x) into v_ids
  from (select (v_nuevo ->> c)::uuid x from unnest(tg_argv[1:]) c
        union all
        select (v_viejo ->> c)::uuid from unnest(tg_argv[1:]) c where v_viejo is not null) s
  where x is not null;
  foreach v in array coalesce(v_ids, '{}') loop
    perform pg_advisory_xact_lock(hashtextextended(tg_argv[0] || ':' || v::text, 0));
  end loop;
  return new;
end $$;

create trigger a_turno_por_persona before insert or update on public.ausencias
  for each row execute function privado.turno_por_persona('ausencia', 'persona_id', 'reemplazo_id');
create trigger a_turno_por_persona before insert or update on public.traspasos
  for each row execute function privado.turno_por_persona('traspaso', 'de_id', 'a_id');
create trigger a_turno_por_persona before insert or update of persona_id, area_id, desde, hasta on public.membresias
  for each row execute function privado.turno_por_persona('membresia', 'persona_id');

-- Y la base lo frena siempre, pase lo que pase con los controles.
alter table public.ausencias add constraint ausencias_sin_superponer
  exclude using gist (persona_id with =, daterange(desde, hasta, '[]') with &&);
alter table public.traspasos add constraint traspasos_sin_superponer
  exclude using gist (de_id with =, (coalesce(programacion_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
                      daterange(desde, hasta, '[]') with &&);
alter table public.membresias add constraint membresias_sin_superponer
  exclude using gist (persona_id with =, area_id with =, daterange(desde, hasta, '[]') with &&);

-- 2. Jefes directos: de a un cambio por área -----------------------------------------------------------------
create or replace function privado.validar_jefe_directo(p_persona uuid, p_area uuid, p_jefe_directo uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if p_jefe_directo is null then return; end if;
  -- Dos cambios a la vez (A jefe de B y B jefe de A) podían pasar los dos: se atienden de a uno por área.
  perform pg_advisory_xact_lock(hashtextextended('jefes:' || p_area::text, 0));
  if p_jefe_directo = p_persona then
    raise exception 'Una persona no puede ser su propio jefe.';
  end if;
  if not exists (select 1 from public.membresias m join public.personas p on p.id = m.persona_id
                 where m.persona_id = p_jefe_directo and m.area_id = p_area and p.activa
                   and (m.hasta is null or m.hasta >= privado.hoy())) then
    raise exception 'El jefe directo tiene que estar en la misma área.' using errcode = '42501';
  end if;
  if exists (with recursive arriba(id) as (
               select p_jefe_directo
               union
               select m.jefe_directo_id from public.membresias m join arriba a on m.persona_id = a.id
               where m.area_id = p_area and m.hasta is null and m.jefe_directo_id is not null)
             select 1 from arriba where id = p_persona) then
    raise exception '% depende (directa o indirectamente) de %: no puede ser su jefe.',
      privado.nombre_persona(p_jefe_directo), privado.nombre_persona(p_persona) using errcode = '42501';
  end if;
end $$;

-- 3. Cronómetro: de a uno por persona --------------------------------------------------------------------------
create or replace function public.iniciar_cronometro(p_tarea uuid)
 returns uuid language plpgsql security definer set search_path to '' as $$
declare t public.tareas; v_id uuid;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  -- Dos pestañas a la vez: la segunda espera, cierra el cronómetro de la primera y abre el suyo.
  perform pg_advisory_xact_lock(hashtextextended('cronometro:' || privado.persona_actual()::text, 0));
  update public.tiempos set fin = now() where persona_id = privado.persona_actual() and fin is null;
  insert into public.tiempos (tarea_id, persona_id) values (t.id, privado.persona_actual()) returning id into v_id;
  update public.tareas set estado = 'en_curso', iniciada_el = coalesce(iniciada_el, now())
  where id = t.id and estado = 'pendiente';
  return v_id;
end $$;

-- 4. Nombres sin repetir aunque cambien mayúsculas, tildes o espacios ------------------------------------------
create unique index areas_nombre_unico on public.areas (privado.clave_nombre(nombre));
create unique index empresas_nombre_unico on public.empresas (privado.clave_nombre(nombre));
create unique index sucursales_nombre_unico on public.sucursales (privado.clave_nombre(nombre));
create unique index unidades_nombre_unico on public.unidades (privado.clave_nombre(nombre));
create unique index marcas_nombre_unico on public.marcas (empresa_id, privado.clave_nombre(nombre));
create unique index obligaciones_unica on public.obligaciones (empresa_id, privado.clave_nombre(organismo), privado.clave_nombre(impuesto));

-- 5. La misma tarea programada dos veces igual ---------------------------------------------------------------
create or replace function privado.validar_programacion_unica() returns trigger
language plpgsql security definer set search_path to '' as $$
declare o public.programaciones;
begin
  if not new.activa then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('programacion:' || new.tarea_tipo_id::text, 0));
  select * into o from public.programaciones p
  where p.id <> new.id and p.activa and p.tarea_tipo_id = new.tarea_tipo_id and p.responsable_id = new.responsable_id
    and p.empresa_id is not distinct from new.empresa_id and p.sucursal_id is not distinct from new.sucursal_id
    and p.unidad_id is not distinct from new.unidad_id and p.obligacion_id is not distinct from new.obligacion_id
    and p.regla = new.regla and p.dia is not distinct from new.dia
    and privado.clave_nombre(p.referencia) = privado.clave_nombre(new.referencia)
    and (p.meses is null or new.meses is null or p.meses && new.meses)
  limit 1;
  if found then
    raise exception '% ya tiene esta tarea programada igual (misma empresa, referencia y fecha): se generaría dos veces cada mes. Si son dos distintas, poneles una referencia a cada una.',
      privado.nombre_persona(new.responsable_id) using errcode = '23505';
  end if;
  return new;
end $$;

create trigger validar_programacion_unica before insert or update on public.programaciones
  for each row execute function privado.validar_programacion_unica();

-- 6. Una tarea y lo que la acompaña son de la misma área ------------------------------------------------------
create or replace function privado.tareas_relaciones() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.tarea_tipo_id is not null and (tg_op = 'INSERT' or new.tarea_tipo_id is distinct from old.tarea_tipo_id)
     and not exists (select 1 from public.tareas_tipo tt where tt.id = new.tarea_tipo_id and tt.area_id = new.area_id) then
    raise exception 'La definición elegida es de otra área.' using errcode = '23514';
  end if;
  if new.tarea_origen_id is not null and (tg_op = 'INSERT' or new.tarea_origen_id is distinct from old.tarea_origen_id)
     and not exists (select 1 from public.tareas o where o.id = new.tarea_origen_id and o.area_id = new.area_id) then
    raise exception 'La tarea de origen es de otra área.' using errcode = '23514';
  end if;
  if new.programacion_id is not null and (tg_op = 'INSERT' or new.programacion_id is distinct from old.programacion_id)
     and not exists (select 1 from public.programaciones p join public.tareas_tipo tt on tt.id = p.tarea_tipo_id
                     where p.id = new.programacion_id and tt.area_id = new.area_id) then
    raise exception 'La programación es de otra área.' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger tareas_relaciones before insert or update of tarea_tipo_id, tarea_origen_id, programacion_id
  on public.tareas for each row execute function privado.tareas_relaciones();

-- 7. Todo o nada --------------------------------------------------------------------------------------------
-- Corren con los permisos de quien las usa (las reglas por fila valen igual que antes); lo nuevo es que si una
-- parte falla, no queda nada grabado a medias.

-- Definición del catálogo + checklist, con aviso si otro la cambió mientras estaba abierta (8).
create or replace function public.guardar_tarea_tipo(
  p_tarea_tipo uuid, p_instructivo text, p_peso smallint, p_minutos integer, p_ruta text,
  p_permite_en_cero boolean, p_doble_firma boolean, p_pasos text[], p_version integer default null)
returns integer language plpgsql security invoker set search_path to '' as $$
declare v_version integer;
begin
  update public.tareas_tipo set
    instructivo = nullif(trim(coalesce(p_instructivo, '')), ''), peso = coalesce(p_peso, peso),
    minutos_estandar = case when p_minutos > 0 then p_minutos end,
    ruta_papel = nullif(trim(coalesce(p_ruta, '')), ''),
    permite_en_cero = coalesce(p_permite_en_cero, permite_en_cero), doble_firma = coalesce(p_doble_firma, doble_firma),
    version = version + 1
  where id = p_tarea_tipo and (p_version is null or version = p_version);
  if not found then
    select version into v_version from public.tareas_tipo where id = p_tarea_tipo;
    if found and p_version is not null and v_version <> p_version then
      raise exception 'Otra persona guardó cambios en esta definición mientras la tenías abierta. Cerrala y volvé a abrirla para verlos antes de guardar los tuyos.'
        using hint = 'conflicto';
    end if;
    raise exception 'Solo el jefe o un supervisor del área cambian la definición.' using errcode = '42501';
  end if;
  return public.guardar_checklist(p_tarea_tipo, p_pasos);
end $$;

-- Acceso + titulares.
create or replace function public.crear_acceso(p_area uuid, p_sitio text, p_direccion text, p_usuario text,
  p_empresa uuid, p_titulares uuid[] default '{}')
returns uuid language plpgsql security invoker set search_path to '' as $$
declare v_id uuid;
begin
  insert into public.accesos (area_id, sitio, direccion, usuario, empresa_id)
  values (p_area, trim(coalesce(p_sitio, '')), nullif(trim(coalesce(p_direccion, '')), ''),
          nullif(trim(coalesce(p_usuario, '')), ''), p_empresa)
  returning id into v_id;
  insert into public.accesos_titulares (acceso_id, persona_id)
  select distinct v_id, x from unnest(coalesce(p_titulares, '{}')) x where x is not null;
  return v_id;
end $$;

-- Pesos y minutos del primer ingreso (jefe y supervisor): antes, uno por uno; si fallaba uno quedaban a medias.
create or replace function public.fijar_pesos(p_cambios jsonb)
returns void language plpgsql security invoker set search_path to '' as $$
declare r record;
begin
  if jsonb_typeof(coalesce(p_cambios, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_cambios, '[]'::jsonb)) > 2000 then
    raise exception 'La lista de pesos no es válida.' using errcode = '22023';
  end if;
  for r in select * from jsonb_to_recordset(coalesce(p_cambios, '[]'::jsonb)) as x(programacion uuid, peso smallint, minutos integer) loop
    perform public.fijar_peso(r.programacion, r.peso, r.minutos);
  end loop;
end $$;

-- 8. Conciliación: aviso si otro guardó mientras estaba abierta ------------------------------------------------
-- Importe como se escribe en Argentina: 1.234.567,89
create or replace function privado.importe(p numeric) returns text
language sql immutable set search_path to '' as $$
  select translate(to_char(round(p, 2), 'FM999,999,999,999,999,990.00'), ',.', '.,')
$$;

-- p_leida_el = la hora de guardado que tenía la pantalla al abrir ('-infinity' si todavía no había saldos).
-- Sin ese dato (página anterior) guarda como siempre.
drop function public.guardar_conciliacion(uuid, numeric, numeric, text);
create function public.guardar_conciliacion(p_tarea uuid, p_saldo_libros numeric, p_saldo_otra_fuente numeric,
  p_explicacion text default null, p_leida_el timestamptz default null)
 returns numeric language plpgsql security definer set search_path to '' as $$
declare t public.tareas; c public.conciliaciones; v_dif numeric;
  v_expl text := privado.texto(p_explicacion, 'la explicación', 0, 5000, false);
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  if t.tipo <> 'conciliacion' then
    raise exception 'La tarea no es una conciliación.';
  end if;
  if abs(p_saldo_libros) >= 1e16 or abs(p_saldo_otra_fuente) >= 1e16 then
    raise exception 'El saldo es demasiado grande: revisá el importe.' using errcode = '22023';
  end if;
  if p_leida_el is not null then
    select * into c from public.conciliaciones where tarea_id = t.id;
    if found and c.actualizada_el is distinct from p_leida_el then
      raise exception 'Otra persona guardó saldos a las % (libros: %; otra fuente: %) mientras tenías la tarea abierta. Si querés dejar los tuyos, tocá Guardar saldos de nuevo.',
        to_char(c.actualizada_el at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI'),
        coalesce('$ ' || privado.importe(c.saldo_libros), 'sin cargar'),
        coalesce('$ ' || privado.importe(c.saldo_otra_fuente), 'sin cargar')
        using hint = 'conflicto';
    end if;
  end if;
  insert into public.conciliaciones (tarea_id, saldo_libros, saldo_otra_fuente, explicacion, actualizada_el)
  values (t.id, p_saldo_libros, p_saldo_otra_fuente, v_expl, now())
  on conflict (tarea_id) do update set
    saldo_libros = excluded.saldo_libros, saldo_otra_fuente = excluded.saldo_otra_fuente,
    explicacion = excluded.explicacion, actualizada_el = now()
  returning diferencia into v_dif;
  return v_dif;
end $$;

-- Permisos ---------------------------------------------------------------------------------------------------
revoke all on function privado.turno_por_persona() from public, anon, authenticated;
revoke all on function privado.validar_programacion_unica() from public, anon, authenticated;
revoke all on function privado.tareas_relaciones() from public, anon, authenticated;
revoke all on function privado.importe(numeric) from public, anon, authenticated;
revoke all on function privado.validar_jefe_directo(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.guardar_conciliacion(uuid, numeric, numeric, text, timestamptz) from public, anon;
grant execute on function public.guardar_conciliacion(uuid, numeric, numeric, text, timestamptz) to authenticated;
revoke all on function public.guardar_tarea_tipo(uuid, text, smallint, integer, text, boolean, boolean, text[], integer) from public, anon;
grant execute on function public.guardar_tarea_tipo(uuid, text, smallint, integer, text, boolean, boolean, text[], integer) to authenticated;
revoke all on function public.crear_acceso(uuid, text, text, text, uuid, uuid[]) from public, anon;
grant execute on function public.crear_acceso(uuid, text, text, text, uuid, uuid[]) to authenticated;
revoke all on function public.fijar_pesos(jsonb) from public, anon;
grant execute on function public.fijar_pesos(jsonb) to authenticated;
