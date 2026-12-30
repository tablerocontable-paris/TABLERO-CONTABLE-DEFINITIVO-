-- Exporta la "lógica" de la base (funciones, permisos de funciones, políticas, disparadores, vistas) y la lista de
-- tablas y columnas, como un JSON. Lo usa scripts/vuelta/preparar_vuelta.py para armar una migración de vuelta.
-- Solo lee. Uso: psql "$URL" -qXAt -f scripts/vuelta/exportar.sql > base.json
-- Sin search_path, las vistas y políticas salen con el esquema escrito (public.tareas), como hace falta en Supabase.
set search_path = '';
select json_build_object(
  'funciones', (select coalesce(json_agg(f order by f.id), '[]') from (
    select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as id,
           n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as firma,
           pg_get_functiondef(p.oid) as def,
           pg_get_function_result(p.oid) as resultado,
           pg_get_function_arguments(p.oid) as argumentos,
           p.proacl is null as permisos_por_defecto,
           coalesce((select json_agg(distinct r.rolname order by r.rolname)
                     from aclexplode(p.proacl) a join pg_roles r on r.oid = a.grantee
                     where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner), '[]') as ejecutan,
           exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as ejecuta_public
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'privado') and p.prokind in ('f', 'p')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')) f),
  'politicas', (select coalesce(json_agg(x order by x.id), '[]') from (
    select schemaname || '.' || tablename || '.' || policyname as id, schemaname || '.' || tablename as tabla, policyname as nombre,
           format('create policy %I on %I.%I as %s for %s to %s%s%s', policyname, schemaname, tablename, permissive, cmd,
                  (select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ') from unnest(roles) r),
                  case when qual is not null then ' using (' || qual || ')' else '' end,
                  case when with_check is not null then ' with check (' || with_check || ')' else '' end) as def
    from pg_policies where schemaname in ('public', 'privado')) x),
  'disparadores', (select coalesce(json_agg(x order by x.id), '[]') from (
    select n.nspname || '.' || c.relname || '.' || t.tgname as id, format('%I.%I', n.nspname, c.relname) as tabla,
           t.tgname as nombre, pg_get_triggerdef(t.oid) as def
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal and n.nspname in ('public', 'privado')) x),
  'vistas', (select coalesce(json_agg(x order by x.id), '[]') from (
    select schemaname || '.' || viewname as id, format('%I.%I', schemaname, viewname) as nombre, definition as def,
           (select coalesce(array_to_string(c.reloptions, ', '), '') from pg_class c
            where c.oid = (quote_ident(schemaname) || '.' || quote_ident(viewname))::regclass) as opciones,
           (select coalesce(string_agg(format('grant %s on %I.%I to %s;', a.privilege_type, schemaname, viewname,
                                              case when a.grantee = 0 then 'public' else quote_ident(r.rolname) end),
                                       ' ' order by r.rolname, a.privilege_type), '')
            from pg_class c, aclexplode(c.relacl) a left join pg_roles r on r.oid = a.grantee
            where c.oid = (quote_ident(schemaname) || '.' || quote_ident(viewname))::regclass and a.grantee <> c.relowner) as permisos
    from pg_views where schemaname in ('public', 'privado')) x),
  'columnas', (select coalesce(json_agg(x order by x.id), '[]') from (
    select c.table_schema || '.' || c.table_name || '.' || c.column_name as id
    from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
    where c.table_schema in ('public', 'privado') and t.table_type = 'BASE TABLE') x),
  'migraciones', (select case when to_regclass('supabase_migrations.schema_migrations') is null then '[]'::json
                         else (select coalesce(json_agg(version order by version), '[]') from supabase_migrations.schema_migrations) end)
);
