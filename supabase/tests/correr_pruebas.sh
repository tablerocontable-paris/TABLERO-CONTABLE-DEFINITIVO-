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
done
# Todas las pruebas, en orden (01, 02, ...). Un archivo nuevo entra solo: no hace falta agregarlo acá.
for f in tests/[0-9][0-9]_*.sql; do
  [ "$f" = tests/00_simulador_supabase.sql ] && continue
  echo "Pruebas: $f"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"
done
