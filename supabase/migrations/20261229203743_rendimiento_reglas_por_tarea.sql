-- Rendimiento: quién ve los pasos, tiempos, comentarios, conciliaciones, firmas, hallazgos e historial de una tarea.
--
-- La regla era "la tarea está entre las que veo": tarea_id in (select id from tareas). Para resolverla, la base
-- recorría la tabla de tareas entera (con sus reglas) hasta encontrar la que buscaba. Con 252.000 tareas
-- (300 personas, un año), abrir una ficha tardaba 7 ms por consulta y crece con cada mes que se suma.
-- Ahora pregunta por esa tarea puntual: exists (select 1 from tareas where id = tarea_id). Es la misma regla
-- (las reglas de tareas se siguen aplicando dentro de la consulta), pero usa el índice: 0,6 ms con 252.000 tareas.

do $$
declare t text;
begin
  foreach t in array array['tareas_pasos', 'conciliaciones', 'firmas', 'hallazgos', 'comentarios', 'tiempos'] loop
    execute format('drop policy ver on public.%I', t);
    execute format('create policy ver on public.%I for select to authenticated using (exists (select 1 from public.tareas ta where ta.id = %I.tarea_id))', t, t);
  end loop;
end $$;

drop policy ver on public.historial;
create policy ver on public.historial for select to authenticated using (
     (select privado.es_admin())
  or area_id in (select privado.areas_que_dirijo())
  or exists (select 1 from public.tareas ta where ta.id = historial.tarea_id)
);
