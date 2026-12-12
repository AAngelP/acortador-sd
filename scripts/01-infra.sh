#!/usr/bin/env bash
# Crea la infraestructura en Azure con Terraform y conecta kubectl al clúster.
# Tarda ~10 minutos.
source "$(dirname "$0")/lib.sh"
need az terraform kubectl

[ -f "$TF_DIR/terraform.tfvars" ] || die "Crea $TF_DIR/terraform.tfvars a partir de terraform.tfvars.example"

info "terraform init"
terraform -chdir="$TF_DIR" init -upgrade

info "terraform apply"
terraform -chdir="$TF_DIR" apply

info "Conectando kubectl al clúster"
az aks get-credentials \
  --resource-group "$(tf_out resource_group)" \
  --name "$(tf_out aks_name)" \
  --overwrite-existing

kubectl get nodes -o wide
ok "Infraestructura lista. Dominio que usará la app: https://$(public_host)"
