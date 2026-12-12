#!/usr/bin/env bash
# Junta evidencia de seguridad (Fase 5) para el reporte/checkpoint.
#   ./scripts/security-evidence.sh > evidencia-seguridad.txt
source "$(dirname "$0")/lib.sh"
need kubectl az terraform
NS=acortador

info "1. IAM de menor privilegio: roles sobre el Key Vault"
az role assignment list --scope "$(az keyvault show -n "$(tf_out key_vault_name)" --query id -o tsv)" \
  --query "[].{rol:roleDefinitionName, principal:principalName, tipo:principalType}" -o table

info "2. Secretos gestionados: nombres en Key Vault (sin valores)"
az keyvault secret list --vault-name "$(tf_out key_vault_name)" --query "[].name" -o tsv

info "3. Privilegios de cada usuario de MySQL"
ROOTPW=$(kubectl get secret app-secrets -n $NS -o jsonpath='{.data.mysql-root-password}' | base64 -d)
for u in shortener redirect stats; do
  kubectl exec -n $NS mysql-0 -- mysql -uroot -p"$ROOTPW" -N -e "SHOW GRANTS FOR '$u'@'%';" 2>/dev/null
done

info "4. Segmentación de red: NetworkPolicies"
kubectl get networkpolicy -n $NS

info "5. Prueba: un pod cualquiera NO puede llegar a MySQL"
kubectl run netcheck -n $NS --image=busybox:1.36 --restart=Never --rm -i --quiet \
  --overrides='{"spec":{"securityContext":{"runAsNonRoot":true,"runAsUser":1000,"seccompProfile":{"type":"RuntimeDefault"}},"containers":[{"name":"netcheck","image":"busybox:1.36","command":["sh","-c","nc -z -w 3 mysql 3306 && echo ABIERTO || echo BLOQUEADO"],"securityContext":{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]}}}]}}' \
  || true

info "6. Contenedores sin root y con sistema de archivos de solo lectura"
kubectl get pods -n $NS -o custom-columns='POD:.metadata.name,RUN_AS_USER:.spec.securityContext.runAsUser,READONLY_FS:.spec.containers[0].securityContext.readOnlyRootFilesystem,NO_PRIV_ESC:.spec.containers[0].securityContext.allowPrivilegeEscalation'

info "7. Cifrado en tránsito: certificado TLS"
HOST="$(public_host)"
echo | openssl s_client -connect "$HOST:443" -servername "$HOST" 2>/dev/null | openssl x509 -noout -issuer -subject -dates

info "8. Cifrado en reposo: discos administrados de Azure (SSE con llaves de la plataforma)"
az disk list -g "$(az aks show -g "$(tf_out resource_group)" -n "$(tf_out aks_name)" --query nodeResourceGroup -o tsv)" \
  --query "[].{disco:name, cifrado:encryption.type, GB:diskSizeGB}" -o table

info "9. Puertos abiertos en el NSG de la subred"
az network nsg list -g "$(tf_out resource_group)" --query "[].securityRules[].{regla:name, puertos:destinationPortRanges, origen:sourceAddressPrefix, acceso:access}" -o table
