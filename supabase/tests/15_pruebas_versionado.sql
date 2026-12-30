-- Versionado (30/12/2026, punto 4 de la revisión de vale): la base dice qué migración tiene aplicada,
-- para que la página se compare con ella al abrir. Corre dentro de una transacción que se deshace.
begin;

create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'PRUEBA FALLIDA: %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;
create function pg_temp.como(p_uid uuid) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
  execute 'set local role authenticated';
  v := public.version_base();
  execute 'reset role';
  return v;
exception when others then execute 'reset role'; return 'ERROR: ' || sqlerrm;
end $$;

do $$
declare ua uuid := gen_random_uuid(); v text; ultima text;
begin
  insert into public.personas (nombre, correo) values ('Versión Uno', 'version.uno@parisautos.com.ar');
  insert into auth.users (id, email, encrypted_password, email_confirmed_at) values (ua, 'version.uno@parisautos.com.ar', '', now());
  select max(version) into ultima from supabase_migrations.schema_migrations;

  perform pg_temp.ok(ultima ~ '^\d{14}$', 'cada migración aplicada queda anotada con su versión');
  perform pg_temp.ok((select count(*) from supabase_migrations.schema_migrations where name = 'version_de_la_base') = 1,
                     'la migración de versión está anotada con su nombre');
  v := pg_temp.como(ua);
  perform pg_temp.ok(v = ultima, 'una persona con sesión ve la última migración de la base (' || coalesce(v, 'nada') || ')');
  perform pg_temp.ok(pg_temp.como(null) like 'ERROR%', 'sin sesión no responde');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.version_base()', 'execute'), 'el rol anónimo no la puede usar');
  perform pg_temp.ok(has_function_privilege('authenticated', 'public.version_base()', 'execute'), 'el rol con sesión sí');
end $$;

do $$ begin raise notice 'VERSIONADO: TODAS LAS PRUEBAS PASARON'; end $$;
rollback;
