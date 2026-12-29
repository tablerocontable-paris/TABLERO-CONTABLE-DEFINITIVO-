-- 0015 · Validaciones del servidor, APIs y comunicación con la base (29/12/2026)
-- Pruebas en supabase/tests/04_pruebas_validaciones_api.sql: cada una fallaba antes de esta migración.
--  1. Funciones internas abiertas: cualquier usuario con sesión podía ejecutar las funciones del esquema
--     privado. Una persona de otra área terminaba una tarea que ni siquiera ve con privado.cerrar_tarea,
--     o creaba tareas con privado.crear_tarea_de_programacion. Ahora solo quedan habilitadas las que usan
--     las reglas de quién ve qué; el resto solo lo llaman las funciones del tablero.
--  2. Accesos: el jefe podía poner de titular a alguien de otra área, que pasaba a ver el acceso.
--  3. Textos sin límite: un comentario, un detalle o una vista guardada aceptaban 1 MB o más. Ahora cada
--     texto tiene un máximo y la base avisa en castellano cuál se pasó.
--  4. Mensajes técnicos o en inglés en acciones de todos los días: marcar un paso que pide respaldo sin la
--     ruta, una tarea suelta sin nombre o con peso inválido, un alta sin nombre o con el correo mal escrito,
--     un hallazgo sin detalle, un mes 13. Ahora se validan antes y el mensaje dice qué corregir. La tarea
--     suelta pide al menos 3 letras, igual que la tarea nueva.
--  5. Fechas imposibles: vencimientos en 1900 o 9999, cierres de empresa de otro año, ausencias de 50 años,
--     traspasos de otra década (ahora: desde 2024 y hasta cinco años adelante). Ahora cada fecha tiene un rango razonable.
--  6. Estados: se podía anular una tarea terminada (sacaba lo hecho del avance del mes) o anularla dos
--     veces; arrancar el cronómetro de una tarea en revisión; y revisar sin decir si se aprueba (la base
--     lo tomaba como devuelta).
--  7. Datos que no cuadraban: un traspaso de una tarea que no es de quien la pasa; una programación en el
--     día hábil 31 (no existe); un pedido cargado por un empleado a nombre de otra persona o de un área que
--     no es la suya; una nota del anotador apuntando a una tarea que la persona no ve.
--  8. Pedidos: el jefe o el supervisor ya pueden vincular el pedido con la tarea que se creó para
--     resolverlo (antes la base no lo dejaba). La tarea tiene que ser del área que recibió el pedido.
--  9. Comunicación con la base: la API devuelve como máximo 1.000 filas por consulta. Con un área completa
--     (15 personas x 70 tareas + las que pasan del mes anterior) el tablero del jefe se cortaba sin aviso,
--     y el avance del checklist se pedía con la lista de todas las tareas en la dirección (falla por largo).
--     La vista de tareas trae ahora el avance del checklist y los minutos del cronómetro de cada tarea.

-- Ayudantes de validación ------------------------------------------------------------------
create or replace function privado.mayuscula_inicial(p text) returns text
language sql immutable set search_path = '' as $$ select upper(left(p, 1)) || substr(p, 2) $$;

-- Texto de un campo: lo recorta, exige mínimo y máximo y avisa en castellano qué corregir.
create or replace function privado.texto(p_valor text, p_campo text, p_min int, p_max int, p_obligatorio boolean default true)
returns text language plpgsql immutable set search_path = '' as $$
declare v text := nullif(trim(coalesce(p_valor, '')), '');
begin
  if v is null then
    if p_obligatorio then
      raise exception 'Completá %.', p_campo using errcode = '22023';
    end if;
    return null;
  end if;
  if char_length(v) < p_min then
    raise exception '% es demasiado corto: mínimo % caracteres.', privado.mayuscula_inicial(p_campo), p_min
      using errcode = '22023';
  end if;
  if char_length(v) > p_max then
    raise exception '% es demasiado largo: máximo % caracteres (tiene %).', privado.mayuscula_inicial(p_campo), p_max,
      char_length(v) using errcode = '22023';
  end if;
  return v;
end $$;

-- Fecha de vencimiento de una tarea: desde el primer día de su mes hasta un año después.
create or replace function privado.validar_vence(p_vence date, p_periodo uuid) returns date
language plpgsql stable security definer set search_path = '' as $$
declare v_ini date;
begin
  if p_vence is null then return null; end if;
  select make_date(pe.anio, pe.mes, 1) into v_ini from public.periodos pe where pe.id = p_periodo;
  if p_vence < v_ini or p_vence > (v_ini + interval '1 year')::date then
    raise exception 'La fecha de vencimiento tiene que estar entre el % y el %.', to_char(v_ini, 'DD/MM/YYYY'),
      to_char((v_ini + interval '1 year')::date, 'DD/MM/YYYY') using errcode = '22023';
  end if;
  return p_vence;
end $$;

-- Empresa, sucursal y unidad: que existan y estén activas.
create or replace function privado.validar_ubicacion(p_empresa uuid, p_sucursal uuid, p_unidad uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_empresa is not null and not exists (select 1 from public.empresas e where e.id = p_empresa and e.activa) then
    raise exception 'La empresa elegida no existe o está dada de baja.' using errcode = '22023';
  end if;
  if p_sucursal is not null and not exists (select 1 from public.sucursales s where s.id = p_sucursal and s.activa) then
    raise exception 'La sucursal elegida no existe o está dada de baja.' using errcode = '22023';
  end if;
  if p_unidad is not null and not exists (select 1 from public.unidades u where u.id = p_unidad and u.activa) then
    raise exception 'La unidad elegida no existe o está dada de baja.' using errcode = '22023';
  end if;
end $$;

-- Pasos de un checklist: sin vacíos, hasta 100 y de hasta 500 caracteres cada uno.
create or replace function privado.pasos_validos(p_pasos text[]) returns text[]
language plpgsql immutable set search_path = '' as $$
declare v text[];
begin
  select coalesce(array_agg(trim(u.x) order by u.ord), '{}') into v
  from unnest(coalesce(p_pasos, '{}'::text[])) with ordinality as u(x, ord) where length(trim(coalesce(u.x, ''))) > 0;
  if cardinality(v) > 100 then
    raise exception 'El checklist tiene % pasos: el máximo es 100.', cardinality(v) using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v) x where char_length(x) > 500) then
    raise exception 'Cada paso del checklist puede tener hasta 500 caracteres.' using errcode = '22023';
  end if;
  return v;
end $$;

-- 3. Largo máximo de cada texto (también para lo que la pantalla escribe directo en las tablas) ----
-- Argumentos del disparador: columna, máximo y nombre del campo, de a tres.
create or replace function privado.validar_largos() returns trigger
language plpgsql set search_path = '' as $$
declare v_fila jsonb := to_jsonb(new); v_old jsonb; v_valor text; i int := 0;
begin
  if tg_op = 'UPDATE' then v_old := to_jsonb(old); end if;
  while i < tg_nargs loop
    v_valor := case when jsonb_typeof(v_fila -> tg_argv[i]) = 'string' then v_fila ->> tg_argv[i]
                    else (v_fila -> tg_argv[i])::text end;
    -- Solo se controla lo que cambia: una fila vieja no queda trabada por una regla nueva.
    if v_valor is not null and char_length(v_valor) > tg_argv[i + 1]::int
       and (v_old is null or (v_old -> tg_argv[i]) is distinct from (v_fila -> tg_argv[i])) then
      raise exception '% es demasiado largo: máximo % caracteres (tiene %).',
        upper(left(tg_argv[i + 2], 1)) || substr(tg_argv[i + 2], 2), tg_argv[i + 1], char_length(v_valor) using errcode = '22001';
    end if;
    i := i + 3;
  end loop;
  return new;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('tareas', $a$'nombre', '200', 'el nombre de la tarea', 'detalle', '5000', 'el detalle', 'ruta_papel', '500', 'la ruta del papel de trabajo', 'motivo_en_cero', '2000', 'el motivo', 'esperando_a', '200', 'a quién se espera'$a$),
    ('tareas_tipo', $a$'nombre', '200', 'el nombre de la tarea', 'instructivo', '20000', 'el instructivo', 'ruta_papel', '500', 'la ruta del papel de trabajo'$a$),
    ('tareas_pasos', $a$'texto', '500', 'el paso', 'ruta_respaldo', '500', 'la ruta del respaldo'$a$),
    ('tareas_tipo_pasos', $a$'texto', '500', 'el paso'$a$),
    ('comentarios', $a$'texto', '5000', 'el comentario'$a$),
    ('anotador', $a$'texto', '5000', 'la nota'$a$),
    ('mejoras', $a$'titulo', '200', 'el título', 'detalle', '5000', 'el detalle'$a$),
    ('pedidos', $a$'detalle', '5000', 'el detalle del pedido', 'pedido_por_texto', '200', 'quién lo pide', 'externo', '200', 'el origen externo'$a$),
    ('hallazgos', $a$'detalle', '5000', 'el detalle del hallazgo'$a$),
    ('conciliaciones', $a$'explicacion', '5000', 'la explicación'$a$),
    ('programaciones', $a$'referencia', '200', 'la referencia'$a$),
    ('accesos', $a$'sitio', '200', 'el sitio', 'direccion', '500', 'la dirección', 'usuario', '200', 'el usuario'$a$),
    ('vistas_guardadas', $a$'nombre', '100', 'el nombre de la vista', 'filtros', '10000', 'los filtros de la vista'$a$),
    ('personas', $a$'nombre', '200', 'el nombre', 'correo', '254', 'el correo'$a$),
    ('areas', $a$'nombre', '200', 'el nombre del área'$a$),
    ('empresas', $a$'nombre', '200', 'el nombre de la empresa'$a$),
    ('marcas', $a$'nombre', '200', 'el nombre de la marca'$a$),
    ('sucursales', $a$'nombre', '200', 'el nombre de la sucursal'$a$),
    ('unidades', $a$'nombre', '200', 'el nombre de la unidad'$a$),
    ('obligaciones', $a$'organismo', '100', 'el organismo', 'impuesto', '200', 'el impuesto'$a$),
    ('feriados', $a$'nombre', '200', 'el nombre del feriado'$a$)
  ) as t(tabla, args) loop
    execute format('create trigger validar_largos before insert or update on public.%I
                    for each row execute function privado.validar_largos(%s)', r.tabla, r.args);
  end loop;
end $$;

-- 2. Titulares de un acceso: de la misma área del acceso --------------------------------------
create or replace function privado.validar_titular() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.accesos a
                 join public.membresias m on m.area_id = a.area_id and m.persona_id = new.persona_id
                 join public.personas p on p.id = m.persona_id and p.activa
                 where a.id = new.acceso_id and privado.membresia_vigente(m.desde, m.hasta)) then
    raise exception '% no está en el área del acceso: no puede ser titular.', privado.nombre_persona(new.persona_id)
      using errcode = '23514';
  end if;
  return new;
end $$;
create trigger validar_titular before insert or update on public.accesos_titulares
  for each row execute function privado.validar_titular();

-- 7. Anotador: la nota solo apunta a una tarea que la persona ve -----------------------------
-- Corre con los permisos de quien escribe: si no ve la tarea, no la encuentra.
create or replace function privado.validar_nota() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.tarea_id is not null and new.tarea_id is distinct from (case when tg_op = 'UPDATE' then old.tarea_id end)
     and not exists (select 1 from public.tareas ta where ta.id = new.tarea_id) then
    raise exception 'La nota solo se puede pasar a una tarea que ves.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger validar_nota before insert or update of tarea_id on public.anotador
  for each row execute function privado.validar_nota();

-- 7 y 8. Pedidos ----------------------------------------------------------------------------
-- Un empleado carga pedidos a su nombre y desde sus áreas; el jefe o el supervisor del área que lo
-- recibe puede cargarlo a nombre de otro (lo recibió por teléfono, mail o en persona).
create or replace function privado.validar_pedido() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_gestor boolean := privado.rol_en_area(new.area_destino_id) in ('jefe', 'supervisor') or privado.es_admin();
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.areas a where a.id = new.area_destino_id and a.activa) then
      raise exception 'El área que recibe el pedido no existe o está dada de baja.' using errcode = '23514';
    end if;
    if new.area_origen_id is not null and not v_gestor and not privado.estoy_en_area(new.area_origen_id) then
      raise exception 'Solo podés cargar pedidos desde tus áreas.' using errcode = '42501';
    end if;
    if new.pedido_por_id is not null and new.pedido_por_id is distinct from new.creado_por and not v_gestor then
      raise exception 'Solo el jefe o el supervisor del área carga un pedido a nombre de otra persona.' using errcode = '42501';
    end if;
  elsif new.tarea_id is distinct from old.tarea_id and new.tarea_id is not null then
    if not exists (select 1 from public.tareas ta where ta.id = new.tarea_id and ta.area_id = new.area_destino_id) then
      raise exception 'La tarea tiene que ser del área que recibió el pedido.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger validar_pedido before insert or update on public.pedidos
  for each row execute function privado.validar_pedido();
grant update (tarea_id) on public.pedidos to authenticated;

-- 5. Cierre de cada empresa: dentro del mes o del mes siguiente --------------------------------
create or replace function privado.validar_cierre_empresa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ini date; v_fin date;
begin
  select make_date(pe.anio, pe.mes, 1) into v_ini from public.periodos pe where pe.id = new.periodo_id;
  v_fin := (v_ini + interval '2 months - 1 day')::date;
  if new.fecha_estimada not between v_ini and v_fin or new.fecha_real not between v_ini and v_fin then
    raise exception 'La fecha de cierre tiene que estar entre el % y el %.', to_char(v_ini, 'DD/MM/YYYY'),
      to_char(v_fin, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  return new;
end $$;
create trigger validar_cierre_empresa before insert or update on public.cierres_empresa
  for each row execute function privado.validar_cierre_empresa();

-- 5. Ausencias: hasta un año seguido, desde 2024 y no más allá de cinco años -------------------------------------
create or replace function privado.validar_ausencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.ausencias;
begin
  if new.hasta - new.desde > 366 then
    raise exception 'Una ausencia puede durar hasta un año: cargala en tramos.' using errcode = '23514';
  end if;
  if new.desde < date '2024-01-01' or new.hasta > (privado.hoy() + interval '5 years')::date then
    raise exception 'La ausencia tiene que estar entre el 01/01/2024 y el %.',
      to_char((privado.hoy() + interval '5 years')::date, 'DD/MM/YYYY') using errcode = '23514';
  end if;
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

-- 5 y 7. Traspasos: fechas razonables y, si es de una sola tarea, que sea de quien la pasa -------
create or replace function privado.validar_traspaso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.desde < date '2024-01-01' or new.desde > (privado.hoy() + interval '5 years')::date
     or new.hasta > (privado.hoy() + interval '5 years')::date then
    raise exception 'El traspaso tiene que estar entre el 01/01/2024 y el %.',
      to_char((privado.hoy() + interval '5 years')::date, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  if new.programacion_id is not null and not exists (
       select 1 from public.programaciones pr where pr.id = new.programacion_id and pr.responsable_id = new.de_id) then
    raise exception 'Esa tarea no está a cargo de %: solo se traspasan tareas propias.', privado.nombre_persona(new.de_id)
      using errcode = '23514';
  end if;
  if not exists (select 1 from public.membresias m1 join public.membresias m2 on m2.area_id = m1.area_id
                 join public.personas p on p.id = m2.persona_id and p.activa
                 where m1.persona_id = new.de_id and m2.persona_id = new.a_id
                   and (m1.hasta is null or m1.hasta >= new.desde) and (m2.hasta is null or m2.hasta >= new.desde)) then
    raise exception 'El traspaso tiene que ser a alguien de la misma área.' using errcode = '23514';
  end if;
  return new;
end $$;

-- 7. Programaciones: no hay día hábil 24 en adelante -------------------------------------------
create or replace function privado.validar_programacion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_area uuid;
begin
  if new.regla = 'dia_habil' and new.dia > 23 then
    raise exception 'Ningún mes tiene más de 23 días hábiles: elegí un día hábil del 1 al 23.' using errcode = '23514';
  end if;
  select tt.area_id into v_area from public.tareas_tipo tt where tt.id = new.tarea_tipo_id;
  if tg_op = 'INSERT' or new.responsable_id is distinct from old.responsable_id or new.tarea_tipo_id is distinct from old.tarea_tipo_id then
    perform privado.exigir_en_area(new.responsable_id, v_area, 'El responsable');
  end if;
  if tg_op = 'INSERT' or new.revisor_id is distinct from old.revisor_id or new.tarea_tipo_id is distinct from old.tarea_tipo_id then
    perform privado.exigir_en_area(new.revisor_id, v_area, 'El revisor');
  end if;
  return new;
end $$;

-- 4, 5 y 6. Funciones del tablero con validaciones y mensajes claros ---------------------------
create or replace function public.crear_tarea_suelta(p_area uuid, p_nombre text, p_responsable uuid DEFAULT NULL::uuid, p_vence_el date DEFAULT NULL::date, p_detalle text DEFAULT NULL::text, p_empresa uuid DEFAULT NULL::uuid, p_sucursal uuid DEFAULT NULL::uuid, p_unidad uuid DEFAULT NULL::uuid, p_peso smallint DEFAULT 1, p_origen origen_tarea DEFAULT 'suelta'::origen_tarea)
 returns uuid language plpgsql security definer set search_path to '' as $$
declare v_yo uuid := privado.yo(); v_resp uuid; v_periodo uuid; v_id uuid;
  v_nombre text := privado.texto(p_nombre, 'el nombre de la tarea', 3, 200);
  v_detalle text := privado.texto(p_detalle, 'el detalle', 0, 5000, false);
begin
  if not privado.estoy_en_area(p_area) then
    raise exception 'No estás en esa área.' using errcode = '42501';
  end if;
  if coalesce(p_origen, 'suelta') not in ('suelta', 'pedido', 'anotador') then
    raise exception 'Origen no válido para una tarea suelta.' using errcode = '22023';
  end if;
  if coalesce(p_peso, 1) not in (1, 2, 3, 5) then
    raise exception 'Elegí el peso de la tarea (1, 2, 3 o 5 puntos).' using errcode = '22023';
  end if;
  perform privado.validar_ubicacion(p_empresa, p_sucursal, p_unidad);
  v_resp := coalesce(p_responsable, v_yo);
  if v_resp <> v_yo and not privado.puede_gestionar_tarea(p_area, v_resp) then
    raise exception 'Solo podés asignar tareas a tu equipo.' using errcode = '42501';
  end if;
  perform privado.exigir_en_area(v_resp, p_area, 'El responsable');
  v_periodo := privado.periodo_actual(p_area);
  if v_periodo is null then
    raise exception 'No hay un mes abierto en el área.';
  end if;
  insert into public.tareas (periodo_id, area_id, nombre, detalle, empresa_id, sucursal_id, unidad_id,
                             responsable_id, peso, vence_el, origen, creada_por)
  values (v_periodo, p_area, v_nombre, v_detalle, p_empresa, p_sucursal, p_unidad,
          v_resp, coalesce(p_peso, 1), privado.validar_vence(p_vence_el, v_periodo), coalesce(p_origen, 'suelta'), v_yo)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.crear_tarea(p_area uuid, p_nombre text, p_peso smallint, p_repite boolean DEFAULT false, p_pasos text[] DEFAULT NULL::text[], p_responsable uuid DEFAULT NULL::uuid, p_empresa uuid DEFAULT NULL::uuid, p_vence_el date DEFAULT NULL::date, p_dia smallint DEFAULT NULL::smallint, p_detalle text DEFAULT NULL::text, p_referencia text DEFAULT NULL::text, p_origen origen_tarea DEFAULT 'suelta'::origen_tarea)
 returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_yo uuid := privado.yo(); v_resp uuid; v_periodo uuid; v_id uuid; v_tipo uuid; v_prog uuid;
  v_nombre text := privado.texto(p_nombre, 'qué hay que hacer', 3, 200);
  v_ref text := privado.texto(p_referencia, 'la referencia', 0, 200, false);
  v_detalle text := privado.texto(p_detalle, 'el detalle', 0, 5000, false);
  v_pasos text[] := privado.pasos_validos(p_pasos);
begin
  if not privado.estoy_en_area(p_area) then
    raise exception 'No estás en esa área.' using errcode = '42501';
  end if;
  if p_peso is null or p_peso not in (1, 2, 3, 5) then
    raise exception 'Elegí el peso de la tarea (1, 2, 3 o 5 puntos).' using errcode = '22023';
  end if;
  if coalesce(p_origen, 'suelta') not in ('suelta', 'pedido', 'anotador') then
    raise exception 'Origen no válido para una tarea nueva.' using errcode = '22023';
  end if;
  perform privado.validar_ubicacion(p_empresa, null, null);
  v_resp := coalesce(p_responsable, v_yo);
  if v_resp <> v_yo and not privado.puede_gestionar_tarea(p_area, v_resp) then
    raise exception 'Solo podés asignar tareas a tu equipo.' using errcode = '42501';
  end if;
  perform privado.exigir_en_area(v_resp, p_area, 'El responsable');
  v_periodo := privado.periodo_actual(p_area);
  if v_periodo is null then
    raise exception 'No hay un mes abierto en el área.';
  end if;

  if not coalesce(p_repite, false) then
    insert into public.tareas (periodo_id, area_id, nombre, detalle, empresa_id, responsable_id, peso, vence_el, origen, creada_por)
    values (v_periodo, p_area, v_nombre, v_detalle, p_empresa, v_resp, p_peso,
            privado.validar_vence(p_vence_el, v_periodo), coalesce(p_origen, 'suelta'), v_yo)
    returning id into v_id;
    insert into public.tareas_pasos (tarea_id, orden, texto)
    select v_id, o, x from unnest(v_pasos) with ordinality as u(x, o);
    return v_id;
  end if;

  if p_dia is not null and p_dia not between 1 and 31 then
    raise exception 'El día del mes va del 1 al 31.' using errcode = '22023';
  end if;
  select id into v_tipo from public.tareas_tipo where area_id = p_area and lower(nombre) = lower(v_nombre)
  order by activa desc limit 1;
  if v_tipo is null then
    insert into public.tareas_tipo (area_id, nombre, peso) values (p_area, v_nombre, p_peso) returning id into v_tipo;
  elsif not (select activa from public.tareas_tipo where id = v_tipo) then
    if privado.rol_en_area(p_area) not in ('jefe', 'supervisor') then
      raise exception 'Esa tarea está dada de baja en el catálogo: la vuelve a habilitar tu jefe o tu supervisor.' using errcode = '42501';
    end if;
    update public.tareas_tipo set activa = true where id = v_tipo;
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
  if v_detalle is not null then
    update public.tareas set detalle = v_detalle where id = v_id;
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

create or replace function public.crear_tarea_anexa(p_tarea_original uuid, p_nombre text, p_detalle text DEFAULT NULL::text)
 returns uuid language plpgsql security definer set search_path to '' as $$
declare v_yo uuid := privado.yo(); o public.tareas; v_periodo uuid; v_id uuid;
  v_nombre text := privado.texto(p_nombre, 'el nombre de la tarea', 3, 200, false);
  v_detalle text := privado.texto(p_detalle, 'el detalle', 0, 5000, false);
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
  values (v_periodo, o.area_id, o.tarea_tipo_id, coalesce(v_nombre, left('Corrección: ' || o.nombre, 200)),
          v_detalle, case when o.tipo = 'conciliacion' then 'conciliacion'::public.tipo_tarea else 'comun' end,
          o.empresa_id, o.sucursal_id, o.unidad_id, o.responsable_id, o.revisor_id, o.peso, o.doble_firma,
          o.permite_en_cero, o.ruta_papel, 'anexa', o.id, v_yo)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.guardar_checklist(p_tarea_tipo uuid, p_pasos text[])
 returns integer language plpgsql security definer set search_path to '' as $$
declare tt public.tareas_tipo; v_pasos text[]; v_n int := 0;
begin
  select * into tt from public.tareas_tipo where id = p_tarea_tipo for update;
  if not found or not (privado.es_admin() or privado.rol_en_area(tt.area_id) in ('jefe', 'supervisor')) then
    raise exception 'Solo el jefe o un supervisor del área cambian el checklist.' using errcode = '42501';
  end if;
  v_pasos := privado.pasos_validos(p_pasos);

  delete from public.tareas_tipo_pasos where tarea_tipo_id = tt.id;
  insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto)
  select tt.id, u.ord, u.x from unnest(v_pasos) with ordinality as u(x, ord);

  if cardinality(v_pasos) > 0 then
    with destino as (
      select t.id from public.tareas t join public.periodos pe on pe.id = t.periodo_id
      where t.tarea_tipo_id = tt.id and pe.estado = 'abierto' and t.estado in ('pendiente', 'en_curso', 'esperando')
        and not exists (select 1 from public.tareas_pasos s where s.tarea_id = t.id)
      for update of t
    ), puestos as (
      insert into public.tareas_pasos (tarea_id, orden, texto)
      select d.id, u.ord, u.x from destino d cross join unnest(v_pasos) with ordinality as u(x, ord)
      returning tarea_id
    )
    select count(distinct tarea_id) into v_n from puestos;
  end if;
  return v_n;
end $$;

create or replace function public.marcar_paso(p_paso uuid, p_hecho boolean, p_ruta_respaldo text DEFAULT NULL::text)
 returns void language plpgsql security definer set search_path to '' as $$
declare v_tarea uuid; t public.tareas; s public.tareas_pasos;
  v_ruta text := privado.texto(p_ruta_respaldo, 'la ruta del respaldo', 0, 500, false);
begin
  select * into s from public.tareas_pasos where id = p_paso;
  t := privado.tarea_para_cambiar(s.tarea_id);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  if p_hecho is null then
    raise exception 'Indicá si el paso está hecho o no.' using errcode = '22023';
  end if;
  if p_hecho and s.pide_respaldo and coalesce(v_ruta, nullif(trim(s.ruta_respaldo), '')) is null then
    raise exception 'Este paso pide el respaldo: escribí la ruta donde quedó el papel de trabajo.' using errcode = '22023';
  end if;
  update public.tareas_pasos set
    hecho = p_hecho,
    hecho_por = case when p_hecho then privado.persona_actual() end,
    hecho_el = case when p_hecho then now() end,
    ruta_respaldo = coalesce(v_ruta, ruta_respaldo)
  where id = p_paso;
  update public.tareas set estado = 'en_curso', iniciada_el = coalesce(iniciada_el, now())
  where id = t.id and estado = 'pendiente';
end $$;

create or replace function public.marcar_urgente(p_tarea uuid, p_urgente boolean)
 returns void language plpgsql security definer set search_path to '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_gestion(t);
  if p_urgente is null then
    raise exception 'Indicá si la tarea es urgente o no.' using errcode = '22023';
  end if;
  update public.tareas set urgente = p_urgente where id = t.id;
end $$;

create or replace function public.anular_tarea(p_tarea uuid, p_motivo text)
 returns void language plpgsql security definer set search_path to '' as $$
declare t public.tareas; v_motivo text := privado.texto(p_motivo, 'el motivo', 3, 2000);
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_gestion(t);
  if t.estado = 'anulada' then
    raise exception 'La tarea ya está anulada.';
  end if;
  if t.estado = 'terminada' then
    raise exception 'La tarea está terminada: para anularla, primero reabrila con el motivo.';
  end if;
  update public.tareas set estado = 'anulada', resultado = null, esperando_a = null, esperando_desde = null
  where id = t.id;
  update public.tiempos set fin = now() where tarea_id = t.id and fin is null;
  insert into public.comentarios (tarea_id, autor_id, texto) values (t.id, privado.persona_actual(), 'Anulada: ' || v_motivo);
end $$;

create or replace function public.iniciar_cronometro(p_tarea uuid)
 returns uuid language plpgsql security definer set search_path to '' as $$
declare t public.tareas; v_id uuid;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  update public.tiempos set fin = now() where persona_id = privado.persona_actual() and fin is null;
  insert into public.tiempos (tarea_id, persona_id) values (t.id, privado.persona_actual()) returning id into v_id;
  update public.tareas set estado = 'en_curso', iniciada_el = coalesce(iniciada_el, now())
  where id = t.id and estado = 'pendiente';
  return v_id;
end $$;

create or replace function public.revisar_tarea(p_tarea uuid, p_aprobada boolean, p_comentario text DEFAULT NULL::text)
 returns estado_tarea language plpgsql security definer set search_path to '' as $$
declare t public.tareas; v_yo uuid := privado.persona_actual();
  v_coment text := privado.texto(p_comentario, 'el comentario', 0, 5000, false);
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
  if p_aprobada is null then
    raise exception 'Indicá si la tarea se aprueba o se devuelve.' using errcode = '22023';
  end if;
  if p_aprobada then
    insert into public.firmas (tarea_id, persona_id, tipo) values (t.id, v_yo, 'reviso');
    update public.tareas set estado = 'terminada', terminada_el = now(), terminada_por = v_yo where id = t.id;
    if v_coment is not null then
      insert into public.comentarios (tarea_id, autor_id, texto) values (t.id, v_yo, v_coment);
    end if;
    return 'terminada';
  end if;
  if v_coment is null then
    raise exception 'Para devolver la tarea escribí qué hay que corregir.';
  end if;
  update public.tareas set estado = 'en_curso', resultado = null, motivo_en_cero = null where id = t.id;
  insert into public.comentarios (tarea_id, autor_id, texto)
  values (t.id, v_yo, 'Devuelta en revisión: ' || v_coment);
  insert into public.avisos (persona_id, motivo, tarea_id)
  values (t.responsable_id, privado.nombre_persona(v_yo) || ' te devolvió «' || t.nombre || '»: ' || v_coment, t.id);
  return 'en_curso';
end $$;

create or replace function public.poner_esperando(p_tarea uuid, p_a_quien text)
 returns void language plpgsql security definer set search_path to '' as $$
declare t public.tareas; v_quien text;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  if length(trim(coalesce(p_a_quien, ''))) = 0 then
    raise exception 'Indicá a quién estás esperando.';
  end if;
  v_quien := privado.texto(p_a_quien, 'a quién se espera', 1, 200);
  update public.tareas set estado = 'esperando', esperando_a = v_quien, esperando_desde = now()
  where id = t.id;
end $$;

create or replace function public.terminar_en_cero(p_tarea uuid, p_motivo text)
 returns estado_tarea language plpgsql security definer set search_path to '' as $$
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
  perform privado.texto(p_motivo, 'el motivo', 5, 2000);
  v_estado := privado.cerrar_tarea(t, 'en_cero', p_motivo);
  insert into public.comentarios (tarea_id, autor_id, texto)
  values (t.id, privado.persona_actual(), 'Terminada en cero: ' || trim(p_motivo));
  return v_estado;
end $$;

create or replace function public.reabrir_tarea(p_tarea uuid, p_motivo text, p_a_pendiente boolean DEFAULT false)
 returns void language plpgsql security definer set search_path to '' as $$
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
  perform privado.texto(v_motivo, 'el motivo', 3, 2000);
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

create or replace function public.reasignar_tarea(p_tarea uuid, p_responsable uuid)
 returns void language plpgsql security definer set search_path to '' as $$
declare t public.tareas;
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_gestion(t);
  if p_responsable is null then
    raise exception 'Elegí a quién se le pasa la tarea.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.membresias m join public.personas p on p.id = m.persona_id
                 where m.persona_id = p_responsable and m.area_id = t.area_id and p.activa
                   and (m.hasta is null or m.hasta >= privado.hoy())) then
    raise exception 'La persona no está en el área.';
  end if;
  if not privado.es_jefe_de(t.area_id)
     and p_responsable <> privado.persona_actual()
     and p_responsable not in (select privado.mi_equipo_en(t.area_id)) then
    raise exception 'Solo podés reasignar dentro de tu equipo.' using errcode = '42501';
  end if;
  if p_responsable = t.revisor_id then
    raise exception '% revisa esta tarea: no puede ser también quien la hace. Cambiá primero el revisor.',
      privado.nombre_persona(p_responsable) using errcode = '22023';
  end if;
  update public.tareas set responsable_id = p_responsable where id = t.id;
end $$;

create or replace function public.guardar_conciliacion(p_tarea uuid, p_saldo_libros numeric, p_saldo_otra_fuente numeric, p_explicacion text DEFAULT NULL::text)
 returns numeric language plpgsql security definer set search_path to '' as $$
declare t public.tareas; v_dif numeric; v_expl text := privado.texto(p_explicacion, 'la explicación', 0, 5000, false);
begin
  t := privado.tarea_para_cambiar(p_tarea);
  perform privado.exigir_trabajo(t);
  if t.estado = 'en_revision' then
    raise exception 'La tarea está en revisión: si hay que corregir, el revisor la devuelve.';
  end if;
  if t.tipo <> 'conciliacion' then
    raise exception 'La tarea no es una conciliación.';
  end if;
  if abs(p_saldo_libros) >= 1e16 or abs(p_saldo_otra_fuente) >= 1e16 then
    raise exception 'El saldo es demasiado grande: revisá el importe.' using errcode = '22023';
  end if;
  insert into public.conciliaciones (tarea_id, saldo_libros, saldo_otra_fuente, explicacion, actualizada_el)
  values (t.id, p_saldo_libros, p_saldo_otra_fuente, v_expl, now())
  on conflict (tarea_id) do update set
    saldo_libros = excluded.saldo_libros, saldo_otra_fuente = excluded.saldo_otra_fuente,
    explicacion = excluded.explicacion, actualizada_el = now()
  returning diferencia into v_dif;
  return v_dif;
end $$;

create or replace function public.cargar_hallazgo(p_tarea uuid, p_tipo tipo_hallazgo, p_detalle text)
 returns uuid language plpgsql security definer set search_path to '' as $$
declare t public.tareas; v_id uuid; v_detalle text := privado.texto(p_detalle, 'el detalle del hallazgo', 3, 5000);
begin
  t := privado.tarea_para_cambiar(p_tarea);
  if privado.persona_actual() is distinct from t.revisor_id
     and not privado.puede_gestionar_tarea(t.area_id, t.responsable_id) then
    raise exception 'Cargan hallazgos el revisor, el supervisor o el jefe.' using errcode = '42501';
  end if;
  if p_tipo is null then
    raise exception 'Elegí el tipo de hallazgo.' using errcode = '22023';
  end if;
  insert into public.hallazgos (tarea_id, tipo, detalle, cargado_por)
  values (t.id, p_tipo, v_detalle, privado.persona_actual()) returning id into v_id;
  insert into public.avisos (persona_id, motivo, tarea_id)
  values (t.responsable_id, 'Hallazgo en ' || t.nombre, t.id);
  return v_id;
end $$;

create or replace function public.dar_de_alta(p_nombre text, p_correo text, p_area uuid, p_rol rol_area, p_jefe_directo uuid DEFAULT NULL::uuid)
 returns uuid language plpgsql security definer set search_path to '' as $$
declare v_yo uuid := privado.yo(); v_id uuid; v_admin boolean; v_correo text := lower(trim(coalesce(p_correo, '')));
  v_nombre text;
begin
  if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área o un administrador da altas.' using errcode = '42501';
  end if;
  v_nombre := privado.texto(p_nombre, 'el nombre', 1, 200);
  if p_rol is null then
    raise exception 'Elegí el rol de la persona.' using errcode = '22023';
  end if;
  if v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_correo) > 254 then
    raise exception 'El correo «%» no es válido: revisalo.', left(v_correo, 100) using errcode = '22023';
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
    insert into public.personas (nombre, correo, creada_por) values (v_nombre, v_correo, v_yo)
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

create or replace function public.cambiar_membresia(p_persona uuid, p_area uuid, p_rol rol_area, p_jefe_directo uuid)
 returns void language plpgsql security definer set search_path to '' as $$
declare v_rol_actual public.rol_area;
begin
  perform privado.yo();
  if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área o un administrador cambia roles.' using errcode = '42501';
  end if;
  if p_rol is null then
    raise exception 'Elegí el rol de la persona.' using errcode = '22023';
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

create or replace function public.generar_periodo(p_area uuid, p_anio integer, p_mes integer)
 returns integer language plpgsql security definer set search_path to '' as $$
begin
  if p_mes is null or p_mes not between 1 and 12 or p_anio is null or p_anio not between 2024 and 2100 then
    raise exception 'El mes va del 1 al 12 y el año del 2024 al 2100.' using errcode = '22023';
  end if;
  if auth.uid() is not null then
    if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
      raise exception 'Solo el jefe del área abre un mes.' using errcode = '42501';
    end if;
    if make_date(p_anio, p_mes, 1) not in
         (date_trunc('month', privado.hoy())::date, (date_trunc('month', privado.hoy()) + interval '1 month')::date) then
      raise exception 'Solo se puede abrir el mes actual o el siguiente.';
    end if;
  end if;
  return privado.generar_periodo_interno(p_area, p_anio, p_mes);
end $$;

-- 9. Vista de tareas con el avance del checklist y los minutos -----------------------------------
-- El avance y los minutos se cuentan para las tareas que la persona ya ve (la vista respeta quién ve
-- qué), sin pedir aparte miles de pasos o tiempos.
-- Se calculan como funciones en las columnas (y no como un cruce) para que, cuando la pantalla pide una
-- página ordenada, la base las calcule solo para las filas de esa página: con 24.000 tareas, 16 ms por
-- página en vez de 400 ms. Solo cuentan pasos y minutos de la tarea que se pasa (no muestran contenido).
create or replace function privado.pasos_total(p_tarea uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.tareas_pasos s where s.tarea_id = p_tarea
$$;
create or replace function privado.pasos_hechos(p_tarea uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.tareas_pasos s where s.tarea_id = p_tarea and s.hecho
$$;
create or replace function privado.minutos_tarea(p_tarea uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(round(sum(extract(epoch from coalesce(ti.fin, now()) - ti.inicio)) / 60.0, 1), 0)
  from public.tiempos ti where ti.tarea_id = p_tarea
$$;

create or replace view public.tareas_con_mes with (security_invoker = true) as
 SELECT ta.id, ta.periodo_id, ta.area_id, ta.tarea_tipo_id, ta.programacion_id, ta.nombre, ta.detalle, ta.tipo,
    ta.empresa_id, ta.sucursal_id, ta.unidad_id, ta.responsable_id, ta.revisor_id, ta.peso, ta.urgente,
    ta.doble_firma, ta.permite_en_cero, ta.ruta_papel, ta.estado, ta.resultado, ta.motivo_en_cero, ta.vence_el,
    ta.origen, ta.tarea_origen_id, ta.periodo_origen_id, ta.esperando_a, ta.esperando_desde, ta.iniciada_el,
    ta.terminada_el, ta.terminada_por, ta.estado_al_cierre, ta.creada_por, ta.creada_el,
    pe.anio, pe.mes,
    privado.nombre_mes(pe.anio::integer, pe.mes::integer) AS mes_nombre,
    ta.periodo_origen_id IS NOT NULL AS de_otro_mes,
    CASE WHEN ta.periodo_origen_id IS NOT NULL THEN privado.nombre_mes(po.anio::integer, po.mes::integer) ELSE NULL::text END AS mes_origen_nombre,
    COALESCE(ta.periodo_origen_id, ta.periodo_id) AS mes_trabajo_id,
    COALESCE(privado.nombre_mes(po.anio::integer, po.mes::integer), privado.nombre_mes(pe.anio::integer, pe.mes::integer)) AS mes_trabajo_nombre,
    privado.pasos_total(ta.id) AS pasos_total,
    privado.pasos_hechos(ta.id) AS pasos_hechos,
    privado.minutos_tarea(ta.id) AS minutos
   FROM public.tareas ta
     JOIN public.periodos pe ON pe.id = ta.periodo_id
     LEFT JOIN public.periodos po ON po.id = ta.periodo_origen_id;

-- 1. Permisos de las funciones internas -------------------------------------------------------
-- Se cierran, por nombre, las funciones internas que solo deben llamar las funciones del tablero (que
-- corren con sus propios permisos). Quedan para usuarios con sesión las que usan las reglas de quién ve
-- qué y la vista de tareas. Las funciones internas que agreguen otras migraciones deciden sus permisos.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'privado' and p.proname in (
             'auth_usuario_permitido', 'auth_vincular_persona', 'avisar_cambio_clave', 'bloquear_mes_cerrado', 'calcular_vence',
             'cerrar_periodo_interno', 'cerrar_tarea', 'comparto_area', 'crear_tarea_de_programacion', 'es_habil',
             'exigir_en_area', 'exigir_gestion', 'exigir_para_terminar', 'exigir_trabajo', 'fecha_de_alta',
             'generar_periodo_interno', 'habil_anterior', 'habil_siguiente', 'la_cubro_hoy', 'mayuscula_inicial',
             'membresia_sin_superponer', 'membresia_vigente', 'mi_equipo', 'mi_equipo_en', 'n_dia_habil', 'nombre_persona',
             'pasar_hallazgos_pendientes', 'pasos_validos', 'periodo_actual', 'periodo_inmutable', 'puede_gestionar_tarea',
             'puede_trabajar_tarea', 'puede_ver_tarea', 'recalcular_por_cierre', 'recalcular_por_feriado',
             'recalcular_por_vencimiento', 'registrar_historial', 'solo_agregar', 'superiores_de', 'tarea_para_cambiar',
             'tareas_consistencia', 'texto', 'validar_ausencia', 'validar_cierre_empresa', 'validar_correo',
             'validar_jefe_directo', 'validar_largos', 'validar_nota', 'validar_pedido', 'validar_programacion',
             'validar_titular', 'validar_traspaso', 'validar_ubicacion', 'validar_vence', 'yo') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.fn);
  end loop;
  for f in select p.oid::regprocedure as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'privado' and p.proname in (
             'areas_que_dirijo', 'cubro_hoy', 'es_admin', 'es_jefe_de', 'estoy_en_area', 'gestiono_persona',
             'jefe_del_acceso', 'mi_equipo_por_area', 'mis_areas', 'nombre_mes', 'periodo_abierto', 'persona_actual',
             'personas_de_mis_areas', 'rol_en_area', 'soy_titular', 'hoy', 'pasos_total', 'pasos_hechos', 'minutos_tarea') loop
    execute format('revoke all on function %s from public, anon', f.fn);
    execute format('grant execute on function %s to authenticated', f.fn);
  end loop;
end $$;
