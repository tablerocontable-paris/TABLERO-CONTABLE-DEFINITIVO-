-- Lo que Supabase ya trae armado antes de que arranque su servicio de ingreso (GoTrue).
-- SOLO para la base descartable de las pruebas E2E. No se aplica en prueba ni en producción.
create role supabase_auth_admin noinherit createrole login password 'e2e';
create schema auth authorization supabase_auth_admin;
grant create on database postgres to supabase_auth_admin;
alter role supabase_auth_admin set search_path = 'auth';
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role dashboard_user nologin;
create role authenticator noinherit login password 'e2e';
grant anon, authenticated, service_role to authenticator;
create extension if not exists pgcrypto;
