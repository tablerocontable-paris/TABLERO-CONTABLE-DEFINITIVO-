-- 0006 · Historial imborrable
-- Cada alta, cambio y baja de cada tabla queda registrada con el antes y el
-- después, quién y cuándo. El historial solo admite agregar (ver 0004).

create or replace function privado.registrar_historial() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb; v_old jsonb; v_fila jsonb; v_area uuid; v_tarea uuid;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  if tg_op = 'UPDATE' and v_new = v_old then
    return null;
  end if;
  v_fila := coalesce(v_new, v_old);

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
  values (privado.persona_actual(), auth.uid(), tg_table_name, v_fila ->> 'id', v_area, v_tarea,
          case tg_op when 'INSERT' then 'alta' when 'UPDATE' then 'cambio' else 'baja' end,
          v_old, v_new);
  return null;
end $$;

revoke all on function privado.registrar_historial() from public, anon, authenticated;

do $$
declare t record;
begin
  for t in select tablename from pg_tables
           where schemaname = 'public' and tablename not in ('historial', 'avisos') loop
    execute format('create trigger historial after insert or update or delete on public.%I
                    for each row execute function privado.registrar_historial()', t.tablename);
  end loop;
end $$;
