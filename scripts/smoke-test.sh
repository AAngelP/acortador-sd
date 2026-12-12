#!/usr/bin/env bash
# Prueba rápida de punta a punta.
#   ./scripts/smoke-test.sh http://localhost:8080
#   ./scripts/smoke-test.sh https://<tu-dominio>.cloudapp.azure.com
set -euo pipefail
BASE="${1:-http://localhost:8080}"
BASE="${BASE%/}"

echo "1) Crear URL corta"
RESP=$(curl -sS -X POST "$BASE/api/urls" -H 'Content-Type: application/json' \
  -d '{"url":"https://www.ipn.mx/"}')
echo "   $RESP"
CODE=$(echo "$RESP" | sed -n 's/.*"code":"\([A-Za-z0-9]*\)".*/\1/p')
[ -n "$CODE" ] || { echo "FALLÓ: no se obtuvo código"; exit 1; }

echo "2) Redirección /$CODE"
STATUS=$(curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}' "$BASE/$CODE")
echo "   $STATUS"
[[ "$STATUS" == 302* ]] || { echo "FALLÓ: se esperaba 302"; exit 1; }

echo "3) Código inexistente"
curl -s -o /dev/null -w '   %{http_code}\n' "$BASE/noExiste99"

echo "4) Validación (debe ser 400)"
curl -s -o /dev/null -w '   %{http_code}\n' -X POST "$BASE/api/urls" \
  -H 'Content-Type: application/json' -d '{"url":"javascript:alert(1)"}'

echo "5) Estadísticas (esperando a que se procese el clic)"
sleep 3
curl -sS "$BASE/api/stats/$CODE"; echo
curl -sS "$BASE/api/stats/summary"; echo
echo "OK"
