-- 0009 · Cierre de mes seguro (simulación del 28/12/2026 → enero 2027)
-- Lo que encontró la simulación y se corrige acá:
--  1. Se podía cerrar un mes antes de que terminara (ej.: diciembre el 28/12).
--  2. Con el mes actual cerrado, la apertura automática diaria fallaba y frenaba a todas las áreas.
--  3. Se podía cerrar enero con diciembre abierto; después diciembre no se podía cerrar nunca más
--     (sus pendientes no tenían a dónde pasar).
--  4. Una tarea En revisión pasaba al mes siguiente como En curso y se perdía el pedido de revisión.
-- Y se agrega lo que faltaba para que una tarea de diciembre terminada en enero cuente para diciembre:
--  5. "Mes de trabajo" en la vista de tareas y la función avance_del_mes().

-- Cierre (la parte que no depende de quién llama) -----------------------------------
create or replace function privado.cerrar_periodo_interno(p_periodo uuid, p_por uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  pe public.periodos; v_sig_anio int; v_sig_mes int; v_sig uuid; v_autor uuid;
  t public.tareas; v_nueva uuid; v_pasadas int := 0; v_origen uuid; v_anterior record;
begin
  select * into pe from public.periodos where id = p_periodo for update;
  if not found then
    raise exception 'No existe el mes.';
  end if;
  if pe.estado = 'cerrado' then
    raise exception 'El mes ya está cerrado.';
  end if;
  v_sig_anio := case when pe.mes = 12 then pe.anio + 1 else pe.anio end;
  v_sig_mes := case when pe.mes = 12 then 1 else pe.mes + 1 end;
  -- El mes tiene que haber terminado: lo que no se termina al último día pasa al mes siguiente.
  if privado.hoy() < make_date(v_sig_anio, v_sig_mes, 1) then
    raise exception '% todavía no terminó: se puede cerrar desde el %.', initcap(privado.nombre_mes(pe.anio, pe.mes)),
      to_char(make_date(v_sig_anio, v_sig_mes, 1), 'DD/MM/YYYY');
  end if;
  -- Se cierra en orden: primero el mes más viejo que siga abierto.
  select p.anio, p.mes into v_anterior from public.periodos p
  where p.area_id = pe.area_id and p.estado = 'abierto' and (p.anio, p.mes) < (pe.anio, pe.mes)
  order by p.anio, p.mes limit 1;
  if found then
    raise exception 'Primero hay que cerrar %.', privado.nombre_mes(v_anterior.anio, v_anterior.mes);
  end if;

  perform public.generar_periodo(pe.area_id, v_sig_anio, v_sig_mes);
  select id into v_sig from public.periodos where area_id = pe.area_id and anio = v_sig_anio and mes = v_sig_mes;
  -- Quien firma el comentario de la tarea que pasa: quien cierra o, si se cerró solo, el jefe del área.
  v_autor := coalesce(p_por, (select m.persona_id from public.membresias m join public.personas p on p.id = m.persona_id
                              where m.area_id = pe.area_id and m.rol = 'jefe' and m.hasta is null and p.activa
                              order by m.desde limit 1));

  update public.tiempos ti set fin = now()
  from public.tareas ta where ta.id = ti.tarea_id and ta.periodo_id = pe.id and ti.fin is null;

  for t in select * from public.tareas where periodo_id = pe.id and estado not in ('terminada', 'anulada')
           order by creada_el loop
    v_origen := coalesce(t.periodo_origen_id, t.periodo_id);
    insert into public.tareas (periodo_id, area_id, tarea_tipo_id, programacion_id, nombre, detalle, tipo,
                               empresa_id, sucursal_id, unidad_id, responsable_id, revisor_id, peso, urgente,
                               doble_firma, permite_en_cero, ruta_papel, estado, resultado, motivo_en_cero,
                               vence_el, origen, tarea_origen_id, periodo_origen_id, esperando_a, esperando_desde,
                               iniciada_el, creada_por)
    values (v_sig, pe.area_id, t.tarea_tipo_id, t.programacion_id, t.nombre, t.detalle, t.tipo,
            t.empresa_id, t.sucursal_id, t.unidad_id, t.responsable_id, t.revisor_id, t.peso, t.urgente,
            t.doble_firma, t.permite_en_cero, t.ruta_papel,
            t.estado, -- pendiente, en curso, esperando o en revisión: sigue igual
            case when t.estado = 'en_revision' then t.resultado end,
            case when t.estado = 'en_revision' then t.motivo_en_cero end,
            t.vence_el, 'pasada_mes_anterior', t.id, v_origen,
            case when t.estado = 'esperando' then t.esperando_a end,
            case when t.estado = 'esperando' then t.esperando_desde end,
            t.iniciada_el, p_por)
    returning id into v_nueva;

    insert into public.tareas_pasos (tarea_id, orden, texto, es_control, pide_respaldo, hecho, hecho_por, hecho_el, ruta_respaldo)
    select v_nueva, s.orden, s.texto, s.es_control, s.pide_respaldo, s.hecho, s.hecho_por, s.hecho_el, s.ruta_respaldo
    from public.tareas_pasos s where s.tarea_id = t.id;
    insert into public.conciliaciones (tarea_id, saldo_libros, saldo_otra_fuente, explicacion)
    select v_nueva, c.saldo_libros, c.saldo_otra_fuente, c.explicacion
    from public.conciliaciones c where c.tarea_id = t.id;
    -- La firma de quien la preparó sigue valiendo para la revisión pendiente.
    if t.estado = 'en_revision' then
      insert into public.firmas (tarea_id, persona_id, tipo, firmada_el)
      select v_nueva, f.persona_id, f.tipo, f.firmada_el from public.firmas f where f.tarea_id = t.id;
    end if;
    if v_autor is not null then
      insert into public.comentarios (tarea_id, autor_id, texto)
      select v_nueva, v_autor, 'Viene sin terminar de ' || privado.nombre_mes(o.anio, o.mes)
             || '. Cuando la termines, cuenta para ' || privado.nombre_mes(o.anio, o.mes)
             || '. Los comentarios anteriores quedan en la tarea original.'
      from public.periodos o where o.id = v_origen;
    end if;
    v_pasadas := v_pasadas + 1;
  end loop;

  update public.tareas set estado_al_cierre = estado where periodo_id = pe.id;
  update public.periodos set estado = 'cerrado', cerrado_el = now(), cerrado_por = p_por where id = pe.id;
  return v_pasadas;
end $$;

-- Cierre que confirma el jefe desde la pantalla Cierre.
create or replace function public.cerrar_periodo(p_periodo uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_area uuid;
begin
  select area_id into v_area from public.periodos where id = p_periodo;
  if not found then
    raise exception 'No existe el mes.';
  end if;
  if not (privado.es_admin() or privado.es_jefe_de(v_area)) then
    raise exception 'Solo el jefe del área cierra el mes.' using errcode = '42501';
  end if;
  return privado.cerrar_periodo_interno(p_periodo, privado.yo());
end $$;

-- Cierre automático de los meses que ya terminaron (el más viejo primero). Lo usa la tarea
-- programada solo si se decide que el mes se cierre solo el día 1.
create or replace function public.cerrar_meses_vencidos() returns integer
language plpgsql security definer set search_path = '' as $$
declare p record; v_total int := 0;
begin
  for p in select pe.id from public.periodos pe join public.areas a on a.id = pe.area_id
           where a.activa and pe.estado = 'abierto'
             and make_date(pe.anio, pe.mes, 1) + interval '1 month' <= privado.hoy()
           order by pe.area_id, pe.anio, pe.mes loop
    v_total := v_total + privado.cerrar_periodo_interno(p.id, null);
  end loop;
  return v_total;
end $$;

-- Apertura diaria: si el mes actual de un área ya está cerrado, la saltea (antes fallaba y frenaba a todas).
create or replace function public.abrir_meses_automatico() returns integer
language plpgsql security definer set search_path = '' as $$
declare a record; v_total int := 0; v_anio int := extract(year from privado.hoy()); v_mes int := extract(month from privado.hoy());
begin
  for a in select ar.id from public.areas ar where ar.activa
           and not exists (select 1 from public.periodos pe where pe.area_id = ar.id and pe.anio = v_anio and pe.mes = v_mes and pe.estado = 'cerrado') loop
    v_total := v_total + public.generar_periodo(a.id, v_anio, v_mes);
  end loop;
  return v_total;
end $$;

-- Vista de tareas: mes de trabajo = el mes al que pertenece la tarea (si pasó sin terminar, el de origen).
create or replace view public.tareas_con_mes with (security_invoker = true) as
select ta.*,
       pe.anio, pe.mes,
       privado.nombre_mes(pe.anio, pe.mes) as mes_nombre,
       (ta.periodo_origen_id is not null) as de_otro_mes,
       case when ta.periodo_origen_id is not null then privado.nombre_mes(po.anio, po.mes) end as mes_origen_nombre,
       coalesce(ta.periodo_origen_id, ta.periodo_id) as mes_trabajo_id,
       coalesce(privado.nombre_mes(po.anio, po.mes), privado.nombre_mes(pe.anio, pe.mes)) as mes_trabajo_nombre
from public.tareas ta
join public.periodos pe on pe.id = ta.periodo_id
left join public.periodos po on po.id = ta.periodo_origen_id;
revoke all on public.tareas_con_mes from anon, authenticated;
grant select on public.tareas_con_mes to authenticated;

-- Avance de un mes de trabajo, por empresa: cuenta cada tarea del mes una sola vez, con su estado
-- final aunque se haya terminado en un mes posterior. Respeta lo que cada uno puede ver.
create or replace function public.avance_del_mes(p_periodo uuid)
returns table (empresa_id uuid, total integer, terminadas_en_el_mes integer, terminadas_despues integer,
               en_cero integer, sin_terminar integer, anuladas integer)
language sql stable security invoker set search_path = '' as $$
  with recursive cadena as (
    select t.id as original, t.id, t.empresa_id, 0 as salto
    from public.tareas t where t.periodo_id = p_periodo and t.periodo_origen_id is null
    union all
    select c.original, n.id, c.empresa_id, c.salto + 1
    from cadena c join public.tareas n on n.tarea_origen_id = c.id and n.origen = 'pasada_mes_anterior'
  ), final as (
    select distinct on (c.original) c.original, c.empresa_id, c.salto, t.estado, t.resultado
    from cadena c join public.tareas t on t.id = c.id
    order by c.original, c.salto desc
  )
  select f.empresa_id, count(*)::int,
         count(*) filter (where f.estado = 'terminada' and f.salto = 0)::int,
         count(*) filter (where f.estado = 'terminada' and f.salto > 0)::int,
         count(*) filter (where f.estado = 'terminada' and f.resultado = 'en_cero')::int,
         count(*) filter (where f.estado not in ('terminada', 'anulada'))::int,
         count(*) filter (where f.estado = 'anulada')::int
  from final f group by f.empresa_id
$$;
comment on function public.avance_del_mes(uuid) is 'Cómo quedó un mes: cada tarea una vez, con su estado final aunque se haya terminado en un mes posterior (terminadas_despues).';

-- Permisos.
revoke all on function privado.cerrar_periodo_interno(uuid, uuid) from public, anon, authenticated;
grant execute on function privado.cerrar_periodo_interno(uuid, uuid) to service_role;
revoke all on function public.cerrar_periodo(uuid) from public, anon;
grant execute on function public.cerrar_periodo(uuid) to authenticated, service_role;
revoke all on function public.cerrar_meses_vencidos() from public, anon, authenticated;
grant execute on function public.cerrar_meses_vencidos() to service_role;
revoke all on function public.abrir_meses_automatico() from public, anon, authenticated;
grant execute on function public.abrir_meses_automatico() to service_role;
revoke all on function public.avance_del_mes(uuid) from public, anon;
grant execute on function public.avance_del_mes(uuid) to authenticated, service_role;
