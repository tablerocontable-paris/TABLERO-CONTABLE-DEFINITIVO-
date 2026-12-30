#!/usr/bin/env bash
# Levanta la base desde cero con todas las migraciones y corre las pruebas.
# Uso: DATABASE_URL=postgres://... bash supabase/tests/correr_pruebas.sh
# Solo para una base vacía y descartable (GitHub la crea en cada cambio).
set -euo pipefail
cd "$(dirname "$0")/.."
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/00_simulador_supabase.sql
for f in migrations/*.sql; do
  echo "Migración: $f"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"
  # Como Supabase: cada migración aplicada queda anotada con su versión y su nombre.
  n=$(basename "$f" .sql)
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "insert into supabase_migrations.schema_migrations (version, name) values ('${n%%_*}', '${n#*_}') on conflict do nothing"
done
# Todas las pruebas, en orden (01, 02, ...). Un archivo nuevo entra solo: no hace falta agregarlo acá.
for f in tests/[0-9][0-9]_*.sql; do
  [ "$f" = tests/00_simulador_supabase.sql ] && continue
  echo "Pruebas: $f"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"
done
# Pruebas con dos conexiones a la vez (dejan datos: van al final). Un archivo nuevo entra solo.
for f in tests/[0-9][0-9]_*.sh; do
  echo "Pruebas: $f"
  bash "$f"
done
