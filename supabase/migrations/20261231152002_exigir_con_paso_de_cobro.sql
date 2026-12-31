-- Ajuste de control_y_auditoria (31/12/2026): esa migración volvió a definir exigir_para_terminar (partidas, tolerancia y
-- evidencia) justo después de cobro_en_el_checklist, que la había cambiado para que el paso de cobro (opcional) no frene el
-- terminar. Esta versión junta las dos: el paso de cobro no frena, y siguen la tolerancia, las partidas y la evidencia.

create or replace function privado.exigir_para_terminar(t public.tareas) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.conciliaciones; v_faltan integer; tt public.tareas_tipo; v_tol numeric; v_resto numeric;
begin
  select count(*) into v_faltan from public.tareas_pasos where tarea_id = t.id and not hecho and not es_cobro;
  if v_faltan > 0 then
    raise exception 'Faltan % paso(s) del checklist. Si no hubo movimiento, terminala en cero.', v_faltan;
  end if;
  select * into tt from public.tareas_tipo where id = t.tarea_tipo_id;
  if t.tipo = 'conciliacion' then
    select * into c from public.conciliaciones where tarea_id = t.id;
    if not found or c.saldo_libros is null or c.saldo_otra_fuente is null then
      raise exception 'Cargá los dos saldos de la conciliación antes de terminar.';
    end if;
    v_tol := privado.tolerancia_de(t);
    v_resto := c.diferencia - privado.explicado_por_partidas(t);
    if abs(v_resto) > v_tol and length(trim(coalesce(c.explicacion, ''))) = 0 then
      if v_resto <> c.diferencia then
        raise exception 'Las partidas no explican $ % de la diferencia: cargá la partida que falta o explicalo antes de terminar.', privado.importe(v_resto);
      end if;
      if v_tol > 0 then
        raise exception 'La diferencia de $ % supera la tolerancia de $ %: explicá las partidas antes de terminar.',
          privado.importe(c.diferencia), privado.importe(v_tol);
      end if;
      raise exception 'La conciliación tiene una diferencia de % sin explicar.', c.diferencia;
    end if;
  end if;
  -- Evidencia obligatoria (la pide la definición; riesgo alto pide al menos una).
  if tt.pide_ruta_papel and length(trim(coalesce(t.evidencia_ruta, ''))) = 0 then
    raise exception 'Esta tarea pide la ruta del archivo del papel de trabajo del mes: cargala en Evidencia antes de terminar.';
  end if;
  if tt.pide_asiento and length(trim(coalesce(t.asiento_quiter, ''))) = 0 then
    raise exception 'Esta tarea pide el número de asiento de Quiter: cargalo en Evidencia antes de terminar.';
  end if;
  if tt.riesgo = 'alto' and length(trim(coalesce(t.evidencia_ruta, ''))) = 0 and length(trim(coalesce(t.asiento_quiter, ''))) = 0 then
    raise exception 'Es una tarea de riesgo alto: cargá en Evidencia la ruta del papel de trabajo o el número de asiento antes de terminar.';
  end if;
end $$;
revoke all on function privado.exigir_para_terminar(public.tareas) from public, anon, authenticated;
