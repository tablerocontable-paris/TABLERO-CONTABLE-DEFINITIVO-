-- 0014 · Revisión de la base de datos (29/12/2026)
-- Pruebas en supabase/tests/03_pruebas_base_de_datos.sql: cada una fallaba antes de esta migración.
--  1. Fechas en hora argentina: la base corre en UTC y "desde" de membresías y traspasos tomaba la
--     fecha UTC. Entre las 21 y las 24 de Argentina un alta quedaba vigente recién desde mañana: la
--     persona nueva no entraba a su área ni se le podían asignar tareas hasta la medianoche.
--  2. Un mes cerrado se podía volver a abrir (o cambiarle el mes) con un simple cambio en la tabla.
--     Los períodos cerrados no se reabren: ahora lo impide la base, también para las funciones.
--  3. Un hallazgo sin corregir quedaba en la tarea del mes cerrado, donde ya no se puede marcar como
--     corregido. Ahora pasa con la tarea al mes nuevo (la del mes cerrado queda como foto).
--  4. Una programación con la lista de meses vacía ({}) no se generaba nunca (vacío = todos es sin lista).
--  5. Las fechas de alta de comentarios, pedidos, mejoras, notas, ausencias, traspasos y cambios de
--     clave las mandaba la pantalla: se podía antedatar un comentario. Ahora las pone la base.
--  6. Historial: cada cambio guardaba la fila entera dos veces (~2 KB por cambio de una tarea). Con
--     300 personas eran ~250 MB por mes, la mitad del límite gratis de Supabase. Ahora un cambio guarda
--     solo los campos que cambiaron, con su antes y su después; el alta y la baja guardan la fila
--     completa. Las tablas sin id (feriados, dominios, dependencias, titulares) dicen qué fila es.
--  7. Baja y alta de la misma persona en la misma área el mismo día dejaba dos membresías vigentes
--     hasta la medianoche, con dos roles a la vez. Ahora no puede haber dos superpuestas.
--  8. El catálogo aceptaba "Conciliación X" y "conciliación x" como dos definiciones distintas.
--  9. Índices para lo que la pantalla busca por persona o por área (anotador, pedidos, mejoras,
--     accesos, avisos de una tarea).

-- 1. Fechas en hora argentina -------------------------------------------------------------
alter table public.membresias alter column desde set default (now() at time zone 'America/Argentina/Buenos_Aires')::date;
alter table public.traspasos alter column desde set default (now() at time zone 'America/Argentina/Buenos_Aires')::date;

-- 2. Un período cerrado no se reabre y nadie le cambia el área ni el mes ---------------------
create or replace function privado.periodo_inmutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.area_id <> old.area_id or new.anio <> old.anio or new.mes <> old.mes or new.abierto_el <> old.abierto_el then
    raise exception 'El área, el mes y la fecha de apertura de un período no se cambian.' using errcode = '42501';
  end if;
  if old.estado = 'cerrado' then
    raise exception 'El mes % está cerrado y no se reabre: las correcciones van como tarea anexa en el mes abierto.',
      privado.nombre_mes(old.anio, old.mes) using errcode = '42501';
  end if;
  return new;
end $$;
create trigger periodo_inmutable before update on public.periodos
  for each row execute function privado.periodo_inmutable();

-- 3. Los hallazgos sin corregir pasan con la tarea al mes siguiente --------------------------
create or replace function privado.pasar_hallazgos_pendientes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.hallazgos (tarea_id, tipo, detalle, cargado_por, cargado_el)
  select new.id, h.tipo, h.detalle, h.cargado_por, h.cargado_el
  from public.hallazgos h
  where h.tarea_id = new.tarea_origen_id and not h.corregido
  order by h.cargado_el;
  return null;
end $$;
create trigger pasar_hallazgos_pendientes after insert on public.tareas
  for each row when (new.origen = 'pasada_mes_anterior')
  execute function privado.pasar_hallazgos_pendientes();

-- 4. Lista de meses: o sin lista (todos los meses) o con al menos un mes ----------------------
alter table public.programaciones
  add constraint programaciones_meses_no_vacio check (meses is null or cardinality(meses) > 0);

-- 5. Fechas de alta que pone la base ---------------------------------------------------------
-- Al agregar, la fecha es la de ahora; al cambiar la fila, la fecha de alta no se toca.
create or replace function privado.fecha_de_alta() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new := jsonb_populate_record(new, jsonb_build_object(tg_argv[0], now()));
  else
    new := jsonb_populate_record(new, jsonb_build_object(tg_argv[0], to_jsonb(old) -> tg_argv[0]));
  end if;
  return new;
end $$;

do $$
declare r record;
begin
  for r in select * from (values ('comentarios', 'creado_el'), ('pedidos', 'creado_el'), ('mejoras', 'creada_el'),
                                 ('anotador', 'creado_el'), ('ausencias', 'creada_el'), ('traspasos', 'creado_el'),
                                 ('accesos_cambios', 'cambiado_el')) as t(tabla, columna) loop
    execute format('create trigger fecha_de_alta before insert or update on public.%I
                    for each row execute function privado.fecha_de_alta(%L)', r.tabla, r.columna);
  end loop;
end $$;

-- 6. Historial más liviano y con la fila identificada ----------------------------------------
create or replace function privado.registrar_historial() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb; v_old jsonb; v_fila jsonb; v_antes jsonb; v_despues jsonb; v_area uuid; v_tarea uuid; v_fila_id text;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_fila := coalesce(v_new, v_old);

  if tg_op = 'UPDATE' then
    -- Solo lo que cambió: antes y después de cada campo modificado.
    select jsonb_object_agg(n.key, o.value), jsonb_object_agg(n.key, n.value)
      into v_antes, v_despues
    from jsonb_each(v_new) n
    join jsonb_each(v_old) o on o.key = n.key
    where n.value is distinct from o.value;
    if v_despues is null then
      return null;
    end if;
  else
    v_antes := v_old;
    v_despues := v_new;
  end if;

  v_fila_id := coalesce(
    v_fila ->> 'id',
    case tg_table_name
      when 'feriados' then (v_fila ->> 'fecha') || '|' || (v_fila ->> 'alcance')
      when 'dominios_permitidos' then v_fila ->> 'dominio'
      when 'dependencias' then (v_fila ->> 'tarea_tipo_id') || '|' || (v_fila ->> 'depende_de_id')
      when 'accesos_titulares' then (v_fila ->> 'acceso_id') || '|' || (v_fila ->> 'persona_id')
    end,
    v_fila ->> 'tarea_id');

  v_tarea := case when tg_table_name = 'tareas' then (v_fila ->> 'id')::uuid
                  else (v_fila ->> 'tarea_id')::uuid end;
  v_area := (v_fila ->> 'area_id')::uuid;
  if v_area is null and v_tarea is not null then
    select ta.area_id into v_area from public.tareas ta where ta.id = v_tarea;
  end if;
  if v_area is null and v_fila ? 'periodo_id' then
    select pe.area_id into v_area from public.periodos pe where pe.id = (v_fila ->> 'periodo_id')::uuid;
  end if;
  if v_area is null and v_fila ? 'tarea_tipo_id' then
    select tt.area_id into v_area from public.tareas_tipo tt where tt.id = (v_fila ->> 'tarea_tipo_id')::uuid;
  end if;
  if v_area is null and v_fila ? 'acceso_id' then
    select a.area_id into v_area from public.accesos a where a.id = (v_fila ->> 'acceso_id')::uuid;
  end if;

  insert into public.historial (quien_persona_id, quien_usuario, tabla, fila_id, area_id, tarea_id, accion, antes, despues)
  values (privado.persona_actual(), auth.uid(), tg_table_name, v_fila_id, v_area, v_tarea,
          case tg_op when 'INSERT' then 'alta' when 'UPDATE' then 'cambio' else 'baja' end,
          v_antes, v_despues);
  return null;
end $$;
comment on table public.historial is 'Cada alta, cambio y baja. Alta y baja: la fila completa. Cambio (desde el 29/12/2026): solo los campos que cambiaron, con su antes y su después. Nadie lo puede editar ni borrar.';

-- 7. Una sola membresía por persona y área en cada fecha --------------------------------------
-- Alta el mismo día de una baja: la membresía anterior termina ayer (o, si había empezado hoy,
-- se reabre con el rol nuevo). Cualquier otra superposición es un error.
create or replace function privado.membresia_sin_superponer() returns trigger
language plpgsql set search_path = '' as $$
declare o public.membresias;
begin
  if tg_op = 'INSERT' then
    select * into o from public.membresias m
    where m.persona_id = new.persona_id and m.area_id = new.area_id
      and m.hasta is not null and m.hasta = new.desde and new.desde = privado.hoy()
    for update;
    if found then
      if o.desde < new.desde then
        update public.membresias set hasta = new.desde - 1 where id = o.id;
      else
        update public.membresias set hasta = new.hasta, rol = new.rol, jefe_directo_id = new.jefe_directo_id
        where id = o.id;
        return null;
      end if;
    end if;
  end if;
  select * into o from public.membresias m
  where m.persona_id = new.persona_id and m.area_id = new.area_id and m.id <> new.id
    and daterange(m.desde, m.hasta, '[]') && daterange(new.desde, new.hasta, '[]')
  limit 1;
  if found then
    raise exception 'Esa persona ya está en el área desde el % (%): no puede tener dos roles a la vez.',
      to_char(o.desde, 'DD/MM/YYYY'), o.rol using errcode = '23P01';
  end if;
  return new;
end $$;
create trigger membresia_sin_superponer before insert or update of persona_id, area_id, desde, hasta on public.membresias
  for each row execute function privado.membresia_sin_superponer();

-- 8. Catálogo: un nombre por área, sin importar mayúsculas ------------------------------------
-- (crear_tarea ya busca la definición así: "Conciliación X" y "conciliación x" son la misma).
create unique index tareas_tipo_nombre_sin_mayusculas on public.tareas_tipo (area_id, lower(nombre));

-- 9. Índices ------------------------------------------------------------------------------
create index if not exists anotador_persona on public.anotador (persona_id, creado_el);
create index if not exists pedidos_area_destino on public.pedidos (area_destino_id, creado_el);
create index if not exists pedidos_area_origen on public.pedidos (area_origen_id) where area_origen_id is not null;
create index if not exists mejoras_area on public.mejoras (area_id);
create index if not exists accesos_area on public.accesos (area_id);
create index if not exists avisos_tarea on public.avisos (tarea_id) where tarea_id is not null;

-- Permisos: estas funciones solo las usan los disparadores.
revoke all on function privado.periodo_inmutable(), privado.pasar_hallazgos_pendientes(), privado.fecha_de_alta(),
  privado.membresia_sin_superponer() from public, anon, authenticated;
revoke all on function privado.registrar_historial() from public, anon, authenticated;
