#!/usr/bin/env bash
# Instala los componentes del clúster con Helm:
#   - kube-prometheus-stack (Prometheus + Grafana)   ns: monitoring
#   - Traefik (Ingress + IP pública con nombre DNS)   ns: traefik
#   - cert-manager (certificados TLS gratuitos)        ns: cert-manager
#   ./scripts/02-install-addons.sh tu-correo@alumno.ipn.mx
source "$(dirname "$0")/lib.sh"
need helm kubectl terraform

EMAIL="${1:-}"
[ -n "$EMAIL" ] || die "Uso: $0 tu-correo@ejemplo.com  (lo pide Let's Encrypt)"
LABEL="$(tf_out dns_label)"

info "Repositorios de Helm"
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts >/dev/null
helm repo add traefik https://traefik.github.io/charts >/dev/null
helm repo add jetstack https://charts.jetstack.io >/dev/null
helm repo update >/dev/null

# Primero Prometheus: instala los CRDs (ServiceMonitor) que usan los demás
info "kube-prometheus-stack"
GRAFANA_PASS="$(kubectl get secret -n monitoring kps-grafana -o jsonpath='{.data.admin-password}' 2>/dev/null | base64 -d || true)"
[ -n "$GRAFANA_PASS" ] || GRAFANA_PASS="$(openssl rand -hex 12)"
helm upgrade --install kps prometheus-community/kube-prometheus-stack \
  --namespace monitoring --create-namespace \
  -f "$ROOT/k8s/addons/kube-prometheus-stack-values.yaml" \
  --set grafana.adminPassword="$GRAFANA_PASS" \
  --wait --timeout 10m

info "Traefik (crea el balanceador de Azure con IP pública)"
helm upgrade --install traefik traefik/traefik \
  --namespace traefik --create-namespace \
  -f "$ROOT/k8s/addons/traefik-values.yaml" \
  --set "service.annotations.service\.beta\.kubernetes\.io/azure-dns-label-name=$LABEL" \
  --wait --timeout 10m

info "cert-manager"
helm upgrade --install cert-manager jetstack/cert-manager \
  --namespace cert-manager --create-namespace \
  --set crds.enabled=true \
  --wait --timeout 10m

sed "s/__EMAIL__/$EMAIL/" "$ROOT/k8s/addons/cluster-issuer.template.yaml" | kubectl apply -f -

info "IP pública"
kubectl get svc -n traefik traefik
ok "Listo. Dominio: http://$(public_host)"
echo "Grafana: kubectl port-forward -n monitoring svc/kps-grafana 3000:80  ->  http://localhost:3000"
echo "Usuario: admin   Contraseña: kubectl get secret -n monitoring kps-grafana -o jsonpath='{.data.admin-password}' | base64 -d"
