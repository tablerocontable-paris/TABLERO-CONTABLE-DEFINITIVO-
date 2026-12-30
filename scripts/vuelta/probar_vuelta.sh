#!/usr/bin/env bash
# Simulacro de vuelta a una versión estable, en bases descartables (no toca prueba ni producción):
#   1. Arma la base de hoy y la llena con los datos de las pruebas E2E.
#   2. Aplica la migración de vuelta: la lógica tiene que quedar igual a la del destino y los datos, intactos.
#   3. Aplica la misma vuelta a una copia sin datos y corre ahí las pruebas de base DEL DESTINO (las pruebas cuentan
#      filas de toda la base, por eso van sin los datos E2E): la lógica vuelta se comporta como la versión anterior.
#   4. Vuelve hacia adelante (otra migración armada igual): lógica igual a la de hoy, datos intactos y pruebas de HOY.
#
# Uso: DATABASE_URL=postgres://...(servidor descartable) bash scripts/vuelta/probar_vuelta.sh <destino> [<actual>]
set -euo pipefail
destino="${1:?Falta la versión de destino}"
actual="${2:-HEAD}"
: "${DATABASE_URL:?Falta DATABASE_URL de un Postgres descartable}"
cd "$(git rev-parse --show-toplevel)"
source scripts/vuelta/comun.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
falla() { echo "SIMULACRO FALLIDO: $*" >&2; exit 1; }

# Huella de los datos: cada tabla de public y privado, fila por fila.
huella_datos() {
  psql "$(url_de "$1")" -qXAt -v ON_ERROR_STOP=1 <<'SQL'
create temp table h (t text, n bigint, md5 text);
do $$ declare r record; begin
  for r in select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname in ('public', 'privado') and c.relkind = 'r' order by 1, 2 loop
    execute format('insert into h select %L, count(*), md5(coalesce(string_agg(x::text, ''|'' order by x::text), '''')) from %I.%I x',
                   r.nspname || '.' || r.relname, r.nspname, r.relname);
  end loop; end $$;
select count(*) || ' tablas, ' || sum(n) || ' filas, ' || md5(string_agg(t || n || md5, ',' order by t)) from h;
SQL
}
# Huella de la lógica, sin lo que la vuelta deja a propósito (funciones y vistas que el destino no tenía).
# Qué quedó distinto (para el mensaje de falla).
diferencias() {
  python3 - "$1" "$2" >&2 <<'PY'
import json, sys
a = json.load(open(sys.argv[1])); b = json.load(open(sys.argv[2]))
ids = {f['id'] for f in b['funciones']}
for k, campos in (('funciones', ('def', 'ejecutan', 'ejecuta_public')), ('politicas', ('def',)), ('disparadores', ('def',)), ('vistas', ('def', 'opciones'))):
    x = {o['id']: o for o in a[k] if k not in ('funciones', 'vistas') or o['id'] in {z['id'] for z in b[k]}}; y = {o['id']: o for o in b[k]}
    for i in sorted(set(x) | set(y)):
        if i not in x or i not in y or any(x[i].get(c) != y[i].get(c) for c in campos):
            print(f'   distinto: {k} {i}' + ('' if i in x and i in y else ' (falta en uno)'))
PY
}
huella_logica() {
  python3 - "$1" "$2" <<'PY'
import json, sys, hashlib
d = json.load(open(sys.argv[1])); ref = json.load(open(sys.argv[2]))
ids = {f['id'] for f in ref['funciones']}
partes = [json.dumps(sorted((f['id'], f['def'], f['ejecutan'], f['ejecuta_public']) for f in d['funciones'] if f['id'] in ids))]
partes += [json.dumps(sorted((x['id'], x['def']) for x in d[k])) for k in ('politicas', 'disparadores')]
vistas = {v['id'] for v in ref['vistas']}
partes += [json.dumps(sorted((x['id'], x['def'], x['opciones']) for x in d['vistas'] if x['id'] in vistas))]
print(hashlib.md5('\n'.join(partes).encode()).hexdigest())
PY
}
correr_pruebas() { # correr_pruebas <base> <carpeta de pruebas>
  local url; url=$(url_de "$1")
  for f in "$2"/[0-9][0-9]_*.sql; do
    [ "$(basename "$f")" = 00_simulador_supabase.sql ] && continue
    psql "$url" -qX -v ON_ERROR_STOP=1 -f "$f" > "$tmp/salida.txt" 2>&1 || { tail -5 "$tmp/salida.txt" >&2; falla "pruebas $(basename "$f")"; }
  done
}

echo "1. Base de hoy ($actual) con datos..." >&2
armar_base "$actual" simulacro "$tmp"
psql "$(url_de simulacro)" -qX -v ON_ERROR_STOP=1 -f e2e/base/datos.sql > /dev/null
datos_antes=$(huella_datos simulacro); echo "   datos: $datos_antes" >&2
exportar simulacro "$tmp/hoy.json"
armar_base "$destino" simulacro_destino "$tmp"; exportar simulacro_destino "$tmp/destino.json"
psql "$DATABASE_URL" -qX -c "drop database simulacro_destino" >&2

echo "2. Vuelta a $destino..." >&2
python3 scripts/vuelta/preparar_vuelta.py "$tmp/hoy.json" "$tmp/destino.json" "$destino" > "$tmp/vuelta.sql"
psql "$(url_de simulacro)" -qX -v ON_ERROR_STOP=1 -1 -f "$tmp/vuelta.sql" > /dev/null || falla "la vuelta no se pudo aplicar"
exportar simulacro "$tmp/vuelto.json"
[ "$(huella_logica "$tmp/vuelto.json" "$tmp/destino.json")" = "$(huella_logica "$tmp/destino.json" "$tmp/destino.json")" ] \
  || { diferencias "$tmp/vuelto.json" "$tmp/destino.json"; falla "la lógica no quedó igual a la de $destino"; }
[ "$(huella_datos simulacro)" = "$datos_antes" ] || falla "cambiaron datos al volver"
echo "   lógica igual a $destino, datos intactos" >&2

echo "3. Pruebas de base de $destino sobre la lógica vuelta..." >&2
armar_base "$actual" simulacro_limpio "$tmp"
psql "$(url_de simulacro_limpio)" -qX -v ON_ERROR_STOP=1 -1 -f "$tmp/vuelta.sql" > /dev/null || falla "la vuelta no se pudo aplicar a la copia sin datos"
correr_pruebas simulacro_limpio "$tmp/simulacro_destino/supabase/tests"
echo "   pasaron" >&2

echo "4. Hacia adelante otra vez ($actual)..." >&2
python3 scripts/vuelta/preparar_vuelta.py "$tmp/vuelto.json" "$tmp/hoy.json" "$actual" > "$tmp/adelante.sql"
psql "$(url_de simulacro)" -qX -v ON_ERROR_STOP=1 -1 -f "$tmp/adelante.sql" > /dev/null || falla "no se pudo volver hacia adelante"
exportar simulacro "$tmp/otra_vez.json"
[ "$(huella_logica "$tmp/otra_vez.json" "$tmp/hoy.json")" = "$(huella_logica "$tmp/hoy.json" "$tmp/hoy.json")" ] \
  || { diferencias "$tmp/otra_vez.json" "$tmp/hoy.json"; falla "hacia adelante no quedó igual"; }
[ "$(huella_datos simulacro)" = "$datos_antes" ] || falla "cambiaron datos al volver hacia adelante"
psql "$(url_de simulacro_limpio)" -qX -v ON_ERROR_STOP=1 -1 -f "$tmp/adelante.sql" > /dev/null || falla "no se pudo volver hacia adelante sin datos"
correr_pruebas simulacro_limpio "$tmp/simulacro/supabase/tests"
psql "$DATABASE_URL" -qX -c "drop database simulacro" -c "drop database simulacro_limpio" >&2
echo "SIMULACRO OK: $actual -> $destino -> $actual, sin perder datos ($datos_antes)." >&2
