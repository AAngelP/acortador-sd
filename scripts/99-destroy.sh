#!/usr/bin/env bash
# Borra TODO lo creado en Azure (al terminar el semestre).
source "$(dirname "$0")/lib.sh"
need terraform
read -r -p "Esto elimina el clúster, los discos y el Key Vault. Escribe 'borrar' para continuar: " ans
[ "$ans" = "borrar" ] || die "Cancelado"
terraform -chdir="$TF_DIR" destroy
