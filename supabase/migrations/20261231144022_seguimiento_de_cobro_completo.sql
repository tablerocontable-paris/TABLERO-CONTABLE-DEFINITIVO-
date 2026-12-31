-- Seguimiento del cobro de cada facturación (31/12/2026).
-- vale: "quiero que automaticamente cuando termino una tarea de facturacion me asigné un vencimiento de 15/20 días
-- como mucho para seguir el pago". Lo pidió por primera vez el 15/12 ("ponerle un vencimiento para que me recuerdes
-- de seguir y rastrear su pago, en todas las facturaciones").
--   1. tareas_tipo.seguimiento_cobro_dias: en cuántos días vence el seguimiento del cobro (vacío = no lleva).
--      Las definiciones de facturación del catálogo quedan en 15, y toda definición nueva que se llame
--      "FACTURACION..." también nace con 15.
--   2. Al terminar una tarea de esas con factura (no en cero), se crea sola una tarea "SEGUIMIENTO COBRO - ..."
--      para la misma persona y empresa, en el mismo mes, que vence a los 15 días corridos de terminada la factura
--      (si ese día no es hábil, el hábil anterior: "como mucho"). Si la facturación pasa por revisión (doble firma),
--      se crea cuando el revisor la aprueba. Una facturación terminada en cero (sin factura) no la crea.
--   3. tareas.seguimiento_de: de qué facturación viene el seguimiento. Una facturación tiene un solo seguimiento
--      vivo: si se reabre y se vuelve a terminar, no se crea otro.
--   4. Si al cerrar el mes el seguimiento sigue abierto, pasa al mes siguiente como cualquier tarea ("De diciembre").

-- 1 ----------------------------------------------------------------------------------------------
alter table public.tareas_tipo add column seguimiento_cobro_dias smallint
  check (seguimiento_cobro_dias between 1 and 60);
comment on column public.tareas_tipo.seguimiento_cobro_dias is
  'Facturación: en cuántos días corridos vence el seguimiento del cobro que se crea al terminar la tarea con factura. Vacío: no lleva seguimiento.';

update public.tareas_tipo set seguimiento_cobro_dias = 15
where seguimiento_cobro_dias is null and upper(trim(nombre)) like 'FACTURACION%';

create or replace function privado.seguimiento_cobro_por_defecto() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.seguimiento_cobro_dias is null and upper(trim(new.nombre)) like 'FACTURACION%' then
    new.seguimiento_cobro_dias := 15;
  end if;
  return new;
end $$;
revoke all on function privado.seguimiento_cobro_por_defecto() from public, anon, authenticated;
create trigger seguimiento_cobro_por_defecto before insert on public.tareas_tipo
  for each row execute function privado.seguimiento_cobro_por_defecto();

-- 3 ----------------------------------------------------------------------------------------------
alter table public.tareas add column seguimiento_de uuid references public.tareas(id);
comment on column public.tareas.seguimiento_de is
  'Si es un seguimiento de cobro: la tarea de facturación de la que salió.';
create index tareas_seguimiento_de on public.tareas (seguimiento_de) where seguimiento_de is not null;

-- 2 ----------------------------------------------------------------------------------------------
create or replace function privado.crear_seguimiento_cobro() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_dias smallint; v_alcance public.alcance_feriado; v_desde date; v_vence date; v_nueva uuid;
begin
  if new.estado <> 'terminada' or old.estado = 'terminada' or new.resultado is distinct from 'con_movimiento'
     or new.tarea_tipo_id is null or new.seguimiento_de is not null then
    return null;
  end if;
  select tt.seguimiento_cobro_dias into v_dias from public.tareas_tipo tt where tt.id = new.tarea_tipo_id;
  if v_dias is null then return null; end if;
  -- Un solo seguimiento vivo por facturación (también si se reabrió y se volvió a terminar).
  if exists (select 1 from public.tareas s where s.seguimiento_de = new.id and s.estado <> 'anulada') then
    return null;
  end if;
  select coalesce((select s.alcance_feriados from public.sucursales s where s.id = new.sucursal_id), 'san_luis')
    into v_alcance;
  v_desde := coalesce((new.terminada_el at time zone 'America/Argentina/Buenos_Aires')::date, privado.hoy());
  v_vence := privado.habil_anterior(v_desde + v_dias, v_alcance);

  insert into public.tareas (periodo_id, area_id, nombre, detalle, tipo, empresa_id, sucursal_id, unidad_id,
                             responsable_id, peso, permite_en_cero, vence_el, origen, seguimiento_de, creada_por)
  values (new.periodo_id, new.area_id, left('SEGUIMIENTO COBRO - ' || new.nombre, 200),
          'Seguir el cobro de la factura de «' || new.nombre || '», terminada el ' || to_char(v_desde, 'DD/MM/YYYY')
            || '. Vence a los ' || v_dias || ' días como máximo.',
          'comun', new.empresa_id, new.sucursal_id, new.unidad_id,
          new.responsable_id, 1, false, v_vence, 'suelta', new.id, coalesce(new.terminada_por, new.responsable_id))
  returning id into v_nueva;

  insert into public.tareas_pasos (tarea_id, orden, texto) values
    (v_nueva, 1, 'CONFIRMAR EL COBRO (BANCO O CUENTA CORRIENTE)'),
    (v_nueva, 2, 'REGISTRAR COBRO Y RETENCIONES EN QUITER');

  insert into public.avisos (persona_id, motivo, tarea_id)
  values (new.responsable_id,
          'Seguimiento del cobro de «' || new.nombre || '»: vence el ' || to_char(v_vence, 'DD/MM/YYYY'), v_nueva);
  return null;
end $$;
revoke all on function privado.crear_seguimiento_cobro() from public, anon, authenticated;
create trigger crear_seguimiento_cobro after update of estado on public.tareas
  for each row execute function privado.crear_seguimiento_cobro();
