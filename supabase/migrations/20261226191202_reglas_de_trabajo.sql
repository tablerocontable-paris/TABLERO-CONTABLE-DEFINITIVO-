-- 0004 · Reglas de trabajo
-- Mes cerrado congelado, historial y firmas que solo se agregan, ingreso solo con
-- correos dados de alta, y las acciones sobre una tarea (iniciar, terminar,
-- terminar en cero, revisar, reasignar...). Todas validan permisos en la base.

-- 1. Correos: solo dominios habilitados -----------------------------------------
create or replace function privado.validar_correo() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.correo := lower(trim(new.correo));
  if not exists (select 1 from public.dominios_permitidos d
                 where d.dominio = split_part(new.correo, '@', 2)) then
    raise exception 'El correo % no es de un dominio habilitado de la empresa.', new.correo
      using errcode = '23514';
  end if;
  return new;
end $$;
create trigger personas_correo before insert or update of correo on public.personas
  for each row execute function privado.validar_correo();

-- 2. Ingreso: nadie se registra solo. Solo entra un correo que el jefe dio de alta.
create or replace function privado.auth_usuario_permitido() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.personas p
                 where p.correo = lower(trim(new.email)) and p.activa) then
    raise exception 'Correo no habilitado en el tablero.' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function privado.auth_vincular_persona() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.personas p set auth_user_id = new.id
  where p.correo = lower(trim(new.email)) and p.activa and p.auth_user_id is null;
  return new;
end $$;

create trigger tablero_solo_correos_habilitados before insert on auth.users
  for each row execute function privado.auth_usuario_permitido();
create trigger tablero_vincular_persona after insert on auth.users
  for each row execute function privado.auth_vincular_persona();

-- 3. Tareas: datos que no cambian nunca y área tomada del mes ---------------------
create or replace function privado.tareas_consistencia() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    select pe.area_id into new.area_id from public.periodos pe where pe.id = new.periodo_id;
    new.estado_al_cierre := null;
    return new;
  end if;
  if new.periodo_id <> old.periodo_id or new.area_id <> old.area_id or new.origen <> old.origen
     or new.tarea_origen_id is distinct from old.tarea_origen_id
     or new.periodo_origen_id is distinct from old.periodo_origen_id
     or new.creada_el <> old.creada_el or new.creada_por is distinct from old.creada_por then
    raise exception 'El mes, el origen y la fecha de creación de una tarea no se cambian.' using errcode = '42501';
  end if;
  if old.estado_al_cierre is not null and new.estado_al_cierre is distinct from old.estado_al_cierre then
    raise exception 'La foto del cierre no se cambia.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger tareas_consistencia before insert or update on public.tareas
  for each row execute function privado.tareas_consistencia();

-- 4. Un mes cerrado no acepta cambios, ni del jefe ------------------------------
create or replace function privado.bloquear_mes_cerrado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_periodo uuid; v_tarea uuid;
begin
  if tg_table_name = 'tareas' then
    if tg_op in ('UPDATE', 'DELETE') and not privado.periodo_abierto(old.periodo_id) then
      raise exception 'El mes de esta tarea está cerrado: la corrección va como tarea anexa en el mes abierto.' using errcode = '42501';
    end if;
    if tg_op in ('INSERT', 'UPDATE') and not privado.periodo_abierto(new.periodo_id) then
      raise exception 'Ese mes está cerrado.' using errcode = '42501';
    end if;
  else
    v_tarea := case when tg_op = 'DELETE' then old.tarea_id else new.tarea_id end;
    select ta.periodo_id into v_periodo from public.tareas ta where ta.id = v_tarea;
    if not privado.periodo_abierto(v_periodo) then
      raise exception 'El mes de esta tarea está cerrado: la corrección va como tarea anexa en el mes abierto.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.tarea_id <> old.tarea_id then
      raise exception 'No se puede mover a otra tarea.' using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$
declare t text;
begin
  foreach t in array array['tareas', 'tareas_pasos', 'conciliaciones', 'firmas', 'hallazgos', 'comentarios', 'tiempos'] loop
    execute format('create trigger mes_cerrado before insert or update or delete on public.%I
                    for each row execute function privado.bloquear_mes_cerrado()', t);
  end loop;
end $$;

-- 5. Lo que solo se agrega: historial, firmas, comentarios, cambios de clave.
--    Las tareas y sus pasos no se borran: una tarea que no va se anula.
create or replace function privado.solo_agregar() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% solo admite agregar: no se edita ni se borra.', tg_table_name using errcode = '42501';
end $$;

do $$
declare t text;
begin
  foreach t in array array['historial', 'firmas', 'comentarios', 'accesos_cambios'] loop
    execute format('create trigger solo_agregar before update or delete on public.%I
                    for each row execute function privado.solo_agregar()', t);
    execute format('create trigger solo_agregar_truncate before truncate on public.%I
                    for each statement execute function privado.solo_agregar()', t);
  end loop;
  foreach t in array array['tareas', 'tareas_pasos', 'periodos'] loop
    execute format('create trigger no_borrar before delete on public.%I
                    for each row execute function privado.solo_agregar()', t);
    execute format('create trigger no_borrar_truncate before truncate on public.%I
                    for each statement execute function privado.solo_agregar()', t);
  end loop;
end $$;

-- 6. Cambio de clave de un acceso: avisa a los demás titulares --------------------
create or replace function privado.avisar_cambio_clave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.avisos (persona_id, motivo)
  select at.persona_id,
         'Cambió la clave de ' || a.sitio || ' (la cambió ' || p.nombre || ')'
  from public.accesos_titulares at
  join public.accesos a on a.id = at.acceso_id
  join public.personas p on p.id = new.persona_id
  where at.acceso_id = new.acceso_id and at.persona_id <> new.persona_id;
  return new;
end $$;
create trigger avisar_cambio_clave after insert on public.accesos_cambios
  for each row execute function privado.avisar_cambio_clave();

-- 7. Funciones de apoyo para las acciones ----------------------------------------
create or replace function privado.yo() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  v := privado.persona_actual();
  if v is null then
    raise exception 'Tenés que iniciar sesión.' using errcode = '42501';
  end if;
  return v;
end $$;

create or replace function privado.puede_trabajar_tarea(p_area uuid, p_responsable uuid, p_programacion uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.persona_actual() = p_responsable
      or privado.la_cubro_hoy(p_responsable, p_programacion)
      or privado.puede_gestionar_tarea(p_area, p_responsable)
$$;

-- Trae la tarea bloqueada para cambiarla y verifica que el mes esté abierto.
create or replace function privado.tarea_para_cambiar(p_tarea uuid) returns public.tareas
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  select * into t from public.tareas where id = p_tarea for update;
  if not found or not privado.puede_ver_tarea(t.area_id, t.responsable_id, t.revisor_id, t.programacion_id) then
    raise exception 'No existe la tarea o no la podés ver.' using errcode = '42501';
  end if;
  if not privado.periodo_abierto(t.periodo_id) then
    raise exception 'El mes de esta tarea está cerrado: la corrección va como tarea anexa en el mes abierto.' using errcode = '42501';
  end if;
  return t;
end $$;

create or replace function privado.exigir_trabajo(t public.tareas) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.puede_trabajar_tarea(t.area_id, t.responsable_id, t.programacion_id) then
    raise exception 'Esta tarea no está a tu cargo.' using errcode = '42501';
  end if;
  if t.estado in ('terminada', 'anulada') then
    raise exception 'La tarea ya está %.', t.estado;
  end if;
end $$;

create or replace function privado.exigir_gestion(t public.tareas) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.puede_gestionar_tarea(t.area_id, t.responsable_id) then
    raise exception 'Solo el jefe del área o el supervisor de la persona puede hacer esto.' using errcode = '42501';
  end if;
end $$;

-- Mes abierto donde van las tareas nuevas: el del mes en curso; si ya se cerró, el abierto más reciente.
create or replace function privado.periodo_actual(p_area uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select pe.id from public.periodos pe
  where pe.area_id = p_area and pe.estado = 'abierto'
  order by (pe.anio = extract(year from privado.hoy()) and pe.mes = extract(month from privado.hoy())) desc,
           pe.anio desc, pe.mes desc
  limit 1
$$;

-- Cierra la tarea: con doble firma pasa a revisión; si no, queda terminada.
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
  update public.tiempos set fin = now() where tarea_id = t.id and fin is null;
  return v_estado;
end $$;

revoke all on all functions in schema privado from public, anon;
grant execute on all functions in schema privado to authenticated, service_role;

-- 8. Acciones sobre tareas (lo único que cambia una tarea desde la pantalla) ------

create or replace function public.iniciar_tarea(p_tarea uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  update public.tareas set estado = 'en_curso', iniciada_el = coalesce(iniciada_el, now()),
         esperando_a = null, esperando_desde = null
  where id = t.id and estado in ('pendiente', 'esperando');
end $$;

create or replace function public.marcar_paso(p_paso uuid, p_hecho boolean, p_ruta_respaldo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tarea uuid; t public.tareas;
begin
  select tarea_id into v_tarea from public.tareas_pasos where id = p_paso;
  t := privado.tarea_para_cambiar(v_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  update public.tareas_pasos set
    hecho = p_hecho,
    hecho_por = case when p_hecho then privado.persona_actual() end,
    hecho_el = case when p_hecho then now() end,
    ruta_respaldo = coalesce(nullif(trim(p_ruta_respaldo), ''), ruta_respaldo)
  where id = p_paso;
  update public.tareas set estado = 'en_curso', iniciada_el = coalesce(iniciada_el, now())
  where id = t.id and estado = 'pendiente';
end $$;

create or replace function public.poner_esperando(p_tarea uuid, p_a_quien text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if length(trim(coalesce(p_a_quien, ''))) = 0 then
    raise exception 'Indicá a quién estás esperando.';
  end if;
  update public.tareas set estado = 'esperando', esperando_a = trim(p_a_quien), esperando_desde = now()
  where id = t.id;
end $$;

create or replace function public.guardar_conciliacion(
  p_tarea uuid, p_saldo_libros numeric, p_saldo_otra_fuente numeric, p_explicacion text default null
) returns numeric
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; v_dif numeric;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.tipo <> 'conciliacion' then
    raise exception 'La tarea no es una conciliación.';
  end if;
  insert into public.conciliaciones (tarea_id, saldo_libros, saldo_otra_fuente, explicacion, actualizada_el)
  values (t.id, p_saldo_libros, p_saldo_otra_fuente, nullif(trim(p_explicacion), ''), now())
  on conflict (tarea_id) do update set
    saldo_libros = excluded.saldo_libros, saldo_otra_fuente = excluded.saldo_otra_fuente,
    explicacion = excluded.explicacion, actualizada_el = now()
  returning diferencia into v_dif;
  return v_dif;
end $$;

-- Terminar con movimiento: checklist completo y, si es conciliación, diferencia cero o explicada.
create or replace function public.terminar_tarea(p_tarea uuid) returns public.estado_tarea
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; c public.conciliaciones; v_faltan integer;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea ya está en revisión.';
  end if;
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
  return privado.cerrar_tarea(t, 'con_movimiento', null);
end $$;

-- Terminar en cero: sin movimiento (por ejemplo, una facturación que depende de un
-- objetivo que no se cumplió). No exige el checklist, pero sí el motivo, que queda
-- en la tarea y como comentario.
create or replace function public.terminar_en_cero(p_tarea uuid, p_motivo text) returns public.estado_tarea
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; v_estado public.estado_tarea;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea ya está en revisión.';
  end if;
  if not t.permite_en_cero then
    raise exception 'Esta tarea no se puede terminar en cero.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escribí el motivo por el que se termina en cero.';
  end if;
  v_estado := privado.cerrar_tarea(t, 'en_cero', p_motivo);
  insert into public.comentarios (tarea_id, autor_id, texto)
  values (t.id, privado.persona_actual(), 'Terminada en cero: ' || trim(p_motivo));
  return v_estado;
end $$;

-- Revisión (doble firma): el revisor aprueba o la devuelve con un comentario.
create or replace function public.revisar_tarea(p_tarea uuid, p_aprobada boolean, p_comentario text default null) returns public.estado_tarea
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  if t.estado <> 'en_revision' then
    raise exception 'La tarea no está esperando revisión.';
  end if;
  if privado.persona_actual() is distinct from t.revisor_id and not privado.es_jefe_de(t.area_id) then
    raise exception 'Solo el revisor o el jefe del área revisa esta tarea.' using errcode = '42501';
  end if;
  if privado.persona_actual() = t.responsable_id then
    raise exception 'Quien preparó la tarea no la puede revisar.' using errcode = '42501';
  end if;
  if p_aprobada then
    insert into public.firmas (tarea_id, persona_id, tipo) values (t.id, privado.persona_actual(), 'reviso');
    update public.tareas set estado = 'terminada', terminada_el = now(), terminada_por = privado.persona_actual()
    where id = t.id;
    if length(trim(coalesce(p_comentario, ''))) > 0 then
      insert into public.comentarios (tarea_id, autor_id, texto) values (t.id, privado.persona_actual(), trim(p_comentario));
    end if;
    return 'terminada';
  end if;
  if length(trim(coalesce(p_comentario, ''))) = 0 then
    raise exception 'Para devolver la tarea escribí qué hay que corregir.';
  end if;
  update public.tareas set estado = 'en_curso', resultado = null, motivo_en_cero = null where id = t.id;
  insert into public.comentarios (tarea_id, autor_id, texto)
  values (t.id, privado.persona_actual(), 'Devuelta en revisión: ' || trim(p_comentario));
  return 'en_curso';
end $$;

create or replace function public.reabrir_tarea(p_tarea uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_gestion(t);
  if t.estado not in ('terminada', 'anulada') then
    raise exception 'Solo se reabre una tarea terminada o anulada.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Escribí el motivo.';
  end if;
  update public.tareas set estado = 'en_curso', resultado = null, motivo_en_cero = null,
         terminada_el = null, terminada_por = null
  where id = t.id;
  insert into public.comentarios (tarea_id, autor_id, texto) values (t.id, privado.persona_actual(), 'Reabierta: ' || trim(p_motivo));
end $$;

create or replace function public.anular_tarea(p_tarea uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_gestion(t);
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Escribí el motivo.';
  end if;
  update public.tareas set estado = 'anulada', resultado = null, esperando_a = null, esperando_desde = null
  where id = t.id;
  update public.tiempos set fin = now() where tarea_id = t.id and fin is null;
  insert into public.comentarios (tarea_id, autor_id, texto) values (t.id, privado.persona_actual(), 'Anulada: ' || trim(p_motivo));
end $$;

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
     and p_responsable not in (select privado.mi_equipo()) then
    raise exception 'Solo podés reasignar dentro de tu equipo.' using errcode = '42501';
  end if;
  update public.tareas set responsable_id = p_responsable where id = t.id;
end $$;

create or replace function public.marcar_urgente(p_tarea uuid, p_urgente boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_gestion(t);
  update public.tareas set urgente = p_urgente where id = t.id;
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

-- Corrección de un mes cerrado: tarea anexa en el mes abierto, enlazada a la original.
create or replace function public.crear_tarea_anexa(p_tarea_original uuid, p_nombre text, p_detalle text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.yo(); o public.tareas; v_periodo uuid; v_id uuid;
begin
  select * into o from public.tareas where id = p_tarea_original;
  if not found or not privado.puede_ver_tarea(o.area_id, o.responsable_id, o.revisor_id, o.programacion_id) then
    raise exception 'No existe la tarea o no la podés ver.' using errcode = '42501';
  end if;
  v_periodo := privado.periodo_actual(o.area_id);
  if v_periodo is null then
    raise exception 'No hay un mes abierto en el área.';
  end if;
  insert into public.tareas (periodo_id, area_id, tarea_tipo_id, nombre, detalle, tipo, empresa_id, sucursal_id,
                             unidad_id, responsable_id, revisor_id, peso, doble_firma, permite_en_cero,
                             ruta_papel, origen, tarea_origen_id, creada_por)
  values (v_periodo, o.area_id, o.tarea_tipo_id, coalesce(nullif(trim(p_nombre), ''), 'Corrección: ' || o.nombre),
          p_detalle, case when o.tipo = 'conciliacion' then 'conciliacion'::public.tipo_tarea else 'comun' end,
          o.empresa_id, o.sucursal_id, o.unidad_id, o.responsable_id, o.revisor_id, o.peso, o.doble_firma,
          o.permite_en_cero, o.ruta_papel, 'anexa', o.id, v_yo)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.iniciar_cronometro(p_tarea uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; v_id uuid;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  update public.tiempos set fin = now() where persona_id = privado.persona_actual() and fin is null;
  insert into public.tiempos (tarea_id, persona_id) values (t.id, privado.persona_actual()) returning id into v_id;
  update public.tareas set estado = 'en_curso', iniciada_el = coalesce(iniciada_el, now())
  where id = t.id and estado = 'pendiente';
  return v_id;
end $$;

create or replace function public.detener_cronometro() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.tiempos set fin = now() where persona_id = privado.yo() and fin is null;
end $$;

create or replace function public.cargar_hallazgo(p_tarea uuid, p_tipo public.tipo_hallazgo, p_detalle text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; v_id uuid;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  if privado.persona_actual() is distinct from t.revisor_id
     and not privado.puede_gestionar_tarea(t.area_id, t.responsable_id) then
    raise exception 'Cargan hallazgos el revisor, el supervisor o el jefe.' using errcode = '42501';
  end if;
  insert into public.hallazgos (tarea_id, tipo, detalle, cargado_por)
  values (t.id, p_tipo, trim(p_detalle), privado.persona_actual()) returning id into v_id;
  insert into public.avisos (persona_id, motivo, tarea_id)
  values (t.responsable_id, 'Hallazgo en ' || t.nombre, t.id);
  return v_id;
end $$;

create or replace function public.corregir_hallazgo(p_hallazgo uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tarea uuid; t public.tareas;
begin
  select tarea_id into v_tarea from public.hallazgos where id = p_hallazgo;
  t := privado.tarea_para_cambiar(v_tarea);
  perform privado.exigir_trabajo(t);
  update public.hallazgos set corregido = true, corregido_por = privado.persona_actual(), corregido_el = now()
  where id = p_hallazgo and not corregido;
end $$;

-- 9. Personas: altas, cambios y bajas (jefe del área o administrador) ------------

create or replace function public.dar_de_alta(
  p_nombre text, p_correo text, p_area uuid, p_rol public.rol_area, p_jefe_directo uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.yo(); v_id uuid;
begin
  if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área o un administrador da altas.' using errcode = '42501';
  end if;
  if p_rol = 'jefe' and not privado.es_admin() then
    raise exception 'Un jefe de área lo da de alta un administrador.' using errcode = '42501';
  end if;
  insert into public.personas (nombre, correo, creada_por)
  values (trim(p_nombre), lower(trim(p_correo)), v_yo)
  on conflict (correo) do update set activa = true, nombre = excluded.nombre
  returning id into v_id;
  if exists (select 1 from public.membresias where persona_id = v_id and area_id = p_area and hasta is null) then
    raise exception 'La persona ya está en esa área.';
  end if;
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id)
  values (v_id, p_area, p_rol, p_jefe_directo);
  return v_id;
end $$;

create or replace function public.cambiar_membresia(
  p_persona uuid, p_area uuid, p_rol public.rol_area, p_jefe_directo uuid
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.yo();
  if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área o un administrador cambia roles.' using errcode = '42501';
  end if;
  if p_rol = 'jefe' and not privado.es_admin() then
    raise exception 'Solo un administrador nombra jefes.' using errcode = '42501';
  end if;
  if p_jefe_directo = p_persona then
    raise exception 'Una persona no puede ser su propio jefe.';
  end if;
  update public.membresias set rol = p_rol, jefe_directo_id = p_jefe_directo
  where persona_id = p_persona and area_id = p_area and hasta is null;
  if not found then
    raise exception 'La persona no está en esa área.';
  end if;
end $$;

create or replace function public.dar_de_baja(p_persona uuid, p_area uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.yo();
  if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área o un administrador da bajas.' using errcode = '42501';
  end if;
  update public.membresias set hasta = greatest(privado.hoy(), desde)
  where persona_id = p_persona and area_id = p_area and hasta is null;
  update public.personas set activa = false
  where id = p_persona
    and not exists (select 1 from public.membresias m where m.persona_id = p_persona and m.hasta is null);
end $$;

-- Permisos de las acciones: solo con sesión iniciada.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' loop
    execute format('revoke all on function %s from public, anon', f.firma);
    execute format('grant execute on function %s to authenticated, service_role', f.firma);
  end loop;
end $$;
