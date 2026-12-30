#!/usr/bin/env bash
# Cada cambio de código, base, scripts o publicación suma su línea a CAMBIOS.md (historial de modificaciones).
# Uso: bash scripts/verificar_cambios.sh origin/main
# Lo corre GitHub en cada PR (trabajo `migraciones`). Los PR de Dependabot quedan afuera: solo suben versiones.
set -euo pipefail
base="${1:-origin/main}"
cambiados=$(git diff --name-only "$base"...HEAD)
if ! grep -qE '^(src/|supabase/|scripts/|e2e/|\.github/workflows/|public/|index\.html|vite\.config\.ts|wrangler\.jsonc)' <<<"$cambiados"; then
  echo "Sin cambios de código: CAMBIOS.md no hace falta."
  exit 0
fi
if grep -qx 'CAMBIOS.md' <<<"$cambiados"; then
  echo "CAMBIOS.md actualizado."
  exit 0
fi
echo "::error file=CAMBIOS.md::Este cambio toca código, base o scripts y no suma su línea a CAMBIOS.md (historial de modificaciones). Agregala arriba de todo, en palabras simples."
exit 1
