# Seguridad aplicada (Fase 5)

Para juntar la evidencia: `./scripts/security-evidence.sh > evidencia-seguridad.txt`

## 1. IAM con menor privilegio

| Identidad | Permiso | Alcance | Para qué |
|---|---|---|---|
| Quien ejecuta Terraform | Key Vault Secrets Officer | solo el Key Vault del proyecto | crear las contraseñas |
| Identidad administrada del add-on de Key Vault de AKS | **Key Vault Secrets User** (solo lectura) | solo ese Key Vault | que los pods lean sus secretos |
| Identidad del clúster AKS | Network Contributor | solo la subred de los nodos | crear el balanceador |
| Pods de la app | **ninguno** (`automountServiceAccountToken: false`) | — | no pueden hablar con la API de Kubernetes |

**Base de datos**: un usuario por microservicio.
- `shortener`: SELECT, INSERT y UPDATE solo en `urls_db.urls`.
- `redirect`: **solo SELECT** en `urls_db.urls`.
- `stats`: SELECT e INSERT solo en `stats_db.clicks` (no ve las URLs).

Así, si alguien compromete *redirect*, no puede modificar ni borrar datos.

## 2. Segmentación de red

- **VNet propia** `10.10.0.0/16` con la subred de nodos `10.10.1.0/24` y un **NSG** que solo permite 80/443 desde Internet.
- **Red de pods separada** (Azure CNI Overlay, `192.168.0.0/16`).
- **NetworkPolicies (Calico)** en `k8s/base/networkpolicies.yaml`, con *deny-all* por defecto:
  - Solo Traefik llega a los puertos HTTP de la app.
  - Solo los microservicios llegan a MySQL (3306) y Redis (6379).
  - Solo Prometheus (namespace `monitoring`) llega a `/metrics`.
  - Los microservicios solo pueden salir hacia MySQL, Redis y DNS.
- MySQL, Redis, Grafana y Prometheus **no tienen IP pública**. Grafana se consulta con `kubectl port-forward`.
- (Opcional) `admin_ip_cidrs` en Terraform limita quién puede usar la API de Kubernetes.

Prueba: `security-evidence.sh` lanza un pod cualquiera e intenta conectarse a MySQL. Debe salir **BLOQUEADO**.

## 3. Cifrado

- **En tránsito**: HTTPS con certificado de Let's Encrypt (cert-manager) en el Ingress.
- **En reposo**: los discos administrados de Azure (nodos y volúmenes de MySQL/Redis) se cifran con SSE usando llaves de la plataforma; Key Vault cifra los secretos.
- **Microservicios → MySQL: TLS siempre activo** (`services/common/db.js`, `DB_SSL_MODE=require`). Las contraseñas de la base nunca viajan en claro, ni siquiera dentro del clúster. Con Azure Database for MySQL se usaría `DB_SSL_MODE=verify` para validar además el certificado del servidor.

## 4. Secretos gestionados

- Las 6 contraseñas se generan al azar en Terraform y se guardan en **Azure Key Vault** (RBAC, *soft delete*).
- El **Secrets Store CSI Driver** las monta en los pods y las sincroniza a un Secret de Kubernetes. La rotación se revisa cada 2 minutos.
- No hay contraseñas en Git: `.env`, `terraform.tfvars` y el estado de Terraform están en `.gitignore`.

## 5. Hardening (evidencia)

| Control | Dónde |
|---|---|
| Contenedores **sin root** (`runAsNonRoot`, usuario 1000/101/999) | Deployments y StatefulSets |
| Sistema de archivos **de solo lectura** | `readOnlyRootFilesystem: true` en los servicios, frontend y Redis |
| Sin escalamiento de privilegios ni *capabilities* | `allowPrivilegeEscalation: false`, `capabilities.drop: [ALL]` |
| Perfil seccomp por defecto | `seccompProfile: RuntimeDefault` |
| Pod Security Admission `baseline` en el namespace | `k8s/base/namespace.yaml` |
| Límites de CPU/memoria en todos los pods | `resources` |
| Validación de entrada (solo http/https, ≤ 2048 caracteres, sin credenciales en la URL, sin bucles) | `services/shortener/src/validate.js` |
| Límite de peticiones (10 creaciones/min por IP, compartido en Redis) | `services/common/ratelimit.js` |
| Cabeceras de seguridad y sin `X-Powered-By` | `frontend/nginx.conf`, `common/server.js` |
| Imágenes mínimas (alpine) construidas en CI | `.github/workflows/ci.yml` |
| Alerta de presupuesto | Terraform `azurerm_consumption_budget_subscription` |

## Riesgos conocidos y mejoras

- MySQL corre como una sola instancia dentro del clúster. Mejora: Azure Database for MySQL con *private endpoint*.
- Las imágenes son públicas en ghcr.io (no contienen secretos). Mejora: registro privado + `imagePullSecret`.
- No hay WAF. Mejora: Azure Application Gateway con WAF (fuera del presupuesto de estudiante).
