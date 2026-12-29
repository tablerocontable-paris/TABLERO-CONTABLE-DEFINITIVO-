-- Monitoreo y alertas (29/12/2026)
-- 1. Registro de errores: la pantalla anota sus fallas (con sesión) en privado.errores, sin correos ni claves.
-- 2. Latidos: el respaldo nocturno deja constancia de que corrió.
-- 3. Revisión de salud cada hora: tareas automáticas que fallaron, muchas fallas de pantalla, página y base
--    desparejas, respaldo atrasado, mes sin cerrar y espacio de la base. Cada problema abre una alerta y un
--    aviso en la Bandeja de los administradores (una sola vez mientras siga abierta; preparado para correo).
-- 4. Pantallas de consulta para el administrador: estado del sistema y revisión de accesos.
-- Nada de esto se puede llamar sin sesión (regla de la base: ninguna función para anon).

-- 1. Registro de errores ----------------------------------------------------------------------
create table privado.errores (
  id bigint generated always as identity primary key,
  huella text not null,
  hora timestamptz not null,
  origen text not null check (origen in ('pantalla', 'servidor', 'base')),
  tipo text not null,
  mensaje text not null,
  detalle text,
  pantalla text,
  version text,
  navegador text,
  persona_id uuid,
  primera_vez timestamptz not null default now(),
  ultima_vez timestamptz not null default now(),
  repeticiones integer not null default 1,
  unique (huella, hora)
);
create index errores_ultima_vez on privado.errores (ultima_vez);
comment on table privado.errores is 'Fallas que ve la pantalla (una fila por falla, persona y hora; repeticiones cuenta las demás). Se borran a los 30 días.';
revoke all on privado.errores from public, anon, authenticated;

-- Saca correos, tokens y claves de un texto antes de guardarlo, y lo corta.
create or replace function privado.limpiar_texto(p_texto text, p_largo integer) returns text
language sql immutable set search_path = '' as $$
  select nullif(left(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(coalesce(p_texto, ''), '[[:cntrl:]]+', ' ', 'g'),
          '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[correo]', 'g'),
        'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.?[A-Za-z0-9_-]*', '[token]', 'g'),
      '(sb_(secret|publishable)_|access_token=|refresh_token=|code=)[A-Za-z0-9_.-]+', '[clave]', 'g'),
    p_largo), '')
$$;

create or replace function public.registrar_error(
  p_tipo text, p_mensaje text, p_detalle text default null, p_pantalla text default null,
  p_version text default null, p_navegador text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_persona uuid := privado.persona_actual();
  v_tipo text := case when p_tipo ~ '^[a-z_]{1,40}$' then p_tipo else 'otro' end;
  v_origen text := case when v_tipo in ('servidor', 'funcion_inexistente') then 'servidor' else 'pantalla' end;
  v_mensaje text := coalesce(privado.limpiar_texto(p_mensaje, 500), '(sin mensaje)');
  v_pantalla text := privado.limpiar_texto(case when p_pantalla ~ '^#/' then p_pantalla end, 120);
  v_minuto timestamptz := date_trunc('minute', now());
  v_cantidad int;
begin
  -- Solo personas del tablero con sesión. Si falla el registro, la pantalla no se entera ni se traba.
  if v_persona is null then return; end if;
  -- Hasta 20 por minuto por persona (una pantalla que falla en bucle no llena la base).
  insert into privado.limites as l (persona_id, accion, minuto) values (v_persona, 'registrar_error', v_minuto)
  on conflict (persona_id, accion, minuto) do update set cantidad = l.cantidad + 1
  returning cantidad into v_cantidad;
  if v_cantidad > 20 then return; end if;
  -- Tope general: 2.000 fallas distintas por día.
  if (select count(*) from privado.errores where primera_vez > now() - interval '1 day') >= 2000 then return; end if;
  insert into privado.errores as e (huella, hora, origen, tipo, mensaje, detalle, pantalla, version, navegador, persona_id)
  values (md5(concat_ws('|', v_origen, v_tipo, v_mensaje, v_pantalla, v_persona)), date_trunc('hour', now()),
          v_origen, v_tipo, v_mensaje, privado.limpiar_texto(p_detalle, 2000), v_pantalla,
          privado.limpiar_texto(p_version, 40), privado.limpiar_texto(p_navegador, 160), v_persona)
  on conflict (huella, hora) do update set repeticiones = e.repeticiones + 1, ultima_vez = now();
exception when others then
  raise warning 'registrar_error: %', sqlerrm;
end $$;

-- 2. Latidos de los procesos que corren afuera -------------------------------------------------
create table privado.latidos (
  nombre text primary key,
  ultimo timestamptz not null,
  detalle text
);
comment on table privado.latidos is 'Última vez que corrió cada proceso externo (respaldo nocturno).';
revoke all on privado.latidos from public, anon, authenticated;
-- Arranca con la hora de hoy: la primera alerta, si el respaldo no corre, sale a las 26 horas.
insert into privado.latidos (nombre, ultimo, detalle) values ('respaldo', now(), 'inicio del monitoreo');

-- El respaldo es el mismo de antes; además deja su latido.
create or replace function public.copia_de_respaldo() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_copia jsonb := '{}'::jsonb; v_filas jsonb; v_migraciones jsonb := '[]'::jsonb; t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' order by c.relname loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), ''[]''::jsonb) from public.%I x', t.relname)
      into v_filas;
    v_copia := v_copia || jsonb_build_object(t.relname, v_filas);
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) order by u.id), '[]'::jsonb)
    into v_filas from auth.users u;
  v_copia := v_copia || jsonb_build_object('auth.users', v_filas);
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute 'select coalesce(jsonb_agg(version order by version), ''[]''::jsonb) from supabase_migrations.schema_migrations'
      into v_migraciones;
  end if;
  insert into privado.latidos (nombre, ultimo, detalle) values ('respaldo', now(), 'copia pedida')
  on conflict (nombre) do update set ultimo = excluded.ultimo, detalle = excluded.detalle;
  return jsonb_build_object('momento', now(), 'migraciones', v_migraciones, 'copia', v_copia);
end $$;
revoke all on function public.copia_de_respaldo() from public, anon, authenticated;
grant execute on function public.copia_de_respaldo() to service_role;

-- 3. Alertas y revisión de salud ---------------------------------------------------------------
create table privado.alertas (
  id bigint generated always as identity primary key,
  tipo text not null,
  detalle text not null,
  abierta_el timestamptz not null default now(),
  revisada_el timestamptz not null default now(),
  cerrada_el timestamptz
);
create unique index alertas_una_abierta on privado.alertas (tipo) where cerrada_el is null;
comment on table privado.alertas is 'Problemas que encontró la revisión de salud. Abierta mientras siga el problema.';
revoke all on privado.alertas from public, anon, authenticated;

create or replace function privado.titulo_alerta(p_tipo text) returns text
language sql immutable set search_path = '' as $$
  select case p_tipo
    when 'tareas_automaticas' then 'falló una tarea automática de la base'
    when 'errores' then 'muchas fallas en la pantalla'
    when 'version' then 'la página pide funciones que la base no tiene'
    when 'respaldo' then 'el respaldo nocturno no corrió'
    when 'cierre' then 'hay un mes vencido sin cerrar'
    when 'espacio' then 'la base se está quedando sin espacio'
    else p_tipo end
$$;

create or replace function privado.revisar_salud(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_problemas jsonb := '{}'::jsonb;
  v_txt text; v_n bigint; v_m bigint; a record;
begin
  -- Tareas automáticas de la base (abrir y cerrar meses, esta revisión) que fallaron en el último día.
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select string_agg(distinct j.jobname, ', '), count(*)
               from cron.job_run_details d join cron.job j on j.jobid = d.jobid
               where d.status = 'failed' and d.start_time > $1 - interval '26 hours' and j.jobname like 'tablero-%'$q$
      into v_txt, v_n using p_ahora;
    if v_n > 0 then
      v_problemas := v_problemas || jsonb_build_object('tareas_automaticas', format('%s falla(s) en: %s', v_n, v_txt));
    end if;
  end if;

  -- Pantalla: muchas fallas en la última hora, o una pantalla que se rompió a 2 personas o más.
  select coalesce(sum(repeticiones), 0), count(distinct persona_id) filter (where tipo = 'pantalla_rota')
    into v_n, v_m
  from privado.errores where ultima_vez > p_ahora - interval '1 hour' and origen in ('pantalla', 'servidor');
  if v_n >= 30 or v_m >= 2 then
    v_problemas := v_problemas || jsonb_build_object('errores',
      format('%s falla(s) en la última hora; pantallas rotas a %s persona(s)', v_n, v_m));
  end if;

  -- La página llama a una función que no existe: se publicó la página sin su migración (o al revés).
  select string_agg(distinct mensaje, ' · ') into v_txt
  from privado.errores where tipo = 'funcion_inexistente' and ultima_vez > p_ahora - interval '2 hours';
  if v_txt is not null then
    v_problemas := v_problemas || jsonb_build_object('version', left(v_txt, 300));
  end if;

  -- Respaldo nocturno atrasado (corre a las 3 de la mañana; margen de 26 horas).
  select ultimo into a from privado.latidos where nombre = 'respaldo';
  if a.ultimo is null or a.ultimo < p_ahora - interval '26 hours' then
    v_problemas := v_problemas || jsonb_build_object('respaldo',
      'Último respaldo: ' || coalesce(to_char(a.ultimo at time zone 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY HH24:MI'), 'nunca'));
  end if;

  -- Mes vencido que sigue abierto el día 2 (el cierre automático corre el 1 a la madrugada).
  select string_agg(ar.nombre || ' ' || privado.nombre_mes(pe.anio, pe.mes), ', ') into v_txt
  from public.periodos pe join public.areas ar on ar.id = pe.area_id
  where ar.activa and pe.estado = 'abierto'
    and make_date(pe.anio, pe.mes, 1) + interval '1 month 1 day' <= (p_ahora at time zone 'America/Argentina/Buenos_Aires')::date;
  if v_txt is not null then
    v_problemas := v_problemas || jsonb_build_object('cierre', left(v_txt, 300));
  end if;

  -- Espacio: el plan gratis tiene 500 MB por base. Alerta al pasar 400 MB.
  v_n := pg_database_size(current_database());
  if v_n > 400 * 1024 * 1024 then
    v_problemas := v_problemas || jsonb_build_object('espacio', format('La base ocupa %s de 500 MB', pg_size_pretty(v_n)));
  end if;

  -- Abrir las nuevas (con aviso a los administradores), actualizar las que siguen, cerrar las resueltas.
  for a in select key as tipo, value #>> '{}' as detalle from jsonb_each(v_problemas) loop
    update privado.alertas set detalle = a.detalle, revisada_el = p_ahora where tipo = a.tipo and cerrada_el is null;
    if not found then
      insert into privado.alertas (tipo, detalle, abierta_el, revisada_el) values (a.tipo, a.detalle, p_ahora, p_ahora);
      insert into public.avisos (persona_id, motivo, pide_correo)
      select p.id, 'Alerta del sistema: ' || privado.titulo_alerta(a.tipo) || '. ' || a.detalle
                   || '. Detalle en Estado del sistema; qué hacer en INCIDENTES.md.', true
      from public.personas p where p.es_admin and p.activa;
    end if;
  end loop;
  for a in select id, tipo from privado.alertas where cerrada_el is null and not v_problemas ? tipo loop
    update privado.alertas set cerrada_el = p_ahora where id = a.id;
    insert into public.avisos (persona_id, motivo)
    select p.id, 'Se resolvió la alerta: ' || privado.titulo_alerta(a.tipo) || '.'
    from public.personas p where p.es_admin and p.activa;
  end loop;

  -- Limpieza: fallas de más de 30 días, alertas cerradas de más de 6 meses.
  delete from privado.errores where ultima_vez < p_ahora - interval '30 days';
  delete from privado.alertas where cerrada_el < p_ahora - interval '180 days';
  delete from privado.limites where minuto < p_ahora - interval '1 hour';

  return (select count(*) from privado.alertas where cerrada_el is null);
end $$;
revoke all on function privado.revisar_salud(timestamptz), privado.titulo_alerta(text), privado.limpiar_texto(text, integer)
  from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('tablero-revisar-salud', '7 * * * *', 'select privado.revisar_salud()');
  end if;
end $$;

-- 4. Consultas del administrador --------------------------------------------------------------
create or replace function public.estado_sistema() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_tareas jsonb := '[]'::jsonb; v_version text;
begin
  if not privado.es_admin() then
    raise exception 'Solo un administrador ve el estado del sistema.' using errcode = '42501';
  end if;
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select coalesce(jsonb_agg(jsonb_build_object('nombre', x.jobname, 'estado', x.status, 'cuando', x.start_time,
                                                         'mensaje', left(x.return_message, 200)) order by x.jobname), '[]'::jsonb)
               from (select distinct on (j.jobname) j.jobname, d.status, d.start_time, d.return_message
                     from cron.job j left join cron.job_run_details d on d.jobid = j.jobid
                     where j.jobname like 'tablero-%' order by j.jobname, d.start_time desc nulls last) x$q$
      into v_tareas;
  end if;
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute 'select max(version) from supabase_migrations.schema_migrations' into v_version;
  end if;
  return jsonb_build_object(
    'alertas', (select coalesce(jsonb_agg(jsonb_build_object('tipo', al.tipo, 'titulo', privado.titulo_alerta(al.tipo),
                  'detalle', al.detalle, 'abierta_el', al.abierta_el, 'cerrada_el', al.cerrada_el)
                  order by al.cerrada_el nulls first, al.abierta_el desc), '[]'::jsonb)
                from privado.alertas al where al.cerrada_el is null or al.cerrada_el > now() - interval '7 days'),
    'errores', (select coalesce(jsonb_agg(x order by x.ultima_vez desc), '[]'::jsonb) from (
                  select e.tipo, e.mensaje, e.detalle, e.pantalla, e.version, e.navegador,
                         sum(e.repeticiones) as veces, count(distinct e.persona_id) as personas,
                         string_agg(distinct p.nombre, ', ') as quienes, max(e.ultima_vez) as ultima_vez
                  from privado.errores e left join public.personas p on p.id = e.persona_id
                  where e.ultima_vez > now() - interval '7 days'
                  group by e.tipo, e.mensaje, e.detalle, e.pantalla, e.version, e.navegador
                  order by max(e.ultima_vez) desc limit 50) x),
    'tareas_automaticas', v_tareas,
    'respaldo', (select ultimo from privado.latidos where nombre = 'respaldo'),
    'base_mb', round(pg_database_size(current_database()) / 1048576.0, 1),
    'ultima_migracion', v_version,
    'revisado_el', now()
  );
end $$;

-- Para la auditoría mensual de accesos.
create or replace function public.revision_de_accesos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not privado.es_admin() then
    raise exception 'Solo un administrador ve la revisión de accesos.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'administradores', (select coalesce(jsonb_agg(jsonb_build_object('nombre', p.nombre, 'correo', p.correo) order by p.nombre), '[]'::jsonb)
                        from public.personas p where p.es_admin and p.activa),
    'jefes_y_supervisores', (select coalesce(jsonb_agg(jsonb_build_object('nombre', p.nombre, 'area', ar.nombre, 'rol', m.rol)
                               order by ar.nombre, m.rol, p.nombre), '[]'::jsonb)
                             from public.membresias m join public.personas p on p.id = m.persona_id and p.activa
                             join public.areas ar on ar.id = m.area_id
                             where m.rol in ('jefe', 'supervisor') and (m.hasta is null or m.hasta >= privado.hoy())),
    'sin_ingresar_60_dias', (select coalesce(jsonb_agg(jsonb_build_object('nombre', p.nombre, 'ultimo_ingreso',
                               to_jsonb(u) ->> 'last_sign_in_at') order by p.nombre), '[]'::jsonb)
                             from public.personas p left join auth.users u on u.id = p.auth_user_id
                             where p.activa and coalesce((to_jsonb(u) ->> 'last_sign_in_at')::timestamptz, '-infinity') < now() - interval '60 days'),
    'inactivas_con_cuenta', (select coalesce(jsonb_agg(p.nombre order by p.nombre), '[]'::jsonb)
                             from public.personas p where not p.activa and p.auth_user_id is not null),
    'dominios_permitidos', (select coalesce(jsonb_agg(dp.dominio order by dp.dominio), '[]'::jsonb)
                            from public.dominios_permitidos dp),
    'tablas_sin_seguridad_por_fila', (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity),
    'funciones_sin_sesion', (select count(*) from pg_proc pr join pg_namespace n on n.oid = pr.pronamespace
                             where n.nspname in ('public', 'privado') and has_function_privilege('anon', pr.oid, 'execute')),
    'revisado_el', now()
  );
end $$;

revoke all on function public.registrar_error(text, text, text, text, text, text), public.estado_sistema(),
  public.revision_de_accesos() from public, anon;
grant execute on function public.registrar_error(text, text, text, text, text, text), public.estado_sistema(),
  public.revision_de_accesos() to authenticated;
