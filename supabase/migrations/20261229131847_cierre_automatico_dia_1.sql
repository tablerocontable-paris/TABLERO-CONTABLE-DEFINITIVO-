-- 0010 · El mes se cierra solo el día 1 (decisión de vale, 29/12/2026)
-- A las 00:20 hora Argentina (03:20 UTC), antes de la apertura de las 00:30, se cierran los meses que
-- ya terminaron: lo que no se terminó al último día pasa al mes nuevo marcado "De <mes>" y, cuando
-- se termina, cuenta para su mes. Corre todos los días: si un día no pudo, lo hace al siguiente.
-- Si un área no se puede cerrar, las demás siguen y el error queda en el registro de la tarea programada.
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
    end;
  end loop;
  return v_total;
end $$;
revoke all on function public.cerrar_meses_vencidos() from public, anon, authenticated;
grant execute on function public.cerrar_meses_vencidos() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('tablero-cerrar-meses', '20 3 * * *', 'select public.cerrar_meses_vencidos()');
  end if;
end $$;
