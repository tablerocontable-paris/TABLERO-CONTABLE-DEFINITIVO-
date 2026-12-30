-- Revisión de la lógica de negocio (30/12/2026). Cada punto tiene su prueba en supabase/tests/12_pruebas_logica_de_negocio.sql.
--   1. Vencimiento de día fijo a fin de mes: si el día cae en fin de semana o feriado y el hábil siguiente ya es
--      del mes que viene (ej.: 31/1/2027 es domingo y quedaba el 1/2), vence el hábil anterior. La regla de vale:
--      el vencimiento de una tarea interna es antes del cierre del período, nunca en el mes siguiente.
--      El resto sigue igual: día no hábil dentro del mes = hábil siguiente.
--   2. "Esperando a otro" corta el cronómetro de la tarea, igual que "Volver a pendiente": esperar no es trabajar.
--   3. Pasar una tarea a otra persona corta el cronómetro que la persona anterior tenía abierto en ella.
--   4. Dos traspasos de lo mismo (la cartera entera, o la misma tarea) de una persona en fechas que se pisan
--      se rechazan: antes quedaban los dos y no estaba claro quién la tenía.
--   5. El reemplazo de una ausencia tiene que ser una persona activa (como en los traspasos).

-- 1 ----------------------------------------------------------------------------------------------
create or replace function privado.calcular_vence(p_programacion uuid, p_periodo uuid) returns date
language plpgsql stable security definer set search_path = '' as $$
declare
  pr public.programaciones; pe public.periodos;
  v_alcance public.alcance_feriado; v_base date; v_ultimo int; v_fin date; v_dia date;
begin
  select * into pr from public.programaciones where id = p_programacion;
  select * into pe from public.periodos where id = p_periodo;
  select coalesce((select s.alcance_feriados from public.sucursales s where s.id = pr.sucursal_id), 'san_luis')
    into v_alcance;
  v_fin := (make_date(pe.anio, pe.mes, 1) + interval '1 month - 1 day')::date;
  v_ultimo := extract(day from v_fin);
  case pr.regla
    when 'dia_fijo' then
      v_dia := privado.habil_siguiente(make_date(pe.anio, pe.mes, least(pr.dia, v_ultimo)), v_alcance);
      return case when v_dia > v_fin then privado.habil_anterior(v_fin, v_alcance) else v_dia end;
    when 'dia_habil' then
      return privado.n_dia_habil(pe.anio, pe.mes, pr.dia, v_alcance);
    when 'vencimiento' then
      select v.fecha into v_base from public.vencimientos v
      where v.obligacion_id = pr.obligacion_id and v.confirmado_el is not null
        and date_trunc('month', v.fecha) = make_date(pe.anio, pe.mes, 1)
      order by v.fecha limit 1;
      if v_base is null and pr.dia is not null then
        -- Sin fecha oficial cargada: su día de antes, con la misma regla que un día fijo.
        v_dia := privado.habil_siguiente(make_date(pe.anio, pe.mes, least(pr.dia, v_ultimo)), v_alcance);
        return case when v_dia > v_fin then privado.habil_anterior(v_fin, v_alcance) else v_dia end;
      end if;
    when 'cierre_empresa' then
      select c.fecha_estimada into v_base from public.cierres_empresa c
      where c.periodo_id = pe.id and c.empresa_id = pr.empresa_id;
    else
      return null;
  end case;
  if v_base is null then return null; end if;
  return privado.habil_anterior(v_base - pr.dias_antes, v_alcance);
end $$;

-- Las tareas abiertas de meses abiertos que quedaban con vencimiento en el mes siguiente se corrigen ya.
update public.tareas ta set vence_el = privado.calcular_vence(ta.programacion_id, ta.periodo_id)
from public.periodos pe, public.programaciones pr
where pe.id = ta.periodo_id and pe.estado = 'abierto' and ta.origen = 'programada'
  and pr.id = ta.programacion_id and pr.regla in ('dia_fijo', 'vencimiento')
  and ta.estado not in ('terminada', 'anulada')
  and ta.vence_el is distinct from privado.calcular_vence(ta.programacion_id, ta.periodo_id);

-- 2 ----------------------------------------------------------------------------------------------
create or replace function public.poner_esperando(p_tarea uuid, p_a_quien text) returns void
language plpgsql security definer set search_path = '' as $$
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
  -- Mientras se espera no se trabaja: el cronómetro de la tarea se corta (como al volver a pendiente).
  update public.tiempos set fin = now() where tarea_id = t.id and fin is null;
end $$;

-- 3 ----------------------------------------------------------------------------------------------
create or replace function public.reasignar_tarea(p_tarea uuid, p_responsable uuid) returns void
language plpgsql security definer set search_path = '' as $$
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
  -- Quien la tenía deja de trabajarla: si tenía el cronómetro abierto en esta tarea, se corta.
  update public.tiempos set fin = now() where tarea_id = t.id and fin is null and persona_id <> p_responsable;
end $$;

-- 4 ----------------------------------------------------------------------------------------------
create or replace function privado.validar_traspaso() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.traspasos;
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
  -- Lo mismo no se traspasa dos veces en fechas que se pisan (un traspaso de una tarea sí puede convivir
  -- con el de la cartera entera: la tarea puntual tiene prioridad).
  select * into o from public.traspasos t
  where t.de_id = new.de_id and t.id <> new.id and t.programacion_id is not distinct from new.programacion_id
    and daterange(t.desde, t.hasta, '[]') && daterange(new.desde, new.hasta, '[]')
  limit 1;
  if found then
    raise exception '% ya tiene un traspaso de % a % desde el % %: terminá ese antes de cargar otro.',
      privado.nombre_persona(new.de_id),
      case when new.programacion_id is null then 'su cartera' else 'esa tarea' end,
      privado.nombre_persona(o.a_id), to_char(o.desde, 'DD/MM/YYYY'),
      coalesce('hasta el ' || to_char(o.hasta, 'DD/MM/YYYY'), 'sin fecha de fin')
      using errcode = '23514';
  end if;
  return new;
end $$;

-- 5 ----------------------------------------------------------------------------------------------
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
    if (tg_op = 'INSERT' or new.reemplazo_id is distinct from old.reemplazo_id)
       and not exists (select 1 from public.personas p where p.id = new.reemplazo_id and p.activa) then
      raise exception 'La persona elegida (%) está dada de baja: elegí otro reemplazo.', privado.nombre_persona(new.reemplazo_id) using errcode = '23514';
    end if;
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
