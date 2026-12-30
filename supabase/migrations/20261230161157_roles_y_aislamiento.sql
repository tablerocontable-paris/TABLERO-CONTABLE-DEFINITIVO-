-- Roles, permisos y aislamiento entre áreas (revisión del 30/12/2026, punto 3).
--
-- Causa común de las tres primeras fallas: `privado.rol_en_area(area)` devuelve null cuando la persona no está
-- en esa área. En un `if not (... or rol_en_area(x) in (...))` el null hace que toda la condición quede en null,
-- y plpgsql trata un `if null` como falso: el control no corta y la acción sigue. En las reglas por fila (RLS)
-- no pasa, porque ahí null cuenta como "no". Acá se cubre cada caso con coalesce.

-- 1. Checklist del catálogo: un jefe o supervisor de otra área no lo puede pisar ---------------------------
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
        and not exists (select 1 from public.tareas_pasos s where s.tarea_id = t.id)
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

-- 2. Tareas que toma un reemplazo: una ausencia sin reemplazo cargado ya no la ve cualquiera -----------------
create or replace function public.tareas_de_ausencia(p_ausencia uuid)
returns table (origen text, tarea_id uuid, nombre text, empresa_id uuid, fecha date, estado text, peso smallint)
language plpgsql stable security definer set search_path = '' as $$
declare a public.ausencias; v_yo uuid := privado.persona_actual();
begin
  select * into a from public.ausencias where id = p_ausencia;
  if a.id is null or v_yo is null
     or not coalesce(a.persona_id = v_yo or a.reemplazo_id = v_yo or privado.gestiono_persona(a.persona_id), false) then
    raise exception 'No encontramos esa ausencia o no la podés ver.' using errcode = '42501';
  end if;
  return query select * from privado.tareas_de_ausencia(p_ausencia) x order by x.fecha nulls first, x.nombre;
end $$;

-- 3. Pedidos: solo el jefe o el supervisor del área que recibe lo carga a nombre de otro o desde otra área ----
create or replace function privado.validar_pedido() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_gestor boolean := coalesce(privado.rol_en_area(new.area_destino_id) in ('jefe', 'supervisor'), false)
                            or privado.es_admin();
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.areas a where a.id = new.area_destino_id and a.activa) then
      raise exception 'El área que recibe el pedido no existe o está dada de baja.' using errcode = '23514';
    end if;
    if new.area_origen_id is not null and not v_gestor and not privado.estoy_en_area(new.area_origen_id) then
      raise exception 'Solo podés cargar pedidos desde tus áreas.' using errcode = '42501';
    end if;
    if new.pedido_por_id is not null and new.pedido_por_id is distinct from new.creado_por and not v_gestor then
      raise exception 'Solo el jefe o el supervisor del área carga un pedido a nombre de otra persona.' using errcode = '42501';
    end if;
  elsif new.tarea_id is distinct from old.tarea_id and new.tarea_id is not null then
    if not exists (select 1 from public.tareas ta where ta.id = new.tarea_id and ta.area_id = new.area_destino_id) then
      raise exception 'La tarea tiene que ser del área que recibió el pedido.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

-- 4. Peso de una tarea mensual: mismo control, sin depender de que haya responsable --------------------------
create or replace function public.fijar_peso(p_programacion uuid, p_peso smallint, p_minutos integer default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.yo(); pr public.programaciones; v_area uuid;
begin
  select * into pr from public.programaciones where id = p_programacion;
  select tt.area_id into v_area from public.tareas_tipo tt where tt.id = pr.tarea_tipo_id;
  if v_area is null then
    raise exception 'No existe esa tarea.';
  end if;
  if not coalesce(privado.es_jefe_de(v_area)
          or (privado.rol_en_area(v_area) = 'supervisor'
              and (pr.responsable_id = v_yo or pr.responsable_id in (select privado.mi_equipo_en(v_area)))), false) then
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

-- 5. Dependencias del catálogo: una tarea solo depende de otra de su misma área -----------------------------
create or replace function privado.validar_dependencia() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select area_id from public.tareas_tipo where id = new.tarea_tipo_id)
     is distinct from (select area_id from public.tareas_tipo where id = new.depende_de_id) then
    raise exception 'Una tarea solo puede depender de otra de su misma área.' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function privado.validar_dependencia() from public, anon;
grant execute on function privado.validar_dependencia() to authenticated, service_role;
create trigger validar_dependencia before insert or update on public.dependencias
  for each row execute function privado.validar_dependencia();
