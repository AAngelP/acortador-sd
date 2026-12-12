#!/usr/bin/env bash
# Corre la prueba de carga (k6) como Job dentro del clúster y muestra el resultado.
# Mientras corre, abre Grafana y mira "Réplicas disponibles (HPA)".
#   ./scripts/load-test.sh [usuarios-virtuales-pico]
source "$(dirname "$0")/lib.sh"
need kubectl terraform

PEAK="${1:-60}"
BASE="https://$(public_host)"

kubectl delete job k6 -n loadtest --ignore-not-found
kubectl kustomize "$ROOT/k8s/loadtest" \
  | sed -e "s#https://CAMBIAR#$BASE#" -e "s#value: \"60\"#value: \"$PEAK\"#" \
  | kubectl apply -f -

info "En otra terminal:  kubectl get hpa -n acortador -w"
kubectl wait --for=condition=ready pod -l app=k6 -n loadtest --timeout=2m || true
kubectl logs -f job/k6 -n loadtest
