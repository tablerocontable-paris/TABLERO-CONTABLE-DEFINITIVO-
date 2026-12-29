-- Monitoreo y alertas (29/12/2026, migración "monitoreo_y_alertas").
-- Registro de errores sin datos sensibles y con tope, latido del respaldo, revisión de salud que abre
-- y cierra alertas con un solo aviso, y consultas que solo ve el administrador.
-- Corre dentro de una transacción que SIEMPRE se deshace.

begin;

create function pg_temp.valor(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  if p_uid is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
  execute p_sql into v;
  execute 'reset role';
  return v;
exception when others then
  execute 'reset role';
  return 'ERROR: ' || sqlerrm;
end $$;

create temp table fallas (n serial, prueba text) on commit drop;
create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then insert into fallas (prueba) values (p_msg); raise notice 'FALLA - %', p_msg;
  else raise notice 'ok - %', p_msg; end if;
end $$;

do $$
declare
  a uuid; u_admin uuid := gen_random_uuid(); u_emp uuid := gen_random_uuid();
  p_admin uuid; p_emp uuid; v text; n int; j jsonb;
begin
  insert into public.areas (nombre) values ('Monitoreo') returning id into a;
  insert into public.personas (nombre, correo, es_admin) values ('Admin', 'mon.admin@parisautos.com.ar', true) returning id into p_admin;
  insert into public.personas (nombre, correo) values ('Empleado', 'mon.emp@parisautos.com.ar') returning id into p_emp;
  insert into auth.users (id, email) values (u_admin, 'mon.admin@parisautos.com.ar'), (u_emp, 'mon.emp@parisautos.com.ar');
  insert into public.membresias (persona_id, area_id, rol, desde) values (p_admin, a, 'jefe', '2025-01-01'), (p_emp, a, 'empleado', '2025-01-01');

  -- 1. Nada para quien no ingresó, y las tablas del monitoreo no se leen desde la pantalla.
  perform pg_temp.ok(not has_function_privilege('anon', 'public.registrar_error(text,text,text,text,text,text)', 'execute'),
                     '1. sin sesión no se registra nada');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.estado_sistema()', 'execute')
                     and not has_function_privilege('authenticated', 'privado.revisar_salud(timestamptz)', 'execute'),
                     '1. la revisión de salud no la llama nadie desde la pantalla');
  v := pg_temp.valor(u_emp, 'select count(*) from privado.errores');
  perform pg_temp.ok(v like 'ERROR:%', '1. un empleado no lee la tabla de errores');

  -- 2. Registra sin correos ni claves, y agrupa la misma falla.
  v := pg_temp.valor(u_emp, $q$select public.registrar_error('error', 'Falló al guardar de mon.emp@parisautos.com.ar con eyJhbGciOi.eyJzdWIiOi.firma', 'detalle sb_secret_ABC123', '#/hoy', 'abc123', 'Chrome')::text$q$);
  v := pg_temp.valor(u_emp, $q$select public.registrar_error('error', 'Falló al guardar de mon.emp@parisautos.com.ar con eyJhbGciOi.eyJzdWIiOi.firma', 'detalle sb_secret_ABC123', '#/hoy', 'abc123', 'Chrome')::text$q$);
  select count(*), max(repeticiones) into n, v from privado.errores where persona_id = p_emp;
  perform pg_temp.ok(n = 1 and v = '2', '2. la misma falla queda en una fila con 2 repeticiones');
  select mensaje || ' / ' || detalle into v from privado.errores where persona_id = p_emp;
  perform pg_temp.ok(v not like '%@%' and v not like '%eyJ%' and v not like '%sb_secret%' and v like '%[correo]%',
                     '2. sin correos, tokens ni claves (' || v || ')');

  -- 3. Tope de 20 por minuto por persona.
  for n in 1..25 loop
    perform pg_temp.valor(u_emp, format($q$select public.registrar_error('promesa', 'falla número %s')::text$q$, n));
  end loop;
  select count(*) into n from privado.errores where persona_id = p_emp and tipo = 'promesa';
  perform pg_temp.ok(n <= 19, '3. una pantalla en bucle no llena la base (' || n || ' filas)');
  v := pg_temp.valor(u_emp, $q$select public.registrar_error('<script>', 'x')::text$q$);
  perform pg_temp.ok(v not like 'ERROR:%', '3. pasado el tope no da error a la pantalla');

  -- 4. Estado del sistema y revisión de accesos: solo el administrador.
  v := pg_temp.valor(u_emp, 'select public.estado_sistema()::text');
  perform pg_temp.ok(v like 'ERROR:%administrador%', '4. un empleado no ve el estado del sistema');
  v := pg_temp.valor(u_admin, 'select public.estado_sistema()::text');
  j := v::jsonb;
  perform pg_temp.ok(j ? 'alertas' and j ? 'errores' and j ? 'respaldo' and jsonb_array_length(j -> 'errores') >= 2,
                     '4. el administrador ve alertas, errores y respaldo');
  v := pg_temp.valor(u_emp, 'select public.revision_de_accesos()::text');
  perform pg_temp.ok(v like 'ERROR:%', '4. un empleado no ve la revisión de accesos');
  j := pg_temp.valor(u_admin, 'select public.revision_de_accesos()::text')::jsonb;
  perform pg_temp.ok((j ->> 'funciones_sin_sesion')::int = 0 and (j ->> 'tablas_sin_seguridad_por_fila')::int = 0
                     and j -> 'administradores' @> '[{"nombre": "Admin"}]',
                     '4. la revisión de accesos lista administradores y controla la seguridad');

  -- 5. El respaldo deja su latido.
  update privado.latidos set ultimo = now() - interval '3 days' where nombre = 'respaldo';
  perform public.copia_de_respaldo();
  perform pg_temp.ok((select ultimo from privado.latidos where nombre = 'respaldo') = now(), '5. el respaldo marca su latido');
end $$;

do $$
declare n int; m int; p_admin uuid := (select id from public.personas where correo = 'mon.admin@parisautos.com.ar');
begin
  delete from privado.alertas;
  -- 6. Respaldo atrasado: abre una alerta y avisa una sola vez al administrador.
  update privado.latidos set ultimo = now() - interval '30 hours' where nombre = 'respaldo';
  perform privado.revisar_salud(now());
  perform privado.revisar_salud(now() + interval '1 hour');
  select count(*) into n from privado.alertas where tipo = 'respaldo' and cerrada_el is null;
  select count(*) into m from public.avisos where persona_id = p_admin and motivo like 'Alerta del sistema: el respaldo%';
  perform pg_temp.ok(n = 1 and m = 1, format('6. una alerta de respaldo y un solo aviso (%s / %s)', n, m));
  perform pg_temp.ok((select pide_correo from public.avisos where persona_id = p_admin and motivo like 'Alerta del sistema: el respaldo%'),
                     '6. el aviso queda listo para correo');
  perform pg_temp.ok(not exists (select 1 from public.avisos a join public.personas p on p.id = a.persona_id
                                 where not p.es_admin and a.motivo like 'Alerta del sistema%'),
                     '6. a los empleados no les llega');

  -- 7. Cuando vuelve el respaldo, la alerta se cierra con aviso.
  update privado.latidos set ultimo = now() where nombre = 'respaldo';
  perform privado.revisar_salud(now());
  perform pg_temp.ok(not exists (select 1 from privado.alertas where tipo = 'respaldo' and cerrada_el is null)
                     and exists (select 1 from public.avisos where persona_id = p_admin and motivo like 'Se resolvió la alerta: el respaldo%'),
                     '7. la alerta se cierra y avisa');

  -- 8. Página y base desparejas: una función que no existe abre la alerta "version".
  insert into privado.errores (huella, hora, origen, tipo, mensaje, persona_id)
  values ('x1', date_trunc('hour', now()), 'servidor', 'funcion_inexistente', 'rpc/funcion_nueva', p_admin);
  perform privado.revisar_salud(now());
  perform pg_temp.ok(exists (select 1 from privado.alertas where tipo = 'version' and cerrada_el is null
                             and detalle like '%funcion_nueva%'), '8. función inexistente abre alerta de versión');

  -- 9. Muchas fallas en una hora abren la alerta "errores".
  insert into privado.errores (huella, hora, origen, tipo, mensaje, repeticiones)
  values ('x2', date_trunc('hour', now()), 'pantalla', 'error', 'falla repetida', 40);
  perform privado.revisar_salud(now());
  perform pg_temp.ok(exists (select 1 from privado.alertas where tipo = 'errores' and cerrada_el is null), '9. 40 fallas en una hora abren alerta');

  -- 10. Limpieza a los 30 días.
  perform privado.revisar_salud(now() + interval '31 days');
  perform pg_temp.ok(not exists (select 1 from privado.errores where huella in ('x1', 'x2')), '10. las fallas viejas se borran');
  perform pg_temp.ok(exists (select 1 from privado.alertas where tipo = 'respaldo' and cerrada_el is null),
                     '10. y pasado un mes sin respaldo la alerta vuelve');
end $$;

do $$
declare n int;
begin
  select count(*) into n from fallas;
  if n > 0 then raise exception 'MONITOREO: % prueba(s) fallaron', n; end if;
  raise notice 'MONITOREO: TODAS LAS PRUEBAS PASARON';
end $$;

rollback;
