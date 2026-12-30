#!/usr/bin/env bash
# Controla las migraciones de un cambio contra la rama base (por defecto origin/main):
#  - una migración que ya está en la base no se edita, no se borra ni se renombra;
#  - las nuevas se llaman AAAAMMDDHHMMSS_nombre_en_minusculas.sql;
#  - no hay dos migraciones con la misma versión;
#  - las nuevas no rompen la página publicada (scripts/compatibilidad_migraciones.mjs, ver VERSIONES.md).
# Uso: bash scripts/verificar_migraciones.sh [rama_base]
set -euo pipefail
base="${1:-origin/main}"
dir=supabase/migrations
error=0

git rev-parse --verify -q "$base" >/dev/null || { echo "No encuentro la rama base $base"; exit 2; }
desde=$(git merge-base "$base" HEAD)

while IFS=$'\t' read -r estado archivo otro; do
  [ -z "${estado:-}" ] && continue
  case "$estado" in
    A) ;;
    *)
      echo "::error file=$archivo::La migración $archivo ya está en $base y no se puede editar, borrar ni renombrar ($estado). Si hay que cambiar algo, va en una migración nueva."
      error=1
      continue ;;
  esac
  nombre=$(basename "$archivo")
  if ! [[ "$nombre" =~ ^[0-9]{14}_[a-z0-9_]+\.sql$ ]]; then
    echo "::error file=$archivo::Nombre inválido: tiene que ser AAAAMMDDHHMMSS_nombre_en_minusculas.sql (la versión es la que quedó aplicada en prueba)."
    error=1
  fi
done < <(git diff --name-status --no-renames "$desde" HEAD -- "$dir")

# Versiones repetidas en el resultado final.
repetidas=$(ls "$dir" | grep -oE '^[0-9]{14}' | sort | uniq -d || true)
if [ -n "$repetidas" ]; then
  echo "::error::Hay dos migraciones con la misma versión: $repetidas"
  error=1
fi

# Aviso (no frena): una migración nueva con versión anterior a la última de la base.
ultima_base=$(git ls-tree --name-only "$base" "$dir/" | xargs -n1 basename | grep -oE '^[0-9]{14}' | sort | tail -1)
for archivo in $(git diff --name-only --diff-filter=A "$desde" HEAD -- "$dir"); do
  v=$(basename "$archivo" | grep -oE '^[0-9]{14}' || true)
  if [ -n "$v" ] && [ -n "$ultima_base" ] && [ "$v" \< "$ultima_base" ]; then
    echo "::warning file=$archivo::Su versión ($v) es anterior a la última migración de $base ($ultima_base). Está bien solo si en prueba se aplicó antes que esa; si no, aplicala y renombrá el archivo con la versión que quedó en prueba."
  fi
done

# Compatibilidad con la página publicada: una migración nueva solo agrega.
nuevas=$(git diff --name-only --diff-filter=A "$desde" HEAD -- "$dir" | grep -E '\.sql$' || true)
if [ -n "$nuevas" ]; then
  # shellcheck disable=SC2086
  node scripts/compatibilidad_migraciones.mjs $nuevas || error=1
fi

if [ "$error" -ne 0 ]; then exit 1; fi
echo "Migraciones en orden."
