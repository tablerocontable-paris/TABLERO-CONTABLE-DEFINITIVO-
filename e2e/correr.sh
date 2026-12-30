#!/usr/bin/env bash
# Arma la página para el entorno E2E y corre Playwright en el contenedor. Argumentos extra van a Playwright.
# Ej.: bash e2e/correr.sh --project=flujos-firefox
set -euo pipefail
cd "$(dirname "$0")/.."
VITE_SUPABASE_URL=http://localhost:8000 VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e npx vite build --outDir dist-e2e --emptyOutDir > /dev/null
E2E_ARGS="$*" docker compose -f e2e/docker-compose.yml run --rm --use-aliases -e E2E_ARGS="$*" pruebas
