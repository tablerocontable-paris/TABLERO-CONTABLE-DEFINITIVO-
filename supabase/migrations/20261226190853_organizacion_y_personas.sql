-- 0001 · Organización y personas
-- Tablero de tareas Grupo París, versión nueva. Ninguna fila de ejemplo:
-- solo estructura y los dominios de correo habilitados.

create extension if not exists pgcrypto with schema extensions;

-- Funciones internas de seguridad: no se publican en la API.
create schema if not exists privado;
revoke all on schema privado from public, anon;
grant usage on schema privado to authenticated, service_role;

-- Tipos ---------------------------------------------------------------------
create type public.rol_area as enum ('empleado', 'supervisor', 'jefe');
create type public.alcance_feriado as enum ('nacional', 'san_luis', 'san_juan');

-- Organización ----------------------------------------------------------------
create table public.areas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique check (length(trim(nombre)) > 0),
  activa boolean not null default true,
  creada_el timestamptz not null default now()
);
comment on table public.areas is 'Áreas del grupo. Hoy Contabilidad; las demás se agregan como dato.';

create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique check (length(trim(nombre)) > 0),
  cuit text unique check (cuit ~ '^[0-9]{11}$'),
  color text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  reporta_a_fabrica boolean not null default false,
  activa boolean not null default true
);
comment on column public.empresas.color is 'Color de ambiente de la empresa en la pantalla.';

create table public.marcas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  nombre text not null check (length(trim(nombre)) > 0),
  activa boolean not null default true,
  unique (empresa_id, nombre)
);

create table public.sucursales (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique check (length(trim(nombre)) > 0),
  alcance_feriados public.alcance_feriado not null default 'san_luis',
  activa boolean not null default true
);
comment on column public.sucursales.alcance_feriados is 'Qué feriados provinciales corren para esta sucursal.';

create table public.unidades (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique check (length(trim(nombre)) > 0),
  activa boolean not null default true
);
comment on table public.unidades is 'Áreas internas de negocio (nuevos, usados, postventa, plan de ahorro). No son empresas.';

-- Personas --------------------------------------------------------------------
create table public.dominios_permitidos (
  dominio text primary key check (dominio = lower(dominio) and dominio ~ '^[a-z0-9.-]+\.[a-z]{2,}$')
);
comment on table public.dominios_permitidos is 'Solo entran correos de estos dominios.';
insert into public.dominios_permitidos (dominio) values
  ('parisautos.com.ar'),
  ('parischevrolet.com.ar');

create table public.personas (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  nombre text not null check (length(trim(nombre)) > 0),
  correo text not null unique check (correo = lower(trim(correo)) and correo ~ '^[^@\s]+@[^@\s]+$'),
  activa boolean not null default true,
  ve_todas_las_areas boolean not null default false,
  es_admin boolean not null default false,
  creada_por uuid references public.personas(id),
  creada_el timestamptz not null default now()
);
comment on column public.personas.es_admin is 'Administrador del sistema: carga empresas, áreas y el primer jefe.';
comment on column public.personas.ve_todas_las_areas is 'Para gerencia: ve todas las áreas como jefe sin cambiar las reglas.';

create table public.membresias (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.personas(id),
  area_id uuid not null references public.areas(id),
  rol public.rol_area not null,
  jefe_directo_id uuid references public.personas(id),
  desde date not null default current_date,
  hasta date,
  check (hasta is null or hasta >= desde),
  check (jefe_directo_id is null or jefe_directo_id <> persona_id)
);
create unique index membresias_una_vigente on public.membresias (persona_id, area_id) where hasta is null;
create index membresias_jefe on public.membresias (jefe_directo_id) where hasta is null;
create index membresias_area on public.membresias (area_id) where hasta is null;

create table public.ausencias (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.personas(id),
  desde date not null,
  hasta date not null,
  reemplazo_id uuid references public.personas(id),
  creada_por uuid references public.personas(id),
  creada_el timestamptz not null default now(),
  check (hasta >= desde),
  check (reemplazo_id is null or reemplazo_id <> persona_id)
);
comment on table public.ausencias is 'Quién falta y quién lo reemplaza. Sin motivo: no se guardan licencias médicas.';
create index ausencias_reemplazo on public.ausencias (reemplazo_id, desde, hasta);

create table public.traspasos (
  id uuid primary key default gen_random_uuid(),
  de_id uuid not null references public.personas(id),
  a_id uuid not null references public.personas(id),
  desde date not null default current_date,
  hasta date,
  programacion_id uuid, -- vacío = toda la cartera; la FK se agrega en 0002
  creado_por uuid references public.personas(id),
  creado_el timestamptz not null default now(),
  check (de_id <> a_id),
  check (hasta is null or hasta >= desde)
);
comment on column public.traspasos.hasta is 'Vacío = traspaso definitivo.';
create index traspasos_de on public.traspasos (de_id, desde);
