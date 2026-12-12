# Bitácora del proyecto

> La convocatoria revisa el historial de Git: cada integrante debe tener commits significativos. Registren aquí cada sesión de trabajo (fecha, quién, qué y problemas encontrados).

| Fecha | Integrante(s) | Actividad | Resultado / problemas | Commit(s) |
|---|---|---|---|---|
| AAAA-MM-DD | | Creación del repositorio, README | | |
| | | Microservicios shortener / redirect / stats | | |
| | | docker compose y pruebas locales | | |
| | | Terraform: AKS, Key Vault, presupuesto | | |
| | | Traefik, cert-manager, Prometheus/Grafana | | |
| | | Despliegue en AKS | | |
| | | NetworkPolicies y evidencia de seguridad | | |
| | | Prueba de carga k6 y ajustes del HPA | | |
| | | Demo de failover | | |
| | | Reporte final y presentación | | |

## Reparto sugerido (para que todos tengan commits propios)

| Integrante | Área | Archivos |
|---|---|---|
| 1 | Backend: creación y redirección | `services/shortener`, `services/redirect`, `services/common` |
| 2 | Estadísticas y datos | `services/stats`, `k8s/base/mysql`, `k8s/base/redis.yaml` |
| 3 | Infraestructura y seguridad | `infra/terraform`, `k8s/base/networkpolicies.yaml`, `k8s/overlays/azure`, `docs/seguridad.md` |
| 4 | Observabilidad, pruebas y frontend | `k8s/monitoring`, `k8s/loadtest`, `services/frontend`, `scripts/`, `docs/slos.md` |
