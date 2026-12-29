-- 0016 · Catálogo sin duplicados por tildes (29/12/2026)
-- Pedido de vale: "una conciliacion es un solo instructivo". La base ya no dejaba "Conciliación X" y
-- "conciliación x" (mayúsculas), pero sí "Conciliacion X" y "Conciliación X" (tilde) o con espacios de más:
-- quedaban dos definiciones con dos checklists. Ahora el nombre se compara sin mayúsculas, sin tildes y sin
-- espacios repetidos, al crear una tarea que se repite y al editar el catálogo, con un mensaje claro.
-- Prueba en supabase/tests/04_pruebas_validaciones_api.sql (punto 10).

create or replace function privado.clave_nombre(p text) returns text
language sql immutable set search_path = '' as $$
  select translate(lower(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g')), 'áéíóúüàèìòùâêîôû', 'aeiouuaeiouaeiou')
$$;

drop index if exists public.tareas_tipo_nombre_sin_mayusculas;
create unique index tareas_tipo_nombre_unico on public.tareas_tipo (area_id, privado.clave_nombre(nombre));

create or replace function privado.validar_nombre_catalogo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_otro text;
begin
  if tg_op = 'UPDATE' and new.nombre = old.nombre and new.area_id = old.area_id then
    return new;
  end if;
  select tt.nombre into v_otro from public.tareas_tipo tt
  where tt.area_id = new.area_id and tt.id <> new.id and privado.clave_nombre(tt.nombre) = privado.clave_nombre(new.nombre)
  limit 1;
  if found then
    raise exception 'Ya existe «%» en el catálogo del área: es la misma tarea (se comparan sin mayúsculas ni tildes).', v_otro
      using errcode = '23505';
  end if;
  return new;
end $$;
create trigger validar_nombre_catalogo before insert or update of nombre, area_id on public.tareas_tipo
  for each row execute function privado.validar_nombre_catalogo();

create or replace function public.crear_tarea(p_area uuid, p_nombre text, p_peso smallint, p_repite boolean DEFAULT false, p_pasos text[] DEFAULT NULL::text[], p_responsable uuid DEFAULT NULL::uuid, p_empresa uuid DEFAULT NULL::uuid, p_vence_el date DEFAULT NULL::date, p_dia smallint DEFAULT NULL::smallint, p_detalle text DEFAULT NULL::text, p_referencia text DEFAULT NULL::text, p_origen origen_tarea DEFAULT 'suelta'::origen_tarea)
 returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_yo uuid := privado.yo(); v_resp uuid; v_periodo uuid; v_id uuid; v_tipo uuid; v_prog uuid;
  v_nombre text := privado.texto(p_nombre, 'qué hay que hacer', 3, 200);
  v_ref text := privado.texto(p_referencia, 'la referencia', 0, 200, false);
  v_detalle text := privado.texto(p_detalle, 'el detalle', 0, 5000, false);
  v_pasos text[] := privado.pasos_validos(p_pasos);
begin
  if not privado.estoy_en_area(p_area) then
    raise exception 'No estás en esa área.' using errcode = '42501';
  end if;
  if p_peso is null or p_peso not in (1, 2, 3, 5) then
    raise exception 'Elegí el peso de la tarea (1, 2, 3 o 5 puntos).' using errcode = '22023';
  end if;
  if coalesce(p_origen, 'suelta') not in ('suelta', 'pedido', 'anotador') then
    raise exception 'Origen no válido para una tarea nueva.' using errcode = '22023';
  end if;
  perform privado.validar_ubicacion(p_empresa, null, null);
  v_resp := coalesce(p_responsable, v_yo);
  if v_resp <> v_yo and not privado.puede_gestionar_tarea(p_area, v_resp) then
    raise exception 'Solo podés asignar tareas a tu equipo.' using errcode = '42501';
  end if;
  perform privado.exigir_en_area(v_resp, p_area, 'El responsable');
  v_periodo := privado.periodo_actual(p_area);
  if v_periodo is null then
    raise exception 'No hay un mes abierto en el área.';
  end if;

  if not coalesce(p_repite, false) then
    insert into public.tareas (periodo_id, area_id, nombre, detalle, empresa_id, responsable_id, peso, vence_el, origen, creada_por)
    values (v_periodo, p_area, v_nombre, v_detalle, p_empresa, v_resp, p_peso,
            privado.validar_vence(p_vence_el, v_periodo), coalesce(p_origen, 'suelta'), v_yo)
    returning id into v_id;
    insert into public.tareas_pasos (tarea_id, orden, texto)
    select v_id, o, x from unnest(v_pasos) with ordinality as u(x, o);
    return v_id;
  end if;

  if p_dia is not null and p_dia not between 1 and 31 then
    raise exception 'El día del mes va del 1 al 31.' using errcode = '22023';
  end if;
  select id into v_tipo from public.tareas_tipo where area_id = p_area and privado.clave_nombre(nombre) = privado.clave_nombre(v_nombre)
  order by activa desc limit 1;
  if v_tipo is null then
    insert into public.tareas_tipo (area_id, nombre, peso) values (p_area, v_nombre, p_peso) returning id into v_tipo;
  elsif not (select activa from public.tareas_tipo where id = v_tipo) then
    if privado.rol_en_area(p_area) not in ('jefe', 'supervisor') then
      raise exception 'Esa tarea está dada de baja en el catálogo: la vuelve a habilitar tu jefe o tu supervisor.' using errcode = '42501';
    end if;
    update public.tareas_tipo set activa = true where id = v_tipo;
  end if;
  if not exists (select 1 from public.tareas_tipo_pasos where tarea_tipo_id = v_tipo) then
    insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto)
    select v_tipo, o, x from unnest(v_pasos) with ordinality as u(x, o);
  end if;
  if exists (select 1 from public.programaciones pr
             where pr.tarea_tipo_id = v_tipo and pr.activa and pr.responsable_id = v_resp
               and pr.empresa_id is not distinct from p_empresa
               and privado.clave_nombre(coalesce(pr.referencia, '')) = privado.clave_nombre(coalesce(v_ref, ''))) then
    raise exception 'Esa tarea ya se repite todos los meses para esa persona y empresa.';
  end if;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, peso, referencia)
  values (v_tipo, p_empresa, v_resp, case when p_dia is null then 'sin_fecha'::public.regla_fecha else 'dia_fijo' end,
          p_dia, p_peso, v_ref)
  returning id into v_prog;
  v_id := privado.crear_tarea_de_programacion(v_prog, v_periodo, v_yo);
  if v_detalle is not null then
    update public.tareas set detalle = v_detalle where id = v_id;
  end if;
  -- Si la crea un empleado, el superior se entera para revisarla en el catálogo.
  if privado.rol_en_area(p_area) = 'empleado' then
    insert into public.avisos (persona_id, motivo, tarea_id)
    select s, privado.nombre_persona(v_yo) || ' sumó una tarea que se repite todos los meses: «'
              || v_nombre || coalesce(' · ' || v_ref, '') || '»', v_id
    from privado.superiores_de(v_yo, p_area) s;
  end if;
  return v_id;
end $$;

revoke all on function privado.validar_nombre_catalogo() from public, anon, authenticated;
-- El índice la usa al guardar, así que la ejecuta quien edita el catálogo (solo normaliza un texto).
revoke all on function privado.clave_nombre(text) from public, anon;
grant execute on function privado.clave_nombre(text) to authenticated;
