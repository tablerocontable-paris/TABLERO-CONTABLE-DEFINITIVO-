-- Clave única por acción (idempotencia), como Stripe y Mercado Pago (31/12/2026).
-- Cada cambio que manda la página (funciones que escriben, altas, cambios y bajas en tablas) lleva una clave única.
-- Si la red se corta y la página repite el pedido con la misma clave, la base no lo hace dos veces: responde
-- "ya aplicada" (409) y la página lo toma como hecho. Si el primer pedido falló, su clave no queda guardada (se
-- deshace junto con todo lo demás) y el reintento corre normal.
--
-- La clave viaja dentro del encabezado X-Client-Info que la página ya manda en cada pedido
-- ("tablero-paris; accion=<uuid>"): ese encabezado ya está permitido por Supabase entre dominios, así no hace falta
-- abrir uno nuevo. Pedidos sin clave (otras herramientas, pruebas) siguen como siempre.

create table if not exists privado.claves_accion (
  clave uuid primary key,
  persona uuid,
  ruta text not null,
  creada_el timestamptz not null default now()
);
create index if not exists claves_accion_creada_el on privado.claves_accion (creada_el);
alter table privado.claves_accion enable row level security;
revoke all on table privado.claves_accion from public, anon, authenticated;
comment on table privado.claves_accion is 'Clave única de cada cambio que mandó la página (idempotencia). Se borran a las 48 horas.';

-- La llama PostgREST antes de cada pedido (db_pre_request), dentro de la misma transacción del pedido, con el rol de
-- quien pide. Sin sesión (anon) no se puede usar, igual que todo lo demás: esos pedidos ya se rechazaban.
create or replace function privado.antes_de_cada_pedido() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_info text;
  v_clave uuid;
begin
  if coalesce(current_setting('request.method', true), 'GET') in ('GET', 'HEAD', 'OPTIONS') then return; end if;
  -- Las funciones que solo leen (STABLE) corren en una transacción de solo lectura aunque vengan por POST: no
  -- cambian nada, así que no hace falta anotar la clave (y no se podría).
  if current_setting('transaction_read_only', true) = 'on' then return; end if;
  v_info := nullif(current_setting('request.headers', true), '')::json ->> 'x-client-info';
  if v_info is null or v_info not like '%accion=%' then return; end if;
  begin
    v_clave := substring(v_info from 'accion=([0-9a-fA-F-]{36})')::uuid;
  exception when others then v_clave := null;
  end;
  if v_clave is null then return; end if;
  insert into privado.claves_accion (clave, persona, ruta)
  values (v_clave, auth.uid(), left(coalesce(current_setting('request.path', true), ''), 200))
  on conflict (clave) do nothing;
  if not found then
    raise sqlstate 'PT409' using message = 'ya_aplicada', detail = 'Este cambio ya se había hecho (mismo pedido repetido).';
  end if;
end $$;
revoke all on function privado.antes_de_cada_pedido() from public;
grant execute on function privado.antes_de_cada_pedido() to authenticated, service_role;
comment on function privado.antes_de_cada_pedido() is 'Antes de cada pedido de la API: si trae clave de acción y ya se usó, corta con 409 "ya_aplicada".';

-- Limpieza: las claves sirven para reintentos de segundos; se guardan 48 horas.
create or replace function privado.limpiar_claves_accion(p_ahora timestamptz default now()) returns integer
language sql security definer set search_path = '' as $$
  with borradas as (delete from privado.claves_accion where creada_el < p_ahora - interval '48 hours' returning 1)
  select count(*)::int from borradas;
$$;
revoke all on function privado.limpiar_claves_accion(timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('tablero-limpiar-claves', '40 4 * * *', 'select privado.limpiar_claves_accion()');
  end if;
end $$;

-- PostgREST llama a la función antes de cada pedido (en Supabase y en el entorno E2E existe el rol authenticator).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_pre_request = 'privado.antes_de_cada_pedido';
  end if;
end $$;
notify pgrst, 'reload config';
