-- 0008 · Primera ronda de correcciones de vale (28/12/2026)
-- 1. Catálogo sin duplicados: una definición por tipo de tarea; lo que distingue
--    cada caso (empresa, banco, marca) va en la programación.
-- 2. Peso y minutos por programación (se cargan en el cuestionario del primer ingreso).
-- 3. Reabrir una tarea terminada, con aviso al superior.
-- 4. Pedir revisión, volver a pendiente y avisos al revisor y al responsable.
-- 5. Tarea nueva: de una sola vez o mensual, con peso elegido y checklist.
-- 6. Ausencias: no se superponen y el reemplazo no puede estar ausente a la vez.

-- 1 y 2. Programaciones ------------------------------------------------------------
alter table public.programaciones
  add column referencia text check (referencia is null or length(trim(referencia)) > 0),
  add column peso smallint check (peso in (1, 2, 3, 5)),
  add column minutos_estandar integer check (minutos_estandar > 0);
comment on column public.programaciones.referencia is 'Lo que distingue este caso dentro de la misma definición (banco, cuenta, marca). La tarea del mes se llama "definición · referencia".';
comment on column public.programaciones.peso is 'Peso de esta tarea para esta persona y empresa. Vacío = el peso de la definición.';
comment on column public.programaciones.minutos_estandar is 'Minutos que lleva esta tarea, según el cuestionario. Vacío = los de la definición.';

-- ¿A quién avisar como superior de una persona en un área? El jefe directo; si no
-- tiene, los jefes del área. Nunca a la misma persona.
create or replace function privado.superiores_de(p_persona uuid, p_area uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with directo as (
    select m.jefe_directo_id as id from public.membresias m
    join public.personas p on p.id = m.jefe_directo_id and p.activa
    where m.persona_id = p_persona and m.area_id = p_area and m.hasta is null
      and m.jefe_directo_id is not null and m.jefe_directo_id <> p_persona
  )
  select id from directo
  union
  select m.persona_id from public.membresias m
  join public.personas p on p.id = m.persona_id and p.activa
  where not exists (select 1 from directo)
    and m.area_id = p_area and m.rol = 'jefe' and m.hasta is null and m.persona_id <> p_persona
$$;

create or replace function privado.nombre_persona(p_persona uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select nombre from public.personas where id = p_persona), 'Alguien')
$$;

-- Crea la tarea del mes de una programación (una sola vez por mes).
create or replace function privado.crear_tarea_de_programacion(p_programacion uuid, p_periodo uuid, p_creada_por uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  pr public.programaciones; tt public.tareas_tipo; pe public.periodos; v_resp uuid; v_desde date; v_tarea uuid;
begin
  select * into pr from public.programaciones where id = p_programacion;
  select * into tt from public.tareas_tipo where id = pr.tarea_tipo_id;
  select * into pe from public.periodos where id = p_periodo;
  v_desde := greatest(make_date(pe.anio, pe.mes, 1), privado.hoy());

  -- Responsable: el de la programación, salvo traspaso vigente al inicio del mes.
  select t.a_id into v_resp from public.traspasos t
  where t.de_id = pr.responsable_id and t.desde <= v_desde
    and (t.hasta is null or t.hasta >= v_desde)
    and (t.programacion_id is null or t.programacion_id = pr.id)
  order by (t.programacion_id is null), t.desde desc
  limit 1;

  insert into public.tareas (periodo_id, area_id, tarea_tipo_id, programacion_id, nombre, tipo, empresa_id,
                             sucursal_id, unidad_id, responsable_id, revisor_id, peso, doble_firma,
                             permite_en_cero, ruta_papel, vence_el, origen, creada_por)
  values (pe.id, tt.area_id, tt.id, pr.id,
          tt.nombre || coalesce(' · ' || nullif(trim(pr.referencia), ''), ''),
          tt.tipo, pr.empresa_id, pr.sucursal_id, pr.unidad_id, coalesce(v_resp, pr.responsable_id), pr.revisor_id,
          coalesce(pr.peso, tt.peso), tt.doble_firma, tt.permite_en_cero, tt.ruta_papel,
          privado.calcular_vence(pr.id, pe.id), 'programada', p_creada_por)
  on conflict (programacion_id, periodo_id) where origen = 'programada' do nothing
  returning id into v_tarea;

  if v_tarea is not null then
    insert into public.tareas_pasos (tarea_id, orden, texto, es_control, pide_respaldo)
    select v_tarea, s.orden, s.texto, s.es_control, s.pide_respaldo
    from public.tareas_tipo_pasos s where s.tarea_tipo_id = tt.id;
    if tt.tipo = 'conciliacion' then
      insert into public.conciliaciones (tarea_id) values (v_tarea);
    end if;
  end if;
  return v_tarea;
end $$;

-- Generar un mes: misma regla de siempre, ahora con referencia y peso de la programación.
create or replace function public.generar_periodo(p_area uuid, p_anio int, p_mes int) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_periodo public.periodos; pr record; v_creadas int := 0;
begin
  if auth.uid() is not null and not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área abre un mes.' using errcode = '42501';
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

-- Peso y minutos de una programación (cuestionario del primer ingreso o pantalla del jefe).
-- Lo fijan el jefe del área o el supervisor de la persona. Actualiza las tareas abiertas del mes.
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
              and (pr.responsable_id = v_yo or pr.responsable_id in (select privado.mi_equipo())))) then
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

-- 3 y 4. Cierre, revisión y reapertura ---------------------------------------------

-- Lo que exige terminar con movimiento (checklist completo; conciliación con saldos y diferencia explicada).
create or replace function privado.exigir_para_terminar(t public.tareas) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.conciliaciones; v_faltan integer;
begin
  select count(*) into v_faltan from public.tareas_pasos where tarea_id = t.id and not hecho;
  if v_faltan > 0 then
    raise exception 'Faltan % paso(s) del checklist. Si no hubo movimiento, terminala en cero.', v_faltan;
  end if;
  if t.tipo = 'conciliacion' then
    select * into c from public.conciliaciones where tarea_id = t.id;
    if not found or c.saldo_libros is null or c.saldo_otra_fuente is null then
      raise exception 'Cargá los dos saldos de la conciliación antes de terminar.';
    end if;
    if c.diferencia <> 0 and length(trim(coalesce(c.explicacion, ''))) = 0 then
      raise exception 'La conciliación tiene una diferencia de % sin explicar.', c.diferencia;
    end if;
  end if;
end $$;

-- Cierra la tarea: con doble firma pasa a revisión (y le avisa al revisor); si no, queda terminada.
create or replace function privado.cerrar_tarea(t public.tareas, p_resultado public.resultado_tarea, p_motivo text) returns public.estado_tarea
language plpgsql security definer set search_path = '' as $$
declare v_estado public.estado_tarea;
begin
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

create or replace function public.terminar_tarea(p_tarea uuid) returns public.estado_tarea
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea ya está en revisión.';
  end if;
  perform privado.exigir_para_terminar(t);
  return privado.cerrar_tarea(t, 'con_movimiento', null);
end $$;

-- Pedir revisión: termina la tarea y la deja en revisión aunque no tenga doble firma.
-- Revisa quien se indique; si no, el revisor cargado; si no, el superior del responsable.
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

-- Revisión: el revisor aprueba o la devuelve con un comentario (y le llega un aviso al responsable).
create or replace function public.revisar_tarea(p_tarea uuid, p_aprobada boolean, p_comentario text default null) returns public.estado_tarea
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; v_yo uuid := privado.persona_actual();
begin
  t := privado.tarea_para_cambiar(p_tarea);
  if t.estado <> 'en_revision' then
    raise exception 'La tarea no está esperando revisión.';
  end if;
  if v_yo is distinct from t.revisor_id and not privado.es_jefe_de(t.area_id) then
    raise exception 'Solo el revisor o el jefe del área revisa esta tarea.' using errcode = '42501';
  end if;
  if v_yo = t.responsable_id
     or exists (select 1 from public.firmas f where f.tarea_id = t.id and f.tipo = 'preparo' and f.persona_id = v_yo) then
    raise exception 'Quien preparó la tarea no la puede revisar.' using errcode = '42501';
  end if;
  if p_aprobada then
    insert into public.firmas (tarea_id, persona_id, tipo) values (t.id, v_yo, 'reviso');
    update public.tareas set estado = 'terminada', terminada_el = now(), terminada_por = v_yo where id = t.id;
    if length(trim(coalesce(p_comentario, ''))) > 0 then
      insert into public.comentarios (tarea_id, autor_id, texto) values (t.id, v_yo, trim(p_comentario));
    end if;
    return 'terminada';
  end if;
  if length(trim(coalesce(p_comentario, ''))) = 0 then
    raise exception 'Para devolver la tarea escribí qué hay que corregir.';
  end if;
  update public.tareas set estado = 'en_curso', resultado = null, motivo_en_cero = null where id = t.id;
  insert into public.comentarios (tarea_id, autor_id, texto)
  values (t.id, v_yo, 'Devuelta en revisión: ' || trim(p_comentario));
  insert into public.avisos (persona_id, motivo, tarea_id)
  values (t.responsable_id, privado.nombre_persona(v_yo) || ' te devolvió «' || t.nombre || '»: ' || trim(p_comentario), t.id);
  return 'en_curso';
end $$;

-- Reabrir: una tarea terminada la reabre quien la trabaja (responsable, su reemplazo,
-- su supervisor o el jefe); una anulada, solo quien gestiona. Siempre con motivo y
-- con aviso al superior de quien la reabre (y al responsable, si la reabrió otro).
drop function public.reabrir_tarea(uuid, text);
create or replace function public.reabrir_tarea(p_tarea uuid, p_motivo text, p_a_pendiente boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; v_yo uuid := privado.yo(); v_motivo text := trim(coalesce(p_motivo, ''));
begin
  t := privado.tarea_para_cambiar(p_tarea);
  if t.estado = 'terminada' then
    if not privado.puede_trabajar_tarea(t.area_id, t.responsable_id, t.programacion_id) then
      raise exception 'Esta tarea no está a tu cargo.' using errcode = '42501';
    end if;
  elsif t.estado = 'anulada' then
    perform privado.exigir_gestion(t);
  else
    raise exception 'Solo se reabre una tarea terminada o anulada.';
  end if;
  if length(v_motivo) < 3 then
    raise exception 'Escribí el motivo por el que la reabrís.';
  end if;
  update public.tareas set estado = case when p_a_pendiente then 'pendiente'::public.estado_tarea else 'en_curso' end,
         resultado = null, motivo_en_cero = null, terminada_el = null, terminada_por = null,
         esperando_a = null, esperando_desde = null
  where id = t.id;
  insert into public.comentarios (tarea_id, autor_id, texto) values (t.id, v_yo, 'Reabierta: ' || v_motivo);
  insert into public.avisos (persona_id, motivo, tarea_id)
  select s, privado.nombre_persona(v_yo) || ' reabrió «' || t.nombre || '»: ' || v_motivo, t.id
  from privado.superiores_de(v_yo, t.area_id) s;
  if t.responsable_id <> v_yo then
    insert into public.avisos (persona_id, motivo, tarea_id)
    select t.responsable_id, privado.nombre_persona(v_yo) || ' reabrió «' || t.nombre || '»: ' || v_motivo, t.id
    where t.responsable_id not in (select s from privado.superiores_de(v_yo, t.area_id) s);
  end if;
end $$;

-- Volver a pendiente (desde en curso o esperando): por ejemplo, al mover la tarjeta.
create or replace function public.volver_a_pendiente(p_tarea uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado not in ('en_curso', 'esperando') then
    raise exception 'Solo vuelve a pendiente una tarea en curso o esperando.';
  end if;
  update public.tareas set estado = 'pendiente', esperando_a = null, esperando_desde = null where id = t.id;
  update public.tiempos set fin = now() where tarea_id = t.id and fin is null;
end $$;

-- 5. Tarea nueva ------------------------------------------------------------------
-- De una sola vez: queda en el mes abierto. Mensual: crea (o reutiliza) la definición
-- del catálogo, la programación de todos los meses y la tarea de este mes.
-- El peso se elige siempre (no hay peso de fábrica) y se puede cargar el checklist.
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
  else
    update public.tareas_tipo set activa = true where id = v_tipo and not activa;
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

-- 6. Ausencias ------------------------------------------------------------------------
create or replace function privado.validar_ausencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.ausencias;
begin
  select * into o from public.ausencias a
  where a.persona_id = new.persona_id and a.id <> new.id and daterange(a.desde, a.hasta, '[]') && daterange(new.desde, new.hasta, '[]')
  limit 1;
  if found then
    raise exception '% ya tiene una ausencia del % al % que se superpone.', privado.nombre_persona(new.persona_id),
      to_char(o.desde, 'DD/MM/YYYY'), to_char(o.hasta, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  if new.reemplazo_id is not null then
    select * into o from public.ausencias a
    where a.persona_id = new.reemplazo_id and a.id <> new.id and daterange(a.desde, a.hasta, '[]') && daterange(new.desde, new.hasta, '[]')
    limit 1;
    if found then
      raise exception '% no puede reemplazar: está ausente del % al %.', privado.nombre_persona(new.reemplazo_id),
        to_char(o.desde, 'DD/MM/YYYY'), to_char(o.hasta, 'DD/MM/YYYY') using errcode = '23514';
    end if;
    if not exists (select 1 from public.membresias m1 join public.membresias m2 on m2.area_id = m1.area_id
                   where m1.persona_id = new.persona_id and m2.persona_id = new.reemplazo_id
                     and (m1.hasta is null or m1.hasta >= new.desde) and (m2.hasta is null or m2.hasta >= new.desde)) then
      raise exception 'El reemplazo tiene que estar en la misma área.' using errcode = '23514';
    end if;
  end if;
  select * into o from public.ausencias a
  where a.reemplazo_id = new.persona_id and a.id <> new.id and daterange(a.desde, a.hasta, '[]') && daterange(new.desde, new.hasta, '[]')
  limit 1;
  if found then
    raise exception '% reemplaza a % del % al %: no puede estar ausente en esas fechas.', privado.nombre_persona(new.persona_id),
      privado.nombre_persona(o.persona_id), to_char(o.desde, 'DD/MM/YYYY'), to_char(o.hasta, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  return new;
end $$;
create trigger validar_ausencia before insert or update on public.ausencias
  for each row execute function privado.validar_ausencia();

-- Permisos --------------------------------------------------------------------------
revoke all on all functions in schema privado from public, anon;
grant execute on all functions in schema privado to authenticated, service_role;
revoke all on function privado.validar_ausencia() from authenticated;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname <> 'abrir_meses_automatico' loop
    execute format('revoke all on function %s from public, anon', f.firma);
    execute format('grant execute on function %s to authenticated, service_role', f.firma);
  end loop;
end $$;
