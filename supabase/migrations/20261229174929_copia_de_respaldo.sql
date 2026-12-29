-- 0015 · Copia de respaldo (29/12/2026)
-- La copia nocturna (supabase/respaldo/google_drive_respaldo.gs) la pide a esta función y la guarda
-- en una carpeta privada de Google Drive. La copia nunca pasa por el repositorio, que es público.
-- Solo la puede llamar la clave secreta del proyecto (service_role): ningún usuario del tablero.
-- Formato: {"momento", "migraciones", "copia": {tabla: [filas]}}. Se restaura con
-- supabase/respaldo/restaurar_copia.py sobre una base armada con las migraciones.
-- De los usuarios de ingreso guarda solo id y correo, nunca contraseñas: al restaurar en un
-- proyecto nuevo cada persona entra con "Olvidé mi contraseña" y se vuelve a vincular por su correo.

create or replace function public.copia_de_respaldo() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_copia jsonb := '{}'::jsonb; v_filas jsonb; v_migraciones jsonb := '[]'::jsonb; t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' order by c.relname loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), ''[]''::jsonb) from public.%I x', t.relname)
      into v_filas;
    v_copia := v_copia || jsonb_build_object(t.relname, v_filas);
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) order by u.id), '[]'::jsonb)
    into v_filas from auth.users u;
  v_copia := v_copia || jsonb_build_object('auth.users', v_filas);
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute 'select coalesce(jsonb_agg(version order by version), ''[]''::jsonb) from supabase_migrations.schema_migrations'
      into v_migraciones;
  end if;
  return jsonb_build_object('momento', now(), 'migraciones', v_migraciones, 'copia', v_copia);
end $$;

revoke all on function public.copia_de_respaldo() from public, anon, authenticated;
grant execute on function public.copia_de_respaldo() to service_role;
