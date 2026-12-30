#!/usr/bin/env bash
# Corre dentro del contenedor de Playwright: sirve la página con la puerta de entrada y lanza las pruebas.
set -euo pipefail
set -f  # los nombres de proyecto con * (pantallas-chromium-*) van tal cual a Playwright
cd /repo
node e2e/servidor.mjs > /tmp/servidor.log 2>&1 &
for i in $(seq 1 50); do curl -sf http://localhost:8000/ > /dev/null && break; sleep 0.2; done
# shellcheck disable=SC2086
npx playwright test -c e2e/playwright.config.ts $E2E_ARGS
