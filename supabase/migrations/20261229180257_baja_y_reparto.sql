-- 0016 · Baja de una persona: aviso y reparto de su trabajo (29/12/2026)
-- Pedido de vale: "si se va una persona, se debe marcar una notificación, que llegue un mail y que
-- mi jefe tenga el panel de una forma intuitiva con las tareas para poder asignarlas entre el resto".
-- Pruebas en supabase/tests/04_pruebas_baja_y_reparto.sql.
--  1. Dar de baja deja registrada la baja (tabla bajas) y avisa en la Bandeja al jefe directo de la
--     persona y a los jefes del área, con lo que quedó para repartir.
--  2. Lo que tenía a cargo en el área (tareas abiertas de los meses abiertos, tareas mensuales,
--     revisiones y personas a cargo) se reparte desde el panel con repartir_baja, de a una o en bloque.
--     Cada reasignación queda en reasignaciones_baja, que solo admite agregar (quién, qué, a quién, cuándo).
--  3. Si cubría a alguien del área (reemplazo de una ausencia o traspaso de cartera), deja de cubrirlo
--     desde hoy y queda anotado en la baja para cargar otro reemplazo.
--  4. Mientras no se reparta, nada se pierde: el mes nuevo se sigue armando a su nombre y el panel lo muestra.
--  5. Correo: preparado y apagado. Los avisos de baja y de reparto quedan marcados para mandarse por correo;
--     se mandan solo cuando haya un servidor de correo propio y se encienda ajustes_correo.activo.

-- Tablas --------------------------------------------------------------------------------
create table public.bajas (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.personas(id),
  area_id uuid not null references public.areas(id),
  rol public.rol_area not null,
  jefe_directo_id uuid references public.personas(id),
  dada_por uuid references public.personas(id),
  dada_el timestamptz not null default now(),
  efectiva_el date not null,
  notas text[] not null default '{}',
  repartida_el timestamptz
);
comment on table public.bajas is 'Cada baja de una persona en un área. Sin motivo: no se guardan razones personales.';
comment on column public.bajas.notas is 'Lo que cambió solo al dar la baja (por ejemplo, a quién dejó de reemplazar).';
comment on column public.bajas.repartida_el is 'Cuándo quedó repartido todo lo que tenía a cargo.';
create index bajas_area on public.bajas (area_id, dada_el desc);
create index bajas_persona on public.bajas (persona_id, area_id);

create table public.reasignaciones_baja (
  id bigint generated always as identity primary key,
  baja_id uuid not null references public.bajas(id),
  que text not null check (que in ('tarea', 'revision_tarea', 'programacion', 'revision_programacion', 'persona_a_cargo')),
  objeto_id uuid not null,
  descripcion text not null,
  a_id uuid not null references public.personas(id),
  por_id uuid not null references public.personas(id),
  cuando timestamptz not null default now()
);
comment on table public.reasignaciones_baja is 'Quién repartió qué de una baja, a quién y cuándo. Solo admite agregar.';
create index reasignaciones_baja_baja on public.reasignaciones_baja (baja_id, cuando);
create index reasignaciones_baja_a on public.reasignaciones_baja (a_id);

create table public.ajustes_correo (
  una_sola boolean primary key default true check (una_sola),
  activo boolean not null default false,
  remitente text,
  actualizado_el timestamptz not null default now()
);
comment on table public.ajustes_correo is 'Correo de los avisos. Apagado hasta que haya un servidor de correo propio.';
insert into public.ajustes_correo default values;

alter table public.avisos
  add column baja_id uuid references public.bajas(id),
  add column pide_correo boolean not null default false;
comment on column public.avisos.pide_correo is 'Este aviso también va por correo cuando el correo esté encendido.';
create index avisos_baja on public.avisos (baja_id) where baja_id is not null;
create index avisos_correo_pendiente on public.avisos (creado_el) where pide_correo and enviado_correo_el is null;
create index bajas_dada_por on public.bajas (dada_por);
create index bajas_jefe_directo on public.bajas (jefe_directo_id);
create index reasignaciones_baja_por on public.reasignaciones_baja (por_id);

-- Historial y solo agregar.
create trigger historial after insert or update or delete on public.bajas
  for each row execute function privado.registrar_historial();
create trigger historial after insert or update or delete on public.ajustes_correo
  for each row execute function privado.registrar_historial();
create trigger solo_agregar before update or delete on public.reasignaciones_baja
  for each row execute function privado.solo_agregar();
create trigger solo_agregar_truncate before truncate on public.reasignaciones_baja
  for each statement execute function privado.solo_agregar();

-- Quién ve qué: las bajas y su reparto, el jefe del área (y un administrador). Nadie escribe directo.
alter table public.bajas enable row level security;
alter table public.reasignaciones_baja enable row level security;
alter table public.ajustes_correo enable row level security;
revoke all on public.bajas, public.reasignaciones_baja, public.ajustes_correo from public, anon, authenticated;
grant select on public.bajas, public.reasignaciones_baja to authenticated;
create policy ver on public.bajas for select to authenticated using (
  area_id in (select privado.areas_que_dirijo()) or (select privado.es_admin())
);
create policy ver on public.reasignaciones_baja for select to authenticated using (
  baja_id in (select b.id from public.bajas b)
);

-- Lo que queda por repartir --------------------------------------------------------------
-- Tareas abiertas (a cargo o para revisar) de los meses abiertos, tareas mensuales activas
-- (a cargo o para revisar) y personas que la tenían como jefe directo.
create or replace function privado.resumen_baja(b public.bajas,
  out tareas integer, out mensuales integer, out revisiones integer, out a_cargo integer)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*)::int from public.tareas t join public.periodos pe on pe.id = t.periodo_id and pe.estado = 'abierto'
     where t.area_id = b.area_id and t.responsable_id = b.persona_id and t.estado not in ('terminada', 'anulada')
       and not exists (select 1 from public.programaciones pr join public.tareas_tipo tt on tt.id = pr.tarea_tipo_id
                       where pr.id = t.programacion_id and pr.responsable_id = b.persona_id and pr.activa and tt.activa)),
    (select count(*)::int from public.programaciones pr join public.tareas_tipo tt on tt.id = pr.tarea_tipo_id
     where tt.area_id = b.area_id and pr.activa and tt.activa and pr.responsable_id = b.persona_id),
    (select count(*)::int from public.tareas t join public.periodos pe on pe.id = t.periodo_id and pe.estado = 'abierto'
     where t.area_id = b.area_id and t.revisor_id = b.persona_id and t.estado not in ('terminada', 'anulada'))
    + (select count(*)::int from public.programaciones pr join public.tareas_tipo tt on tt.id = pr.tarea_tipo_id
       where tt.area_id = b.area_id and pr.activa and tt.activa and pr.revisor_id = b.persona_id),
    (select count(*)::int from public.membresias m
     where m.area_id = b.area_id and m.hasta is null and m.jefe_directo_id = b.persona_id)
$$;

-- Si la persona volvió al área, la baja ya no tiene nada pendiente.
create or replace function privado.pendientes_baja(b public.bajas) returns integer
language sql stable security definer set search_path = '' as $$
  select case
    when b.repartida_el is not null then 0
    when exists (select 1 from public.membresias m where m.persona_id = b.persona_id and m.area_id = b.area_id and m.hasta is null) then 0
    else (select r.tareas + r.mensuales + r.revisiones + r.a_cargo from privado.resumen_baja(b) r)
  end
$$;

create or replace function privado.lista_partes(p_partes text[]) returns text
language sql immutable set search_path = '' as $$
  select case
    when coalesce(array_length(p_partes, 1), 0) = 0 then ''
    when array_length(p_partes, 1) = 1 then p_partes[1]
    else array_to_string(p_partes[1:array_length(p_partes, 1) - 1], ', ') || ' y ' || p_partes[array_length(p_partes, 1)]
  end
$$;

create or replace function privado.cantidad(p_n integer, p_singular text, p_plural text) returns text
language sql immutable set search_path = '' as $$
  select case when p_n = 1 then '1 ' || p_singular else p_n || ' ' || p_plural end
$$;

-- 1 y 3. Dar de baja: registra la baja, deja de cubrir a otros y avisa ----------------------
drop function public.dar_de_baja(uuid, uuid);
create function public.dar_de_baja(p_persona uuid, p_area uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.yo(); v_hoy date := privado.hoy(); m public.membresias; b public.bajas;
  r record; v_notas text[] := '{}'; v_partes text[] := '{}'; v_motivo text; v_total int;
  res record;
begin
  if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Solo el jefe del área o un administrador da bajas.' using errcode = '42501';
  end if;
  select * into m from public.membresias where persona_id = p_persona and area_id = p_area and hasta is null for update;
  if not found then
    raise exception 'La persona no está en esa área.';
  end if;
  if not privado.es_admin() and (m.rol = 'jefe' or exists (select 1 from public.personas p where p.id = p_persona and p.es_admin)) then
    raise exception 'A un jefe de área o a un administrador lo da de baja un administrador.' using errcode = '42501';
  end if;

  -- Deja de recibir carteras de personas del área desde hoy.
  for r in select t.* from public.traspasos t
           where t.a_id = p_persona and (t.hasta is null or t.hasta >= v_hoy)
             and exists (select 1 from public.membresias x where x.persona_id = t.de_id and x.area_id = p_area) loop
    if r.desde >= v_hoy then
      delete from public.traspasos where id = r.id;
    else
      update public.traspasos set hasta = v_hoy - 1 where id = r.id;
    end if;
    v_notas := v_notas || format('Dejó de recibir %s de %s (traspaso). Si hace falta, cargá un traspaso nuevo en Ausencias y traspasos.',
                                 case when r.programacion_id is null then 'la cartera' else 'una tarea' end,
                                 privado.nombre_persona(r.de_id));
  end loop;
  -- Deja de reemplazar a personas del área en sus ausencias.
  for r in select a.* from public.ausencias a
           where a.reemplazo_id = p_persona and a.hasta >= v_hoy
             and exists (select 1 from public.membresias x where x.persona_id = a.persona_id and x.area_id = p_area) loop
    update public.ausencias set reemplazo_id = null where id = r.id;
    v_notas := v_notas || format('Ya no reemplaza a %s en su ausencia del %s al %s. Cargá otro reemplazo en Ausencias y traspasos.',
                                 privado.nombre_persona(r.persona_id), to_char(r.desde, 'DD/MM'), to_char(r.hasta, 'DD/MM/YYYY'));
  end loop;

  update public.membresias set hasta = greatest(v_hoy, desde) where id = m.id;
  update public.personas set activa = false
  where id = p_persona
    and not exists (select 1 from public.membresias x where x.persona_id = p_persona and x.hasta is null);

  -- Una baja anterior de la misma persona en el área queda reemplazada por esta.
  update public.bajas set repartida_el = now()
  where persona_id = p_persona and area_id = p_area and repartida_el is null;
  insert into public.bajas (persona_id, area_id, rol, jefe_directo_id, dada_por, efectiva_el, notas)
  values (p_persona, p_area, m.rol, m.jefe_directo_id, v_yo, v_hoy, v_notas)
  returning * into b;

  select * into res from privado.resumen_baja(b);
  v_total := res.tareas + res.mensuales + res.revisiones + res.a_cargo;
  if res.tareas > 0 then v_partes := v_partes || privado.cantidad(res.tareas, 'tarea del mes', 'tareas del mes'); end if;
  if res.mensuales > 0 then v_partes := v_partes || privado.cantidad(res.mensuales, 'tarea mensual', 'tareas mensuales'); end if;
  if res.revisiones > 0 then v_partes := v_partes || privado.cantidad(res.revisiones, 'revisión', 'revisiones'); end if;
  if res.a_cargo > 0 then v_partes := v_partes || privado.cantidad(res.a_cargo, 'persona a cargo', 'personas a cargo'); end if;
  v_motivo := format('%s dejó el área el %s (baja que dio %s). ', privado.nombre_persona(p_persona),
                     to_char(v_hoy, 'DD/MM/YYYY'), privado.nombre_persona(v_yo))
              || case when v_total = 0 then 'No tenía tareas abiertas ni tareas mensuales a cargo.'
                      else 'Para repartir: ' || privado.lista_partes(v_partes) || '. Se reparte desde Bajas.' end
              || case when array_length(v_notas, 1) > 0 then ' También dejó de cubrir a otras personas: está en el detalle de la baja.' else '' end;
  if v_total = 0 then
    update public.bajas set repartida_el = now() where id = b.id;
  end if;

  -- Avisa al jefe directo y a los jefes del área (no a quien dio la baja).
  insert into public.avisos (persona_id, motivo, baja_id, pide_correo)
  select distinct x.id, v_motivo, b.id, true
  from (select m.jefe_directo_id as id
        union
        select mj.persona_id from public.membresias mj where mj.area_id = p_area and mj.rol = 'jefe' and mj.hasta is null) x
  join public.personas p on p.id = x.id and p.activa
  where x.id is not null and x.id <> v_yo and x.id <> p_persona;
  return b.id;
end $$;

-- Bajas del área, la más nueva primero, con lo que les queda por repartir.
create or replace function public.bajas_del_area(p_area uuid)
returns table (id uuid, persona_id uuid, persona_nombre text, rol public.rol_area, dada_el timestamptz,
               efectiva_el date, dada_por_nombre text, pendientes integer, repartida_el timestamptz, volvio boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.yo();
  if not (privado.es_admin() or privado.es_jefe_de(p_area)) then
    raise exception 'Las bajas las ve el jefe del área.' using errcode = '42501';
  end if;
  return query
  select b.id, b.persona_id, privado.nombre_persona(b.persona_id), b.rol, b.dada_el, b.efectiva_el,
         privado.nombre_persona(b.dada_por), privado.pendientes_baja(b), b.repartida_el,
         exists (select 1 from public.membresias m where m.persona_id = b.persona_id and m.area_id = b.area_id and m.hasta is null)
  from public.bajas b
  where b.area_id = p_area
  order by b.dada_el desc
  limit 200;
end $$;

-- 2. Panel de una baja: todo lo que tenía a cargo, con quién lo puede tomar y lo ya repartido.
create or replace function public.panel_baja(p_baja uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare b public.bajas; v jsonb;
begin
  perform privado.yo();
  select * into b from public.bajas where id = p_baja;
  if not found or not (privado.es_admin() or privado.es_jefe_de(b.area_id)) then
    raise exception 'No existe la baja o no la podés ver.' using errcode = '42501';
  end if;
  with
  abiertas as (
    select t.*, pe.anio, pe.mes from public.tareas t
    join public.periodos pe on pe.id = t.periodo_id and pe.estado = 'abierto'
    where t.area_id = b.area_id and t.estado not in ('terminada', 'anulada')
  ),
  progs as (
    select pr.*, tt.nombre || coalesce(' · ' || nullif(trim(pr.referencia), ''), '') as nombre, coalesce(pr.peso, tt.peso) as peso_real
    from public.programaciones pr join public.tareas_tipo tt on tt.id = pr.tarea_tipo_id
    where tt.area_id = b.area_id and tt.activa and pr.activa
  )
  select jsonb_build_object(
    'baja', jsonb_build_object(
      'id', b.id, 'area_id', b.area_id, 'persona_id', b.persona_id, 'nombre', privado.nombre_persona(b.persona_id),
      'rol', b.rol, 'dada_el', b.dada_el, 'efectiva_el', b.efectiva_el, 'dada_por', privado.nombre_persona(b.dada_por),
      'jefe_directo', case when b.jefe_directo_id is not null then privado.nombre_persona(b.jefe_directo_id) end,
      'notas', to_jsonb(b.notas), 'repartida_el', b.repartida_el, 'pendientes', privado.pendientes_baja(b),
      'volvio', exists (select 1 from public.membresias m where m.persona_id = b.persona_id and m.area_id = b.area_id and m.hasta is null)),
    'mensuales', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nombre', p.nombre, 'empresa_id', p.empresa_id, 'peso', p.peso_real, 'revisor_id', p.revisor_id,
        'regla', p.regla, 'dia', p.dia, 'meses', p.meses,
        'abiertas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'estado', a.estado, 'vence_el', a.vence_el,
                                        'mes', privado.nombre_mes(a.anio, a.mes), 'revisor_id', a.revisor_id) order by a.anio, a.mes)
                              from abiertas a where a.programacion_id = p.id and a.responsable_id = b.persona_id), '[]'::jsonb)
      ) order by p.nombre)
      from progs p where p.responsable_id = b.persona_id), '[]'::jsonb),
    'tareas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'nombre', a.nombre, 'estado', a.estado, 'vence_el', a.vence_el, 'empresa_id', a.empresa_id,
        'peso', a.peso, 'revisor_id', a.revisor_id, 'urgente', a.urgente,
        'mes', privado.nombre_mes(a.anio, a.mes),
        'de_otro_mes', a.periodo_origen_id is not null,
        'mes_origen', (select privado.nombre_mes(po.anio, po.mes) from public.periodos po where po.id = a.periodo_origen_id)
      ) order by a.vence_el nulls last, a.nombre)
      from abiertas a
      where a.responsable_id = b.persona_id
        and not exists (select 1 from progs p where p.id = a.programacion_id and p.responsable_id = b.persona_id)), '[]'::jsonb),
    'revisiones', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'nombre', a.nombre, 'estado', a.estado, 'vence_el', a.vence_el, 'empresa_id', a.empresa_id,
        'responsable_id', a.responsable_id, 'responsable', privado.nombre_persona(a.responsable_id),
        'mes', privado.nombre_mes(a.anio, a.mes)
      ) order by a.nombre)
      from abiertas a where a.revisor_id = b.persona_id), '[]'::jsonb),
    'revisiones_mensuales', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nombre', p.nombre, 'empresa_id', p.empresa_id,
        'responsable_id', p.responsable_id, 'responsable', privado.nombre_persona(p.responsable_id)
      ) order by p.nombre)
      from progs p where p.revisor_id = b.persona_id), '[]'::jsonb),
    'a_cargo', coalesce((
      select jsonb_agg(jsonb_build_object('persona_id', m.persona_id, 'nombre', privado.nombre_persona(m.persona_id), 'rol', m.rol)
                       order by privado.nombre_persona(m.persona_id))
      from public.membresias m where m.area_id = b.area_id and m.hasta is null and m.jefe_directo_id = b.persona_id), '[]'::jsonb),
    'candidatos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'persona_id', m.persona_id, 'nombre', p.nombre, 'rol', m.rol, 'jefe_directo_id', m.jefe_directo_id,
        'puntos', coalesce((select sum(a.peso) from abiertas a where a.responsable_id = m.persona_id), 0),
        'tareas', (select count(*) from abiertas a where a.responsable_id = m.persona_id),
        'ausente_hasta', (select max(au.hasta) from public.ausencias au
                          where au.persona_id = m.persona_id and privado.hoy() between au.desde and au.hasta)
      ) order by p.nombre)
      from public.membresias m join public.personas p on p.id = m.persona_id and p.activa
      where m.area_id = b.area_id and m.hasta is null and m.persona_id <> b.persona_id), '[]'::jsonb),
    'hecho', coalesce((
      select jsonb_agg(jsonb_build_object('que', r.que, 'descripcion', r.descripcion, 'a', privado.nombre_persona(r.a_id),
                                          'por', privado.nombre_persona(r.por_id), 'cuando', r.cuando) order by r.cuando desc, r.id desc)
      from public.reasignaciones_baja r where r.baja_id = b.id), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- 2. Repartir: una lista de cambios {que, id, a}. Todo o nada: si uno no se puede, no cambia ninguno.
create or replace function public.repartir_baja(p_baja uuid, p_cambios jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_yo uuid := privado.yo(); b public.bajas; c jsonb; v_que text; v_id uuid; v_a uuid; v_desc text;
  pr public.programaciones; t public.tareas; mm public.membresias; v_nombre_baja text;
  v_recibe jsonb := '{}'::jsonb; k text; v_partes text[]; v_n_tareas int; v_n_rev int; v_n_cargo int; v_pend int;
begin
  select * into b from public.bajas where id = p_baja for update;
  if not found or not (privado.es_admin() or privado.es_jefe_de(b.area_id)) then
    raise exception 'Solo el jefe del área reparte las tareas de una baja.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_cambios) is distinct from 'array' or jsonb_array_length(p_cambios) = 0 then
    raise exception 'No elegiste nada para repartir.';
  end if;
  v_nombre_baja := privado.nombre_persona(b.persona_id);

  for c in select * from jsonb_array_elements(p_cambios) loop
    v_que := c ->> 'que';
    begin
      v_id := (c ->> 'id')::uuid; v_a := (c ->> 'a')::uuid;
    exception when others then
      raise exception 'Cambio mal armado.';
    end;
    if v_id is null or v_a is null then
      raise exception 'Elegí a quién va cada cosa.';
    end if;
    if v_a = b.persona_id then
      raise exception '% ya no está en el área: elegí a otra persona.', v_nombre_baja;
    end if;
    if not exists (select 1 from public.membresias x join public.personas p on p.id = x.persona_id and p.activa
                   where x.persona_id = v_a and x.area_id = b.area_id and x.hasta is null) then
      raise exception '% no está en el área.', privado.nombre_persona(v_a) using errcode = '42501';
    end if;

    if v_que = 'programacion' then
      select pr2.* into pr from public.programaciones pr2 join public.tareas_tipo tt on tt.id = pr2.tarea_tipo_id
      where pr2.id = v_id and tt.area_id = b.area_id for update of pr2;
      if not found or pr.responsable_id is distinct from b.persona_id then
        raise exception 'Una de las tareas mensuales ya no está a cargo de %. Actualizá la pantalla.', v_nombre_baja;
      end if;
      select tt.nombre || coalesce(' · ' || nullif(trim(pr.referencia), ''), '') into v_desc
      from public.tareas_tipo tt where tt.id = pr.tarea_tipo_id;
      if pr.revisor_id = v_a then
        raise exception '% revisa "%": elegí a otra persona o cambiale el revisor.', privado.nombre_persona(v_a), v_desc;
      end if;
      update public.programaciones set responsable_id = v_a where id = pr.id;
      -- Las tareas abiertas de esa tarea mensual pasan con ella.
      for t in select ta.* from public.tareas ta join public.periodos pe on pe.id = ta.periodo_id and pe.estado = 'abierto'
               where ta.programacion_id = pr.id and ta.responsable_id = b.persona_id
                 and ta.estado not in ('terminada', 'anulada') for update of ta loop
        if t.revisor_id = v_a then
          raise exception '% revisa "%" de %: elegí a otra persona o cambiale el revisor.',
            privado.nombre_persona(v_a), t.nombre, (select privado.nombre_mes(pe.anio, pe.mes) from public.periodos pe where pe.id = t.periodo_id);
        end if;
        update public.tareas set responsable_id = v_a where id = t.id;
      end loop;

    elsif v_que in ('tarea', 'revision_tarea') then
      select ta.* into t from public.tareas ta join public.periodos pe on pe.id = ta.periodo_id and pe.estado = 'abierto'
      where ta.id = v_id and ta.area_id = b.area_id for update of ta;
      if not found or t.estado in ('terminada', 'anulada')
         or (v_que = 'tarea' and t.responsable_id is distinct from b.persona_id)
         or (v_que = 'revision_tarea' and t.revisor_id is distinct from b.persona_id) then
        raise exception 'Una de las tareas ya no está a cargo de %. Actualizá la pantalla.', v_nombre_baja;
      end if;
      v_desc := t.nombre;
      if v_que = 'tarea' then
        if t.revisor_id = v_a then
          raise exception '% revisa "%": elegí a otra persona o cambiale el revisor.', privado.nombre_persona(v_a), v_desc;
        end if;
        update public.tareas set responsable_id = v_a where id = t.id;
      else
        if t.responsable_id = v_a then
          raise exception '% hace "%": no puede revisarse a sí mismo.', privado.nombre_persona(v_a), v_desc;
        end if;
        if exists (select 1 from public.firmas f where f.tarea_id = t.id and f.tipo = 'preparo' and f.persona_id = v_a) then
          raise exception '% preparó "%": no puede revisarla.', privado.nombre_persona(v_a), v_desc;
        end if;
        update public.tareas set revisor_id = v_a where id = t.id;
      end if;

    elsif v_que = 'revision_programacion' then
      select pr2.* into pr from public.programaciones pr2 join public.tareas_tipo tt on tt.id = pr2.tarea_tipo_id
      where pr2.id = v_id and tt.area_id = b.area_id for update of pr2;
      if not found or pr.revisor_id is distinct from b.persona_id then
        raise exception 'Una de las revisiones mensuales ya no está a cargo de %. Actualizá la pantalla.', v_nombre_baja;
      end if;
      select tt.nombre || coalesce(' · ' || nullif(trim(pr.referencia), ''), '') into v_desc
      from public.tareas_tipo tt where tt.id = pr.tarea_tipo_id;
      if pr.responsable_id = v_a then
        raise exception '% hace "%": no puede revisarse a sí mismo.', privado.nombre_persona(v_a), v_desc;
      end if;
      update public.programaciones set revisor_id = v_a where id = pr.id;

    elsif v_que = 'persona_a_cargo' then
      select * into mm from public.membresias where persona_id = v_id and area_id = b.area_id and hasta is null for update;
      if not found or mm.jefe_directo_id is distinct from b.persona_id then
        raise exception 'Una de las personas ya no depende de %. Actualizá la pantalla.', v_nombre_baja;
      end if;
      v_desc := privado.nombre_persona(v_id);
      if not exists (select 1 from public.membresias x where x.persona_id = v_a and x.area_id = b.area_id
                     and x.hasta is null and x.rol in ('supervisor', 'jefe')) then
        raise exception '% no es supervisor ni jefe: no puede tener personas a cargo.', privado.nombre_persona(v_a);
      end if;
      perform privado.validar_jefe_directo(v_id, b.area_id, v_a);
      update public.membresias set jefe_directo_id = v_a where id = mm.id;

    else
      raise exception 'Cambio desconocido: %.', coalesce(v_que, 'vacío');
    end if;

    insert into public.reasignaciones_baja (baja_id, que, objeto_id, descripcion, a_id, por_id)
    values (b.id, v_que, v_id, v_desc, v_a, v_yo);
    k := v_a::text;
    v_recibe := jsonb_set(v_recibe, array[k], coalesce(v_recibe -> k, '{"t":0,"r":0,"c":0}'::jsonb));
    v_recibe := jsonb_set(v_recibe, array[k, case when v_que in ('tarea', 'programacion') then 't'
                                                   when v_que = 'persona_a_cargo' then 'c' else 'r' end],
                          to_jsonb(((v_recibe -> k ->> case when v_que in ('tarea', 'programacion') then 't'
                                                            when v_que = 'persona_a_cargo' then 'c' else 'r' end)::int) + 1));
  end loop;

  -- Aviso a cada persona que recibió algo (no a quien repartió).
  for k in select jsonb_object_keys(v_recibe) loop
    continue when k::uuid = v_yo;
    v_n_tareas := (v_recibe -> k ->> 't')::int; v_n_rev := (v_recibe -> k ->> 'r')::int; v_n_cargo := (v_recibe -> k ->> 'c')::int;
    v_partes := '{}';
    if v_n_tareas > 0 then v_partes := v_partes || privado.cantidad(v_n_tareas, 'tarea', 'tareas'); end if;
    if v_n_rev > 0 then v_partes := v_partes || privado.cantidad(v_n_rev, 'revisión', 'revisiones'); end if;
    if v_n_cargo > 0 then v_partes := v_partes || privado.cantidad(v_n_cargo, 'persona a cargo', 'personas a cargo'); end if;
    insert into public.avisos (persona_id, motivo, baja_id, pide_correo)
    values (k::uuid, format('Te pasaron %s de %s, que dejó el área. Lo repartió %s.',
                            privado.lista_partes(v_partes), v_nombre_baja, privado.nombre_persona(v_yo)), b.id, true);
  end loop;

  v_pend := privado.pendientes_baja(b);
  if v_pend = 0 then
    update public.bajas set repartida_el = now() where id = b.id;
  end if;
  return v_pend;
end $$;

-- 5. Correo: preparado y apagado ---------------------------------------------------------
-- Lo usa el envío de correo (con la clave de servicio) cuando exista: devuelve los avisos por mandar
-- de los últimos 7 días (al encenderlo no salen avisos viejos) y los marca como enviados.
create or replace function public.correos_por_enviar(p_limite integer default 50)
returns table (aviso_id uuid, para text, nombre text, asunto text, texto text)
language sql stable security definer set search_path = '' as $$
  select a.id, p.correo, p.nombre,
         case when a.baja_id is not null then 'Tablero: cambios por una baja en el área' else 'Tablero: tenés un aviso nuevo' end,
         a.motivo
  from public.avisos a join public.personas p on p.id = a.persona_id and p.activa
  where a.pide_correo and a.enviado_correo_el is null and a.creado_el > now() - interval '7 days'
    and (select ac.activo from public.ajustes_correo ac)
  order by a.creado_el
  limit greatest(1, least(coalesce(p_limite, 50), 200))
$$;

create or replace function public.marcar_correo_enviado(p_aviso uuid) returns void
language sql security definer set search_path = '' as $$
  update public.avisos set enviado_correo_el = now() where id = p_aviso and enviado_correo_el is null
$$;

-- Permisos ------------------------------------------------------------------------------
revoke all on function privado.resumen_baja(public.bajas), privado.pendientes_baja(public.bajas),
  privado.lista_partes(text[]), privado.cantidad(integer, text, text) from public, anon, authenticated;
grant execute on function privado.resumen_baja(public.bajas), privado.pendientes_baja(public.bajas),
  privado.lista_partes(text[]), privado.cantidad(integer, text, text) to service_role;
revoke all on function public.dar_de_baja(uuid, uuid), public.bajas_del_area(uuid), public.panel_baja(uuid),
  public.repartir_baja(uuid, jsonb) from public, anon;
grant execute on function public.dar_de_baja(uuid, uuid), public.bajas_del_area(uuid), public.panel_baja(uuid),
  public.repartir_baja(uuid, jsonb) to authenticated, service_role;
revoke all on function public.correos_por_enviar(integer), public.marcar_correo_enviado(uuid) from public, anon, authenticated;
grant execute on function public.correos_por_enviar(integer), public.marcar_correo_enviado(uuid) to service_role;
