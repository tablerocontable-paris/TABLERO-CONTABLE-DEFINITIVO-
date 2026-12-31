-- Posponer un aviso de la Bandeja (brainstorming del 31/12/2026, etapa 4, vale: "vamos con todas"): lo oculta hasta
-- una fecha o hasta que llegue un aviso nuevo de la misma tarea, para que la Bandeja muestre lo de hoy sin borrar lo
-- de mañana. Cada uno pospone solo sus avisos.

-- La tabla de avisos es chica: el control nuevo se verifica de una vez sin trabar nada.
alter table public.avisos
  add column pospuesto_hasta date,
  add column pospuesto_por_novedad boolean not null default false,
  -- squawk-ignore constraint-missing-not-valid
  add check (pospuesto_hasta is null or not pospuesto_por_novedad);
comment on column public.avisos.pospuesto_hasta is 'Oculto en la Bandeja hasta esta fecha.';
comment on column public.avisos.pospuesto_por_novedad is 'Oculto en la Bandeja hasta que llegue otro aviso de la misma tarea.';

create function public.posponer_aviso(p_aviso uuid, p_hasta date default null, p_por_novedad boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.avisos;
begin
  select * into a from public.avisos where id = p_aviso and persona_id = privado.persona_actual() for update;
  if not found then raise exception 'No encontramos ese aviso en tu Bandeja.' using errcode = '42501'; end if;
  if coalesce(p_por_novedad, false) and a.tarea_id is null then
    raise exception 'Solo los avisos de una tarea se posponen hasta una novedad.' using errcode = '22023';
  end if;
  if p_hasta is not null and (p_hasta <= privado.hoy() or p_hasta > privado.hoy() + 180) then
    raise exception 'Posponé hasta una fecha de mañana en adelante (hasta seis meses).' using errcode = '22023';
  end if;
  update public.avisos
  set pospuesto_hasta = case when coalesce(p_por_novedad, false) then null else p_hasta end,
      pospuesto_por_novedad = coalesce(p_por_novedad, false)
  where id = a.id;
end $$;
revoke all on function public.posponer_aviso(uuid, date, boolean) from public, anon;
grant execute on function public.posponer_aviso(uuid, date, boolean) to authenticated;
comment on function public.posponer_aviso(uuid, date, boolean) is 'Pospone un aviso propio hasta una fecha o hasta que llegue otro de la misma tarea; sin fecha ni novedad, lo vuelve a mostrar.';

/** Un aviso nuevo de una tarea despierta los de esa tarea que esperaban una novedad. */
create function privado.despertar_avisos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.tarea_id is not null then
    update public.avisos set pospuesto_por_novedad = false
    where persona_id = new.persona_id and tarea_id = new.tarea_id and pospuesto_por_novedad and id <> new.id;
  end if;
  return new;
end $$;
revoke all on function privado.despertar_avisos() from public, anon, authenticated;
create trigger despertar_avisos after insert on public.avisos for each row execute function privado.despertar_avisos();
