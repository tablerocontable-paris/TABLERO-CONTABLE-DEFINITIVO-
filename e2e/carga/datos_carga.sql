-- Datos para la prueba de carga: un área con 300 personas (1 jefe, 10 supervisores, 289 empleados),
-- 20 tareas mensuales por empleado (con checklist de 3 pasos), mes anterior y mes actual abiertos.
-- SOLO para la base descartable del entorno E2E. Cuentas de ingreso creadas directo (sin contraseña):
-- la prueba de carga firma el acceso de cada persona con el secreto del entorno local.
do $$
declare
  a uuid; emp uuid[]; jefe uuid; sups uuid[] := '{}'; p uuid; tt uuid[] := '{}'; t uuid; i int; j int;
  hoy date := privado.hoy(); ant date := (date_trunc('month', privado.hoy()) - interval '1 month')::date;
begin
  select array_agg(id order by nombre) into emp from public.empresas where nombre like '%(E2E)';
  insert into public.areas (nombre) values ('Contabilidad Carga') returning id into a;
  insert into public.personas (nombre, correo) values ('Jefe Carga', 'jefe.carga@prueba.invalid') returning id into jefe;
  insert into public.membresias (persona_id, area_id, rol, desde) values (jefe, a, 'jefe', ant);
  for i in 1..10 loop
    insert into public.personas (nombre, correo) values ('Supervisor Carga ' || i, 'sup' || i || '.carga@prueba.invalid') returning id into p;
    insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values (p, a, 'supervisor', jefe, ant);
    sups := sups || p;
  end loop;
  for i in 1..25 loop
    insert into public.tareas_tipo (area_id, nombre, tipo, minutos_estandar, peso) values (a, 'Proceso de carga ' || i, case when i % 5 = 0 then 'conciliacion' else 'comun' end::tipo_tarea, 30 + i, (array[1,2,3,5])[1 + i % 4]) returning id into t;
    insert into public.tareas_tipo_pasos (tarea_tipo_id, orden, texto) values (t, 1, 'Paso uno'), (t, 2, 'Paso dos'), (t, 3, 'Paso tres');
    tt := tt || t;
  end loop;
  for i in 1..289 loop
    insert into public.personas (nombre, correo) values ('Empleado Carga ' || i, 'emp' || i || '.carga@prueba.invalid') returning id into p;
    insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde) values (p, a, 'empleado', sups[1 + i % 10], ant);
    for j in 1..20 loop
      insert into public.programaciones (tarea_tipo_id, empresa_id, responsable_id, regla, dia, referencia)
      values (tt[1 + (i + j) % 25], emp[1 + j % 3], p, 'dia_fijo', 1 + (i + j) % 28, 'Ref ' || j);
    end loop;
  end loop;
  perform privado.generar_periodo_interno(a, extract(year from ant)::int, extract(month from ant)::int);
  perform privado.generar_periodo_interno(a, extract(year from hoy)::int, extract(month from hoy)::int);
  -- Cuentas de ingreso (confirmadas, sin contraseña): el disparador las vincula a cada persona.
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', pe.correo, now(), '{}', '{"provider":"email"}', now(), now()
  from public.personas pe join public.membresias m on m.persona_id = pe.id where m.area_id = a;
end $$;
analyze;
