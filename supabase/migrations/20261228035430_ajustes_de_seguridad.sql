-- 0007 · Ajustes de seguridad (revisión del 28/12 de las 22 funciones que el
-- aviso de Supabase marca como ejecutables por usuarios con sesión).
-- Las 22 son las acciones de la pantalla y deben poder llamarse con sesión;
-- todas validan quién llama. Esta migración cierra 5 huecos encontrados:
--   1. Quien firmó "preparó" (aunque sea el jefe) no puede firmar "revisó".
--   2. En revisión no se cambian los saldos de una conciliación ni se pone en espera.
--   3. Un jefe de área no puede reactivar ni renombrar a alguien de otra área.
--   4. Un jefe de área no puede bajar ni cambiar a otro jefe (eso lo hace un administrador).
--   5. El jefe directo tiene que estar en la misma área (si no, daría vista a otra área).
-- Además: un hallazgo se puede marcar corregido aunque la tarea ya esté terminada.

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
end $$;

-- 1. Segregación: quien preparó no revisa.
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
  if privado.persona_actual() = t.responsable_id
     or exists (select 1 from public.firmas f
                where f.tarea_id = t.id and f.tipo = 'preparo' and f.persona_id = privado.persona_actual()) then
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

-- 2. En revisión no se toca lo que se está revisando.
create or replace function public.guardar_conciliacion(
  p_tarea uuid, p_saldo_libros numeric, p_saldo_otra_fuente numeric, p_explicacion text default null
) returns numeric
language plpgsql security definer set search_path = '' as $$
declare t public.tareas; v_dif numeric;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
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

create or replace function public.poner_esperando(p_tarea uuid, p_a_quien text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  if length(trim(coalesce(p_a_quien, ''))) = 0 then
    raise exception 'Indicá a quién estás esperando.';
  end if;
  update public.tareas set estado = 'esperando', esperando_a = trim(p_a_quien), esperando_desde = now()
  where id = t.id;
end $$;

-- 3 y 5. Altas: un jefe no toca a personas de otras áreas ni a administradores.
create or replace function public.dar_de_alta(
  p_nombre text, p_correo text, p_area uuid, p_rol public.rol_area, p_jefe_directo uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_yo uuid := privado.yo(); v_id uuid; v_admin boolean; v_correo text := lower(trim(p_correo));
begin
  if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área o un administrador da altas.' using errcode = '42501';
  end if;
  if p_rol = 'jefe' and not privado.es_admin() then
    raise exception 'Un jefe de área lo da de alta un administrador.' using errcode = '42501';
  end if;
  select id, es_admin into v_id, v_admin from public.personas where correo = v_correo;
  if v_id is not null and not privado.es_admin() and (
       v_admin
       or exists (select 1 from public.membresias m
                  where m.persona_id = v_id and m.area_id <> p_area
                    and (m.hasta is null or m.hasta >= privado.hoy()))) then
    raise exception 'Esa persona ya está en otra área: la suma un administrador.' using errcode = '42501';
  end if;
  if v_id is null then
    insert into public.personas (nombre, correo, creada_por) values (trim(p_nombre), v_correo, v_yo)
    returning id into v_id;
  else
    update public.personas set activa = true where id = v_id;
  end if;
  if exists (select 1 from public.membresias where persona_id = v_id and area_id = p_area and hasta is null) then
    raise exception 'La persona ya está en esa área.';
  end if;
  perform privado.validar_jefe_directo(v_id, p_area, p_jefe_directo);
  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id)
  values (v_id, p_area, p_rol, p_jefe_directo);
  return v_id;
end $$;

-- 4 y 5. Cambios de rol y jefe directo.
create or replace function public.cambiar_membresia(
  p_persona uuid, p_area uuid, p_rol public.rol_area, p_jefe_directo uuid
) returns void
language plpgsql security definer set search_path = '' as $$
declare v_rol_actual public.rol_area;
begin
  perform privado.yo();
  if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área o un administrador cambia roles.' using errcode = '42501';
  end if;
  select rol into v_rol_actual from public.membresias
  where persona_id = p_persona and area_id = p_area and hasta is null;
  if not found then
    raise exception 'La persona no está en esa área.';
  end if;
  if (p_rol = 'jefe' or v_rol_actual = 'jefe') and not privado.es_admin() then
    raise exception 'Los jefes de área los nombra y cambia un administrador.' using errcode = '42501';
  end if;
  perform privado.validar_jefe_directo(p_persona, p_area, p_jefe_directo);
  update public.membresias set rol = p_rol, jefe_directo_id = p_jefe_directo
  where persona_id = p_persona and area_id = p_area and hasta is null;
end $$;

-- 4. Bajas: un jefe no da de baja a otro jefe ni a un administrador.
create or replace function public.dar_de_baja(p_persona uuid, p_area uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.yo();
  if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área o un administrador da bajas.' using errcode = '42501';
  end if;
  if not privado.es_admin() and (
       exists (select 1 from public.membresias m where m.persona_id = p_persona and m.area_id = p_area
               and m.hasta is null and m.rol = 'jefe')
       or exists (select 1 from public.personas p where p.id = p_persona and p.es_admin)) then
    raise exception 'A un jefe de área o a un administrador lo da de baja un administrador.' using errcode = '42501';
  end if;
  update public.membresias set hasta = greatest(privado.hoy(), desde)
  where persona_id = p_persona and area_id = p_area and hasta is null;
  update public.personas set activa = false
  where id = p_persona
    and not exists (select 1 from public.membresias m where m.persona_id = p_persona and m.hasta is null);
end $$;

-- Hallazgo corregido también en una tarea ya terminada (mes abierto).
create or replace function public.corregir_hallazgo(p_hallazgo uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_tarea uuid; t public.tareas;
begin
  select tarea_id into v_tarea from public.hallazgos where id = p_hallazgo;
  t := privado.tarea_para_cambiar(v_tarea);
  if not privado.puede_trabajar_tarea(t.area_id, t.responsable_id, t.programacion_id) then
    raise exception 'Esta tarea no está a tu cargo.' using errcode = '42501';
  end if;
  update public.hallazgos set corregido = true, corregido_por = privado.persona_actual(), corregido_el = now()
  where id = p_hallazgo and not corregido;
end $$;

revoke all on function privado.validar_jefe_directo(uuid, uuid, uuid) from public, anon;
grant execute on function privado.validar_jefe_directo(uuid, uuid, uuid) to authenticated, service_role;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in
             ('revisar_tarea', 'guardar_conciliacion', 'poner_esperando', 'dar_de_alta',
              'cambiar_membresia', 'dar_de_baja', 'corregir_hallazgo') loop
    execute format('revoke all on function %s from public, anon', f.firma);
    execute format('grant execute on function %s to authenticated, service_role', f.firma);
  end loop;
end $$;
