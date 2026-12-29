-- Revisión de seguridad (29/12/2026).
--
-- 1. Cuentas creadas con contraseña por la API (secuestro previo de la cuenta).
--    Con la clave publicable cualquiera puede llamar al alta de Supabase (/auth/v1/signup) con el
--    correo de un empleado dado de alta que todavía no entró nunca y una contraseña elegida por él.
--    La cuenta quedaba creada y vinculada a la persona. Cuando el empleado entraba después con el
--    enlace, Supabase confirmaba esa misma cuenta y la contraseña del intruso seguía sirviendo
--    (y con la marca tiene_clave, la pantalla ni siquiera le pedía crear la suya).
--    Ahora: las cuentas se crean SOLO con el enlace o código al correo (sin contraseña), y la
--    contraseña se puede poner únicamente después de haber confirmado el correo.
--
-- 2. Límite de frecuencia en lo que una persona escribe directo en la base (comentarios, notas,
--    pedidos, mejoras, vistas guardadas, cambios de clave de accesos): 30 por minuto por tabla.
--    Una persona no llega nunca a eso; un programa que repite la llamada en un bucle, sí.

-- 1. Alta de usuarios -------------------------------------------------------------------------
create or replace function privado.auth_usuario_permitido() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.personas p
                 where p.correo = lower(trim(new.email)) and p.activa) then
    raise exception 'Correo no habilitado en el tablero.' using errcode = '42501';
  end if;
  if coalesce(new.encrypted_password, '') <> '' then
    raise exception 'Las cuentas del tablero se crean solo con el enlace al correo.' using errcode = '42501';
  end if;
  -- Las marcas de la pantalla las pone la persona después de entrar, nunca quien crea la cuenta.
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'tiene_clave' - 'primer_ingreso_listo';
  return new;
end $$;

create or replace function privado.auth_clave_con_correo_confirmado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password
     and coalesce(new.encrypted_password, '') <> ''
     and new.email_confirmed_at is null then
    raise exception 'Primero entrá con el enlace al correo; después creás la contraseña.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists tablero_clave_con_correo_confirmado on auth.users;
create trigger tablero_clave_con_correo_confirmado before update of encrypted_password on auth.users
  for each row execute function privado.auth_clave_con_correo_confirmado();

revoke all on function privado.auth_usuario_permitido(), privado.auth_clave_con_correo_confirmado()
  from public, anon, authenticated;

-- 2. Límite de frecuencia ---------------------------------------------------------------------
create table privado.limites (
  persona_id uuid not null,
  accion text not null,
  minuto timestamptz not null,
  cantidad int not null default 1,
  primary key (persona_id, accion, minuto)
);
comment on table privado.limites is 'Cuántas filas agregó cada persona en cada tabla por minuto (se borra solo después de una hora).';
revoke all on privado.limites from public, anon, authenticated;

create or replace function privado.limitar_frecuencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_persona uuid := privado.persona_actual();
  v_minuto timestamptz := date_trunc('minute', now());
  v_max int := coalesce(nullif(tg_argv[0], '')::int, 30);
  v_cantidad int;
begin
  -- Solo para quien entra por la pantalla. Las tareas automáticas y la clave secreta no tienen persona.
  if v_persona is null then return new; end if;
  insert into privado.limites as l (persona_id, accion, minuto) values (v_persona, tg_table_name, v_minuto)
  on conflict (persona_id, accion, minuto) do update set cantidad = l.cantidad + 1
  returning cantidad into v_cantidad;
  if v_cantidad > v_max then
    raise exception 'Hiciste demasiados cambios seguidos. Esperá un minuto y probá de nuevo.'
      using errcode = '54000';
  end if;
  if v_cantidad = 1 then
    delete from privado.limites where persona_id = v_persona and minuto < v_minuto - interval '1 hour';
  end if;
  return new;
end $$;
revoke all on function privado.limitar_frecuencia() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['comentarios', 'anotador', 'pedidos', 'mejoras', 'vistas_guardadas', 'accesos_cambios'] loop
    execute format('drop trigger if exists limitar_frecuencia on public.%I', t);
    execute format('create trigger limitar_frecuencia before insert on public.%I
                    for each row execute function privado.limitar_frecuencia(30)', t);
  end loop;
end $$;
