#!/usr/bin/env bash
# ¿Una página anterior sigue andando con la base de hoy?
# Arma la página de <ref> (la publicada, o una versión estable a la que se quiera volver) y la prueba de punta a punta
# (Chromium) contra una base descartable con TODAS las migraciones de hoy. Es lo que pasa:
#   - en prueba, mientras un cambio se prueba: la migración ya está aplicada y la página publicada es la anterior;
#   - en producción, entre aplicar las migraciones y publicar la página;
#   - al volver la página a una versión estable: la base no vuelve atrás sola.
# Necesita Docker (lo corre GitHub). Uso: bash scripts/probar_compatibilidad.sh <ref de la página>
set -euo pipefail
ref="${1:?Falta la versión de la página (rama, etiqueta o commit)}"
raiz="$(git rev-parse --show-toplevel)"
pagina="$(mktemp -d)/pagina"
git -C "$raiz" worktree add --detach "$pagina" "$ref" > /dev/null
# Al terminar se baja el entorno y se suelta la copia. Los contenedores dejan archivos de root que el usuario no puede
# borrar: eso no cambia el resultado de la prueba (lo limpia GitHub al terminar el trabajo).
limpiar() {
  local estado=$?
  docker compose -f "$pagina/e2e/docker-compose.yml" down -v > /dev/null 2>&1 || true
  git -C "$raiz" worktree remove --force "$pagina" > /dev/null 2>&1 || git -C "$raiz" worktree prune > /dev/null 2>&1 || true
  exit "$estado"
}
trap limpiar EXIT

# La página y sus pruebas son las de <ref>; la base (migraciones y simulador) es la de hoy.
rm -rf "$pagina/supabase"
cp -r "$raiz/supabase" "$pagina/supabase"
echo "Página de $(git -C "$raiz" rev-parse --short "$ref^{commit}") con la base de $(git -C "$raiz" rev-parse --short HEAD) ($(ls "$raiz/supabase/migrations" | tail -1))"

cd "$pagina"
npm ci --no-audit --no-fund
bash e2e/levantar.sh
CI=true bash e2e/correr.sh --project=flujos-chromium '--project=pantallas-chromium-*'
echo "La página de $ref anda con la base de hoy."
