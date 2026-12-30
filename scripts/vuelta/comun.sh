# Funciones compartidas por preparar_vuelta.sh y probar_vuelta.sh. No se corre solo.
export PGOPTIONS="${PGOPTIONS:-} -c client_min_messages=warning"

# url_de <base>: la misma conexión de DATABASE_URL, apuntando a otra base del mismo servidor.
url_de() { python3 -c "import sys,urllib.parse as u;p=u.urlsplit(sys.argv[1]);print(u.urlunsplit(p._replace(path='/'+sys.argv[2])))" "$DATABASE_URL" "$1"; }

# armar_base <ref> <base> <carpeta temporal>: base nueva con el simulador y todas las migraciones de esa versión.
armar_base() {
  local ref="$1" base="$2" dir="$3/$2" url
  rm -rf "$dir"; mkdir -p "$dir"
  git archive "$ref" supabase/migrations supabase/tests | tar -x -C "$dir"
  psql "$DATABASE_URL" -qX -v ON_ERROR_STOP=1 -c "drop database if exists $base" -c "create database $base" >&2
  url=$(url_de "$base")
  psql "$url" -qX -v ON_ERROR_STOP=1 -f "$dir/supabase/tests/00_simulador_supabase.sql" >&2
  # Las versiones anteriores del simulador no traen el registro de migraciones: se crea igual.
  psql "$url" -qX -v ON_ERROR_STOP=1 -c "create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations (version text primary key, name text, statements text[])" >&2
  for f in "$dir"/supabase/migrations/*.sql; do
    psql "$url" -qX -v ON_ERROR_STOP=1 -f "$f" > /dev/null
    local n; n=$(basename "$f" .sql)
    psql "$url" -qX -v ON_ERROR_STOP=1 -c "insert into supabase_migrations.schema_migrations (version, name) values ('${n%%_*}', '${n#*_}') on conflict do nothing" >&2
  done
}

# exportar <base> <archivo.json>
exportar() { psql "$(url_de "$1")" -qXAt -v ON_ERROR_STOP=1 -f "$(git rev-parse --show-toplevel)/scripts/vuelta/exportar.sql" > "$2"; }
