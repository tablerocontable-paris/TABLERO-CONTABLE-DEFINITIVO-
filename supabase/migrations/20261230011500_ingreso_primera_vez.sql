-- Ingreso por primera vez (corrección de la revisión de seguridad del 29/12/2026).
--
-- Error: la regla "las cuentas se crean solo con el enlace al correo" rechazaba toda cuenta nueva que llegara con
-- contraseña. Pero cuando una persona pide el código por primera vez, el servicio de ingreso de Supabase crea la
-- cuenta con una contraseña al azar que nadie conoce (lo hace siempre, comprobado con la misma versión que usa
-- prueba). Resultado: desde esa regla, nadie nuevo podía entrar al tablero; la pantalla decía "revisá tu correo" y
-- el correo no llegaba nunca.
--
-- Cómo queda (mismo objetivo: que nadie se quede con la cuenta de otro eligiendo la contraseña antes que él):
--   1. Una cuenta nueva SIN confirmar puede nacer con contraseña (la del código al azar, o la de un intruso que usó
--      el alta por la API): no sirve para entrar, porque el correo no está confirmado.
--   2. Al confirmar el correo por primera vez (la persona entró con el código), se borra esa contraseña. La persona
--      crea la suya en la pantalla siguiente. Si un intruso había puesto una, deja de servir en ese momento.
--   3. Una cuenta que nace ya confirmada y con contraseña (alta manual o alta sin confirmación de correo) se rechaza.
--   4. Sigue igual: sin confirmar el correo no se cambia la contraseña, y nadie marca al crear la cuenta que ya
--      tiene contraseña o que hizo el primer ingreso.

create or replace function privado.auth_usuario_permitido() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.personas p
                 where p.correo = lower(trim(new.email)) and p.activa) then
    raise exception 'Correo no habilitado en el tablero.' using errcode = '42501';
  end if;
  if coalesce(new.encrypted_password, '') <> '' and new.email_confirmed_at is not null then
    raise exception 'Las cuentas del tablero se crean solo con el enlace al correo.' using errcode = '42501';
  end if;
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'tiene_clave' - 'primer_ingreso_listo';
  return new;
end $$;

create or replace function privado.auth_limpiar_clave_al_confirmar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    new.encrypted_password := '';
  end if;
  return new;
end $$;

drop trigger if exists tablero_limpiar_clave_al_confirmar on auth.users;
create trigger tablero_limpiar_clave_al_confirmar before update of email_confirmed_at on auth.users
  for each row execute function privado.auth_limpiar_clave_al_confirmar();

revoke all on function privado.auth_limpiar_clave_al_confirmar() from public, anon, authenticated;
