#!/usr/bin/env bash
# Arma la migración de vuelta de la lógica de la base a una versión estable (ver VERSIONES.md).
# Arma dos bases descartables desde el repositorio (la de hoy y la del destino), las compara y escribe el .sql.
# No toca prueba ni producción. Para probar el archivo antes de usarlo: scripts/vuelta/probar_vuelta.sh.
#
# Uso: DATABASE_URL=postgres://...(servidor descartable) bash scripts/vuelta/preparar_vuelta.sh <destino> [<actual>] > vuelta.sql
#   destino: la versión estable (etiqueta v2026.12.30, commit o rama). actual: por defecto HEAD.
set -euo pipefail
destino="${1:?Falta la versión de destino (por ejemplo v2026.12.30)}"
actual="${2:-HEAD}"
: "${DATABASE_URL:?Falta DATABASE_URL de un Postgres descartable}"
cd "$(git rev-parse --show-toplevel)"
source scripts/vuelta/comun.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

echo "Armando la base de $actual..." >&2
armar_base "$actual" vuelta_actual "$tmp"; exportar vuelta_actual "$tmp/actual.json"
echo "Armando la base de $destino..." >&2
armar_base "$destino" vuelta_destino "$tmp"; exportar vuelta_destino "$tmp/destino.json"
psql "$DATABASE_URL" -qX -c "drop database vuelta_actual" -c "drop database vuelta_destino" >&2
python3 scripts/vuelta/preparar_vuelta.py "$tmp/actual.json" "$tmp/destino.json" "$destino ($(git rev-parse --short "$destino^{commit}"))"
