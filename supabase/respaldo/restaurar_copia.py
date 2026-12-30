# Genera el SQL que restaura la copia (JSON) en una base vacía armada con las migraciones del repo.
# Uso: python3 restaurar_copia.py respaldo-tablero-AAAA-MM-DD.json.gz restaurar.sql
#      psql "$BASE_NUEVA" -v ON_ERROR_STOP=1 -f restaurar.sql   (base armada solo con las migraciones)
import gzip, json, sys
abrir = gzip.open if sys.argv[1].endswith('.gz') else open
with abrir(sys.argv[1], 'rt', encoding='utf-8') as f:
    copia = json.load(f)['copia']
out = open(sys.argv[2], 'w')
tag = '$copia_7f3a$'
out.write("begin;\nset local session_replication_role = replica;\n")
out.write("create table public._copia_original (tabla text primary key, datos jsonb not null);\n")
for tabla, filas in copia.items():
    out.write(f"insert into public._copia_original values ('{tabla}', {tag}{json.dumps(filas)}{tag}::jsonb);\n")
    if tabla != 'auth.users':
        # Las migraciones cargan algunos datos de base (dominios, feriados) y su historial: se reemplazan por la copia.
        out.write(f"delete from public.{tabla};\n")
    if not filas:
        continue
    if tabla == 'auth.users':
        out.write(f"insert into auth.users (id, email) select id, email from jsonb_to_recordset({tag}{json.dumps(filas)}{tag}::jsonb) as x(id uuid, email text);\n")
        continue
    out.write(f"""do $r$ declare v_cols text; begin
  select string_agg(quote_ident(attname), ', ' order by attnum) into v_cols from pg_attribute
  where attrelid = 'public.{tabla}'::regclass and attnum > 0 and not attisdropped and attgenerated = '';
  execute format('insert into public.{tabla} (%s) overriding system value select %s from jsonb_populate_recordset(null::public.{tabla}, (select datos from public._copia_original where tabla = %L))', v_cols, v_cols, '{tabla}');
end $r$;\n""")
# Contadores de las tablas con id automático (historial, sellos del historial, repartos...): siguen después del último restaurado.
out.write("""do $s$ declare t record; v bigint; begin
  for t in select c.relname, a.attname from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and a.attidentity <> '' loop
    execute format('select max(%I) from public.%I', t.attname, t.relname) into v;
    perform setval(pg_get_serial_sequence(format('public.%I', t.relname), t.attname), coalesce(v, 1), v is not null);
  end loop;
end $s$;\n""")
out.write("commit;\n")
