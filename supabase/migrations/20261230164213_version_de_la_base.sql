-- Versión de la base (punto 4 de la revisión de vale: versionado y gestión de cambios, 30/12/2026).
--
-- Para qué: la página compara la última migración que conoce (la anota al armarse) con la última que tiene aplicada
-- la base. Si la base está atrasada (la página se publicó antes que su migración), lo anota como "falta en la base"
-- y la revisión de salud de cada hora avisa a los administradores. Ver VERSIONES.md.
--
-- Solo agrega una función: no cambia tablas ni datos, y la página anterior sigue andando igual.

create or replace function public.version_base() returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  perform privado.yo();
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute 'select max(version) from supabase_migrations.schema_migrations' into v;
  end if;
  return v;
end $$;
comment on function public.version_base() is 'Última migración aplicada en esta base (AAAAMMDDHHMMSS). La página la compara con la suya al abrir.';
revoke all on function public.version_base() from public, anon;
grant execute on function public.version_base() to authenticated, service_role;
