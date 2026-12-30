#!/usr/bin/env bash
# Levanta el entorno E2E desde cero: base vacía -> ingreso de Supabase -> migraciones del repo -> datos de prueba -> API.
# Uso: bash e2e/levantar.sh   (después: bash e2e/correr.sh, o bash e2e/bajar.sh)
set -euo pipefail
cd "$(dirname "$0")"
dc() { docker compose "$@"; }
psql_base() { dc exec -T base psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

dc down -v --remove-orphans > /dev/null 2>&1 || true
dc up -d --wait base correo
psql_base < base/00_antes_del_ingreso.sql
dc up -d ingreso
echo "Esperando que el servicio de ingreso arme su esquema..."
for i in $(seq 1 90); do
  if psql_base -At -c "select to_regclass('auth.one_time_tokens') is not null and to_regclass('auth.identities') is not null" 2>/dev/null | grep -q t; then break; fi
  sleep 1
done
sleep 2
psql_base < ../supabase/tests/00_simulador_supabase.sql
for f in ../supabase/migrations/*.sql; do
  echo "Migración: $(basename "$f")"; psql_base < "$f" > /dev/null
  n=$(basename "$f" .sql)
  psql_base -c "insert into supabase_migrations.schema_migrations (version, name) values ('${n%%_*}', '${n#*_}') on conflict do nothing" > /dev/null
done
psql_base < base/datos.sql > /dev/null
dc up -d datos
psql_base -c "notify pgrst, 'reload schema'" > /dev/null
echo "Entorno E2E listo."
