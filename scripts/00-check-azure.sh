#!/usr/bin/env bash
# Revisa qué permite tu suscripción Azure for Students ANTES de crear nada:
# regiones permitidas, cuota de vCPU y si el tamaño de VM está disponible.
#   ./scripts/00-check-azure.sh [región] [tamaño]
source "$(dirname "$0")/lib.sh"
need az

REGION="${1:-northcentralus}"
SIZE="${2:-Standard_B2als_v2}"

info "Suscripción activa"
az account show --query "{nombre:name, id:id, tipo:user.type}" -o table

info "Regiones permitidas por la política 'Allowed resource deployment regions'"
az policy assignment list --query "[?contains(displayName,'region') || contains(displayName,'location')].parameters" -o json \
  || echo "(no se pudo leer; revisa Portal > Policy > Assignments)"

info "Cuota de vCPU en $REGION"
az vm list-usage --location "$REGION" \
  --query "[?contains(name.value,'cores') || contains(name.value,'Bs') || contains(name.value,'BS')].{cuota:localName, uso:currentValue, limite:limit}" -o table

info "¿$SIZE está disponible en $REGION?"
RESTR=$(az vm list-skus --location "$REGION" --size "$SIZE" --resource-type virtualMachines \
  --query "[0].restrictions[].reasonCode" -o tsv 2>/dev/null || true)
if [ -z "$(az vm list-skus --location "$REGION" --size "$SIZE" --resource-type virtualMachines --query '[0].name' -o tsv 2>/dev/null)" ]; then
  echo "No existe $SIZE en $REGION"
elif [ -n "$RESTR" ]; then
  echo "Restringido en esta suscripción: $RESTR  -> prueba otra región o Standard_B2als_v2"
else
  ok "$SIZE disponible en $REGION"
fi
