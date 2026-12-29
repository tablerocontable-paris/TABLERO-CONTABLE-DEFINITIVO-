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
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/01_pruebas_seguridad_y_cierre.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/02_pruebas_auditoria_backend.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/03_pruebas_base_de_datos.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/04_pruebas_validaciones_api.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/05_pruebas_baja_y_reparto.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/06_pruebas_vencimientos_oficiales.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/07_pruebas_seguridad.sql
