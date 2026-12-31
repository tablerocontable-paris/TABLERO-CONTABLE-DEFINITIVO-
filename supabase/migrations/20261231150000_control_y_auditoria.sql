-- Control y auditoría (brainstorming del 31/12/2026, vale: "vamos con todas"). Etapa 1:
--   1. La firma se cae si cambian los números: si alguien toca un saldo de la conciliación o el número de asiento
--      después de firmar, las firmas se anulan (firmas_anuladas, solo agregar) y se avisa a quienes firmaron.
--   2. Tolerancia para terminar una conciliación: hasta el monto que fija el jefe (por área o por definición) termina
--      sin explicar; con diferencia cero queda "cuadrada". Riesgo alto: tolerancia cero.
--   3. Nivel de riesgo por definición (bajo, medio, alto), lo fija el jefe. Alto: doble firma y evidencia.
--   4. Evidencia obligatoria: la definición puede pedir el archivo del papel de trabajo del mes y/o el asiento de Quiter.
--   5. Revisión por muestreo: todas las noches el tablero elige al azar un porcentaje de las tareas terminadas ese día
--      (las de riesgo alto, el doble) y le avisa a quien revisa. El resultado queda en muestreos.
--   6. Hallazgos con tendencia: por tipo, empresa y mes, y los que se repiten tres meses seguidos.
--   7. Cinco porqués: al tercer hallazgo del mismo tipo en la misma definición, se pide un análisis corto que
--      termina en una mejora.
--   8. Conciliación con partidas abiertas y antigüedad (vale, con el ejemplo del hilo: "perfecto, si me sirve"): la
--      diferencia se explica partida por partida (fecha, comprobante, importe, tipo). Las partidas abiertas aparecen en
--      la conciliación del mes siguiente de la misma cuenta (misma programación) para cerrarlas con su fecha; pasados
--      60 días se marcan en rojo y pasados 100 se avisa al supervisor con un asiento sugerido. No se copia el papel
--      de trabajo: solo la lista de lo pendiente.

-- Ajustes del área (los fija el jefe) ---------------------------------------------------------------------
create table public.ajustes_area (
  area_id uuid primary key references public.areas(id),
  tolerancia_conciliacion numeric(18,2) not null default 0 check (tolerancia_conciliacion >= 0 and tolerancia_conciliacion < 1e12),
  muestreo_porcentaje smallint not null default 10 check (muestreo_porcentaje between 0 and 100),
  actualizado_el timestamptz not null default now(),
  actualizado_por uuid references public.personas(id)
);
comment on table public.ajustes_area is 'Parámetros de control de cada área que fija el jefe: tolerancia de las conciliaciones y porcentaje de la revisión por muestreo.';
comment on column public.ajustes_area.tolerancia_conciliacion is 'Diferencia (en pesos, en más o en menos) con la que una conciliación termina sin explicación.';
comment on column public.ajustes_area.muestreo_porcentaje is 'Porcentaje de las tareas terminadas que se eligen al azar para revisar su evidencia (riesgo alto: el doble).';
create index ajustes_area_actualizado_por on public.ajustes_area (actualizado_por);
alter table public.ajustes_area enable row level security;
revoke all on public.ajustes_area from public, anon, authenticated;
grant select on public.ajustes_area to authenticated;
create policy ver on public.ajustes_area for select to authenticated using (privado.estoy_en_area(area_id) or privado.es_admin());
create trigger historial after insert or update or delete on public.ajustes_area for each row execute function privado.registrar_historial();

-- Riesgo, evidencia y tolerancia en la definición; evidencia en la tarea -----------------------------------
create type public.riesgo_tarea as enum ('bajo', 'medio', 'alto');
alter table public.tareas_tipo
  add column riesgo public.riesgo_tarea not null default 'medio',
  add column pide_ruta_papel boolean not null default false,
  add column pide_asiento boolean not null default false,
  add column tolerancia numeric(18,2) check (tolerancia is null or (tolerancia >= 0 and tolerancia < 1e12));
comment on column public.tareas_tipo.riesgo is 'Nivel de riesgo que fija el jefe. Alto: lleva doble firma, evidencia y tolerancia cero en la conciliación.';
comment on column public.tareas_tipo.pide_ruta_papel is 'No se termina sin la ruta del archivo del papel de trabajo del mes.';
comment on column public.tareas_tipo.pide_asiento is 'No se termina sin el número de asiento de Quiter.';
comment on column public.tareas_tipo.tolerancia is 'Tolerancia propia de esta conciliación; sin dato vale la del área.';

alter table public.tareas
  add column evidencia_ruta text check (evidencia_ruta is null or length(evidencia_ruta) <= 500),
  add column asiento_quiter text check (asiento_quiter is null or length(asiento_quiter) <= 100);
comment on column public.tareas.evidencia_ruta is 'Ruta del archivo del papel de trabajo de este mes (carpeta de red).';
comment on column public.tareas.asiento_quiter is 'Número de asiento de Quiter que respalda la tarea.';

-- Firmas anuladas (la firma se cae si cambian los números) -------------------------------------------------
create table public.firmas_anuladas (
  firma_id uuid primary key references public.firmas(id),
  tarea_id uuid not null references public.tareas(id),
  motivo text not null check (length(trim(motivo)) > 0 and length(motivo) <= 500),
  anulada_el timestamptz not null default now(),
  anulada_por uuid references public.personas(id)
);
comment on table public.firmas_anuladas is 'Firmas que se cayeron porque cambió un saldo o el asiento después de firmar. Solo admite agregar.';
create index firmas_anuladas_tarea on public.firmas_anuladas (tarea_id);
create index firmas_anuladas_por on public.firmas_anuladas (anulada_por);
alter table public.firmas_anuladas enable row level security;
revoke all on public.firmas_anuladas from public, anon, authenticated;
grant select on public.firmas_anuladas to authenticated;
create policy ver on public.firmas_anuladas for select to authenticated
  using (exists (select 1 from public.tareas ta where ta.id = firmas_anuladas.tarea_id));
create trigger historial after insert or update or delete on public.firmas_anuladas for each row execute function privado.registrar_historial();
create trigger solo_agregar before update or delete on public.firmas_anuladas for each row execute function privado.solo_agregar();
create trigger solo_agregar_truncate before truncate on public.firmas_anuladas for each statement execute function privado.solo_agregar();

/** Anula las firmas vigentes de una tarea y avisa a quienes firmaron (menos a quien hizo el cambio). */
create function privado.anular_firmas(p_tarea uuid, p_motivo text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.persona_actual(); v_n integer; v_nombre text;
begin
  select nombre into v_nombre from public.tareas where id = p_tarea;
  with vigentes as (
    select f.id, f.persona_id from public.firmas f
    where f.tarea_id = p_tarea and not exists (select 1 from public.firmas_anuladas a where a.firma_id = f.id)
  ), anuladas as (
    insert into public.firmas_anuladas (firma_id, tarea_id, motivo, anulada_por)
    select id, p_tarea, p_motivo, v_yo from vigentes returning firma_id
  ), avisos as (
    insert into public.avisos (persona_id, motivo, tarea_id)
    select distinct v.persona_id, 'Se cayó tu firma en «' || v_nombre || '»: ' || p_motivo || '. Hay que volver a revisarla.', p_tarea
    from vigentes v where v.persona_id is distinct from v_yo
    returning 1
  )
  select count(*) into v_n from anuladas;
  return v_n;
end $$;
revoke all on function privado.anular_firmas(uuid, text) from public, anon, authenticated;

create function privado.firmas_si_cambian_saldos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.saldo_libros is distinct from old.saldo_libros or new.saldo_otra_fuente is distinct from old.saldo_otra_fuente then
    perform privado.anular_firmas(new.tarea_id, 'cambió un saldo de la conciliación después de firmar');
  end if;
  return new;
end $$;
revoke all on function privado.firmas_si_cambian_saldos() from public, anon, authenticated;
create trigger firmas_si_cambian_saldos after update on public.conciliaciones
  for each row execute function privado.firmas_si_cambian_saldos();

create function privado.firmas_si_cambia_asiento() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.asiento_quiter is distinct from old.asiento_quiter then
    perform privado.anular_firmas(new.id, 'cambió el número de asiento después de firmar');
  end if;
  return new;
end $$;
revoke all on function privado.firmas_si_cambia_asiento() from public, anon, authenticated;
create trigger firmas_si_cambia_asiento after update of asiento_quiter on public.tareas
  for each row execute function privado.firmas_si_cambia_asiento();

-- Tolerancia y evidencia al terminar ------------------------------------------------------------------------
/** Tolerancia que vale para una tarea: riesgo alto = 0; si no, la de la definición o la del área. */
create function privado.tolerancia_de(t public.tareas) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when tt.riesgo = 'alto' then 0
              else coalesce(tt.tolerancia, (select a.tolerancia_conciliacion from public.ajustes_area a where a.area_id = t.area_id), 0) end
  from (select t.area_id) x left join public.tareas_tipo tt on tt.id = t.tarea_tipo_id
$$;
revoke all on function privado.tolerancia_de(public.tareas) from public, anon, authenticated;

-- exigir_para_terminar se redefine más abajo, con las partidas de la conciliación.

-- Riesgo alto: siempre con doble firma (también si se termina en cero).
create or replace function privado.cerrar_tarea(t public.tareas, p_resultado public.resultado_tarea, p_motivo text)
returns public.estado_tarea
language plpgsql security definer set search_path = '' as $$
declare v_estado public.estado_tarea; v_rev uuid; v_yo uuid := privado.persona_actual();
begin
  if not t.doble_firma and exists (select 1 from public.tareas_tipo tt where tt.id = t.tarea_tipo_id and tt.riesgo = 'alto') then
    update public.tareas set doble_firma = true where id = t.id;
    t.doble_firma := true;
  end if;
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
revoke all on function privado.cerrar_tarea(public.tareas, public.resultado_tarea, text) from public, anon, authenticated;

create function public.guardar_evidencia(p_tarea uuid, p_ruta text, p_asiento text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
  v_ruta text := privado.texto(p_ruta, 'la ruta del papel de trabajo', 0, 500, false);
  v_asiento text := privado.texto(p_asiento, 'el número de asiento', 0, 100, false);
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  update public.tareas set evidencia_ruta = v_ruta, asiento_quiter = v_asiento where id = t.id;
end $$;
revoke all on function public.guardar_evidencia(uuid, text, text) from public, anon;
grant execute on function public.guardar_evidencia(uuid, text, text) to authenticated;
comment on function public.guardar_evidencia(uuid, text, text) is 'Guarda la evidencia de una tarea: ruta del archivo del papel de trabajo del mes y número de asiento de Quiter. Si cambia el asiento después de firmar, las firmas se caen.';

-- Definición del catálogo: riesgo (solo el jefe), evidencia y tolerancia -----------------------------------
drop function public.guardar_tarea_tipo(uuid, text, smallint, integer, text, boolean, boolean, text[], integer);
create function public.guardar_tarea_tipo(p_tarea_tipo uuid, p_instructivo text, p_peso smallint, p_minutos integer, p_ruta text,
  p_permite_en_cero boolean, p_doble_firma boolean, p_pasos text[], p_version integer default null,
  p_riesgo public.riesgo_tarea default null, p_pide_ruta_papel boolean default null, p_pide_asiento boolean default null,
  p_tolerancia numeric default null)
returns integer
language plpgsql set search_path = '' as $$
declare v_version integer; v_area uuid; v_riesgo public.riesgo_tarea;
begin
  select area_id, riesgo into v_area, v_riesgo from public.tareas_tipo where id = p_tarea_tipo;
  if p_riesgo is not null and p_riesgo is distinct from v_riesgo and not privado.es_jefe_de(v_area) then
    raise exception 'El nivel de riesgo lo fija el jefe del área.' using errcode = '42501';
  end if;
  if p_tolerancia is not null and p_tolerancia >= 1e12 then
    raise exception 'La tolerancia es demasiado grande: revisá el importe.' using errcode = '22023';
  end if;
  update public.tareas_tipo set
    instructivo = nullif(trim(coalesce(p_instructivo, '')), ''), peso = coalesce(p_peso, peso),
    minutos_estandar = case when p_minutos > 0 then p_minutos end,
    ruta_papel = nullif(trim(coalesce(p_ruta, '')), ''),
    permite_en_cero = coalesce(p_permite_en_cero, permite_en_cero),
    riesgo = coalesce(p_riesgo, riesgo),
    -- Riesgo alto: siempre doble firma.
    doble_firma = coalesce(p_riesgo, riesgo) = 'alto' or coalesce(p_doble_firma, doble_firma),
    pide_ruta_papel = coalesce(p_pide_ruta_papel, pide_ruta_papel),
    pide_asiento = coalesce(p_pide_asiento, pide_asiento),
    -- Tolerancia: sin dato no cambia; negativa = volver a la del área.
    tolerancia = case when p_tolerancia is null then tolerancia when p_tolerancia < 0 then null else round(p_tolerancia, 2) end,
    version = version + 1
  where id = p_tarea_tipo and (p_version is null or version = p_version);
  if not found then
    select version into v_version from public.tareas_tipo where id = p_tarea_tipo;
    if found and p_version is not null and v_version <> p_version then
      raise exception 'Otra persona guardó cambios en esta definición mientras la tenías abierta. Cerrala y volvé a abrirla para verlos antes de guardar los tuyos.'
        using hint = 'conflicto';
    end if;
    raise exception 'Solo el jefe o un supervisor del área cambian la definición.' using errcode = '42501';
  end if;
  return public.guardar_checklist(p_tarea_tipo, p_pasos);
end $$;
revoke all on function public.guardar_tarea_tipo(uuid, text, smallint, integer, text, boolean, boolean, text[], integer, public.riesgo_tarea, boolean, boolean, numeric) from public, anon;
grant execute on function public.guardar_tarea_tipo(uuid, text, smallint, integer, text, boolean, boolean, text[], integer, public.riesgo_tarea, boolean, boolean, numeric) to authenticated;
comment on function public.guardar_tarea_tipo(uuid, text, smallint, integer, text, boolean, boolean, text[], integer, public.riesgo_tarea, boolean, boolean, numeric) is
  'Guarda una definición del catálogo y su checklist juntos (jefe o supervisor). Riesgo (lo fija el jefe; alto = doble firma), evidencia que pide y tolerancia de la conciliación (negativa = la del área). Con la versión que se abrió, no pisa a otro.';

create function public.guardar_ajustes_area(p_area uuid, p_tolerancia numeric, p_muestreo smallint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.es_jefe_de(p_area) and not privado.es_admin() then
    raise exception 'Los ajustes del área los cambia el jefe.' using errcode = '42501';
  end if;
  if p_tolerancia is null or p_tolerancia < 0 or p_tolerancia >= 1e12 then
    raise exception 'La tolerancia va en pesos, desde 0.' using errcode = '22023';
  end if;
  if p_muestreo is null or p_muestreo < 0 or p_muestreo > 100 then
    raise exception 'El porcentaje de la revisión por muestreo va de 0 a 100.' using errcode = '22023';
  end if;
  insert into public.ajustes_area (area_id, tolerancia_conciliacion, muestreo_porcentaje, actualizado_el, actualizado_por)
  values (p_area, round(p_tolerancia, 2), p_muestreo, now(), privado.persona_actual())
  on conflict (area_id) do update set tolerancia_conciliacion = excluded.tolerancia_conciliacion,
    muestreo_porcentaje = excluded.muestreo_porcentaje, actualizado_el = now(), actualizado_por = excluded.actualizado_por;
end $$;
revoke all on function public.guardar_ajustes_area(uuid, numeric, smallint) from public, anon;
grant execute on function public.guardar_ajustes_area(uuid, numeric, smallint) to authenticated;
comment on function public.guardar_ajustes_area(uuid, numeric, smallint) is 'Jefe del área: tolerancia de las conciliaciones (pesos) y porcentaje de la revisión por muestreo.';

-- Revisión por muestreo ---------------------------------------------------------------------------------------
create table public.muestreos (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id),
  tarea_id uuid not null unique references public.tareas(id),
  revisor_id uuid not null references public.personas(id),
  elegida_el timestamptz not null default now(),
  resultado text check (resultado in ('sin_observaciones', 'con_observaciones')),
  nota text check (nota is null or length(nota) <= 2000),
  revisada_el timestamptz,
  revisada_por uuid references public.personas(id),
  check ((resultado is null) = (revisada_el is null)),
  check (resultado is distinct from 'con_observaciones' or length(trim(coalesce(nota, ''))) >= 3)
);
comment on table public.muestreos is 'Tareas terminadas que el tablero eligió al azar para revisar su evidencia, con el resultado de la revisión.';
create index muestreos_area on public.muestreos (area_id, elegida_el);
create index muestreos_revisor on public.muestreos (revisor_id) where resultado is null;
create index muestreos_revisada_por on public.muestreos (revisada_por);
alter table public.muestreos enable row level security;
revoke all on public.muestreos from public, anon, authenticated;
grant select on public.muestreos to authenticated;
create policy ver on public.muestreos for select to authenticated using (
  revisor_id = (select privado.persona_actual())
  or area_id in (select privado.areas_que_dirijo())
  or exists (select 1 from public.tareas ta where ta.id = muestreos.tarea_id
             and (ta.area_id, ta.responsable_id) in (select e.area_id, e.persona_id from privado.mi_equipo_por_area() e)));
create trigger historial after insert or update or delete on public.muestreos for each row execute function privado.registrar_historial();

/** Elige al azar, entre las tareas terminadas en el tramo, el porcentaje del área (riesgo alto, el doble) y avisa a quien revisa:
 *  el superior directo del responsable o, si no tiene, un jefe del área. Devuelve cuántas eligió. */
create function privado.elegir_muestras(p_desde timestamptz, p_hasta timestamptz) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  with candidatas as (
    select t.id, t.area_id, t.nombre, t.responsable_id, coalesce(aj.muestreo_porcentaje, 10) as pct, tt.riesgo
    from public.tareas t
    join public.periodos pe on pe.id = t.periodo_id
    left join public.tareas_tipo tt on tt.id = t.tarea_tipo_id
    left join public.ajustes_area aj on aj.area_id = t.area_id
    where t.estado = 'terminada' and t.terminada_el > p_desde and t.terminada_el <= p_hasta
      and not exists (select 1 from public.muestreos m where m.tarea_id = t.id)
  ), elegidas as (
    select c.*, coalesce(
             (select s from privado.superiores_de(c.responsable_id, c.area_id) s limit 1),
             (select m.persona_id from public.membresias m join public.personas p on p.id = m.persona_id and p.activa
              where m.area_id = c.area_id and m.rol = 'jefe' and m.hasta is null and m.persona_id <> c.responsable_id
              order by m.desde limit 1)) as revisor
    from candidatas c
    where c.pct > 0 and random() * 100 < least(100, c.pct * case when c.riesgo = 'alto' then 2 else 1 end)
  ), nuevas as (
    insert into public.muestreos (area_id, tarea_id, revisor_id)
    select area_id, id, revisor from elegidas where revisor is not null
    on conflict (tarea_id) do nothing
    returning tarea_id, revisor_id
  ), avisos as (
    insert into public.avisos (persona_id, motivo, tarea_id)
    select n.revisor_id, 'Revisión por muestreo: revisá la evidencia de «' || t.nombre || '»', n.tarea_id
    from nuevas n join public.tareas t on t.id = n.tarea_id
    returning 1
  )
  select count(*) into v_n from nuevas;
  return v_n;
end $$;
revoke all on function privado.elegir_muestras(timestamptz, timestamptz) from public, anon, authenticated;

create function public.elegir_muestras_automatico() returns integer
language sql security definer set search_path = '' as $$
  select privado.elegir_muestras(now() - interval '1 day', now())
$$;
revoke all on function public.elegir_muestras_automatico() from public, anon, authenticated;
comment on function public.elegir_muestras_automatico() is 'Automática (todas las noches, 23:30): elige al azar las tareas terminadas del día para la revisión por muestreo y avisa a quien revisa.';

create function public.registrar_muestreo(p_muestreo uuid, p_resultado text, p_nota text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.muestreos; t public.tareas; v_yo uuid := privado.persona_actual();
  v_nota text := privado.texto(p_nota, 'la nota', 0, 2000, false);
begin
  select * into m from public.muestreos where id = p_muestreo for update;
  if not found then raise exception 'No encontramos esa revisión por muestreo.'; end if;
  select * into t from public.tareas where id = m.tarea_id;
  if v_yo is distinct from m.revisor_id and not privado.puede_gestionar_tarea(t.area_id, t.responsable_id) then
    raise exception 'La revisión por muestreo la hace quien la tiene asignada, el supervisor o el jefe.' using errcode = '42501';
  end if;
  if v_yo = t.responsable_id then
    raise exception 'Quien hizo la tarea no revisa su propia muestra.' using errcode = '42501';
  end if;
  if p_resultado not in ('sin_observaciones', 'con_observaciones') then
    raise exception 'Elegí el resultado: sin observaciones o con observaciones.' using errcode = '22023';
  end if;
  if p_resultado = 'con_observaciones' and length(coalesce(v_nota, '')) < 3 then
    raise exception 'Escribí qué observaste (y, si el mes está abierto, cargá el hallazgo en la tarea).';
  end if;
  if m.resultado is not null then
    raise exception 'Esta muestra ya está revisada.';
  end if;
  update public.muestreos set resultado = p_resultado, nota = v_nota, revisada_el = now(), revisada_por = v_yo where id = m.id;
  if p_resultado = 'con_observaciones' then
    insert into public.avisos (persona_id, motivo, tarea_id)
    values (t.responsable_id, 'La revisión por muestreo de «' || t.nombre || '» tiene observaciones: ' || v_nota, t.id);
  end if;
end $$;
revoke all on function public.registrar_muestreo(uuid, text, text) from public, anon;
grant execute on function public.registrar_muestreo(uuid, text, text) to authenticated;
comment on function public.registrar_muestreo(uuid, text, text) is 'Resultado de una revisión por muestreo (quien la tiene asignada, el supervisor o el jefe; nunca quien hizo la tarea). Con observaciones, avisa al responsable.';

-- Hallazgos con tendencia ---------------------------------------------------------------------------------------
/** Hallazgos de los últimos meses por mes de la tarea, tipo, empresa y definición. Cada uno ve lo que ve en el tablero. */
create function public.tendencia_hallazgos(p_area uuid, p_meses integer default 6)
returns table (anio smallint, mes smallint, tipo public.tipo_hallazgo, empresa_id uuid, tarea_tipo_id uuid, definicion text, cantidad bigint, sin_corregir bigint)
language sql stable set search_path = '' as $$
  select pe.anio, pe.mes, h.tipo, t.empresa_id, t.tarea_tipo_id, coalesce(tt.nombre, t.nombre),
         count(*), count(*) filter (where not h.corregido)
  from public.hallazgos h
  join public.tareas t on t.id = h.tarea_id
  join public.periodos pe on pe.id = coalesce(t.periodo_origen_id, t.periodo_id)
  left join public.tareas_tipo tt on tt.id = t.tarea_tipo_id
  where t.area_id = p_area
    and make_date(pe.anio, pe.mes, 1) >= (date_trunc('month', privado.hoy()) - make_interval(months => greatest(1, least(coalesce(p_meses, 6), 24)) - 1))::date
  group by 1, 2, 3, 4, 5, 6
$$;
revoke all on function public.tendencia_hallazgos(uuid, integer) from public, anon;
grant execute on function public.tendencia_hallazgos(uuid, integer) to authenticated;
comment on function public.tendencia_hallazgos(uuid, integer) is 'Hallazgos por mes de la tarea, tipo, empresa y definición (últimos meses, hasta 24). Cada persona ve los de las tareas que puede ver.';

/** Hallazgos del mismo tipo, en la misma definición y empresa, en tres meses seguidos o más (terminando en el último que tiene). */
create function public.hallazgos_repetidos(p_area uuid)
returns table (tipo public.tipo_hallazgo, empresa_id uuid, tarea_tipo_id uuid, definicion text, meses_seguidos integer, desde_anio smallint, desde_mes smallint, hasta_anio smallint, hasta_mes smallint)
language sql stable set search_path = '' as $$
  with meses as (
    select distinct h.tipo, t.empresa_id, t.tarea_tipo_id, coalesce(tt.nombre, t.nombre) as definicion,
           pe.anio * 12 + pe.mes - 1 as n
    from public.hallazgos h
    join public.tareas t on t.id = h.tarea_id
    join public.periodos pe on pe.id = coalesce(t.periodo_origen_id, t.periodo_id)
    left join public.tareas_tipo tt on tt.id = t.tarea_tipo_id
    where t.area_id = p_area
  ), islas as (
    select m.*, n - row_number() over (partition by tipo, empresa_id, tarea_tipo_id, definicion order by n) as isla from meses m
  ), tramos as (
    select tipo, empresa_id, tarea_tipo_id, definicion, count(*)::integer as largo, min(n) as d, max(n) as h
    from islas group by tipo, empresa_id, tarea_tipo_id, definicion, isla
  )
  select tipo, empresa_id, tarea_tipo_id, definicion, largo,
         (d / 12)::smallint, (d % 12 + 1)::smallint, (h / 12)::smallint, (h % 12 + 1)::smallint
  from tramos where largo >= 3
  order by h desc, largo desc
$$;
revoke all on function public.hallazgos_repetidos(uuid) from public, anon;
grant execute on function public.hallazgos_repetidos(uuid) to authenticated;
comment on function public.hallazgos_repetidos(uuid) is 'Hallazgos del mismo tipo en la misma definición y empresa durante tres meses seguidos o más: un patrón, no un caso.';

-- Cinco porqués -----------------------------------------------------------------------------------------------
create table public.analisis_causa (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id),
  tarea_tipo_id uuid not null references public.tareas_tipo(id),
  tipo public.tipo_hallazgo not null,
  abierto_el timestamptz not null default now(),
  porques text[] check (porques is null or (cardinality(porques) between 1 and 5)),
  causa text check (causa is null or length(causa) <= 2000),
  mejora_id uuid references public.mejoras(id),
  hecho_por uuid references public.personas(id),
  hecho_el timestamptz,
  check ((hecho_el is null) = (mejora_id is null))
);
comment on table public.analisis_causa is 'Cinco porqués: al tercer hallazgo del mismo tipo en una definición se abre un análisis corto que termina en una mejora.';
create unique index analisis_causa_uno_abierto on public.analisis_causa (tarea_tipo_id, tipo) where hecho_el is null;
create index analisis_causa_area on public.analisis_causa (area_id, abierto_el);
create index analisis_causa_mejora on public.analisis_causa (mejora_id);
create index analisis_causa_hecho_por on public.analisis_causa (hecho_por);
alter table public.analisis_causa enable row level security;
revoke all on public.analisis_causa from public, anon, authenticated;
grant select on public.analisis_causa to authenticated;
create policy ver on public.analisis_causa for select to authenticated
  using (privado.rol_en_area(area_id) in ('jefe', 'supervisor') or privado.es_admin());
create trigger historial after insert or update or delete on public.analisis_causa for each row execute function privado.registrar_historial();

create function privado.abrir_analisis_si_se_repite() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; v_desde timestamptz; v_n integer; v_id uuid;
begin
  select * into t from public.tareas where id = new.tarea_id;
  if t.tarea_tipo_id is null then return new; end if;
  -- Se cuentan los hallazgos desde el último análisis hecho de la misma definición y tipo.
  select max(hecho_el) into v_desde from public.analisis_causa where tarea_tipo_id = t.tarea_tipo_id and tipo = new.tipo;
  select count(*) into v_n from public.hallazgos h join public.tareas x on x.id = h.tarea_id
  where x.tarea_tipo_id = t.tarea_tipo_id and h.tipo = new.tipo and h.cargado_el > coalesce(v_desde, '-infinity');
  if v_n >= 3 then
    insert into public.analisis_causa (area_id, tarea_tipo_id, tipo) values (t.area_id, t.tarea_tipo_id, new.tipo)
    on conflict (tarea_tipo_id, tipo) where hecho_el is null do nothing returning id into v_id;
    if v_id is not null then
      insert into public.avisos (persona_id, motivo, tarea_id)
      select distinct x.p, 'Tercer hallazgo de ' || new.tipo || ' en «' || coalesce((select nombre from public.tareas_tipo where id = t.tarea_tipo_id), t.nombre)
             || '»: hacé el análisis de los cinco porqués en Control.', t.id
      from (select s as p from privado.superiores_de(t.responsable_id, t.area_id) s
            union select m.persona_id from public.membresias m where m.area_id = t.area_id and m.rol = 'jefe' and m.hasta is null) x;
    end if;
  end if;
  return new;
end $$;
revoke all on function privado.abrir_analisis_si_se_repite() from public, anon, authenticated;
create trigger abrir_analisis after insert on public.hallazgos for each row execute function privado.abrir_analisis_si_se_repite();

create function public.completar_analisis(p_analisis uuid, p_porques text[], p_causa text, p_mejora text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.analisis_causa; v_yo uuid := privado.persona_actual(); v_mejora uuid; v_porques text[];
  v_causa text := privado.texto(p_causa, 'la causa', 5, 2000);
  v_titulo text := privado.texto(p_mejora, 'la mejora', 3, 200);
begin
  select * into a from public.analisis_causa where id = p_analisis for update;
  if not found then raise exception 'No encontramos ese análisis.'; end if;
  if privado.rol_en_area(a.area_id) is distinct from 'jefe' and privado.rol_en_area(a.area_id) is distinct from 'supervisor' then
    raise exception 'El análisis lo hacen el jefe o un supervisor del área.' using errcode = '42501';
  end if;
  if a.hecho_el is not null then raise exception 'Este análisis ya está hecho.'; end if;
  select array_agg(trim(x) order by o) into v_porques from unnest(p_porques) with ordinality u(x, o) where length(trim(coalesce(x, ''))) > 0;
  if coalesce(cardinality(v_porques), 0) = 0 then
    raise exception 'Escribí al menos un porqué.' using errcode = '22023';
  end if;
  if cardinality(v_porques) > 5 or exists (select 1 from unnest(v_porques) x where length(x) > 500) then
    raise exception 'Son hasta cinco porqués, de hasta 500 letras cada uno.' using errcode = '22023';
  end if;
  insert into public.mejoras (area_id, propuesta_por, titulo, detalle)
  values (a.area_id, v_yo, v_titulo, 'Sale del análisis de los cinco porqués. Causa: ' || v_causa)
  returning id into v_mejora;
  update public.analisis_causa set porques = v_porques, causa = v_causa, mejora_id = v_mejora, hecho_por = v_yo, hecho_el = now()
  where id = a.id;
  return v_mejora;
end $$;
revoke all on function public.completar_analisis(uuid, text[], text, text) from public, anon;
grant execute on function public.completar_analisis(uuid, text[], text, text) to authenticated;
comment on function public.completar_analisis(uuid, text[], text, text) is 'Cierra un análisis de cinco porqués (jefe o supervisor): guarda los porqués y la causa, y crea la mejora que sale de él.';

-- Todas las noches a las 23:30, hora Argentina (02:30 UTC), donde exista pg_cron (lejos del cierre de las 03:20).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('tablero-muestreo', '30 2 * * *', 'select public.elegir_muestras_automatico()');
  end if;
end $$;

-- Partidas de la conciliación -----------------------------------------------------------------------------------
create type public.tipo_partida as enum ('temporaria', 'registracion', 'imputacion', 'clasificacion', 'periodo', 'duplicacion', 'omision');
create table public.partidas_conciliacion (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id),
  tarea_id uuid not null references public.tareas(id),
  programacion_id uuid references public.programaciones(id),
  fecha date not null,
  comprobante text check (comprobante is null or length(comprobante) <= 100),
  descripcion text not null check (length(trim(descripcion)) >= 3 and length(descripcion) <= 500),
  importe numeric(18,2) not null check (importe <> 0 and abs(importe) < 1e16),
  tipo public.tipo_partida not null,
  cerrada_el date,
  cerrada_en_tarea_id uuid references public.tareas(id),
  cerrada_por uuid references public.personas(id),
  avisada_el timestamptz,
  creada_por uuid references public.personas(id),
  creada_el timestamptz not null default now(),
  check ((cerrada_el is null) = (cerrada_en_tarea_id is null)),
  check (cerrada_el is null or cerrada_el >= fecha)
);
comment on table public.partidas_conciliacion is 'Partidas que explican la diferencia de una conciliación (libros menos la otra fuente). Las abiertas siguen apareciendo en la conciliación de la misma cuenta los meses siguientes hasta cerrarlas con su fecha.';
comment on column public.partidas_conciliacion.importe is 'Con signo, como la diferencia: positivo si los libros tienen de más respecto de la otra fuente.';
comment on column public.partidas_conciliacion.programacion_id is 'La cuenta conciliada (el caso del catálogo): así la partida aparece en los meses siguientes.';
create index partidas_programacion on public.partidas_conciliacion (programacion_id) where cerrada_el is null;
create index partidas_tarea on public.partidas_conciliacion (tarea_id);
create index partidas_area on public.partidas_conciliacion (area_id);
create index partidas_cerrada_en on public.partidas_conciliacion (cerrada_en_tarea_id);
create index partidas_cerrada_por on public.partidas_conciliacion (cerrada_por);
create index partidas_creada_por on public.partidas_conciliacion (creada_por);
alter table public.partidas_conciliacion enable row level security;
revoke all on public.partidas_conciliacion from public, anon, authenticated;
grant select on public.partidas_conciliacion to authenticated;
create policy ver on public.partidas_conciliacion for select to authenticated using (
  area_id in (select privado.areas_que_dirijo())
  or exists (select 1 from public.tareas ta where ta.id = partidas_conciliacion.tarea_id)
  or exists (select 1 from public.tareas ta where ta.programacion_id = partidas_conciliacion.programacion_id));
create trigger historial after insert or update or delete on public.partidas_conciliacion for each row execute function privado.registrar_historial();
create trigger validar_largos before insert or update on public.partidas_conciliacion
  for each row execute function privado.validar_largos('descripcion', '500', 'la descripción de la partida', 'comprobante', '100', 'el comprobante');

/** Último día del mes al que pertenece una tarea (si pasó sin terminar, el de su mes de origen). */
create function privado.fin_de_mes_de(t public.tareas) returns date
language sql stable security definer set search_path = '' as $$
  select (make_date(pe.anio, pe.mes, 1) + interval '1 month - 1 day')::date
  from public.periodos pe where pe.id = coalesce(t.periodo_origen_id, t.periodo_id)
$$;
revoke all on function privado.fin_de_mes_de(public.tareas) from public, anon, authenticated;

/** Partidas que explican la diferencia de una tarea: las de su cuenta con fecha hasta fin de su mes que seguían abiertas a esa fecha. */
create function privado.explicado_por_partidas(t public.tareas) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(p.importe), 0) from public.partidas_conciliacion p
  where (p.tarea_id = t.id or (t.programacion_id is not null and p.programacion_id = t.programacion_id))
    and p.fecha <= privado.fin_de_mes_de(t)
    and (p.cerrada_el is null or p.cerrada_el > privado.fin_de_mes_de(t))
$$;
revoke all on function privado.explicado_por_partidas(public.tareas) from public, anon, authenticated;

-- Terminar: la tolerancia se aplica a lo que las partidas no explican.
create or replace function privado.exigir_para_terminar(t public.tareas) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.conciliaciones; v_faltan integer; tt public.tareas_tipo; v_tol numeric; v_resto numeric;
begin
  select count(*) into v_faltan from public.tareas_pasos where tarea_id = t.id and not hecho;
  if v_faltan > 0 then
    raise exception 'Faltan % paso(s) del checklist. Si no hubo movimiento, terminala en cero.', v_faltan;
  end if;
  select * into tt from public.tareas_tipo where id = t.tarea_tipo_id;
  if t.tipo = 'conciliacion' then
    select * into c from public.conciliaciones where tarea_id = t.id;
    if not found or c.saldo_libros is null or c.saldo_otra_fuente is null then
      raise exception 'Cargá los dos saldos de la conciliación antes de terminar.';
    end if;
    v_tol := privado.tolerancia_de(t);
    v_resto := c.diferencia - privado.explicado_por_partidas(t);
    if abs(v_resto) > v_tol and length(trim(coalesce(c.explicacion, ''))) = 0 then
      if v_resto <> c.diferencia then
        raise exception 'Las partidas no explican $ % de la diferencia: cargá la partida que falta o explicalo antes de terminar.', privado.importe(v_resto);
      end if;
      if v_tol > 0 then
        raise exception 'La diferencia de $ % supera la tolerancia de $ %: explicá las partidas antes de terminar.',
          privado.importe(c.diferencia), privado.importe(v_tol);
      end if;
      raise exception 'La conciliación tiene una diferencia de % sin explicar.', c.diferencia;
    end if;
  end if;
  -- Evidencia obligatoria (la pide la definición; riesgo alto pide al menos una).
  if tt.pide_ruta_papel and length(trim(coalesce(t.evidencia_ruta, ''))) = 0 then
    raise exception 'Esta tarea pide la ruta del archivo del papel de trabajo del mes: cargala en Evidencia antes de terminar.';
  end if;
  if tt.pide_asiento and length(trim(coalesce(t.asiento_quiter, ''))) = 0 then
    raise exception 'Esta tarea pide el número de asiento de Quiter: cargalo en Evidencia antes de terminar.';
  end if;
  if tt.riesgo = 'alto' and length(trim(coalesce(t.evidencia_ruta, ''))) = 0 and length(trim(coalesce(t.asiento_quiter, ''))) = 0 then
    raise exception 'Es una tarea de riesgo alto: cargá en Evidencia la ruta del papel de trabajo o el número de asiento antes de terminar.';
  end if;
end $$;
revoke all on function privado.exigir_para_terminar(public.tareas) from public, anon, authenticated;

/** Tarea de conciliación que se puede cambiar ahora (a cargo o cubierta, mes abierto, no en revisión). */
create function privado.conciliacion_para_cambiar(p_tarea uuid) returns public.tareas
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  if t.tipo <> 'conciliacion' then
    raise exception 'La tarea no es una conciliación.';
  end if;
  return t;
end $$;
revoke all on function privado.conciliacion_para_cambiar(uuid) from public, anon, authenticated;

create function public.agregar_partida(p_tarea uuid, p_fecha date, p_comprobante text, p_descripcion text, p_importe numeric, p_tipo public.tipo_partida)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; v_id uuid;
  v_comp text := privado.texto(p_comprobante, 'el comprobante', 0, 100, false);
  v_desc text := privado.texto(p_descripcion, 'la descripción de la partida', 3, 500);
begin
  t := privado.conciliacion_para_cambiar(p_tarea);
  if p_fecha is null or p_fecha > privado.fin_de_mes_de(t) then
    raise exception 'La fecha de la partida tiene que ser del mes de la conciliación o anterior.' using errcode = '22023';
  end if;
  if p_fecha < privado.fin_de_mes_de(t) - interval '5 years' then
    raise exception 'La fecha de la partida es de hace más de cinco años: revisala.' using errcode = '22023';
  end if;
  if p_importe is null or p_importe = 0 or abs(p_importe) >= 1e16 then
    raise exception 'El importe de la partida va con signo y distinto de cero (positivo si los libros tienen de más).' using errcode = '22023';
  end if;
  if p_tipo is null then
    raise exception 'Elegí el tipo de partida.' using errcode = '22023';
  end if;
  insert into public.partidas_conciliacion (area_id, tarea_id, programacion_id, fecha, comprobante, descripcion, importe, tipo, creada_por)
  values (t.area_id, t.id, t.programacion_id, p_fecha, v_comp, v_desc, round(p_importe, 2), p_tipo, privado.persona_actual())
  returning id into v_id;
  perform privado.anular_firmas(t.id, 'se agregó una partida a la conciliación después de firmar');
  return v_id;
end $$;
revoke all on function public.agregar_partida(uuid, date, text, text, numeric, public.tipo_partida) from public, anon;
grant execute on function public.agregar_partida(uuid, date, text, text, numeric, public.tipo_partida) to authenticated;
comment on function public.agregar_partida(uuid, date, text, text, numeric, public.tipo_partida) is 'Agrega una partida que explica la diferencia de una conciliación (fecha, comprobante, descripción, importe con signo y tipo). Si la tarea estaba firmada, las firmas se caen.';

create function public.quitar_partida(p_partida uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.partidas_conciliacion; t public.tareas;
begin
  select * into p from public.partidas_conciliacion where id = p_partida for update;
  if not found then raise exception 'No encontramos esa partida.'; end if;
  t := privado.conciliacion_para_cambiar(p.tarea_id);
  if p.cerrada_el is not null then
    raise exception 'La partida ya está cerrada: no se quita.';
  end if;
  delete from public.partidas_conciliacion where id = p.id;
  perform privado.anular_firmas(t.id, 'se quitó una partida de la conciliación después de firmar');
end $$;
revoke all on function public.quitar_partida(uuid) from public, anon;
grant execute on function public.quitar_partida(uuid) to authenticated;
comment on function public.quitar_partida(uuid) is 'Quita una partida cargada por error, solo en la conciliación donde se cargó y mientras esa tarea se pueda trabajar (queda en el historial).';

create function public.cerrar_partida(p_partida uuid, p_tarea uuid, p_fecha date) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.partidas_conciliacion; t public.tareas; v_inicio date;
begin
  select * into p from public.partidas_conciliacion where id = p_partida for update;
  if not found then raise exception 'No encontramos esa partida.'; end if;
  t := privado.conciliacion_para_cambiar(p_tarea);
  if t.id <> p.tarea_id and (p.programacion_id is null or t.programacion_id is distinct from p.programacion_id) then
    raise exception 'La partida es de otra cuenta: se cierra desde su propia conciliación.';
  end if;
  if p.cerrada_el is not null then raise exception 'La partida ya está cerrada.'; end if;
  select make_date(pe.anio, pe.mes, 1) into v_inicio from public.periodos pe where pe.id = t.periodo_id;
  -- Un mes cerrado no cambia: la fecha de cierre es del mes abierto de esta conciliación.
  if p_fecha is null or p_fecha < greatest(v_inicio, p.fecha) or p_fecha > privado.hoy() then
    raise exception 'La fecha en que se cerró la partida va desde el % hasta hoy.', to_char(greatest(v_inicio, p.fecha), 'DD/MM/YYYY') using errcode = '22023';
  end if;
  update public.partidas_conciliacion set cerrada_el = p_fecha, cerrada_en_tarea_id = t.id, cerrada_por = privado.persona_actual() where id = p.id;
end $$;
revoke all on function public.cerrar_partida(uuid, uuid, date) from public, anon;
grant execute on function public.cerrar_partida(uuid, uuid, date) to authenticated;
comment on function public.cerrar_partida(uuid, uuid, date) is 'Cierra una partida abierta desde la conciliación del mes abierto de la misma cuenta, con la fecha en que se resolvió (desde el inicio de ese mes hasta hoy).';

/** Asiento sugerido para una partida que dejó de ser temporaria: ajusta la cuenta conciliada por el importe. */
create function privado.asiento_sugerido(p public.partidas_conciliacion) returns text
language sql immutable set search_path = '' as $$
  select case when p.importe > 0
    then 'Asiento sugerido: Debe la contrapartida que corresponda (gasto, ingreso o cuenta a cobrar o pagar) / Haber la cuenta conciliada por $ ' || privado.importe(p.importe)
    else 'Asiento sugerido: Debe la cuenta conciliada / Haber la contrapartida que corresponda (gasto, ingreso o cuenta a cobrar o pagar) por $ ' || privado.importe(abs(p.importe)) end
$$;
revoke all on function privado.asiento_sugerido(public.partidas_conciliacion) from public, anon, authenticated;

create function public.partidas_de_conciliacion(p_tarea uuid)
returns table (id uuid, fecha date, comprobante text, descripcion text, importe numeric, tipo public.tipo_partida, dias integer,
               de_este_mes boolean, explica boolean, cerrada_el date, cerrada_aca boolean, asiento_sugerido text)
language plpgsql stable security definer set search_path = '' as $$
declare t public.tareas; v_fin date;
begin
  select * into t from public.tareas ta where ta.id = p_tarea;
  if not found or not privado.puede_ver_tarea(t.area_id, t.responsable_id, t.revisor_id, t.programacion_id) then
    raise exception 'No encontramos esa tarea.' using errcode = '42501';
  end if;
  v_fin := privado.fin_de_mes_de(t);
  return query
  select p.id, p.fecha, p.comprobante, p.descripcion, p.importe, p.tipo,
         (coalesce(p.cerrada_el, least(privado.hoy(), v_fin)) - p.fecha)::integer,
         p.tarea_id = t.id,
         p.fecha <= v_fin and (p.cerrada_el is null or p.cerrada_el > v_fin),
         p.cerrada_el, p.cerrada_en_tarea_id = t.id,
         case when p.tipo <> 'temporaria' or (coalesce(p.cerrada_el, privado.hoy()) - p.fecha) > 100 then privado.asiento_sugerido(p) end
  from public.partidas_conciliacion p
  where (p.tarea_id = t.id or (t.programacion_id is not null and p.programacion_id = t.programacion_id))
    and p.fecha <= v_fin
    and (p.cerrada_el is null or p.cerrada_el > v_fin - interval '1 month' or p.tarea_id = t.id or p.cerrada_en_tarea_id = t.id)
  order by p.cerrada_el nulls first, p.fecha, p.creada_el;
end $$;
revoke all on function public.partidas_de_conciliacion(uuid) from public, anon;
grant execute on function public.partidas_de_conciliacion(uuid) to authenticated;
comment on function public.partidas_de_conciliacion(uuid) is 'Partidas de una conciliación: las cargadas en ella y las que siguen abiertas de meses anteriores de la misma cuenta, con días de antigüedad, si explican la diferencia del mes y el asiento sugerido (errores, o temporarias de más de 100 días).';

/** Todos los días: avisa al supervisor de las partidas abiertas de más de 100 días, una sola vez, con el asiento sugerido. */
create function public.avisar_partidas_viejas() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  with viejas as (
    select p.*, coalesce((select ta.responsable_id from public.tareas ta where ta.programacion_id = p.programacion_id
                           order by ta.creada_el desc limit 1),
                         (select ta.responsable_id from public.tareas ta where ta.id = p.tarea_id)) as responsable
    from public.partidas_conciliacion p
    where p.cerrada_el is null and p.avisada_el is null and privado.hoy() - p.fecha > 100
    for update of p skip locked
  ), marcadas as (
    update public.partidas_conciliacion x set avisada_el = now() from viejas v where x.id = v.id returning x.id
  ), avisos as (
    insert into public.avisos (persona_id, motivo, tarea_id)
    select coalesce(s.sup, v.responsable),
           'Partida abierta hace más de 100 días en «' || ta.nombre || '»: ' || v.descripcion || ' ($ ' || privado.importe(v.importe) || '). '
           || privado.asiento_sugerido(row(v.id, v.area_id, v.tarea_id, v.programacion_id, v.fecha, v.comprobante, v.descripcion, v.importe, v.tipo,
                v.cerrada_el, v.cerrada_en_tarea_id, v.cerrada_por, v.avisada_el, v.creada_por, v.creada_el)::public.partidas_conciliacion),
           v.tarea_id
    from viejas v join public.tareas ta on ta.id = v.tarea_id
    left join lateral (select s as sup from privado.superiores_de(v.responsable, v.area_id) s limit 1) s on true
    returning 1
  )
  select count(*) into v_n from marcadas;
  return v_n;
end $$;
revoke all on function public.avisar_partidas_viejas() from public, anon, authenticated;
comment on function public.avisar_partidas_viejas() is 'Automática (todos los días, 8:10): avisa una sola vez al supervisor de cada partida de conciliación abierta hace más de 100 días, con el asiento sugerido.';

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('tablero-partidas-viejas', '10 11 * * *', 'select public.avisar_partidas_viejas()');
  end if;
end $$;
