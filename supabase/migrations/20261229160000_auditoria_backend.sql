-- 0012 · Auditoría del backend (29/12/2026)
-- Pruebas en supabase/tests/02_pruebas_auditoria_backend.sql: cada una fallaba antes de esta migración.
--  1. Ciclos de jefe directo: si el supervisor pasaba a depender de su empleado, el empleado
--     gestionaba a su propio supervisor y a todo el equipo (anular, reasignar, reabrir).
--  2. El equipo de un supervisor cruzaba áreas: veía y gestionaba las tareas que su colaborador
--     tiene en otra área. Lo mismo un reemplazo. Ahora el equipo y el reemplazo valen dentro del área.
--  3. Una tarea con doble firma y sin revisor se terminaba sin revisión: ahora la revisa el superior.
--  4. Al pedir revisión, el responsable podía cambiar al revisor asignado.
--  5. Un mes viejo (o lejano) abierto desde la pantalla frenaba el cierre automático de todos los
--     meses siguientes; y un mes anterior a uno cerrado quedaba sin poder cerrarse nunca.
--  6. Si el cierre automático de un área fallaba, no se enteraba nadie: ahora avisa a los jefes.
--  7. Cargar o borrar un feriado no corregía los vencimientos de las tareas del mes abierto.
--  8. Se podía asignar una tarea, una programación, un revisor o un traspaso a alguien de otra área.
--  9. Un empleado reactivaba una definición que el jefe había dado de baja (ej.: CISA o Mercado Pago).
-- 10. Carrera en el cierre: una tarea que se terminaba justo mientras cerraba el mes quedaba terminada
--     en su mes y además copiada sin terminar al mes siguiente. El cierre ahora bloquea las tareas.
-- 11. Rendimiento: con 300 personas y 24.000 tareas en el mes, leer el tablero tardaba 5 s (jefe) y
--     45 s (supervisor y empleado), más que el límite de 8 s de la API. La regla de quién ve qué
--     se calcula ahora una vez por consulta y no tarea por tarea.

-- Vigencia de una membresía hoy (una sola definición).
create or replace function privado.membresia_vigente(p_desde date, p_hasta date) returns boolean
language sql stable set search_path = '' as $$
  select p_desde <= privado.hoy() and (p_hasta is null or p_hasta >= privado.hoy())
$$;

-- 2. Equipo por área: mis colaboradores directos e indirectos dentro de cada área.
create or replace function privado.mi_equipo_por_area() returns table (area_id uuid, persona_id uuid)
language sql stable security definer set search_path = '' as $$
  with recursive equipo(area_id, persona_id) as (
    select m.area_id, m.persona_id from public.membresias m
    where m.jefe_directo_id = privado.persona_actual() and privado.membresia_vigente(m.desde, m.hasta)
    union
    select m.area_id, m.persona_id from public.membresias m
    join equipo e on m.jefe_directo_id = e.persona_id and m.area_id = e.area_id
    where privado.membresia_vigente(m.desde, m.hasta)
  )
  select area_id, persona_id from equipo
$$;

create or replace function privado.mi_equipo_en(p_area uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.persona_id from privado.mi_equipo_por_area() e where e.area_id = p_area
$$;

-- Toda la gente a cargo (para ausencias y traspasos, que son de la persona y no de un área).
create or replace function privado.mi_equipo() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct e.persona_id from privado.mi_equipo_por_area() e
$$;

-- Áreas donde estoy y áreas que dirijo (con "ve todas las áreas", todas).
create or replace function privado.mis_areas() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.areas a
  where exists (select 1 from public.personas p where p.auth_user_id = auth.uid() and p.activa and p.ve_todas_las_areas)
  union
  select m.area_id from public.membresias m join public.personas p on p.id = m.persona_id
  where p.auth_user_id = auth.uid() and p.activa and privado.membresia_vigente(m.desde, m.hasta)
$$;

create or replace function privado.areas_que_dirijo() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.areas a
  where exists (select 1 from public.personas p where p.auth_user_id = auth.uid() and p.activa and p.ve_todas_las_areas)
  union
  select m.area_id from public.membresias m join public.personas p on p.id = m.persona_id
  where p.auth_user_id = auth.uid() and p.activa and m.rol = 'jefe' and privado.membresia_vigente(m.desde, m.hasta)
$$;

-- A quién cubro hoy: por ausencia (toda su cartera) o por traspaso (toda o una programación).
create or replace function privado.cubro_hoy() returns table (persona_id uuid, programacion_id uuid)
language sql stable security definer set search_path = '' as $$
  select a.persona_id, null::uuid from public.ausencias a
  where a.reemplazo_id = privado.persona_actual() and privado.hoy() between a.desde and a.hasta
  union
  select t.de_id, t.programacion_id from public.traspasos t
  where t.a_id = privado.persona_actual() and t.desde <= privado.hoy() and (t.hasta is null or t.hasta >= privado.hoy())
$$;

-- Personas de las áreas donde estoy.
create or replace function privado.personas_de_mis_areas() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.persona_id from public.membresias m
  where m.area_id in (select privado.mis_areas()) and (m.hasta is null or m.hasta >= privado.hoy())
$$;

-- Reglas de una tarea (las usan las funciones): ahora por área.
create or replace function privado.puede_ver_tarea(
  p_area uuid, p_responsable uuid, p_revisor uuid, p_programacion uuid
) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.persona_actual() is not null and (
       privado.persona_actual() in (p_responsable, p_revisor)
    or privado.es_jefe_de(p_area)
    or p_responsable in (select privado.mi_equipo_en(p_area))
    or (privado.la_cubro_hoy(p_responsable, p_programacion) and privado.estoy_en_area(p_area))
  )
$$;

create or replace function privado.puede_gestionar_tarea(p_area uuid, p_responsable uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.persona_actual() is not null and (
       privado.es_jefe_de(p_area)
    or p_responsable in (select privado.mi_equipo_en(p_area))
  )
$$;

create or replace function privado.puede_trabajar_tarea(p_area uuid, p_responsable uuid, p_programacion uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.persona_actual() = p_responsable
      or (privado.la_cubro_hoy(p_responsable, p_programacion) and privado.estoy_en_area(p_area))
      or privado.puede_gestionar_tarea(p_area, p_responsable)
$$;

-- 11. La misma regla de quién ve qué, escrita para que se calcule una vez por consulta.
drop policy ver on public.tareas;
create policy ver on public.tareas for select to authenticated using (
     responsable_id = (select privado.persona_actual())
  or revisor_id = (select privado.persona_actual())
  or area_id in (select privado.areas_que_dirijo())
  or (area_id, responsable_id) in (select e.area_id, e.persona_id from privado.mi_equipo_por_area() e)
  or (area_id in (select privado.mis_areas())
      and (responsable_id in (select c.persona_id from privado.cubro_hoy() c where c.programacion_id is null)
           or (responsable_id, programacion_id) in (select c.persona_id, c.programacion_id from privado.cubro_hoy() c
                                                    where c.programacion_id is not null)))
);

drop policy ver on public.personas;
create policy ver on public.personas for select to authenticated using (
     auth_user_id = (select auth.uid())
  or id in (select privado.personas_de_mis_areas())
  or (select privado.es_admin())
);

drop policy ver on public.membresias;
create policy ver on public.membresias for select to authenticated using (
  area_id in (select privado.mis_areas()) or (select privado.es_admin())
);

drop policy ver on public.tareas_tipo;
create policy ver on public.tareas_tipo for select to authenticated using (area_id in (select privado.mis_areas()));

drop policy ver on public.periodos;
create policy ver on public.periodos for select to authenticated using (area_id in (select privado.mis_areas()));

-- Lo que cuelga de una tarea y el historial: misma regla, calculada una vez por consulta.
do $$
declare t text;
begin
  foreach t in array array['tareas_pasos', 'conciliaciones', 'firmas', 'hallazgos', 'comentarios', 'tiempos'] loop
    execute format('drop policy ver on public.%I', t);
    execute format('create policy ver on public.%I for select to authenticated using (tarea_id in (select ta.id from public.tareas ta))', t);
  end loop;
end $$;
drop policy ver on public.historial;
create policy ver on public.historial for select to authenticated using (
     (select privado.es_admin())
  or area_id in (select privado.areas_que_dirijo())
  or tarea_id in (select ta.id from public.tareas ta)
);

-- Índices para las búsquedas que hacen estas reglas y el cierre.
create index if not exists ausencias_persona on public.ausencias (persona_id, desde, hasta);
create index if not exists traspasos_a on public.traspasos (a_id, desde);
create index if not exists programaciones_tipo on public.programaciones (tarea_tipo_id);
create index if not exists programaciones_responsable on public.programaciones (responsable_id);
create index if not exists tareas_tipo_de_tarea on public.tareas (tarea_tipo_id);
create index if not exists tareas_periodo_origen on public.tareas (periodo_origen_id) where periodo_origen_id is not null;
create index if not exists membresias_persona on public.membresias (persona_id, area_id);

-- 1. Sin ciclos de jefe directo.
create or replace function privado.validar_jefe_directo(p_persona uuid, p_area uuid, p_jefe_directo uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_jefe_directo is null then return; end if;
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

-- 8. Que alguien esté hoy en un área.
create or replace function privado.exigir_en_area(p_persona uuid, p_area uuid, p_quien text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_persona is not null and not exists (
       select 1 from public.membresias m join public.personas p on p.id = m.persona_id
       where m.persona_id = p_persona and m.area_id = p_area and p.activa and (m.hasta is null or m.hasta >= privado.hoy())) then
    raise exception '% (%) no está en el área.', p_quien, privado.nombre_persona(p_persona) using errcode = '42501';
  end if;
end $$;

create or replace function privado.validar_programacion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_area uuid;
begin
  select tt.area_id into v_area from public.tareas_tipo tt where tt.id = new.tarea_tipo_id;
  if tg_op = 'INSERT' or new.responsable_id is distinct from old.responsable_id or new.tarea_tipo_id is distinct from old.tarea_tipo_id then
    perform privado.exigir_en_area(new.responsable_id, v_area, 'El responsable');
  end if;
  if tg_op = 'INSERT' or new.revisor_id is distinct from old.revisor_id or new.tarea_tipo_id is distinct from old.tarea_tipo_id then
    perform privado.exigir_en_area(new.revisor_id, v_area, 'El revisor');
  end if;
  return new;
end $$;
create trigger validar_programacion before insert or update on public.programaciones
  for each row execute function privado.validar_programacion();

create or replace function privado.validar_traspaso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.membresias m1 join public.membresias m2 on m2.area_id = m1.area_id
                 join public.personas p on p.id = m2.persona_id and p.activa
                 where m1.persona_id = new.de_id and m2.persona_id = new.a_id
                   and (m1.hasta is null or m1.hasta >= new.desde) and (m2.hasta is null or m2.hasta >= new.desde)) then
    raise exception 'El traspaso tiene que ser a alguien de la misma área.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger validar_traspaso before insert or update on public.traspasos
  for each row execute function privado.validar_traspaso();

-- 7. Feriados: recalculan los vencimientos de las tareas programadas abiertas de los meses abiertos.
create or replace function privado.recalcular_por_feriado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.tareas ta set vence_el = privado.calcular_vence(ta.programacion_id, ta.periodo_id)
  from public.periodos pe
  where pe.id = ta.periodo_id and pe.estado = 'abierto' and ta.origen = 'programada'
    and ta.programacion_id is not null and ta.estado not in ('terminada', 'anulada')
    and ta.vence_el is distinct from privado.calcular_vence(ta.programacion_id, ta.periodo_id);
  return null;
end $$;
create trigger recalcular_por_feriado after insert or update or delete on public.feriados
  for each statement execute function privado.recalcular_por_feriado();

-- 3. Doble firma sin revisor: la revisa el superior.
create or replace function privado.cerrar_tarea(t public.tareas, p_resultado public.resultado_tarea, p_motivo text) returns public.estado_tarea
language plpgsql security definer set search_path = '' as $$
declare v_estado public.estado_tarea; v_rev uuid; v_yo uuid := privado.persona_actual();
begin
  -- Doble firma sin revisor cargado: la revisa el superior del responsable (antes se terminaba sin revisión).
  if t.doble_firma and t.revisor_id is null then
    v_rev := coalesce(
      (select s from privado.superiores_de(t.responsable_id, t.area_id) s where s is distinct from v_yo limit 1),
      (select m.persona_id from public.membresias m join public.personas p on p.id = m.persona_id and p.activa
       where m.area_id = t.area_id and m.rol = 'jefe' and m.hasta is null
         and m.persona_id <> t.responsable_id and m.persona_id is distinct from v_yo
       order by m.desde limit 1));
    if v_rev is null then
      raise exception 'Esta tarea lleva doble firma y no hay quién la revise: pedile al jefe que cargue un revisor.';
    end if;
    update public.tareas set revisor_id = v_rev where id = t.id;
    t.revisor_id := v_rev;
  end if;
  v_estado := case when t.doble_firma and t.revisor_id is not null then 'en_revision' else 'terminada' end;
  update public.tareas set
    estado = v_estado,
    resultado = p_resultado,
    motivo_en_cero = case when p_resultado = 'en_cero' then trim(p_motivo) end,
    esperando_a = null, esperando_desde = null,
    terminada_el = case when v_estado = 'terminada' then now() end,
    terminada_por = case when v_estado = 'terminada' then privado.persona_actual() end
  where id = t.id;
  if t.doble_firma then
    insert into public.firmas (tarea_id, persona_id, tipo) values (t.id, privado.persona_actual(), 'preparo');
  end if;
  if v_estado = 'en_revision' and t.revisor_id is distinct from privado.persona_actual() then
    insert into public.avisos (persona_id, motivo, tarea_id)
    values (t.revisor_id, privado.nombre_persona(privado.persona_actual()) || ' te pasó a revisión «' || t.nombre || '»', t.id);
  end if;
  update public.tiempos set fin = now() where tarea_id = t.id and fin is null;
  return v_estado;
end $$;

-- 4. Pedir revisión respeta al revisor asignado.
create or replace function public.pedir_revision(p_tarea uuid, p_revisor uuid default null) returns public.estado_tarea
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; v_rev uuid;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea ya está en revisión.';
  end if;
  perform privado.exigir_para_terminar(t);
  if t.revisor_id is not null and p_revisor is not null and p_revisor <> t.revisor_id
     and not privado.puede_gestionar_tarea(t.area_id, t.responsable_id) then
    raise exception 'Esta tarea ya tiene revisor asignado (%): lo cambia el jefe o el supervisor.', privado.nombre_persona(t.revisor_id)
      using errcode = '42501';
  end if;
  v_rev := coalesce(p_revisor, t.revisor_id,
                    (select s from privado.superiores_de(t.responsable_id, t.area_id) s limit 1));
  if v_rev is null then
    raise exception 'No hay a quién pedirle la revisión: la persona no tiene jefe directo ni hay otro jefe en el área.';
  end if;
  if v_rev = t.responsable_id then
    raise exception 'Quien hace la tarea no la puede revisar.';
  end if;
  if not exists (select 1 from public.membresias m join public.personas p on p.id = m.persona_id
                 where m.persona_id = v_rev and m.area_id = t.area_id and m.hasta is null and p.activa) then
    raise exception 'Quien revisa tiene que estar en el área.';
  end if;
  update public.tareas set doble_firma = true, revisor_id = v_rev where id = t.id returning * into t;
  return privado.cerrar_tarea(t, 'con_movimiento', null);
end $$;

-- 5. Abrir meses solo donde corresponde.
create or replace function privado.generar_periodo_interno(p_area uuid, p_anio int, p_mes int) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_periodo public.periodos; pr record; v_creadas int := 0;
begin
  -- Nunca un mes anterior a uno ya cerrado: no se podría cerrar nunca (su mes siguiente está cerrado).
  if not exists (select 1 from public.periodos where area_id = p_area and anio = p_anio and mes = p_mes)
     and exists (select 1 from public.periodos pe where pe.area_id = p_area and pe.estado = 'cerrado'
                 and (pe.anio, pe.mes) > (p_anio, p_mes)) then
    raise exception 'No se puede abrir %: ya hay un mes posterior cerrado.', privado.nombre_mes(p_anio, p_mes);
  end if;
  insert into public.periodos (area_id, anio, mes) values (p_area, p_anio, p_mes)
  on conflict (area_id, anio, mes) do nothing;
  select * into v_periodo from public.periodos where area_id = p_area and anio = p_anio and mes = p_mes for update;
  if v_periodo.estado = 'cerrado' then
    raise exception 'El mes % ya está cerrado.', privado.nombre_mes(p_anio, p_mes);
  end if;
  for pr in
    select p.id from public.programaciones p
    join public.tareas_tipo tt on tt.id = p.tarea_tipo_id
    where tt.area_id = p_area and tt.activa and p.activa
      and (p.meses is null or p_mes::smallint = any(p.meses))
  loop
    if privado.crear_tarea_de_programacion(pr.id, v_periodo.id) is not null then
      v_creadas := v_creadas + 1;
    end if;
  end loop;
  return v_creadas;
end $$;

-- Desde la pantalla (jefe o administrador) solo se abre el mes actual o el siguiente: un mes viejo
-- abierto por error frenaba el cierre automático de todos los meses siguientes. El cierre y la
-- apertura automática usan la versión interna, que no tiene ese límite.
create or replace function public.generar_periodo(p_area uuid, p_anio int, p_mes int) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
      raise exception 'Solo el jefe del área abre un mes.' using errcode = '42501';
    end if;
    if make_date(p_anio, p_mes, 1) not in
         (date_trunc('month', privado.hoy())::date, (date_trunc('month', privado.hoy()) + interval '1 month')::date) then
      raise exception 'Solo se puede abrir el mes actual o el siguiente.';
    end if;
  end if;
  return privado.generar_periodo_interno(p_area, p_anio, p_mes);
end $$;

-- 6. El cierre automático avisa si falla.
create or replace function public.cerrar_meses_vencidos() returns integer
language plpgsql security definer set search_path = '' as $$
declare p record; v_total int := 0; v_fallidas uuid[] := '{}';
begin
  for p in select pe.id, pe.area_id, pe.anio, pe.mes from public.periodos pe join public.areas a on a.id = pe.area_id
           where a.activa and pe.estado = 'abierto'
             and make_date(pe.anio, pe.mes, 1) + interval '1 month' <= privado.hoy()
           order by pe.area_id, pe.anio, pe.mes loop
    continue when p.area_id = any(v_fallidas);
    begin
      v_total := v_total + privado.cerrar_periodo_interno(p.id, null);
    exception when others then
      v_fallidas := v_fallidas || p.area_id;
      raise warning 'No se pudo cerrar % del área %: %', privado.nombre_mes(p.anio, p.mes), p.area_id, sqlerrm;
      -- Que no falle en silencio: aviso a los jefes del área (o a los administradores si no hay jefe),
      -- una sola vez mientras no lo lean.
      insert into public.avisos (persona_id, motivo)
      select x.id, 'No se pudo cerrar ' || privado.nombre_mes(p.anio, p.mes) || ' solo: ' || sqlerrm
      from (select m.persona_id as id from public.membresias m join public.personas pp on pp.id = m.persona_id and pp.activa
            where m.area_id = p.area_id and m.rol = 'jefe' and m.hasta is null
            union
            select pp.id from public.personas pp
            where pp.es_admin and pp.activa
              and not exists (select 1 from public.membresias m join public.personas q on q.id = m.persona_id and q.activa
                              where m.area_id = p.area_id and m.rol = 'jefe' and m.hasta is null)) x
      where not exists (select 1 from public.avisos av where av.persona_id = x.id and av.leido_el is null
                        and av.motivo like 'No se pudo cerrar ' || privado.nombre_mes(p.anio, p.mes) || ' solo:%');
    end;
  end loop;
  return v_total;
end $$;

-- 8 y 9. Tarea nueva: responsable del área; un empleado no reactiva definiciones dadas de baja.
create or replace function public.crear_tarea(
  p_area uuid, p_nombre text, p_peso smallint, p_repite boolean default false, p_pasos text[] default null,
  p_responsable uuid default null, p_empresa uuid default null, p_vence_el date default null,
  p_dia smallint default null, p_detalle text default null, p_referencia text default null,
  p_origen public.origen_tarea default 'suelta'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.yo(); v_resp uuid; v_periodo uuid; v_id uuid; v_tipo uuid; v_prog uuid;
  v_nombre text := trim(coalesce(p_nombre, '')); v_ref text := nullif(trim(coalesce(p_referencia, '')), '');
  v_pasos text[];
begin
  if not privado.estoy_en_area(p_area) then
    raise exception 'No estás en esa área.' using errcode = '42501';
  end if;
  if length(v_nombre) < 3 then
    raise exception 'Escribí qué hay que hacer.';
  end if;
  if p_peso is null or p_peso not in (1, 2, 3, 5) then
    raise exception 'Elegí el peso de la tarea (1, 2, 3 o 5 puntos).';
  end if;
  if p_origen not in ('suelta', 'pedido', 'anotador') then
    raise exception 'Origen no válido para una tarea nueva.';
  end if;
  v_resp := coalesce(p_responsable, v_yo);
  if v_resp <> v_yo and not privado.puede_gestionar_tarea(p_area, v_resp) then
    raise exception 'Solo podés asignar tareas a tu equipo.' using errcode = '42501';
  end if;
  perform privado.exigir_en_area(v_resp, p_area, 'El responsable');
  v_periodo := privado.periodo_actual(p_area);
  if v_periodo is null then
    raise exception 'No hay un mes abierto en el área.';
  end if;
  select coalesce(array_agg(trim(x) order by o), '{}') into v_pasos
  from unnest(coalesce(p_pasos, '{}'::text[])) with ordinality as u(x, o)
  where length(trim(x)) > 0;

  if not coalesce(p_repite, false) then
    insert into public.tareas (periodo_id, area_id, nombre, detalle, empresa_id, responsable_id, peso, vence_el, origen, creada_por)
    values (v_periodo, p_area, v_nombre, nullif(trim(coalesce(p_detalle, '')), ''), p_empresa, v_resp, p_peso,
            p_vence_el, p_origen, v_yo)
    returning id into v_id;
    insert into public.tareas_pasos (tarea_id, orden, texto)
    select v_id, o, x from unnest(v_pasos) with ordinality as u(x, o);
    return v_id;
  end if;

  if p_dia is not null and p_dia not between 1 and 31 then
    raise exception 'El día del mes va del 1 al 31.';
  end if;
  select id into v_tipo from public.tareas_tipo where area_id = p_area and lower(nombre) = lower(v_nombre)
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
               and lower(coalesce(pr.referencia, '')) = lower(coalesce(v_ref, ''))) then
    raise exception 'Esa tarea ya se repite todos los meses para esa persona y empresa.';
  end if;
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, peso, referencia)
  values (v_tipo, p_empresa, v_resp, case when p_dia is null then 'sin_fecha'::public.regla_fecha else 'dia_fijo' end,
          p_dia, p_peso, v_ref)
  returning id into v_prog;
  v_id := privado.crear_tarea_de_programacion(v_prog, v_periodo, v_yo);
  if nullif(trim(coalesce(p_detalle, '')), '') is not null then
    update public.tareas set detalle = trim(p_detalle) where id = v_id;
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

create or replace function public.crear_tarea_suelta(
  p_area uuid, p_nombre text, p_responsable uuid default null, p_vence_el date default null,
  p_detalle text default null, p_empresa uuid default null, p_sucursal uuid default null,
  p_unidad uuid default null, p_peso smallint default 1, p_origen public.origen_tarea default 'suelta'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.yo(); v_resp uuid; v_periodo uuid; v_id uuid;
begin
  if not privado.estoy_en_area(p_area) then
    raise exception 'No estás en esa área.' using errcode = '42501';
  end if;
  if p_origen not in ('suelta', 'pedido', 'anotador') then
    raise exception 'Origen no válido para una tarea suelta.';
  end if;
  v_resp := coalesce(p_responsable, v_yo);
  if v_resp <> v_yo and not privado.puede_gestionar_tarea(p_area, v_resp) then
    raise exception 'Solo podés asignar tareas a tu equipo.' using errcode = '42501';
  end if;
  perform privado.exigir_en_area(v_resp, p_area, 'El responsable');
  v_periodo := privado.periodo_actual(p_area);
  if v_periodo is null then
    raise exception 'No hay un mes abierto en el área.';
  end if;
  insert into public.tareas (periodo_id, area_id, nombre, detalle, empresa_id, sucursal_id, unidad_id,
                             responsable_id, peso, vence_el, origen, creada_por)
  values (v_periodo, p_area, trim(p_nombre), p_detalle, p_empresa, p_sucursal, p_unidad,
          v_resp, coalesce(p_peso, 1), p_vence_el, p_origen, v_yo)
  returning id into v_id;
  return v_id;
end $$;

-- 2. Reasignar y fijar peso: dentro del equipo del área.
create or replace function public.reasignar_tarea(p_tarea uuid, p_responsable uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_gestion(t);
  if not exists (select 1 from public.membresias m join public.personas p on p.id = m.persona_id
                 where m.persona_id = p_responsable and m.area_id = t.area_id and p.activa
                   and (m.hasta is null or m.hasta >= privado.hoy())) then
    raise exception 'La persona no está en el área.';
  end if;
  if not privado.es_jefe_de(t.area_id)
     and p_responsable <> privado.persona_actual()
     and p_responsable not in (select privado.mi_equipo_en(t.area_id)) then
    raise exception 'Solo podés reasignar dentro de tu equipo.' using errcode = '42501';
  end if;
  update public.tareas set responsable_id = p_responsable where id = t.id;
end $$;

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
  update public.programaciones set peso = coalesce(p_peso, peso), minutos_estandar = coalesce(p_minutos, minutos_estandar)
  where id = pr.id;
  if p_peso is not null then
    update public.tareas ta set peso = p_peso
    from public.periodos pe
    where ta.programacion_id = pr.id and pe.id = ta.periodo_id and pe.estado = 'abierto'
      and ta.estado in ('pendiente', 'en_curso', 'esperando') and ta.peso <> p_peso;
  end if;
end $$;

-- 10. Cierre que bloquea las tareas antes de copiarlas.
create or replace function privado.cerrar_periodo_interno(p_periodo uuid, p_por uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  pe public.periodos; v_sig_anio int; v_sig_mes int; v_sig uuid; v_autor uuid;
  t public.tareas; v_nueva uuid; v_pasadas int := 0; v_origen uuid; v_anterior record;
begin
  select * into pe from public.periodos where id = p_periodo for update;
  if not found then
    raise exception 'No existe el mes.';
  end if;
  if pe.estado = 'cerrado' then
    raise exception 'El mes ya está cerrado.';
  end if;
  v_sig_anio := case when pe.mes = 12 then pe.anio + 1 else pe.anio end;
  v_sig_mes := case when pe.mes = 12 then 1 else pe.mes + 1 end;
  -- El mes tiene que haber terminado: lo que no se termina al último día pasa al mes siguiente.
  if privado.hoy() < make_date(v_sig_anio, v_sig_mes, 1) then
    raise exception '% todavía no terminó: se puede cerrar desde el %.', initcap(privado.nombre_mes(pe.anio, pe.mes)),
      to_char(make_date(v_sig_anio, v_sig_mes, 1), 'DD/MM/YYYY');
  end if;
  -- Se cierra en orden: primero el mes más viejo que siga abierto.
  select p.anio, p.mes into v_anterior from public.periodos p
  where p.area_id = pe.area_id and p.estado = 'abierto' and (p.anio, p.mes) < (pe.anio, pe.mes)
  order by p.anio, p.mes limit 1;
  if found then
    raise exception 'Primero hay que cerrar %.', privado.nombre_mes(v_anterior.anio, v_anterior.mes);
  end if;

  perform privado.generar_periodo_interno(pe.area_id, v_sig_anio, v_sig_mes);
  select id into v_sig from public.periodos where area_id = pe.area_id and anio = v_sig_anio and mes = v_sig_mes;
  -- Quien firma el comentario de la tarea que pasa: quien cierra o, si se cerró solo, el jefe del área.
  v_autor := coalesce(p_por, (select m.persona_id from public.membresias m join public.personas p on p.id = m.persona_id
                              where m.area_id = pe.area_id and m.rol = 'jefe' and m.hasta is null and p.activa
                              order by m.desde limit 1));

  update public.tiempos ti set fin = now()
  from public.tareas ta where ta.id = ti.tarea_id and ta.periodo_id = pe.id and ti.fin is null;

  -- Se bloquean las tareas antes de copiarlas: si alguien la está terminando en ese momento,
  -- el cierre espera y ya no la pasa (antes quedaba terminada en su mes y también copiada al siguiente).
  for t in select * from public.tareas where periodo_id = pe.id and estado not in ('terminada', 'anulada')
           order by creada_el for update loop
    v_origen := coalesce(t.periodo_origen_id, t.periodo_id);
    insert into public.tareas (periodo_id, area_id, tarea_tipo_id, programacion_id, nombre, detalle, tipo,
                               empresa_id, sucursal_id, unidad_id, responsable_id, revisor_id, peso, urgente,
                               doble_firma, permite_en_cero, ruta_papel, estado, resultado, motivo_en_cero,
                               vence_el, origen, tarea_origen_id, periodo_origen_id, esperando_a, esperando_desde,
                               iniciada_el, creada_por)
    values (v_sig, pe.area_id, t.tarea_tipo_id, t.programacion_id, t.nombre, t.detalle, t.tipo,
            t.empresa_id, t.sucursal_id, t.unidad_id, t.responsable_id, t.revisor_id, t.peso, t.urgente,
            t.doble_firma, t.permite_en_cero, t.ruta_papel,
            t.estado, -- pendiente, en curso, esperando o en revisión: sigue igual
            case when t.estado = 'en_revision' then t.resultado end,
            case when t.estado = 'en_revision' then t.motivo_en_cero end,
            t.vence_el, 'pasada_mes_anterior', t.id, v_origen,
            case when t.estado = 'esperando' then t.esperando_a end,
            case when t.estado = 'esperando' then t.esperando_desde end,
            t.iniciada_el, p_por)
    returning id into v_nueva;

    insert into public.tareas_pasos (tarea_id, orden, texto, es_control, pide_respaldo, hecho, hecho_por, hecho_el, ruta_respaldo)
    select v_nueva, s.orden, s.texto, s.es_control, s.pide_respaldo, s.hecho, s.hecho_por, s.hecho_el, s.ruta_respaldo
    from public.tareas_pasos s where s.tarea_id = t.id;
    insert into public.conciliaciones (tarea_id, saldo_libros, saldo_otra_fuente, explicacion)
    select v_nueva, c.saldo_libros, c.saldo_otra_fuente, c.explicacion
    from public.conciliaciones c where c.tarea_id = t.id;
    -- La firma de quien la preparó sigue valiendo para la revisión pendiente.
    if t.estado = 'en_revision' then
      insert into public.firmas (tarea_id, persona_id, tipo, firmada_el)
      select v_nueva, f.persona_id, f.tipo, f.firmada_el from public.firmas f where f.tarea_id = t.id;
    end if;
    if v_autor is not null then
      insert into public.comentarios (tarea_id, autor_id, texto)
      select v_nueva, v_autor, 'Viene sin terminar de ' || privado.nombre_mes(o.anio, o.mes)
             || '. Cuando la termines, cuenta para ' || privado.nombre_mes(o.anio, o.mes)
             || '. Los comentarios anteriores quedan en la tarea original.'
      from public.periodos o where o.id = v_origen;
    end if;
    v_pasadas := v_pasadas + 1;
  end loop;

  update public.tareas set estado_al_cierre = estado where periodo_id = pe.id;
  update public.periodos set estado = 'cerrado', cerrado_el = now(), cerrado_por = p_por where id = pe.id;
  return v_pasadas;
end $$;

create or replace function public.guardar_checklist(p_tarea_tipo uuid, p_pasos text[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare tt public.tareas_tipo; v_pasos text[]; v_n int := 0;
begin
  select * into tt from public.tareas_tipo where id = p_tarea_tipo for update;
  if not found or not (privado.es_admin() or privado.rol_en_area(tt.area_id) in ('jefe', 'supervisor')) then
    raise exception 'Solo el jefe o un supervisor del área cambian el checklist.' using errcode = '42501';
  end if;
  select coalesce(array_agg(trim(u.x) order by u.ord), '{}') into v_pasos
  from unnest(coalesce(p_pasos, '{}')) with ordinality as u(x, ord) where length(trim(coalesce(u.x, ''))) > 0;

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

-- Permisos.
revoke all on all functions in schema privado from public, anon;
grant execute on all functions in schema privado to authenticated, service_role;
revoke all on function privado.validar_ausencia(), privado.validar_programacion(), privado.validar_traspaso(),
  privado.recalcular_por_feriado() from authenticated;
revoke all on function privado.cerrar_periodo_interno(uuid, uuid), privado.generar_periodo_interno(uuid, int, int) from public, anon, authenticated;
grant execute on function privado.cerrar_periodo_interno(uuid, uuid), privado.generar_periodo_interno(uuid, int, int) to service_role;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname not in ('abrir_meses_automatico', 'cerrar_meses_vencidos') loop
    execute format('revoke all on function %s from public, anon', f.firma);
    execute format('grant execute on function %s to authenticated, service_role', f.firma);
  end loop;
end $$;
revoke all on function public.cerrar_meses_vencidos() from public, anon, authenticated;
grant execute on function public.cerrar_meses_vencidos() to service_role;
revoke all on function public.abrir_meses_automatico() from public, anon, authenticated;
grant execute on function public.abrir_meses_automatico() to service_role;
