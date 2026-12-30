-- Trazabilidad (30/12/2026, punto 6 de la revisión de vale: documentación y trazabilidad).
--
-- 1. Historial completo: los repartos de una baja (reasignaciones_baja) ahora también quedan en el historial,
--    con su área. Una prueba de GitHub falla si una tabla nueva queda sin historial (17_pruebas_trazabilidad.sql).
-- 2. Historial sellado: cada hora, lo registrado hace más de una hora se "sella" con una huella (SHA-256)
--    encadenada a la anterior, en public.historial_sellos. Si alguien con acceso total a la base cambiara o
--    borrara una fila ya sellada (apagando los disparadores que lo impiden), la huella deja de coincidir y la
--    revisión de salud abre una alerta. La copia nocturna a Drive se lleva los sellos: una copia vieja sirve
--    para comprobar que nadie reescribió también los sellos.
-- 3. Revisión de salud: sella, verifica (todo una vez por día; los últimos dos días cada hora) y controla que
--    todas las tablas tengan historial y que el historial siga siendo imborrable.
-- 4. historial_de_cambios(): el historial en palabras, para la pantalla "Historial de cambios" (jefe y administrador).
-- 5. auditoria_del_historial(): resumen para el administrador (sellos, verificación completa, tablas sin registro).
-- Solo agrega: no borra ni cambia datos.

-- 1. Historial de los repartos de una baja, con su área -------------------------------------------
create or replace function privado.registrar_historial() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb; v_old jsonb; v_fila jsonb; v_antes jsonb; v_despues jsonb; v_area uuid; v_tarea uuid; v_fila_id text;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_fila := coalesce(v_new, v_old);

  if tg_op = 'UPDATE' then
    -- Solo lo que cambió: antes y después de cada campo modificado.
    select jsonb_object_agg(n.key, o.value), jsonb_object_agg(n.key, n.value)
      into v_antes, v_despues
    from jsonb_each(v_new) n
    join jsonb_each(v_old) o on o.key = n.key
    where n.value is distinct from o.value;
    if v_despues is null then
      return null;
    end if;
  else
    v_antes := v_old;
    v_despues := v_new;
  end if;

  v_fila_id := coalesce(
    v_fila ->> 'id',
    case tg_table_name
      when 'feriados' then (v_fila ->> 'fecha') || '|' || (v_fila ->> 'alcance')
      when 'dominios_permitidos' then v_fila ->> 'dominio'
      when 'dependencias' then (v_fila ->> 'tarea_tipo_id') || '|' || (v_fila ->> 'depende_de_id')
      when 'accesos_titulares' then (v_fila ->> 'acceso_id') || '|' || (v_fila ->> 'persona_id')
    end,
    v_fila ->> 'tarea_id');

  v_tarea := case when tg_table_name = 'tareas' then (v_fila ->> 'id')::uuid
                  else (v_fila ->> 'tarea_id')::uuid end;
  v_area := (v_fila ->> 'area_id')::uuid;
  if v_area is null and v_tarea is not null then
    select ta.area_id into v_area from public.tareas ta where ta.id = v_tarea;
  end if;
  if v_area is null and v_fila ? 'periodo_id' then
    select pe.area_id into v_area from public.periodos pe where pe.id = (v_fila ->> 'periodo_id')::uuid;
  end if;
  if v_area is null and v_fila ? 'tarea_tipo_id' then
    select tt.area_id into v_area from public.tareas_tipo tt where tt.id = (v_fila ->> 'tarea_tipo_id')::uuid;
  end if;
  if v_area is null and v_fila ? 'acceso_id' then
    select a.area_id into v_area from public.accesos a where a.id = (v_fila ->> 'acceso_id')::uuid;
  end if;
  if v_area is null and v_fila ? 'baja_id' then
    select b.area_id into v_area from public.bajas b where b.id = (v_fila ->> 'baja_id')::uuid;
  end if;

  insert into public.historial (quien_persona_id, quien_usuario, tabla, fila_id, area_id, tarea_id, accion, antes, despues)
  values (privado.persona_actual(), auth.uid(), tg_table_name, v_fila_id, v_area, v_tarea,
          case tg_op when 'INSERT' then 'alta' when 'UPDATE' then 'cambio' else 'baja' end,
          v_antes, v_despues);
  return null;
end $$;
revoke all on function privado.registrar_historial() from public, anon, authenticated;

create trigger historial after insert or update or delete on public.reasignaciones_baja
  for each row execute function privado.registrar_historial();

-- 2. Sellos del historial ---------------------------------------------------------------------------
create table public.historial_sellos (
  id bigint generated always as identity primary key,
  sellado_el timestamptz not null default now(),
  desde_id bigint not null,
  hasta_id bigint not null,
  filas integer not null,
  huella_anterior text,
  huella text not null,
  check (hasta_id > desde_id)
);
comment on table public.historial_sellos is
  'Huellas (SHA-256) encadenadas del historial: cada sello cubre las filas desde_id < id <= hasta_id y arrastra la huella del anterior. '
  'Si una fila sellada se cambia o se borra, la huella deja de coincidir. Solo admite agregar. La copia nocturna a Drive se los lleva.';
alter table public.historial_sellos enable row level security;
revoke all on public.historial_sellos from public, anon, authenticated;
create trigger solo_agregar before update or delete on public.historial_sellos
  for each row execute function privado.solo_agregar();
create trigger solo_agregar_truncate before truncate on public.historial_sellos
  for each statement execute function privado.solo_agregar();

-- Huella de un tramo del historial. Hora en UTC fija: la huella no depende de la zona de quien la calcula.
create or replace function privado.huella_historial(p_anterior text, p_desde bigint, p_hasta bigint, out filas integer, out huella text)
language sql stable security definer set search_path = '' set "TimeZone" = 'UTC' as $$
  select count(*)::integer,
         encode(sha256(convert_to(coalesce(p_anterior, '') || E'\n'
                || coalesce(string_agg(to_jsonb(h)::text, E'\n' order by h.id), ''), 'UTF8')), 'hex')
  from public.historial h where h.id > p_desde and h.id <= p_hasta
$$;

-- Sella lo registrado hace más de una hora (así no queda afuera nada que todavía se esté grabando).
-- Hasta 50.000 filas por vez: si hay más, el próximo sello sigue.
create or replace function privado.sellar_historial(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare u public.historial_sellos; v_desde bigint; v_hasta bigint; r record;
begin
  perform pg_advisory_xact_lock(hashtextextended('historial_sellos', 0));
  select * into u from public.historial_sellos order by id desc limit 1;
  v_desde := coalesce(u.hasta_id, 0);
  select max(x.id) into v_hasta from (
    select h.id from public.historial h where h.id > v_desde and h.cuando < p_ahora - interval '1 hour'
    order by h.id limit 50000) x;
  if v_hasta is null then
    return 0;
  end if;
  select * into r from privado.huella_historial(u.huella, v_desde, v_hasta);
  insert into public.historial_sellos (desde_id, hasta_id, filas, huella_anterior, huella)
  values (v_desde, v_hasta, r.filas, u.huella, r.huella);
  return r.filas;
end $$;

-- Vuelve a calcular cada sello (todos, o desde una fecha) y dice cuáles no coinciden y por qué.
create or replace function privado.verificar_historial(p_desde timestamptz default null)
returns table (sello_id bigint, sellado_el timestamptz, desde_id bigint, hasta_id bigint, motivo text)
language plpgsql stable security definer set search_path = '' as $$
declare s public.historial_sellos; v_ant public.historial_sellos; r record;
begin
  if p_desde is not null then
    select * into v_ant from public.historial_sellos x where x.sellado_el < p_desde order by x.id desc limit 1;
  end if;
  for s in select * from public.historial_sellos x where p_desde is null or x.sellado_el >= p_desde order by x.id loop
    if s.desde_id <> coalesce(v_ant.hasta_id, 0) or s.huella_anterior is distinct from v_ant.huella then
      sello_id := s.id; sellado_el := s.sellado_el; desde_id := s.desde_id; hasta_id := s.hasta_id;
      motivo := 'la cadena de sellos está cortada (falta o se cambió un sello anterior)';
      return next;
    end if;
    select * into r from privado.huella_historial(s.huella_anterior, s.desde_id, s.hasta_id);
    if r.filas <> s.filas or r.huella <> s.huella then
      sello_id := s.id; sellado_el := s.sellado_el; desde_id := s.desde_id; hasta_id := s.hasta_id;
      motivo := case when r.filas < s.filas then format('faltan %s fila(s) del historial', s.filas - r.filas)
                     when r.filas > s.filas then format('aparecieron %s fila(s) que no estaban', r.filas - s.filas)
                     else 'se cambió el contenido de alguna fila' end;
      return next;
    end if;
    v_ant := s;
  end loop;
end $$;

-- Tablas sin historial y disparadores del historial apagados (lo que permitiría cambiar sin dejar rastro).
create or replace function privado.historial_sin_cobertura() returns text
language sql stable security definer set search_path = '' as $$
  select nullif(concat_ws('; ',
    (select 'tablas sin historial: ' || string_agg(c.relname, ', ' order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and c.relname not in ('historial', 'historial_sellos', 'avisos')
       and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'historial' and t.tgenabled <> 'D')),
    (select 'disparadores apagados: ' || string_agg(c.relname || '.' || t.tgname, ', ' order by c.relname, t.tgname)
     from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and t.tgname in ('solo_agregar', 'solo_agregar_truncate', 'historial') and t.tgenabled = 'D'),
    (select 'el historial perdió su protección contra cambios'
     where (select count(*) from pg_trigger t where t.tgrelid = 'public.historial'::regclass
            and t.tgname in ('solo_agregar', 'solo_agregar_truncate')) < 2)
  ), '')
$$;

revoke all on function privado.huella_historial(text, bigint, bigint), privado.sellar_historial(timestamptz),
  privado.verificar_historial(timestamptz), privado.historial_sin_cobertura() from public, anon, authenticated;

-- 3. Revisión de salud: igual que antes, más el control del historial --------------------------------
create or replace function privado.titulo_alerta(p_tipo text) returns text
language sql immutable set search_path = '' as $$
  select case p_tipo
    when 'tareas_automaticas' then 'falló una tarea automática de la base'
    when 'errores' then 'muchas fallas en la pantalla'
    when 'version' then 'la página pide funciones que la base no tiene'
    when 'respaldo' then 'el respaldo nocturno no corrió'
    when 'cierre' then 'hay un mes vencido sin cerrar'
    when 'espacio' then 'la base se está quedando sin espacio'
    when 'historial' then 'el historial de cambios tiene un problema'
    else p_tipo end
$$;
revoke all on function privado.titulo_alerta(text) from public, anon, authenticated;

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

  -- Historial: sellar lo de hace más de una hora y comprobar que nada sellado cambió (todo a las 4 de la
  -- mañana; el resto del día, los sellos de los últimos dos días). Además, que todo quede registrado.
  perform privado.sellar_historial(p_ahora);
  select string_agg(format('sello %s (%s): %s', v.sello_id,
                           to_char(v.sellado_el at time zone 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY HH24:MI'), v.motivo), '; ')
    into v_txt
  from privado.verificar_historial(case when extract(hour from p_ahora at time zone 'America/Argentina/Buenos_Aires') = 4
                                        then null else p_ahora - interval '2 days' end) v;
  v_txt := nullif(concat_ws('; ', v_txt, privado.historial_sin_cobertura()), '');
  if v_txt is not null then
    v_problemas := v_problemas || jsonb_build_object('historial', left(v_txt, 300));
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

  -- Limpieza: fallas de más de 30 días, alertas cerradas de más de 6 meses. El historial no se limpia nunca.
  delete from privado.errores where ultima_vez < p_ahora - interval '30 days';
  delete from privado.alertas where cerrada_el < p_ahora - interval '180 days';
  delete from privado.limites where minuto < p_ahora - interval '1 hour';

  return (select count(*) from privado.alertas where cerrada_el is null);
end $$;
revoke all on function privado.revisar_salud(timestamptz) from public, anon, authenticated;

-- 4. El historial en palabras -----------------------------------------------------------------------
-- Grupo de cada tabla, para filtrar.
create or replace function privado.tipo_de_cambio(p_tabla text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_tabla in ('tareas', 'tareas_pasos', 'tiempos', 'comentarios', 'conciliaciones', 'firmas', 'hallazgos') then 'tareas'
    when p_tabla in ('tareas_tipo', 'tareas_tipo_pasos', 'programaciones', 'dependencias') then 'catalogo'
    when p_tabla in ('personas', 'membresias', 'bajas', 'reasignaciones_baja', 'ausencias', 'traspasos') then 'personas'
    when p_tabla in ('periodos', 'cierres_empresa') then 'cierres'
    when p_tabla in ('accesos', 'accesos_titulares', 'accesos_cambios') then 'accesos'
    when p_tabla in ('pedidos', 'anotador', 'mejoras', 'vistas_guardadas') then 'pedidos'
    else 'configuracion' end
$$;

-- Nombre de cada tabla en singular, como se lee en la pantalla.
create or replace function privado.nombre_de_tabla(p_tabla text) returns text
language sql immutable set search_path = '' as $$
  select case p_tabla
    when 'tareas' then 'Tarea' when 'tareas_pasos' then 'Paso del checklist' when 'tiempos' then 'Cronómetro'
    when 'comentarios' then 'Comentario' when 'conciliaciones' then 'Conciliación' when 'firmas' then 'Firma'
    when 'hallazgos' then 'Hallazgo' when 'tareas_tipo' then 'Definición del catálogo'
    when 'tareas_tipo_pasos' then 'Paso del checklist del catálogo' when 'programaciones' then 'Tarea mensual'
    when 'dependencias' then 'Dependencia' when 'personas' then 'Persona' when 'membresias' then 'Rol en el área'
    when 'bajas' then 'Baja' when 'reasignaciones_baja' then 'Reparto de una baja' when 'ausencias' then 'Ausencia'
    when 'traspasos' then 'Traspaso' when 'periodos' then 'Mes' when 'cierres_empresa' then 'Fecha de cierre'
    when 'accesos' then 'Acceso' when 'accesos_titulares' then 'Titular de un acceso' when 'accesos_cambios' then 'Cambio de clave'
    when 'pedidos' then 'Pedido' when 'anotador' then 'Nota del anotador' when 'mejoras' then 'Mejora'
    when 'vistas_guardadas' then 'Vista guardada' when 'empresas' then 'Empresa' when 'sucursales' then 'Sucursal'
    when 'unidades' then 'Unidad de negocio' when 'marcas' then 'Marca' when 'areas' then 'Área'
    when 'obligaciones' then 'Obligación' when 'vencimientos' then 'Vencimiento' when 'calendario_fiscal' then 'Fecha oficial'
    when 'feriados' then 'Feriado' when 'dominios_permitidos' then 'Dominio de correo' when 'ajustes_correo' then 'Ajustes de correo'
    when 'avisos_calendario' then 'Recordatorio de calendario'
    else p_tabla end
$$;

-- De qué es la fila: la tarea, la persona o el nombre (también cuando el cambio trae solo los campos que cambiaron).
create or replace function privado.nombre_de_fila(p_tabla text, p_fila_id text, p_tarea uuid, p_datos jsonb) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := p_datos; v_txt text;
begin
  if p_tarea is not null then
    select ta.nombre into v_txt from public.tareas ta where ta.id = p_tarea;
    if v_txt is not null then return v_txt; end if;
  end if;
  if not (v ?| array['titulo', 'nombre', 'persona_id', 'descripcion', 'motivo', 'sitio', 'texto', 'anio'])
     and p_fila_id ~ '^[0-9a-f-]{36}$' then
    begin
      execute format('select to_jsonb(x) from public.%I x where x.id = $1::uuid', p_tabla) into v using p_fila_id;
    exception when others then v := p_datos;
    end;
    v := coalesce(v, p_datos);
  end if;
  v_txt := coalesce(v ->> 'titulo', v ->> 'nombre', v ->> 'descripcion', v ->> 'sitio');
  if v_txt is null and v ? 'tarea_tipo_id' then
    select tt.nombre into v_txt from public.tareas_tipo tt where tt.id = (v ->> 'tarea_tipo_id')::uuid;
  end if;
  if v_txt is null and v ? 'persona_id' then
    select p.nombre into v_txt from public.personas p where p.id = (v ->> 'persona_id')::uuid;
  end if;
  if v_txt is null and v ? 'anio' and v ? 'mes' then
    v_txt := privado.nombre_mes((v ->> 'anio')::int, (v ->> 'mes')::int);
  end if;
  return left(coalesce(v_txt, v ->> 'motivo', v ->> 'texto', v ->> 'fecha', ''), 120);
end $$;

-- Valor de un campo como se lee: nombres de personas en vez de códigos, fechas y horas argentinas.
create or replace function privado.valor_legible(p_campo text, p_valor jsonb) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_txt text;
begin
  if p_valor is null or p_valor = 'null'::jsonb then return '—'; end if;
  if jsonb_typeof(p_valor) = 'boolean' then return case when p_valor::text = 'true' then 'sí' else 'no' end; end if;
  v_txt := p_valor #>> '{}';
  if p_campo in ('a_id', 'autor_id', 'cargado_por', 'cerrado_por', 'confirmado_por', 'corregido_por', 'creada_por', 'creado_por',
                 'dada_por', 'de_id', 'hecho_por', 'jefe_directo_id', 'pedido_por_id', 'persona_id', 'peso_propuesto_por', 'por_id',
                 'propuesta_por', 'reemplazo_id', 'responsable_id', 'revisor_id', 'terminada_por')
     and v_txt ~ '^[0-9a-f-]{36}$' then
    select p.nombre into v_txt from public.personas p where p.id = v_txt::uuid;
    return coalesce(v_txt, 'otra persona');
  end if;
  if v_txt ~ '^\d{4}-\d{2}-\d{2}T' then
    return to_char(v_txt::timestamptz at time zone 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY HH24:MI');
  end if;
  if v_txt ~ '^\d{4}-\d{2}-\d{2}$' then
    return to_char(v_txt::date, 'DD/MM/YYYY');
  end if;
  if jsonb_typeof(p_valor) in ('array', 'object') then
    return left(p_valor::text, 80);
  end if;
  if v_txt ~ '^[a-z]+(_[a-z]+)+$' then
    return replace(v_txt, '_', ' ');  -- estados y tipos: en_curso → en curso
  end if;
  return left(v_txt, 80);
end $$;

-- Qué cambió, en una línea: "estado: En proceso → Terminada · vence: 20/01/2027 → 22/01/2027".
create or replace function privado.detalle_de_cambio(p_accion text, p_antes jsonb, p_despues jsonb) returns text
language sql stable security definer set search_path = '' as $$
  select case p_accion
    when 'alta' then 'Alta'
    when 'baja' then 'Baja'
    else coalesce(left(string_agg(
           replace(regexp_replace(k.key, '_id$', ''), '_', ' ') || ': ' || privado.valor_legible(k.key, p_antes -> k.key)
           || ' → ' || privado.valor_legible(k.key, p_despues -> k.key), ' · ' order by k.key), 600), 'Cambio')
  end
  from (select jsonb_object_keys(coalesce(p_despues, '{}'::jsonb)) as key) k
  where k.key not in ('actualizado_el', 'version', 'modificado_el', 'leida_el')
$$;

revoke all on function privado.tipo_de_cambio(text), privado.nombre_de_tabla(text), privado.nombre_de_fila(text, text, uuid, jsonb),
  privado.valor_legible(text, jsonb), privado.detalle_de_cambio(text, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.historial_de_cambios(
  p_desde date default null, p_hasta date default null, p_persona uuid default null, p_tipo text default null,
  p_tarea uuid default null, p_antes_de bigint default null, p_limite integer default 100)
returns table (id bigint, cuando timestamptz, quien text, automatico boolean, tipo text, objeto text, accion text,
               nombre text, detalle text, tarea_id uuid, area text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (privado.es_admin() or exists (select 1 from privado.areas_que_dirijo())) then
    raise exception 'El historial de cambios lo consultan el jefe del área y el administrador.' using errcode = '42501';
  end if;
  if p_desde is not null and p_hasta is not null and p_hasta < p_desde then
    raise exception 'La fecha "hasta" no puede ser anterior a "desde".' using errcode = '22023';
  end if;
  return query
  select h.id, h.cuando,
         coalesce(p.nombre, case when h.quien_usuario is null then 'Automático' else 'Otra cuenta' end),
         h.quien_usuario is null and h.quien_persona_id is null,
         privado.tipo_de_cambio(h.tabla), privado.nombre_de_tabla(h.tabla), h.accion,
         privado.nombre_de_fila(h.tabla, h.fila_id, h.tarea_id, coalesce(h.despues, h.antes)),
         privado.detalle_de_cambio(h.accion, h.antes, h.despues),
         h.tarea_id, ar.nombre
  from public.historial h
  left join public.personas p on p.id = h.quien_persona_id
  left join public.areas ar on ar.id = h.area_id
  where (privado.es_admin() or h.area_id in (select privado.areas_que_dirijo()))
    and (p_desde is null or h.cuando >= p_desde::timestamp at time zone 'America/Argentina/Buenos_Aires')
    and (p_hasta is null or h.cuando < (p_hasta + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires')
    and (p_persona is null or h.quien_persona_id = p_persona)
    and (p_tipo is null or privado.tipo_de_cambio(h.tabla) = p_tipo)
    and (p_tarea is null or h.tarea_id = p_tarea)
    and (p_antes_de is null or h.id < p_antes_de)
  order by h.id desc
  limit least(greatest(coalesce(p_limite, 100), 1), 500);
end $$;
revoke all on function public.historial_de_cambios(date, date, uuid, text, uuid, bigint, integer) from public, anon;
grant execute on function public.historial_de_cambios(date, date, uuid, text, uuid, bigint, integer) to authenticated;

-- 5. Resumen para el administrador ------------------------------------------------------------------
create or replace function public.auditoria_del_historial() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u public.historial_sellos; v_problemas jsonb;
begin
  if not privado.es_admin() then
    raise exception 'Solo un administrador ve la auditoría del historial.' using errcode = '42501';
  end if;
  select * into u from public.historial_sellos order by id desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('sello', v.sello_id, 'sellado_el', v.sellado_el, 'motivo', v.motivo)
                  order by v.sello_id), '[]'::jsonb)
    into v_problemas from privado.verificar_historial(null) v;
  return jsonb_build_object(
    'filas', (select count(*) from public.historial),
    'sellos', (select count(*) from public.historial_sellos),
    'ultimo_sello', case when u.id is null then null else
                    jsonb_build_object('sellado_el', u.sellado_el, 'hasta_id', u.hasta_id, 'huella', u.huella) end,
    'sin_sellar', (select count(*) from public.historial h where h.id > coalesce(u.hasta_id, 0)),
    'problemas', v_problemas,
    'sin_cobertura', privado.historial_sin_cobertura(),
    'revisado_el', now()
  );
end $$;
revoke all on function public.auditoria_del_historial() from public, anon;
grant execute on function public.auditoria_del_historial() to authenticated;

-- Índice para leer el historial de un área de lo más nuevo a lo más viejo.
create index if not exists historial_area_id on public.historial (area_id, id desc);

-- 6. Descripción de cada función y tabla que usa la página ---------------------------------------------
-- Quedan en la base (se ven en el panel de Supabase) y arman docs/API.md (scripts/documentar_api.mjs).
-- GitHub falla si una función o tabla pública queda sin descripción.
comment on function public.abrir_meses_automatico() is 'Automática (todos los días, 00:30): abre el mes en curso de cada área desde el catálogo. Si un área ya tiene el mes cerrado, la saltea.';
comment on function public.anular_tarea(uuid, text) is 'Anula una tarea del mes con un motivo obligatorio (jefe o supervisor). No se borra: queda anulada y en el historial.';
comment on function public.auditoria_del_historial() is 'Administrador: cuántos registros tiene el historial, sus sellos, la verificación completa (si algo sellado cambió) y si alguna tabla dejó de registrar.';
comment on function public.avance_del_mes(uuid) is 'Avance de un mes por empresa: cada tarea una sola vez, con su estado final aunque se haya terminado en un mes posterior. Respeta lo que cada uno puede ver.';
comment on function public.bajas_del_area(uuid) is 'Bajas de un área con lo que falta repartir de cada una (jefe del área o administrador).';
comment on function public.calendario(date, date) is 'Pantalla Calendario: vencimientos impositivos, Ganancias, cierres de mes y de ejercicio, ausencias y feriados entre dos fechas, según lo que puede ver cada uno.';
comment on function public.cambiar_membresia(uuid, uuid, rol_area, uuid) is 'Cambia el rol de una persona en un área y su jefe directo (jefe del área o administrador). Controla que nadie quede a cargo de su propio jefe.';
comment on function public.cargar_fecha_oficial(text, text, date, smallint[], date, text) is 'Carga o corrige una fecha oficial de vencimiento por terminación de CUIT (jefe o administrador). Las tareas abiertas atadas a ese impuesto se corren solas. Devuelve cuántas terminaciones cargó.';
comment on function public.cargar_hallazgo(uuid, tipo_hallazgo, text) is 'Quien revisa anota un error sobre una tarea, con su tipo (registración, imputación, clasificación, período, duplicación u omisión).';
comment on function public.cerrar_meses_vencidos() is 'Automática (día 1, 00:20): cierra los meses ya terminados de cada área; lo sin terminar pasa al mes siguiente marcado con su mes de origen. Avisa si falla.';
comment on function public.cerrar_periodo(uuid) is 'Cierre de un mes que confirma el jefe desde la pantalla Cierre. No antes de fin de mes y en orden. El mes cerrado queda congelado. Devuelve cuántas tareas pasaron al mes siguiente.';
comment on function public.copia_de_respaldo() is 'Solo el respaldo nocturno (clave secreta): copia completa de las tablas, la lista de migraciones y el latido del respaldo.';
comment on function public.corregir_hallazgo(uuid) is 'Marca como corregido un hallazgo de una tarea.';
comment on function public.correos_por_enviar(integer) is 'Solo el servidor de correo (cuando se encienda): avisos que piden correo y todavía no salieron.';
comment on function public.crear_acceso(uuid, text, text, text, uuid, uuid[]) is 'Crea un acceso (sitio y usuario, nunca la clave) con sus titulares, todo junto o nada.';
comment on function public.crear_tarea(uuid, text, smallint, boolean, text[], uuid, uuid, date, smallint, text, text, origen_tarea) is 'Nueva tarea: suelta (una vez) o mensual (se suma al catálogo y aparece sola cada mes). El peso que propone un empleado queda a confirmar por el jefe o el supervisor.';
comment on function public.crear_tarea_anexa(uuid, text, text) is 'Tarea en el mes abierto atada a una de un mes cerrado: así se corrige algo de un mes que ya no se puede tocar.';
comment on function public.crear_tarea_suelta(uuid, text, uuid, date, text, uuid, uuid, uuid, smallint, origen_tarea) is 'Tarea de una sola vez en el mes abierto, con responsable, empresa y vencimiento.';
comment on function public.dar_de_alta(text, text, uuid, rol_area, uuid) is 'Alta de una persona en un área con su rol y jefe directo (jefe del área o administrador). Solo correos de los dominios permitidos.';
comment on function public.dar_de_baja(uuid, uuid) is 'Baja de una persona de un área: deja de entrar, avisa a su jefe directo y a los jefes, y abre el reparto de lo que tenía a cargo.';
comment on function public.detener_cronometro() is 'Detiene el cronómetro que la persona tenga en marcha.';
comment on function public.estado_sistema() is 'Administrador: alertas, fallas de la pantalla, tareas automáticas, respaldo, espacio y última migración.';
comment on function public.fijar_peso(uuid, smallint, integer) is 'Fija el peso y los minutos de una tarea mensual (jefe o supervisor del área). También confirma un peso propuesto.';
comment on function public.fijar_pesos(jsonb) is 'Pesos y minutos del primer ingreso, todos juntos o ninguno (jefe o supervisor).';
comment on function public.generar_avisos_calendario(date) is 'Automática (8 de la mañana): recordatorios de calendario a la Bandeja de cada uno, según los días que eligió.';
comment on function public.generar_periodo(uuid, integer, integer) is 'Abre un mes de un área desde el catálogo. Si ya existe no duplica nada. Devuelve cuántas tareas creó.';
comment on function public.guardar_checklist(uuid, text[]) is 'Reemplaza el checklist de una definición del catálogo; las tareas abiertas que no tenían checklist lo reciben.';
comment on function public.guardar_conciliacion(uuid, numeric, numeric, text, timestamptz) is 'Guarda los saldos y la explicación de una conciliación. Si otra persona guardó mientras estaba abierta, no pisa y avisa. Devuelve la diferencia.';
comment on function public.guardar_tarea_tipo(uuid, text, smallint, integer, text, boolean, boolean, text[], integer) is 'Guarda una definición del catálogo con su checklist, todo junto o nada. Si otra persona la cambió mientras estaba abierta, no pisa y avisa. Devuelve la versión nueva.';
comment on function public.historial_de_cambios(date, date, uuid, text, uuid, bigint, integer) is 'Historial en palabras (pantalla Historial de cambios): quién, cuándo, qué y el antes y después. El jefe ve su área; el administrador, todo. De a páginas (p_antes_de).';
comment on function public.iniciar_cronometro(uuid) is 'Arranca el cronómetro de una tarea (corta el que estuviera en marcha). Devuelve el registro de tiempo.';
comment on function public.iniciar_tarea(uuid) is 'Pasa una tarea a En curso (el responsable o su reemplazo).';
comment on function public.marcar_correo_enviado(uuid) is 'Solo el servidor de correo: marca un aviso como enviado.';
comment on function public.marcar_paso(uuid, boolean, text) is 'Tilda o destilda un paso del checklist, con la ruta del respaldo si el paso lo pide.';
comment on function public.marcar_urgente(uuid, boolean) is 'Marca o desmarca una tarea como urgente (jefe o supervisor).';
comment on function public.panel_baja(uuid) is 'Todo lo que tenía a cargo una persona dada de baja (tareas, tareas mensuales, revisiones, personas a cargo) y quién puede recibirlo.';
comment on function public.pedir_revision(uuid, uuid) is 'Manda una tarea a revisión de otra persona (doble firma). Quien preparó no revisa.';
comment on function public.poner_esperando(uuid, text) is 'Marca una tarea como Esperando a otro (con a quién y desde cuándo) y corta el cronómetro.';
comment on function public.reabrir_tarea(uuid, text, boolean) is 'Reabre una tarea terminada con un motivo, que se avisa al responsable. No en un mes cerrado.';
comment on function public.reasignar_tarea(uuid, uuid) is 'Pasa una tarea a otra persona del área y corta el cronómetro de quien la tenía.';
comment on function public.registrar_error(text, text, text, text, text, text) is 'La pantalla anota una falla (sin correos, tokens ni claves), con topes por persona y por día.';
comment on function public.repartir_baja(uuid, jsonb) is 'Reparte lo que tenía una persona dada de baja. Cada reparto queda en reasignaciones_baja y en el historial.';
comment on function public.revisar_tarea(uuid, boolean, text) is 'Quien revisa aprueba o devuelve una tarea con comentario. Quien preparó no la revisa, aunque sea el jefe.';
comment on function public.revision_de_accesos() is 'Administrador: auditoría mensual de accesos (administradores, jefes, quién no entra hace 60 días, bajas con cuenta, dominios y dos controles que tienen que dar 0).';
comment on function public.tareas_de_ausencia(uuid) is 'Qué tareas toma el reemplazo durante una ausencia, también las previstas de meses sin abrir. Las ven la persona, su reemplazo y quien la gestiona.';
comment on function public.terminar_en_cero(uuid, text) is 'Termina una tarea sin movimiento con un motivo obligatorio, que queda en la tarea y como comentario.';
comment on function public.terminar_tarea(uuid) is 'Termina una tarea si tiene el checklist completo (con doble firma, pasa a revisión).';
comment on function public.version_base() is 'Última migración aplicada: la página la compara con la que necesita.';
comment on function public.volver_a_pendiente(uuid) is 'Vuelve una tarea a Pendiente desde En curso o Esperando (por ejemplo, al mover la tarjeta).';

comment on table public.accesos_titulares is 'Quiénes usan cada acceso. Cuando uno cambia la clave, se avisa a los demás.';
comment on table public.anotador is 'Notas rápidas de cada persona (celular y compu). Con un toque se pasan a tarea.';
comment on table public.avisos is 'Bandeja de cada persona: menciones, asignaciones, revisiones, vencimientos y alertas. Algunos piden correo.';
comment on table public.comentarios is 'Conversación dentro de una tarea. Solo admite agregar.';
comment on table public.conciliaciones is 'Saldos de una conciliación (libros y otra fuente) y la explicación de la diferencia. No se termina hasta que da cero o queda explicada.';
comment on table public.dependencias is 'Una definición del catálogo que depende de otra de la misma área: queda trabada hasta que la otra termina.';
comment on table public.empresas is 'Empresas del grupo, con CUIT (su terminación fija los vencimientos), si cierran mes y su color.';
comment on table public.feriados is 'Feriados nacionales y de San Luis: corren vencimientos y fechas hábiles.';
comment on table public.firmas is 'Firmas de una tarea con doble firma: quién preparó y quién revisó. Solo admite agregar.';
comment on table public.hallazgos is 'Errores que anota quien revisa, con su tipo. Alimentan el Kaizen.';
comment on table public.marcas is 'Marcas de cada empresa.';
comment on table public.membresias is 'Rol de cada persona en cada área (jefe, supervisor o empleado), su jefe directo y desde/hasta cuándo.';
comment on table public.obligaciones is 'Impuestos y presentaciones de cada empresa (organismo e impuesto).';
comment on table public.pedidos is 'Pedidos de otras áreas a esta (o cargados a mano), con quién pidió, para cuándo y por dónde llegó.';
comment on table public.periodos is 'Meses de trabajo de cada área: abierto o cerrado, quién y cuándo cerró. Un mes cerrado no se reabre.';
comment on table public.personas is 'Personas que pueden entrar (con su correo real de la empresa), si son administradores y si están activas.';
comment on table public.programaciones is 'Tareas mensuales: qué definición del catálogo, de quién, de qué empresa, qué día vence y en qué meses.';
comment on table public.sucursales is 'Sucursales (San Luis, Villa Mercedes, Merlo, San Juan).';
comment on table public.tareas is 'Cada tarea de un mes: una fila por vez, nunca se reinicia. Solo cambia con las funciones de la base.';
comment on table public.tareas_pasos is 'Checklist de una tarea del mes, con quién tildó cada paso y su respaldo.';
comment on table public.tareas_tipo is 'Catálogo: la definición de cada tarea (nombre, instructivo, peso, minutos, checklist, doble firma).';
comment on table public.tareas_tipo_pasos is 'Checklist de cada definición del catálogo.';
comment on table public.tiempos is 'Registros del cronómetro de cada tarea.';
comment on table public.traspasos is 'Traspasos de cartera de una persona a otra, definitivos o con fecha de vuelta.';
comment on table public.vencimientos is 'Vencimiento de cada obligación de cada empresa en cada mes (sale del calendario oficial).';
comment on table public.vistas_guardadas is 'Filtros que cada persona guarda con un nombre.';
comment on view public.tareas_origen_vencimiento is 'De qué impuesto y fecha oficial sale el vencimiento de cada tarea impositiva.';
