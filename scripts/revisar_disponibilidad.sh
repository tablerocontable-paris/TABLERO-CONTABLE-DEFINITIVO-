#!/usr/bin/env bash
# Revisa que el tablero responda: la página, sus archivos, el ingreso (Auth) y la base (REST).
# Uso: bash scripts/revisar_disponibilidad.sh <página> <url de supabase> <clave publicable>
# Sale con 0 si todo responde, con 1 si algo no. Prueba 3 veces (30 s entre intentos) antes de dar por caído,
# para no avisar por un corte de un segundo. Escribe el resultado en $RESULTADO (texto para el aviso).
set -uo pipefail
pagina="${1%/}"; supa="${2%/}"; clave="$3"
RESULTADO="${RESULTADO:-/tmp/resultado.txt}"
: > "$RESULTADO"

pedir() { # pedir <url> [encabezado] -> imprime "código segundos" y deja el cuerpo en /tmp/cuerpo
  local extra=()
  [ -n "${2:-}" ] && extra=(-H "$2")
  curl -sS -o /tmp/cuerpo -w '%{http_code} %{time_total}' --max-time 20 "${extra[@]}" "$1" 2>/dev/null || true
}

revisar() {
  local fallas=() r cod seg js
  r=$(pedir "$pagina/"); cod=${r% *}; seg=${r#* }
  if [ "$cod" != 200 ] || ! grep -q 'id="root"' /tmp/cuerpo; then fallas+=("Página: respondió $cod")
  else
    echo "- Página: 200 en ${seg}s" >> "$RESULTADO.ok"
    js=$(grep -oE '/assets/[A-Za-z0-9._-]+\.js' /tmp/cuerpo | head -1)
    if [ -n "$js" ]; then
      r=$(pedir "$pagina$js"); cod=${r% *}
      # Si el archivo no existe, Cloudflare puede devolver la página en su lugar: tampoco sirve.
      if [ "$cod" != 200 ] || grep -q 'id="root"' /tmp/cuerpo; then fallas+=("Página: el archivo principal $js no está (respondió $cod): publicación rota"); fi
    fi
  fi
  r=$(pedir "$supa/auth/v1/health" "apikey: $clave"); cod=${r% *}; seg=${r#* }
  if [ "$cod" = 200 ]; then echo "- Ingreso (Auth): 200 en ${seg}s" >> "$RESULTADO.ok"; else fallas+=("Ingreso (Auth): respondió $cod"); fi
  # Sin sesión la base contesta 401 (no deja leer): eso ya prueba que está prendida. 5xx o nada = caída o pausada.
  r=$(pedir "$supa/rest/v1/areas?select=id&limit=1" "apikey: $clave"); cod=${r% *}; seg=${r#* }
  if [ "$cod" != 000 ] && [ "$cod" -lt 500 ]; then echo "- Base (REST): respondió $cod en ${seg}s" >> "$RESULTADO.ok"
  else fallas+=("Base (REST): respondió $cod (caída o pausada)"); fi
  if [ ${#fallas[@]} -gt 0 ]; then printf -- '- %s\n' "${fallas[@]}" > "$RESULTADO"; return 1; fi
  return 0
}

for intento in 1 2 3; do
  rm -f "$RESULTADO.ok"
  if revisar; then
    echo "Todo responde (intento $intento)."; cat "$RESULTADO.ok"; cp "$RESULTADO.ok" "$RESULTADO"; exit 0
  fi
  echo "Intento $intento con fallas:"; cat "$RESULTADO"
  [ "$intento" -lt 3 ] && sleep 30
done
exit 1
