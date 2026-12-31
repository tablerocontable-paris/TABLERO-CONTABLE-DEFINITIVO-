-- Reporte de gestión para dirección (31/12/2026, vale: "un apartado de reporte para exportar, con graficos y todo para
-- que mi jefe pueda llevarlo con los dueños"). Solo lectura: no crea tablas ni cambia ninguna función existente.
-- Una sola función que devuelve los ocho indicadores elegidos para un rango de meses de un área. Hoy la usa Contabilidad;
-- cuando se sumen otras áreas, cada una puede agregar sus propias secciones sin tocar estas.
-- Agrupa por empresa y por equipo (el supervisor de quien hace la tarea). El detalle por persona viene aparte, en
-- "personas", para mostrarlo solo en pantalla: lo que se exporta va por equipo y empresa (decisión de vale, 31/12).

/** Equipo de una persona en un área: el primer supervisor subiendo por su jefe directo. */
create function privado.equipo_de(p_area uuid, p_persona uuid) returns text
language sql stable security definer set search_path = '' as $$
  with recursive cadena as (
    select m.persona_id, m.rol, m.jefe_directo_id, 1 as nivel
    from (select * from public.membresias x where x.area_id = p_area and x.persona_id = p_persona order by x.desde desc limit 1) m
    union all
    select m.persona_id, m.rol, m.jefe_directo_id, c.nivel + 1
    from cadena c
    join lateral (select * from public.membresias x where x.area_id = p_area and x.persona_id = c.jefe_directo_id
                  order by x.desde desc limit 1) m on true
    where c.rol = 'empleado' and c.nivel < 10
  )
  select case
    when p_persona is null then 'Sin responsable'
    when (select c.rol from cadena c order by c.nivel desc limit 1) = 'supervisor'
      then 'Equipo de ' || (select pe.nombre from public.personas pe where pe.id = (select c.persona_id from cadena c order by c.nivel desc limit 1))
    when (select c.rol from cadena c order by c.nivel desc limit 1) = 'jefe' then 'Directo del jefe'
    else 'Sin equipo' end
$$;
revoke all on function privado.equipo_de(uuid, uuid) from public, anon, authenticated;

create function public.reporte_de_gestion(p_area uuid, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_desde date := date_trunc('month', p_desde)::date;
  v_hasta date := date_trunc('month', p_hasta)::date;
  v_fin date;
  v_hoy date := privado.hoy();
  r jsonb;
begin
  if not coalesce(privado.es_jefe_de(p_area) or privado.es_admin(), false) then
    raise exception 'El reporte de gestión lo ve el jefe del área.' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or v_desde > v_hasta then
    raise exception 'Elegí un rango de meses válido.' using errcode = '22023';
  end if;
  if v_hasta >= v_desde + interval '24 months' then
    raise exception 'El reporte abarca hasta 24 meses.' using errcode = '22023';
  end if;
  v_fin := (v_hasta + interval '1 month - 1 day')::date;

  with base as (
    select t.id, t.nombre, t.tipo, t.estado, t.resultado, t.empresa_id, t.responsable_id, t.vence_el,
           (t.periodo_origen_id is not null) as paso_de_mes,
           pe.anio, pe.mes,
           (t.terminada_el at time zone 'America/Argentina/Buenos_Aires')::date as terminada
    from public.tareas t
    join public.periodos pe on pe.id = coalesce(t.periodo_origen_id, t.periodo_id)
    where t.area_id = p_area and t.estado <> 'anulada'
      and make_date(pe.anio, pe.mes, 1) between v_desde and v_hasta
  ), eq as (
    -- El equipo se calcula una vez por persona, no por tarea.
    select d.responsable_id, privado.equipo_de(p_area, d.responsable_id) as equipo
    from (select distinct responsable_id from base) d
  ), b as (
    select x.*, eq.equipo,
           x.estado = 'terminada' and x.vence_el is not null and x.terminada <= x.vence_el as a_tiempo,
           x.estado = 'terminada' and x.vence_el is not null and x.terminada > x.vence_el as tarde,
           x.estado <> 'terminada' and x.vence_el is not null and x.vence_el < v_hoy as vencida,
           case when x.estado = 'terminada' and x.terminada > x.vence_el then x.terminada - x.vence_el
                when x.estado <> 'terminada' and x.vence_el < v_hoy then v_hoy - x.vence_el end as dias_atraso
    from base x left join eq on eq.responsable_id is not distinct from x.responsable_id
  )
  select jsonb_build_object(
    'area_id', p_area,
    'area', (select a.nombre from public.areas a where a.id = p_area),
    'desde', v_desde, 'hasta', v_hasta, 'hoy', v_hoy, 'generado_el', now(),
    'meses', (select coalesce(jsonb_agg(jsonb_build_object('anio', extract(year from g)::int, 'mes', extract(month from g)::int) order by g), '[]')
              from generate_series(v_desde, v_hasta, interval '1 month') g),

    -- 1. Cumplimiento a tiempo, por mes y empresa, y por equipo.
    'cumplimiento', (select coalesce(jsonb_agg(row_to_json(c) order by c.anio, c.mes, c.empresa_id), '[]') from (
        select anio, mes, empresa_id, count(*)::int as total, count(*) filter (where estado = 'terminada')::int as terminadas,
               count(*) filter (where a_tiempo)::int as a_tiempo, count(*) filter (where tarde)::int as tarde,
               count(*) filter (where vencida)::int as vencidas, count(*) filter (where vence_el is null)::int as sin_fecha
        from b group by anio, mes, empresa_id) c),
    'equipos', (select coalesce(jsonb_agg(row_to_json(c) order by c.equipo), '[]') from (
        select equipo, count(*)::int as total, count(*) filter (where estado = 'terminada')::int as terminadas,
               count(*) filter (where a_tiempo)::int as a_tiempo, count(*) filter (where tarde)::int as tarde,
               count(*) filter (where vencida)::int as vencidas
        from b group by equipo) c),
    -- Solo para la pantalla del jefe: no se exporta.
    'personas', (select coalesce(jsonb_agg(row_to_json(c) order by c.persona), '[]') from (
        select coalesce(p.nombre, 'Sin responsable') as persona, b.equipo, count(*)::int as total,
               count(*) filter (where b.estado = 'terminada')::int as terminadas,
               count(*) filter (where b.a_tiempo)::int as a_tiempo, count(*) filter (where b.tarde)::int as tarde,
               count(*) filter (where b.vencida)::int as vencidas
        from b left join public.personas p on p.id = b.responsable_id group by p.nombre, b.equipo) c),

    -- 2. Vencimientos impositivos: en término contra la fecha oficial (o la de la tarea si no hay oficial).
    'impuestos', (select coalesce(jsonb_agg(row_to_json(c) order by c.empresa_id, c.organismo, c.impuesto), '[]') from (
        select b.empresa_id, v.organismo, v.impuesto, count(*)::int as total,
               count(*) filter (where b.estado = 'terminada' and b.terminada <= coalesce(v.vencimiento_oficial, b.vence_el))::int as en_termino,
               count(*) filter (where b.estado = 'terminada' and b.terminada > coalesce(v.vencimiento_oficial, b.vence_el))::int as fuera,
               count(*) filter (where b.estado <> 'terminada' and coalesce(v.vencimiento_oficial, b.vence_el) < v_hoy)::int as vencidas,
               count(*) filter (where b.estado <> 'terminada' and (coalesce(v.vencimiento_oficial, b.vence_el) >= v_hoy
                                                                   or coalesce(v.vencimiento_oficial, b.vence_el) is null))::int as pendientes
        from b join public.tareas_origen_vencimiento v on v.tarea_id = b.id
        group by b.empresa_id, v.organismo, v.impuesto) c),
    'impuestos_fuera', (select coalesce(jsonb_agg(row_to_json(c) order by c.vencimiento), '[]') from (
        select b.empresa_id, v.organismo, v.impuesto, v.periodo_fiscal, coalesce(v.vencimiento_oficial, b.vence_el) as vencimiento,
               b.terminada, case when b.estado = 'terminada' then 'fuera_de_termino' else 'vencida' end as situacion
        from b join public.tareas_origen_vencimiento v on v.tarea_id = b.id
        where (b.estado = 'terminada' and b.terminada > coalesce(v.vencimiento_oficial, b.vence_el))
           or (b.estado <> 'terminada' and coalesce(v.vencimiento_oficial, b.vence_el) < v_hoy)
        order by 5 limit 100) c),

    -- 3. Atrasos: vencidas sin terminar (por antigüedad) y tareas que pasaron de un mes al siguiente.
    'atrasos', (select coalesce(jsonb_agg(row_to_json(c) order by c.empresa_id), '[]') from (
        select empresa_id,
               count(*) filter (where vencida and dias_atraso <= 7)::int as hasta_7,
               count(*) filter (where vencida and dias_atraso between 8 and 30)::int as de_8_a_30,
               count(*) filter (where vencida and dias_atraso > 30)::int as mas_de_30,
               count(*) filter (where paso_de_mes)::int as pasaron_de_mes,
               count(*) filter (where paso_de_mes and estado <> 'terminada')::int as pasaron_y_siguen
        from b group by empresa_id) c),
    'mas_atrasadas', (select coalesce(jsonb_agg(row_to_json(c) order by c.dias desc), '[]') from (
        select nombre, empresa_id, equipo, vence_el, dias_atraso as dias from b where vencida order by dias_atraso desc limit 10) c),

    -- 4. Cierre para fábrica: día hábil de la última tarea de cierre contra la fecha estimada.
    'cierres', (select coalesce(jsonb_agg(row_to_json(c) order by c.anio, c.mes, c.empresa_id), '[]')
                from privado.cierres_del_area(p_area, v_desde, v_fin) c),

    -- 5. Conciliaciones: terminadas sin diferencia o con la diferencia explicada; partidas abiertas al día de hoy.
    'conciliaciones', (select coalesce(jsonb_agg(row_to_json(c) order by c.anio, c.mes, c.empresa_id), '[]') from (
        select b.anio, b.mes, b.empresa_id, count(*)::int as total,
               count(*) filter (where b.estado = 'terminada' and coalesce(k.diferencia, 0) = 0)::int as sin_diferencia,
               count(*) filter (where b.estado = 'terminada' and coalesce(k.diferencia, 0) <> 0)::int as explicadas,
               count(*) filter (where b.estado <> 'terminada')::int as abiertas,
               count(*) filter (where b.vencida)::int as vencidas
        from b left join public.conciliaciones k on k.tarea_id = b.id
        where b.tipo = 'conciliacion' group by b.anio, b.mes, b.empresa_id) c),
    'partidas_abiertas', (select coalesce(jsonb_agg(row_to_json(c) order by c.empresa_id), '[]') from (
        select t.empresa_id, count(*)::int as cantidad, round(sum(abs(pc.importe)), 2) as importe,
               count(*) filter (where v_hoy - pc.fecha <= 30)::int as hasta_30,
               count(*) filter (where v_hoy - pc.fecha between 31 and 90)::int as de_31_a_90,
               count(*) filter (where v_hoy - pc.fecha > 90)::int as mas_de_90
        from public.partidas_conciliacion pc join public.tareas t on t.id = pc.tarea_id
        where pc.area_id = p_area and pc.cerrada_el is null and pc.fecha <= v_fin
        group by t.empresa_id) c),

    -- 6. Calidad: hallazgos de las tareas del rango, por mes y tipo, y cuántos se corrigieron.
    'hallazgos', (select coalesce(jsonb_agg(row_to_json(c) order by c.anio, c.mes, c.tipo), '[]') from (
        select b.anio, b.mes, h.tipo, count(*)::int as cantidad, count(*) filter (where h.corregido)::int as corregidos
        from b join public.hallazgos h on h.tarea_id = b.id group by b.anio, b.mes, h.tipo) c),
    'hallazgos_empresa', (select coalesce(jsonb_agg(row_to_json(c) order by c.empresa_id), '[]') from (
        select b.empresa_id, count(*)::int as cantidad, count(*) filter (where h.corregido)::int as corregidos
        from b join public.hallazgos h on h.tarea_id = b.id group by b.empresa_id) c),

    -- 7. Kaizen: mejoras propuestas y adoptadas en el rango, y su efecto medido (3 meses antes contra 3 después).
    'mejoras_mes', (select coalesce(jsonb_agg(row_to_json(c) order by c.anio, c.mes), '[]') from (
        select extract(year from g)::int as anio, extract(month from g)::int as mes,
               (select count(*) from public.mejoras m where m.area_id = p_area
                  and date_trunc('month', m.creada_el at time zone 'America/Argentina/Buenos_Aires') = g)::int as propuestas,
               (select count(*) from public.mejoras m where m.area_id = p_area and m.adoptada_el is not null
                  and date_trunc('month', m.adoptada_el at time zone 'America/Argentina/Buenos_Aires') = g)::int as adoptadas
        from generate_series(v_desde, v_hasta, interval '1 month') g) c),
    'mejoras_efecto', (select coalesce(jsonb_agg(row_to_json(c) order by c.adoptada_el), '[]') from (
        select m.titulo, (m.adoptada_el at time zone 'America/Argentina/Buenos_Aires')::date as adoptada_el,
               coalesce(sum(i.antes_tareas), 0)::int as antes_tareas, coalesce(sum(i.despues_tareas), 0)::int as despues_tareas,
               coalesce(sum(i.antes_hallazgos), 0)::int as antes_hallazgos, coalesce(sum(i.despues_hallazgos), 0)::int as despues_hallazgos,
               round(sum(i.antes_minutos * i.antes_tareas) / nullif(sum(i.antes_tareas) filter (where i.antes_minutos is not null), 0), 1) as antes_minutos,
               round(sum(i.despues_minutos * i.despues_tareas) / nullif(sum(i.despues_tareas) filter (where i.despues_minutos is not null), 0), 1) as despues_minutos
        from public.mejoras m left join lateral public.impacto_mejora(m.id) i on true
        where m.area_id = p_area and m.adoptada_el is not null
          and (m.adoptada_el at time zone 'America/Argentina/Buenos_Aires')::date <= v_fin
          and (m.adoptada_el at time zone 'America/Argentina/Buenos_Aires')::date >= v_desde - interval '12 months'
        group by m.id, m.titulo, m.adoptada_el) c),

    -- 8. Horas del cronómetro dentro del rango, por equipo y empresa.
    'horas', (select coalesce(jsonb_agg(row_to_json(c) order by c.equipo, c.empresa_id), '[]') from (
        select privado.equipo_de(p_area, ti.persona_id) as equipo, t.empresa_id,
               round(sum(extract(epoch from (ti.fin - ti.inicio))) / 60)::int as minutos
        from public.tiempos ti join public.tareas t on t.id = ti.tarea_id
        where t.area_id = p_area and ti.fin is not null
          and (ti.inicio at time zone 'America/Argentina/Buenos_Aires')::date between v_desde and v_fin
        group by 1, 2) c)
  ) into r
  from (select 1) uno;
  return r;
end $$;
revoke all on function public.reporte_de_gestion(uuid, date, date) from public, anon;
grant execute on function public.reporte_de_gestion(uuid, date, date) to authenticated;
comment on function public.reporte_de_gestion(uuid, date, date) is 'Jefe: reporte de gestión de un rango de meses (hasta 24) para dirección: cumplimiento a tiempo, vencimientos impositivos, atrasos, cierre para fábrica, conciliaciones, hallazgos, Kaizen medido y horas, por empresa y por equipo. Solo lectura.';
