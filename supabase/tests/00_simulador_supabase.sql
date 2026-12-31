-- Simula lo mínimo de Supabase en un Postgres vacío para que las pruebas
-- automáticas corran en GitHub sin cuentas ni claves. NO se aplica en
-- tablero-paris-prueba ni en producción: allí estas piezas ya existen.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role; -- como en Supabase

-- Registro de migraciones aplicadas, como en Supabase (lo llenan correr_pruebas.sh y e2e/levantar.sh).
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, name text, statements text[]);
create table if not exists auth.users (
  id uuid primary key,
  email text,
  created_at timestamptz default now()
);
-- Columnas reales de auth.users que usan las reglas de ingreso (alta sin contraseña).
alter table auth.users add column if not exists encrypted_password text;
alter table auth.users add column if not exists email_confirmed_at timestamptz;
alter table auth.users add column if not exists raw_user_meta_data jsonb;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(
    current_setting('request.jwt.claim.sub', true),
    (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')
  ), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- Supabase da por defecto todos los permisos de public a estos roles; se imita
-- para que las pruebas detecten si una migración se olvida de quitarlos.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
