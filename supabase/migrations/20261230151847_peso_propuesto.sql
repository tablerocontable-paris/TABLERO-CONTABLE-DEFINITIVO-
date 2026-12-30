-- Peso propuesto (30/12/2026, decisión de vale): cuando un empleado crea una tarea que se repite todos los meses,
-- el peso que elige queda como propuesta hasta que el jefe del área o su supervisor lo confirme.
-- Mientras tanto la tarea lleva el peso de la definición del catálogo (1 si la definición es nueva).
-- Jefe y supervisor siguen aplicando el peso directo. Las tareas de una sola vez no cambian.
-- Prueba: supabase/tests/13_pruebas_peso_propuesto.sql.

alter table public.programaciones
  add column peso_propuesto smallint check (peso_propuesto in (1, 2, 3, 5)),
  add column peso_propuesto_por uuid references public.personas(id);
comment on column public.programaciones.peso_propuesto is
  'Peso que propuso el empleado al crear la tarea mensual; se borra cuando el jefe o el supervisor fija el peso.';

create or replace function public.crear_tarea(p_area uuid, p_nombre text, p_peso smallint, p_repite boolean DEFAULT false, p_pasos text[] DEFAULT NULL::text[], p_responsable uuid DEFAULT NULL::uuid, p_empresa uuid DEFAULT NULL::uuid, p_vence_el date DEFAULT NULL::date, p_dia smallint DEFAULT NULL::smallint, p_detalle text DEFAULT NULL::text, p_referencia text DEFAULT NULL::text, p_origen origen_tarea DEFAULT 'suelta'::origen_tarea)
 returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_yo uuid := privado.yo(); v_resp uuid; v_periodo uuid; v_id uuid; v_tipo uuid; v_prog uuid;
  v_nombre text := privado.texto(p_nombre, 'qué hay que hacer', 3, 200);
  v_ref text := privado.texto(p_referencia, 'la referencia', 0, 200, false);
  v_detalle text := privado.texto(p_detalle, 'el detalle', 0, 5000, false);
  v_pasos text[] := privado.pasos_validos(p_pasos);
  v_propone boolean;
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

  -- Tarea mensual: el empleado propone el peso; jefe y supervisor lo fijan.
  v_propone := not (privado.es_jefe_de(p_area) or privado.rol_en_area(p_area) is not distinct from 'supervisor');
  if p_dia is not null and p_dia not between 1 and 31 then
    raise exception 'El día del mes va del 1 al 31.' using errcode = '22023';
  end if;
  select id into v_tipo from public.tareas_tipo where area_id = p_area and privado.clave_nombre(nombre) = privado.clave_nombre(v_nombre)
  order by activa desc limit 1;
  if v_tipo is null then
    insert into public.tareas_tipo (area_id, nombre, peso)
    values (p_area, v_nombre, case when v_propone then 1 else p_peso end) returning id into v_tipo;
  elsif not (select activa from public.tareas_tipo where id = v_tipo) then
    if v_propone then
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
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, peso, referencia,
                                     peso_propuesto, peso_propuesto_por)
  values (v_tipo, p_empresa, v_resp, case when p_dia is null then 'sin_fecha'::public.regla_fecha else 'dia_fijo' end,
          p_dia, case when v_propone then null else p_peso end, v_ref,
          case when v_propone then p_peso end, case when v_propone then v_yo end)
  returning id into v_prog;
  v_id := privado.crear_tarea_de_programacion(v_prog, v_periodo, v_yo);
  if v_detalle is not null then
    update public.tareas set detalle = v_detalle where id = v_id;
  end if;
  -- Si la crea un empleado, el superior se entera y confirma el peso en el catálogo.
  if v_propone then
    insert into public.avisos (persona_id, motivo, tarea_id)
    select s, privado.nombre_persona(v_yo) || ' sumó una tarea que se repite todos los meses: «'
              || v_nombre || coalesce(' · ' || v_ref, '') || '». Propone peso ' || p_peso
              || ': confirmalo en Catálogo e instructivos.', v_id
    from privado.superiores_de(v_yo, p_area) s;
  end if;
  return v_id;
end $$;

-- Al fijar el peso, la propuesta queda resuelta (se acepte o se elija otro).
create or replace function public.fijar_peso(p_programacion uuid, p_peso smallint, p_minutos integer default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.yo(); pr public.programaciones; v_area uuid;
begin
  select * into pr from public.programaciones where id = p_programacion;
  select tt.area_id into v_area from public.tareas_tipo tt where tt.id = pr.tarea_tipo_id;
  if v_area is null then
    raise exception 'No existe esa tarea.';
  end if;
  if not (privado.es_jefe_de(v_area)
          or (privado.rol_en_area(v_area) = 'supervisor'
              and (pr.responsable_id = v_yo or pr.responsable_id in (select privado.mi_equipo_en(v_area))))) then
    raise exception 'El peso lo fijan el jefe del área o el supervisor de la persona.' using errcode = '42501';
  end if;
  if p_peso is not null and p_peso not in (1, 2, 3, 5) then
    raise exception 'El peso va de 1, 2, 3 o 5 puntos.';
  end if;
  if p_minutos is not null and p_minutos <= 0 then
    raise exception 'Los minutos tienen que ser más que cero.';
  end if;
  update public.programaciones set peso = coalesce(p_peso, peso), minutos_estandar = coalesce(p_minutos, minutos_estandar),
         peso_propuesto = case when p_peso is not null then null else peso_propuesto end,
         peso_propuesto_por = case when p_peso is not null then null else peso_propuesto_por end
  where id = pr.id;
  if p_peso is not null then
    update public.tareas ta set peso = p_peso
    from public.periodos pe
    where ta.programacion_id = pr.id and pe.id = ta.periodo_id and pe.estado = 'abierto'
      and ta.estado in ('pendiente', 'en_curso', 'esperando') and ta.peso <> p_peso;
  end if;
end $$;
