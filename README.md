# Acortador de URLs con estadísticas · Proyecto integrador SD 7CV1

Acortador de enlaces construido como **sistema distribuido en microservicios sobre Kubernetes (Azure AKS)**, con caché, cola de eventos, autoescalado, observabilidad (Prometheus + Grafana), secretos en Azure Key Vault, segmentación de red, TLS y pruebas de carga y de failover.

**Instituto Politécnico Nacional · Escuela Superior de Cómputo**

| | |
|---|---|
| Carrera | Ingeniería en Sistemas Computacionales |
| Academia / Unidad de aprendizaje | Sistemas Distribuidos |
| Equipo | 11 |
| Alumnos | Ángel Pérez Alejandro<br>Santos Garduño Hugo<br>Peña Reyes Óscar Yishaq |
| Grupo | 7CV1 |
| Plan de estudios | 2020 |
| Fecha | 11/12/2026 |
| Profesor | Ojeda Santillán Rodrigo |

> Tema 3 de la convocatoria: *Acortador de URLs con estadísticas de uso*.

![Panel web desplegado en Azure: creación de enlaces, clics totales, enlaces recientes y más visitados](docs/img/07-panel-web.png)
*Panel web funcionando en AKS: https://acortador-963m0.northcentralus.cloudapp.azure.com/app/*

## Arquitectura

```mermaid
flowchart LR
  U[Usuario] -->|HTTPS| LB[Azure Load Balancer<br/>IP pública + DNS]
  LB --> T[Traefik Ingress<br/>2 réplicas]
  T -->|/app| F[frontend<br/>nginx]
  T -->|/api/urls, /docs| S[shortener<br/>2-4 réplicas]
  T -->|/:code| R[redirect<br/>2-6 réplicas]
  T -->|/api/stats| ST[stats<br/>2-3 réplicas]
  S -->|INSERT/UPDATE| DBU[(MySQL<br/>urls_db)]
  R -->|SELECT| DBU
  S -->|precarga caché| RD[(Redis<br/>caché + Streams)]
  R -->|1. caché| RD
  R -->|2. XADD clic| RD
  RD -->|XREADGROUP| ST
  ST -->|INSERT IGNORE| DBS[(MySQL<br/>stats_db particionada)]
  P[Prometheus] -.->|/metrics :9464| S & R & ST
  G[Grafana] -.-> P
  KV[Azure Key Vault] -.->|CSI driver| S & R & ST & DBU & RD
```

| Servicio | Responsabilidad | Escala con |
|---|---|---|
| **shortener** | Valida la URL, genera el código (Hashids sobre el id), guarda y precarga caché | HPA 2–4 |
| **redirect** | Ruta crítica: Redis → MySQL, responde 302 y publica el clic en Redis Streams **sin esperar** | HPA 2–6 |
| **stats** | Consume clics (consumer group), los guarda en una tabla particionada y expone estadísticas | HPA 2–3 |
| **frontend** | Panel web (crear enlaces, top, gráficas por día, origen, navegador) | 2 réplicas |
| **MySQL / Redis** | Persistencia (2 bases, 1 usuario por servicio) / caché + cola | StatefulSet |

Las decisiones de cada fase (F1–F7) están en [docs/arquitectura.md](docs/arquitectura.md).

## Estructura

```
services/            código de los microservicios (Node.js 22 + Express)
  common/            config, logs JSON, MySQL, Redis, métricas, apagado ordenado, rate limit
  shortener/ redirect/ stats/ frontend/
k8s/
  base/              Deployments, Services, HPA, PDB, NetworkPolicies, Ingress, MySQL, Redis
  overlays/local/    para probar en Docker Desktop / kind (secretos de prueba)
  overlays/azure/    plantillas para AKS (Key Vault, TLS, imágenes de ghcr.io)
  monitoring/        ServiceMonitor, alertas de SLO, dashboard de Grafana
  loadtest/          prueba de carga k6 (Job)
  addons/            valores de Helm (Traefik, kube-prometheus-stack, cert-manager)
infra/terraform/azure/   AKS, VNet, NSG, Key Vault, contraseñas, alerta de presupuesto
scripts/             despliegue, demo de failover, prueba de carga, evidencia de seguridad
docs/                arquitectura, SLOs, seguridad, costos, guion de demo, plantilla del reporte
```

---

## 1. Correrlo en tu computadora (sin gastar créditos)

Requisitos: Docker Desktop.

```bash
cp .env.example .env          # cambia las contraseñas (solo letras y números)
docker compose up --build
```

- Panel: http://localhost:8080/app/
- API (Swagger): http://localhost:8080/docs
- Prueba rápida: `./scripts/smoke-test.sh http://localhost:8080`
- Pruebas unitarias: `npm install && npm test`

### (Opcional) Kubernetes local

Con el Kubernetes de Docker Desktop activado:

```bash
docker compose build
helm repo add traefik https://traefik.github.io/charts
helm install traefik traefik/traefik -n traefik --create-namespace
kubectl apply -k k8s/overlays/local
kubectl get pods -n acortador -w          # espera a que todo esté Running
# Panel en http://localhost/app/
```

---

## 2. Desplegar en Azure (Azure for Students)

Todo se hace desde **Azure Cloud Shell** (portal.azure.com → icono `>_` → Bash), que ya trae `az`, `terraform`, `kubectl`, `helm` y `git`.

### 2.0 Antes de empezar

1. **Revisa tus regiones permitidas y tu cuota.** Azure for Students limita las regiones, los tamaños de VM y la cuota de vCPU (en la nuestra: 6 vCPU por región). El proyecto usa **2 nodos de 2 vCPU**.
   ```bash
   git clone https://github.com/<su-org>/<su-repo>.git && cd <su-repo>
   ./scripts/00-check-azure.sh northcentralus Standard_B2als_v2
   ```
   En nuestra suscripción las regiones permitidas son westus, centralus, canadacentral, northcentralus y eastus; la única combinación disponible fue **northcentralus + Standard_B2als_v2** (cuota: 6 vCPU totales en la región).
2. **Publica las imágenes.** Haz push a `main` en GitHub: el workflow `.github/workflows/ci.yml` corre las pruebas y sube las 4 imágenes a `ghcr.io/<usuario>/acortador-*`.
   Después, en GitHub → tu perfil → *Packages* → cada `acortador-*` → *Package settings* → **Change visibility → Public** (si no, AKS no puede descargarlas).

### 2.1 Infraestructura (Terraform, ~10 min)

```bash
cp infra/terraform/azure/terraform.tfvars.example infra/terraform/azure/terraform.tfvars
nano infra/terraform/azure/terraform.tfvars      # subscription_id, región, correo
./scripts/01-infra.sh
```

Crea: grupo de recursos, VNet + subred + NSG, AKS (plano de control gratis, Calico), Key Vault con las 6 contraseñas generadas al azar, permisos RBAC mínimos y la **alerta de presupuesto**.

> Si `terraform apply` falla en `azurerm_key_vault_secret` por permisos, espera un minuto y vuelve a correr el script (los roles tardan en propagarse).

**Evidencia del despliegue**

![Cloud Shell: clonado del repositorio y preparación de terraform.tfvars](docs/img/01-cloudshell-clone.png)
*Clonado del repositorio en Azure Cloud Shell y creación de `terraform.tfvars` (el ID de la suscripción está difuminado).*

![terraform init descargando los proveedores azurerm, random y time](docs/img/02-terraform-init.png)
*`./scripts/01-infra.sh`: `terraform init` descarga los proveedores.*

![Los 2 nodos de AKS en estado Ready y el dominio público asignado](docs/img/03-nodos-ready.png)
*Resultado: 2 nodos `Standard_B2als_v2` en estado **Ready** (Kubernetes 1.36) y el dominio público de la aplicación.*

### 2.2 Componentes del clúster (~8 min)

```bash
./scripts/02-install-addons.sh tu-correo@alumno.ipn.mx
```

Instala Prometheus + Grafana, Traefik (crea la IP pública con el nombre `<etiqueta>.<región>.cloudapp.azure.com`) y cert-manager (TLS con Let's Encrypt).

![Instalación de kube-prometheus-stack con Helm](docs/img/04-addons-traefik.png)
*Instalación de los componentes con Helm. Durante el despliegue se ajustaron los valores de Traefik a la versión nueva de su chart (ya corregido en `k8s/addons/traefik-values.yaml`).*

![Service de Traefik tipo LoadBalancer con IP pública y el dominio listo](docs/img/05-ip-publica-deploy.png)
*Traefik recibe la IP pública del Azure Load Balancer y comienza el despliegue de la aplicación.*

### 2.3 La aplicación

```bash
./scripts/03-deploy-app.sh <tu-usuario-de-github>
./scripts/smoke-test.sh https://<etiqueta>.<región>.cloudapp.azure.com
```

![Prueba de punta a punta: creación, redirección 302, 404, validación 400 y estadísticas](docs/img/06-smoke-test.png)
*Prueba de punta a punta en Azure: crea la URL corta, redirige con **302**, responde **404** a un código inexistente, rechaza una URL inválida con **400** y registra el clic en estadísticas.*

### 2.4 Observabilidad

```bash
kubectl port-forward -n monitoring svc/kps-grafana 3000:80
# En Cloud Shell usa "Web preview" en el puerto 3000. Usuario admin; contraseña:
kubectl get secret -n monitoring kps-grafana -o jsonpath='{.data.admin-password}' | base64 -d
```

Dashboard: **Acortador SD · 7CV1** (SLOs, req/s, p95, errores, réplicas del HPA, CPU, caché, clics pendientes).

### 2.5 Pruebas de resiliencia (para la demo)

```bash
./scripts/load-test.sh 60          # k6: 60 usuarios virtuales; mira el HPA escalar
./scripts/failover-demo.sh         # mata réplicas y Redis con tráfico en vivo
./scripts/security-evidence.sh > evidencia-seguridad.txt
```

### 2.6 Cuidar los créditos

```bash
./scripts/cluster.sh stop      # al terminar de trabajar (apaga los nodos)
./scripts/cluster.sh start     # antes de trabajar / de la demo (~5 min)
./scripts/99-destroy.sh        # al cerrar el semestre: borra todo
```

Detalle de costos en [docs/costos.md](docs/costos.md).

---

## Qué cubre cada criterio de la rúbrica

| Criterio | Dónde está |
|---|---|
| Arquitectura y decisiones F1–F4 (20) | [docs/arquitectura.md](docs/arquitectura.md), [docs/slos.md](docs/slos.md), particionamiento en `k8s/base/mysql/01-init.sh`, HPA + LB + Ingress en `k8s/` |
| Seguridad F5 (15) | [docs/seguridad.md](docs/seguridad.md), `infra/terraform/azure/main.tf` (Key Vault, RBAC, NSG), `k8s/base/networkpolicies.yaml`, `scripts/security-evidence.sh` |
| Microservicios en Kubernetes con observabilidad F7 (25) | `services/`, `k8s/base/`, `k8s/monitoring/` |
| Escalabilidad y resiliencia (15) | `k8s/loadtest/k6.js`, `scripts/load-test.sh`, `scripts/failover-demo.sh` |
| API REST documentada F6 | `services/shortener/openapi.yaml`, servida en `/docs` |
| Reproducibilidad / IaC (extra) | Terraform + scripts + este README |
| Costos | [docs/costos.md](docs/costos.md) |



