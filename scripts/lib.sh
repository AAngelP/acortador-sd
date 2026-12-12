#!/usr/bin/env bash
# Funciones comunes de los scripts. Se usa con: source "$(dirname "$0")/lib.sh"
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TF_DIR="$ROOT/infra/terraform/azure"

info() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m✘ %s\033[0m\n' "$*" >&2; exit 1; }

need() {
  for cmd in "$@"; do
    command -v "$cmd" >/dev/null 2>&1 || die "Falta el comando '$cmd'. Usa Azure Cloud Shell (ya trae todo)."
  done
}

tf_out() { terraform -chdir="$TF_DIR" output -raw "$1"; }

# Dominio público: <label>.<región>.cloudapp.azure.com
public_host() { echo "$(tf_out dns_label).$(tf_out location).cloudapp.azure.com"; }
