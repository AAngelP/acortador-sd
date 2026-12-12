#!/usr/bin/env bash
# DEMO DE FAILOVER EN VIVO
# Mientras un cliente hace peticiones sin parar, se "apagan" instancias:
#   1) una réplica de redirect   -> las otras siguen atendiendo
#   2) una réplica de stats      -> otra reclama sus eventos pendientes
#   3) Redis completo            -> redirect sigue funcionando leyendo de MySQL
# Al final se muestra cuántas peticiones fallaron.
#   ./scripts/failover-demo.sh [URL-base]
source "$(dirname "$0")/lib.sh"
need kubectl curl

BASE="${1:-https://$(public_host)}"
NS=acortador
LOG="$(mktemp)"

info "Creando un enlace para la prueba"
CODE=$(curl -sS -X POST "$BASE/api/urls" -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com/failover"}' | sed -n 's/.*"code":"\([A-Za-z0-9]*\)".*/\1/p')
[ -n "$CODE" ] || die "No se pudo crear el enlace"
echo "Código: $CODE"

info "Tráfico continuo (5 peticiones/s) en segundo plano"
(
  end=$((SECONDS + 150))
  while [ $SECONDS -lt $end ]; do
    curl -s -o /dev/null -m 3 -w '%{http_code}\n' "$BASE/$CODE" >> "$LOG" || echo "000" >> "$LOG"
    sleep 0.2
  done
) &
LOAD_PID=$!

sleep 10
info "Pods antes"
kubectl get pods -n $NS -o wide

info "1) Matando una réplica de redirect"
POD=$(kubectl get pods -n $NS -l app=redirect -o jsonpath='{.items[0].metadata.name}')
kubectl delete pod -n $NS "$POD" --wait=false
sleep 25
kubectl get pods -n $NS -l app=redirect -o wide

info "2) Matando una réplica de stats"
POD=$(kubectl get pods -n $NS -l app=stats -o jsonpath='{.items[0].metadata.name}')
kubectl delete pod -n $NS "$POD" --wait=false
sleep 25
kubectl get pods -n $NS -l app=stats -o wide

info "3) Matando Redis (la caché y la cola)"
kubectl delete pod -n $NS redis-0 --wait=false
sleep 45
kubectl get pods -n $NS -l app=redis -o wide

info "Esperando a que termine el tráfico de prueba"
wait $LOAD_PID || true

TOTAL=$(wc -l < "$LOG")
OKS=$(grep -c '^302$' "$LOG" || true)
echo
echo "Peticiones: $TOTAL   correctas (302): $OKS   fallidas: $((TOTAL - OKS))"
echo "Disponibilidad durante la prueba: $(awk -v o="$OKS" -v t="$TOTAL" 'BEGIN{printf "%.2f %%", (t?o*100/t:0)}')"
echo "Detalle por código HTTP:"; sort "$LOG" | uniq -c
rm -f "$LOG"
