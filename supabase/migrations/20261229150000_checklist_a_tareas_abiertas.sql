-- 0011 · Checklist de una definición que llega también a las tareas abiertas sin checklist (pedido de vale, 29/12/2026)
-- Al guardar el checklist en Catálogo e instructivos: queda en la definición (para las tareas que nazcan
-- después) y se agrega a las tareas abiertas de esa definición que todavía no tienen ningún paso.
-- No toca las que ya tienen checklist, las terminadas, las anuladas, las que están en revisión ni las de un mes cerrado.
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
    ), puestos as (
      insert into public.tareas_pasos (tarea_id, orden, texto)
      select d.id, u.ord, u.x from destino d cross join unnest(v_pasos) with ordinality as u(x, ord)
      returning tarea_id
    )
    select count(distinct tarea_id) into v_n from puestos;
  end if;
  return v_n;
end $$;
comment on function public.guardar_checklist(uuid, text[]) is 'Guarda el checklist de una definición y lo agrega a sus tareas abiertas que no tienen checklist. Devuelve a cuántas tareas se agregó.';
revoke all on function public.guardar_checklist(uuid, text[]) from public, anon;
grant execute on function public.guardar_checklist(uuid, text[]) to authenticated, service_role;
