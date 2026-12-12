#!/usr/bin/env bash
# Despliega los microservicios en AKS.
#   ./scripts/03-deploy-app.sh <usuario-u-org-de-github> [etiqueta-de-imagen]
# Las imágenes las construye y publica GitHub Actions en ghcr.io (ver .github/workflows/ci.yml).
source "$(dirname "$0")/lib.sh"
need kubectl terraform

OWNER="$(echo "${1:-}" | tr '[:upper:]' '[:lower:]')"
TAG="${2:-latest}"
[ -n "$OWNER" ] || die "Uso: $0 <usuario-github> [tag]"

HOST="$(public_host)"
OVERLAY="$ROOT/k8s/overlays/azure"
GEN="$OVERLAY/generated"
mkdir -p "$GEN"

info "Generando overlay para $HOST"
sed -e "s#__GHCR_OWNER__#$OWNER#g" -e "s#__IMAGE_TAG__#$TAG#g" -e "s#__HOST__#$HOST#g" \
  "$OVERLAY/kustomization.template.yaml" > "$GEN/kustomization.yaml"
sed -e "s#__KV_NAME__#$(tf_out key_vault_name)#" \
    -e "s#__TENANT_ID__#$(tf_out tenant_id)#" \
    -e "s#__KV_IDENTITY_CLIENT_ID__#$(tf_out kv_identity_client_id)#" \
  "$OVERLAY/secretproviderclass.template.yaml" > "$GEN/secretproviderclass.yaml"
cp "$OVERLAY/keyvault-volume-patch.yaml" "$GEN/"

info "Aplicando manifiestos"
# El namespace va primero porque el SecretProviderClass vive en él
kubectl apply -f "$ROOT/k8s/base/namespace.yaml"
kubectl apply -k "$GEN"

info "Esperando a MySQL y Redis"
# La primera vez MySQL puede tardar varios minutos en inicializarse
kubectl rollout status statefulset/mysql -n acortador --timeout=15m
kubectl rollout status statefulset/redis -n acortador --timeout=3m

info "Esperando a los microservicios"
for d in shortener redirect stats frontend; do
  kubectl rollout status deployment/$d -n acortador --timeout=5m
done

kubectl get pods -n acortador -o wide
ok "Aplicación en https://$HOST/app/   (el certificado TLS puede tardar 1-2 minutos)"
echo "Documentación de la API: https://$HOST/docs"
