#!/usr/bin/env bash
# Apaga/enciende el clúster para NO gastar créditos cuando no lo usan.
# Apagado solo se paga el disco y la IP (centavos al día).
#   ./scripts/cluster.sh stop | start | status
source "$(dirname "$0")/lib.sh"
need az terraform

RG="$(tf_out resource_group)"
AKS="$(tf_out aks_name)"

case "${1:-status}" in
  stop)   info "Apagando $AKS";   az aks stop  -g "$RG" -n "$AKS" ;;
  start)  info "Encendiendo $AKS"; az aks start -g "$RG" -n "$AKS" ;;
  status) az aks show -g "$RG" -n "$AKS" --query "{estado:powerState.code, nodos:agentPoolProfiles[0].count, version:kubernetesVersion}" -o table ;;
  *) die "Uso: $0 stop|start|status" ;;
esac
