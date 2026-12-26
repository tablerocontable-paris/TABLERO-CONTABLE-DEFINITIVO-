-- 0003 · Quién ve qué (seguridad por fila)
-- La base decide qué filas recibe cada persona, no la pantalla.
-- Jefe: todo su área. Supervisor: lo suyo y su equipo (directo e indirecto).
-- Empleado: lo suyo, lo que reemplaza, lo traspasado y lo que tiene que revisar.

-- Funciones de apoyo (una sola definición de cada regla) ------------------------

create or replace function privado.hoy() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date
$$;

create or replace function privado.persona_actual() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.personas p
  where p.auth_user_id = auth.uid() and p.activa
$$;

create or replace function privado.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.es_admin from public.personas p
                   where p.auth_user_id = auth.uid() and p.activa), false)
$$;

-- ¿Qué rol tengo en esta área? (null si no estoy)
create or replace function privado.rol_en_area(p_area uuid) returns public.rol_area
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.personas p
                 where p.auth_user_id = auth.uid() and p.activa and p.ve_todas_las_areas)
      then 'jefe'::public.rol_area
    else (select m.rol from public.membresias m
          join public.personas p on p.id = m.persona_id
          where p.auth_user_id = auth.uid() and p.activa
            and m.area_id = p_area
            and m.desde <= privado.hoy()
            and (m.hasta is null or m.hasta >= privado.hoy())
          limit 1)
  end
$$;

create or replace function privado.es_jefe_de(p_area uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(privado.rol_en_area(p_area) = 'jefe', false)
$$;

-- ¿A quiénes tengo a cargo? (directos e indirectos, en cualquier área)
create or replace function privado.mi_equipo() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with recursive equipo(persona_id) as (
    select m.persona_id from public.membresias m
    where m.jefe_directo_id = privado.persona_actual()
      and (m.hasta is null or m.hasta >= privado.hoy())
    union
    select m.persona_id from public.membresias m
    join equipo e on m.jefe_directo_id = e.persona_id
    where (m.hasta is null or m.hasta >= privado.hoy())
  )
  select persona_id from equipo
$$;

-- ¿Puedo gestionar a esta persona? (está en mi equipo, o soy jefe de un área donde está)
create or replace function privado.gestiono_persona(p_persona uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_admin()
      or p_persona in (select privado.mi_equipo())
      or exists (select 1 from public.membresias m
                 where m.persona_id = p_persona
                   and (m.hasta is null or m.hasta >= privado.hoy())
                   and privado.es_jefe_de(m.area_id))
$$;

-- ¿Esta persona me tiene como reemplazo hoy, o me traspasó esta tarea?
create or replace function privado.la_cubro_hoy(p_responsable uuid, p_programacion uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ausencias a
                 where a.persona_id = p_responsable
                   and a.reemplazo_id = privado.persona_actual()
                   and privado.hoy() between a.desde and a.hasta)
      or exists (select 1 from public.traspasos t
                 where t.de_id = p_responsable
                   and t.a_id = privado.persona_actual()
                   and t.desde <= privado.hoy()
                   and (t.hasta is null or t.hasta >= privado.hoy())
                   and (t.programacion_id is null or t.programacion_id = p_programacion))
$$;

-- ¿Puedo ver esta tarea?
create or replace function privado.puede_ver_tarea(
  p_area uuid, p_responsable uuid, p_revisor uuid, p_programacion uuid
) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.persona_actual() is not null and (
       privado.persona_actual() in (p_responsable, p_revisor)
    or privado.es_jefe_de(p_area)
    or p_responsable in (select privado.mi_equipo())
    or privado.la_cubro_hoy(p_responsable, p_programacion)
  )
$$;

-- ¿Puedo reasignar, anular o marcar urgente? (jefe del área o la tengo en mi equipo)
create or replace function privado.puede_gestionar_tarea(p_area uuid, p_responsable uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.persona_actual() is not null and (
       privado.es_jefe_de(p_area)
    or p_responsable in (select privado.mi_equipo())
  )
$$;

-- ¿Este mes está abierto?
create or replace function privado.periodo_abierto(p_periodo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select pe.estado = 'abierto' from public.periodos pe where pe.id = p_periodo), false)
$$;

-- ¿Estoy en esta área (con cualquier rol)?
create or replace function privado.estoy_en_area(p_area uuid) returns boolean
language sql stable set search_path = '' as $$
  select privado.rol_en_area(p_area) is not null
$$;

-- ¿Comparto alguna área con esta persona?
create or replace function privado.comparto_area(p_persona uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membresias m
                 where m.persona_id = p_persona
                   and (m.hasta is null or m.hasta >= privado.hoy())
                   and privado.estoy_en_area(m.area_id))
$$;

revoke all on all functions in schema privado from public, anon;
grant execute on all functions in schema privado to authenticated, service_role;

-- Permisos base: nadie sin sesión ve nada; con sesión, solo leer y lo que abra cada regla.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- Seguridad por fila en TODAS las tablas.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- Organización: la ve cualquiera con sesión; la cambia el administrador.
do $$
declare t text;
begin
  foreach t in array array['areas', 'empresas', 'marcas', 'sucursales', 'unidades',
                           'dominios_permitidos', 'feriados', 'obligaciones', 'vencimientos'] loop
    execute format('create policy ver on public.%I for select to authenticated using (privado.persona_actual() is not null)', t);
    execute format('create policy admin_escribe on public.%I for all to authenticated using (privado.es_admin()) with check (privado.es_admin())', t);
    execute format('grant insert, update on public.%I to authenticated', t);
  end loop;
end $$;

-- Personas: me veo a mí y a quienes comparten área conmigo. Altas y bajas solo por funciones.
create policy ver on public.personas for select to authenticated
  using (auth_user_id = auth.uid() or privado.comparto_area(id) or privado.es_admin());

create policy ver on public.membresias for select to authenticated
  using (privado.estoy_en_area(area_id) or privado.es_admin());

-- Ausencias y traspasos: los ve el interesado, su reemplazo y quien lo gestiona; los carga quien lo gestiona.
create policy ver on public.ausencias for select to authenticated
  using (persona_id = privado.persona_actual() or reemplazo_id = privado.persona_actual()
         or privado.gestiono_persona(persona_id));
create policy gestiona on public.ausencias for all to authenticated
  using (privado.gestiono_persona(persona_id))
  with check (privado.gestiono_persona(persona_id) and creada_por = privado.persona_actual());
grant insert, update, delete on public.ausencias to authenticated;

create policy ver on public.traspasos for select to authenticated
  using (de_id = privado.persona_actual() or a_id = privado.persona_actual()
         or privado.gestiono_persona(de_id));
create policy gestiona on public.traspasos for all to authenticated
  using (privado.gestiono_persona(de_id))
  with check (privado.gestiono_persona(de_id) and creado_por = privado.persona_actual());
grant insert, update, delete on public.traspasos to authenticated;

-- Catálogo: lo lee el área; definiciones y pasos los cambian jefe y supervisor; programaciones, el jefe.
create policy ver on public.tareas_tipo for select to authenticated
  using (privado.estoy_en_area(area_id));
create policy escribe on public.tareas_tipo for all to authenticated
  using (privado.rol_en_area(area_id) in ('jefe', 'supervisor'))
  with check (privado.rol_en_area(area_id) in ('jefe', 'supervisor'));
grant insert, update on public.tareas_tipo to authenticated;

create policy ver on public.tareas_tipo_pasos for select to authenticated
  using (exists (select 1 from public.tareas_tipo tt where tt.id = tarea_tipo_id));
create policy escribe on public.tareas_tipo_pasos for all to authenticated
  using (exists (select 1 from public.tareas_tipo tt where tt.id = tarea_tipo_id
                 and privado.rol_en_area(tt.area_id) in ('jefe', 'supervisor')))
  with check (exists (select 1 from public.tareas_tipo tt where tt.id = tarea_tipo_id
                 and privado.rol_en_area(tt.area_id) in ('jefe', 'supervisor')));
grant insert, update, delete on public.tareas_tipo_pasos to authenticated;

create policy ver on public.programaciones for select to authenticated
  using (exists (select 1 from public.tareas_tipo tt where tt.id = tarea_tipo_id));
create policy escribe on public.programaciones for all to authenticated
  using (exists (select 1 from public.tareas_tipo tt where tt.id = tarea_tipo_id and privado.es_jefe_de(tt.area_id)))
  with check (exists (select 1 from public.tareas_tipo tt where tt.id = tarea_tipo_id and privado.es_jefe_de(tt.area_id)));
grant insert, update on public.programaciones to authenticated;

create policy ver on public.dependencias for select to authenticated
  using (exists (select 1 from public.tareas_tipo tt where tt.id = tarea_tipo_id));
create policy escribe on public.dependencias for all to authenticated
  using (exists (select 1 from public.tareas_tipo tt where tt.id = tarea_tipo_id and privado.es_jefe_de(tt.area_id)))
  with check (exists (select 1 from public.tareas_tipo tt where tt.id = tarea_tipo_id and privado.es_jefe_de(tt.area_id)));
grant insert, delete on public.dependencias to authenticated;

-- Meses: los ve el área. Se abren y cierran solo con funciones.
create policy ver on public.periodos for select to authenticated
  using (privado.estoy_en_area(area_id));

create policy ver on public.cierres_empresa for select to authenticated
  using (exists (select 1 from public.periodos pe where pe.id = periodo_id));
create policy jefe_escribe on public.cierres_empresa for all to authenticated
  using (exists (select 1 from public.periodos pe where pe.id = periodo_id
                 and pe.estado = 'abierto' and privado.es_jefe_de(pe.area_id)))
  with check (exists (select 1 from public.periodos pe where pe.id = periodo_id
                 and pe.estado = 'abierto' and privado.es_jefe_de(pe.area_id)));
grant insert, update on public.cierres_empresa to authenticated;

-- Tareas: se ven según la regla; se cambian solo con funciones (iniciar, terminar, en cero, etc.).
create policy ver on public.tareas for select to authenticated
  using (privado.puede_ver_tarea(area_id, responsable_id, revisor_id, programacion_id));

-- Todo lo que cuelga de una tarea se ve si se ve la tarea.
do $$
declare t text;
begin
  foreach t in array array['tareas_pasos', 'conciliaciones', 'firmas', 'hallazgos', 'comentarios', 'tiempos'] loop
    execute format('create policy ver on public.%I for select to authenticated using (exists (select 1 from public.tareas ta where ta.id = tarea_id))', t);
  end loop;
end $$;

-- Comentarios: los agrega quien ve la tarea, a su nombre y en un mes abierto. Nunca se editan.
create policy agrega on public.comentarios for insert to authenticated
  with check (autor_id = privado.persona_actual()
              and exists (select 1 from public.tareas ta where ta.id = tarea_id
                          and privado.periodo_abierto(ta.periodo_id)));
grant insert on public.comentarios to authenticated;

-- Pedidos de otras áreas.
create policy ver on public.pedidos for select to authenticated
  using (creado_por = privado.persona_actual()
         or pedido_por_id = privado.persona_actual()
         or privado.rol_en_area(area_destino_id) in ('jefe', 'supervisor'));
create policy crea on public.pedidos for insert to authenticated
  with check (creado_por = privado.persona_actual() and estado = 'recibido' and tarea_id is null);
create policy gestiona on public.pedidos for update to authenticated
  using (privado.rol_en_area(area_destino_id) in ('jefe', 'supervisor'))
  with check (privado.rol_en_area(area_destino_id) in ('jefe', 'supervisor'));
grant insert on public.pedidos to authenticated;
grant update (estado) on public.pedidos to authenticated;

-- Anotador y vistas guardadas: de cada uno.
create policy propio on public.anotador for all to authenticated
  using (persona_id = privado.persona_actual())
  with check (persona_id = privado.persona_actual());
grant insert, update, delete on public.anotador to authenticated;

create policy propio on public.vistas_guardadas for all to authenticated
  using (persona_id = privado.persona_actual())
  with check (persona_id = privado.persona_actual());
grant insert, update, delete on public.vistas_guardadas to authenticated;

-- Mejoras (Kaizen): las ve el área; cualquiera del área propone; jefe y supervisor cambian el estado.
create policy ver on public.mejoras for select to authenticated using (privado.estoy_en_area(area_id));
create policy propone on public.mejoras for insert to authenticated
  with check (propuesta_por = privado.persona_actual() and privado.estoy_en_area(area_id) and estado = 'propuesta');
create policy gestiona on public.mejoras for update to authenticated
  using (privado.rol_en_area(area_id) in ('jefe', 'supervisor'))
  with check (privado.rol_en_area(area_id) in ('jefe', 'supervisor'));
grant insert on public.mejoras to authenticated;
grant update (estado, detalle) on public.mejoras to authenticated;

-- Accesos: cada titular ve los suyos; el jefe ve y carga todos los del área.
create or replace function privado.soy_titular(p_acceso uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.accesos_titulares at
                 where at.acceso_id = p_acceso and at.persona_id = privado.persona_actual())
$$;
create or replace function privado.jefe_del_acceso(p_acceso uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select privado.es_jefe_de(a.area_id) from public.accesos a where a.id = p_acceso), false)
$$;
revoke all on function privado.soy_titular(uuid), privado.jefe_del_acceso(uuid) from public, anon;
grant execute on function privado.soy_titular(uuid), privado.jefe_del_acceso(uuid) to authenticated, service_role;

create policy ver on public.accesos for select to authenticated
  using (privado.es_jefe_de(area_id) or privado.soy_titular(id));
create policy jefe_escribe on public.accesos for all to authenticated
  using (privado.es_jefe_de(area_id)) with check (privado.es_jefe_de(area_id));
grant insert, update on public.accesos to authenticated;

create policy ver on public.accesos_titulares for select to authenticated
  using (persona_id = privado.persona_actual() or privado.jefe_del_acceso(acceso_id) or privado.soy_titular(acceso_id));
create policy jefe_escribe on public.accesos_titulares for all to authenticated
  using (privado.jefe_del_acceso(acceso_id)) with check (privado.jefe_del_acceso(acceso_id));
grant insert, delete on public.accesos_titulares to authenticated;

create policy ver on public.accesos_cambios for select to authenticated
  using (privado.jefe_del_acceso(acceso_id) or privado.soy_titular(acceso_id));
create policy titular_registra on public.accesos_cambios for insert to authenticated
  with check (persona_id = privado.persona_actual() and privado.soy_titular(acceso_id));
grant insert on public.accesos_cambios to authenticated;

-- Historial: el jefe ve el de su área; cada uno, el de las tareas que puede ver.
create policy ver on public.historial for select to authenticated
  using (privado.es_admin()
         or (area_id is not null and privado.es_jefe_de(area_id))
         or (tarea_id is not null and exists (select 1 from public.tareas ta where ta.id = tarea_id)));

-- Avisos: cada uno los suyos; solo puede marcarlos como leídos.
create policy ver on public.avisos for select to authenticated using (persona_id = privado.persona_actual());
create policy marca_leido on public.avisos for update to authenticated
  using (persona_id = privado.persona_actual()) with check (persona_id = privado.persona_actual());
grant update (leido_el) on public.avisos to authenticated;
