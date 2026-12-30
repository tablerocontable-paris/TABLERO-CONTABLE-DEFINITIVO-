-- Datos de las pruebas E2E. SOLO para la base descartable del entorno E2E (nunca en prueba ni en producción).
-- Cada navegador trabaja en su propia área, así las pruebas que cambian cosas no se pisan entre sí.
-- Todos los correos son @prueba.invalid: un dominio que no existe y no puede recibir correo real.
insert into public.dominios_permitidos (dominio) values ('prueba.invalid') on conflict do nothing;

insert into public.empresas (nombre, cuit, color, reporta_a_fabrica)
select v.* from (values
  ('PARIS AUTOS (E2E)', '30000000016', '#1E5BD8', true),
  ('PARIS CARS (E2E)', '30000000024', '#F5B800', true),
  ('DORAL AUTOMOTORES (E2E)', '30000000032', '#12855A', false)) v(nombre, cuit, color, rep)
where not exists (select 1 from public.empresas e where e.nombre = v.nombre);

create or replace function public.e2e_sembrar(p_sufijo text) returns uuid
language plpgsql as $$
declare
  a uuid; a_otra uuid; emp uuid; emp2 uuid;
  p_jefe uuid; p_sup uuid; p_e1 uuid; p_e2 uuid; p_nuevo uuid; p_baja uuid; p_ext uuid; p_vic uuid;
  tt_iva uuid; tt_conc uuid; tt_liq uuid; tt_fact uuid; tt_arqueo uuid;
  hoy date := privado.hoy();
  ant date := (date_trunc('month', privado.hoy()) - interval '1 month')::date;
  s text := lower(p_sufijo);
begin
  select id into emp from public.empresas where nombre = 'PARIS AUTOS (E2E)';
  select id into emp2 from public.empresas where nombre = 'PARIS CARS (E2E)';
  insert into public.areas (nombre) values ('Contabilidad ' || p_sufijo) returning id into a;
  insert into public.areas (nombre) values ('Otra área ' || p_sufijo) returning id into a_otra;

  insert into public.personas (nombre, correo) values ('Jefa ' || p_sufijo, 'jefe.' || s || '@prueba.invalid') returning id into p_jefe;
  insert into public.personas (nombre, correo) values ('Supervisor ' || p_sufijo, 'supervisor.' || s || '@prueba.invalid') returning id into p_sup;
  insert into public.personas (nombre, correo) values ('Empleado Uno ' || p_sufijo, 'uno.' || s || '@prueba.invalid') returning id into p_e1;
  insert into public.personas (nombre, correo) values ('Empleado Dos ' || p_sufijo, 'dos.' || s || '@prueba.invalid') returning id into p_e2;
  insert into public.personas (nombre, correo) values ('Persona Nueva ' || p_sufijo, 'nuevo.' || s || '@prueba.invalid') returning id into p_nuevo;
  insert into public.personas (nombre, correo) values ('Persona Baja ' || p_sufijo, 'baja.' || s || '@prueba.invalid') returning id into p_baja;
  insert into public.personas (nombre, correo) values ('Persona Cuidada ' || p_sufijo, 'victima.' || s || '@prueba.invalid') returning id into p_vic;
  insert into public.personas (nombre, correo) values ('Externo ' || p_sufijo, 'externo.' || s || '@prueba.invalid') returning id into p_ext;

  insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values
    (p_jefe, a, 'jefe', null, ant),
    (p_sup, a, 'supervisor', p_jefe, ant),
    (p_e1, a, 'empleado', p_sup, ant),
    (p_e2, a, 'empleado', p_jefe, ant),
    (p_nuevo, a, 'empleado', p_jefe, ant),
    (p_baja, a, 'empleado', p_sup, ant),
    (p_vic, a, 'empleado', p_jefe, ant),
    (p_ext, a_otra, 'empleado', null, ant);

  insert into public.tareas_tipo (area_id, nombre, tipo, peso, minutos_estandar) values (a, 'Asiento de IVA', 'comun', 3, 60) returning id into tt_iva;
  insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto) values (tt_iva, 1, 'Bajar el libro de IVA'), (tt_iva, 2, 'Controlar el débito fiscal'), (tt_iva, 3, 'Registrar el asiento');
  insert into public.tareas_tipo (area_id, nombre, tipo, peso, minutos_estandar) values (a, 'Conciliación bancaria', 'conciliacion', 2, 90) returning id into tt_conc;
  insert into public.tareas_tipo (area_id, nombre, tipo, doble_firma, minutos_estandar) values (a, 'Liquidación con revisión', 'comun', true, 45) returning id into tt_liq;
  insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto) values (tt_liq, 1, 'Preparar la liquidación');
  insert into public.tareas_tipo (area_id, nombre, tipo, permite_en_cero, minutos_estandar) values (a, 'Facturación por objetivo', 'comun', true, 30) returning id into tt_fact;
  insert into public.tareas_tipo (area_id, nombre, tipo, minutos_estandar) values (a, 'Arqueo de caja', 'comun', 20) returning id into tt_arqueo;

  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia) values
    (tt_iva, emp, p_e1, 'dia_fijo', 20),
    (tt_iva, emp2, p_e2, 'dia_fijo', 20),
    (tt_conc, emp, p_e1, 'dia_habil', 3),
    (tt_fact, emp, p_e1, 'sin_fecha', null),
    (tt_arqueo, emp, p_baja, 'sin_fecha', null),
    (tt_arqueo, emp2, p_baja, 'sin_fecha', null);
  insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, revisor_id, regla) values
    (tt_liq, emp, p_e2, p_sup, 'sin_fecha');

  -- El mes anterior queda abierto con tareas sin terminar (para probar el cierre) y el actual abierto.
  perform privado.generar_periodo_interno(a, extract(year from ant)::int, extract(month from ant)::int);
  perform privado.generar_periodo_interno(a, extract(year from hoy)::int, extract(month from hoy)::int);
  return a;
end $$;
revoke all on function public.e2e_sembrar(text) from public, anon, authenticated;

select public.e2e_sembrar(s) from unnest(array['Chromium', 'Firefox', 'Webkit', 'Pantallas']) s;

-- La jefa del área "Pantallas" es además administradora: así la validación recorre también "Estado del sistema".
update public.personas set es_admin = true where correo = 'jefe.pantallas@prueba.invalid';
