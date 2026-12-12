# Arquitectura y decisiones por fase

## Problema y usuarios

Compartir enlaces largos es incómodo (redes sociales, carteles, mensajes). Un acortador genera un enlace corto y además permite saber **cuántas veces** y **desde dónde** se usó.

- **Usuario que publica**: crea enlaces y consulta sus estadísticas.
- **Visitante**: abre el enlace corto y espera llegar al destino rápido.

El tráfico es muy asimétrico: hay **muchas más redirecciones que creaciones** (decenas o cientos a uno). Por eso la redirección es la ruta crítica y se diseña para ser rápida, escalable y tolerante a fallos.

---

## F1 · Modelo de servicio y de despliegue

| Decisión | Elección | Justificación |
|---|---|---|
| Modelo de despliegue | Nube pública | Lo exige el proyecto; sin infraestructura propia |
| Modelo de servicio | **CaaS** (Kubernetes administrado, AKS) | El proveedor administra el plano de control; el equipo controla los contenedores. Es lo que pide F7 |
| Proveedor | **Azure (Azure for Students)** | AKS cobra $0 por el plano de control en el nivel *Free*; solo se pagan los nodos, y con los $100 de crédito alcanza. En AWS, EKS cobra el plano de control por hora (fuera de la capa gratuita) y las instancias t3.micro/t2.micro gratuitas (1 GB) no aguantan Kubernetes con Prometheus |
| Base de datos | MySQL 8.4 dentro del clúster (StatefulSet) | Azure for Students restringe servicios y regiones; dentro del clúster no depende de cuota extra. Alternativa documentada: Azure Database for MySQL Flexible Server (`DB_SSL_MODE=verify`) |
| Registro de imágenes | GitHub Container Registry | Gratis para imágenes públicas; Azure Container Registry cuesta ~5 USD/mes |

Restricciones de Azure for Students que condicionan el diseño: regiones permitidas por política (westus, centralus, canadacentral, northcentralus, eastus), **6 vCPU de cuota en la región** y pocos tamaños de VM visibles. La única combinación disponible fue **North Central US + Standard_B2als_v2** (2 vCPU, 4 GB), así que el clúster tiene 2 nodos de ese tamaño (4 vCPU). North Central US además es de las regiones más cercanas a México.

## F2 · SLA / SLOs

Ver [slos.md](slos.md). Resumen:

| SLI | SLO |
|---|---|
| Disponibilidad de redirecciones (respuestas no 5xx) | ≥ 99.5 % mensual |
| Latencia de redirección (p95, medida en el servicio) | < 100 ms |
| Latencia de creación (p95) | < 300 ms |
| Frescura de estadísticas | 99 % de los clics visibles en < 30 s |

Se miden con Prometheus (`k8s/monitoring/prometheusrule.yaml`) y se muestran en Grafana.

## F3 · Partición y elasticidad

**Partición funcional (database-per-service).** Hay dos bases lógicas:
- `urls_db.urls`: la escribe *shortener* y la lee *redirect*.
- `stats_db.clicks`: solo la usa *stats*.

Cada servicio entra con **su propio usuario** y solo con los permisos que necesita (ver `k8s/base/mysql/01-init.sh`).

**Partición horizontal de datos.** `stats_db.clicks` es la tabla que más crece (una fila por clic) y está particionada con `PARTITION BY KEY(code) PARTITIONS 4`. Como todas las consultas de un enlace filtran por `code`, MySQL lee **una sola partición** (*partition pruning*). Se comprueba con:

```sql
EXPLAIN SELECT COUNT(*) FROM stats_db.clicks WHERE code = 'aB3xY9k';
-- columna partitions: p2  (solo una)
```

**Replicación y caché.**
- Los servicios sin estado tienen 2+ réplicas repartidas entre nodos (`topologySpreadConstraints`).
- Redis guarda una copia de las URLs más usadas (cache-aside, TTL 24 h). Si Redis falla, *redirect* lee de MySQL.
- Los discos de Azure (LRS) guardan 3 copias síncronas dentro del centro de datos.
- Limitación reconocida: MySQL es una sola instancia. La mejora natural es Azure Database for MySQL con alta disponibilidad o una réplica de lectura para *redirect*.

**Elasticidad.** HorizontalPodAutoscaler por CPU (objetivo 60 %): redirect 2→6, shortener 2→4 y stats 2→3. El escalado de nodos (cluster autoscaler) no se habilitó: con 6 vCPU de cuota solo cabría un tercer nodo, y ese margen se reserva para las actualizaciones de AKS (que crean un nodo temporal).

**Comunicación asíncrona.** *redirect* no escribe en MySQL al redirigir. Publica el clic en un **Redis Stream** (`XADD`) y responde de inmediato. *stats* lo consume con un *consumer group*:
- Redis reparte los eventos entre las réplicas de stats, así que el consumo escala horizontalmente.
- `XACK` se hace solo después de guardar en MySQL (entrega *al menos una vez*).
- El `event_id` forma parte de la llave y se inserta con `INSERT IGNORE`, de modo que un reproceso no cuenta doble (*idempotencia*).
- Si una réplica muere, otra recupera sus pendientes con `XAUTOCLAIM`.

## F4 · Balanceo

Hay tres niveles:
1. **Azure Load Balancer** (capa 4) con IP pública reparte el tráfico entre las réplicas de Traefik (`externalTrafficPolicy: Local` conserva la IP real del cliente).
2. **Traefik** (Ingress, capa 7) enruta por ruta: `/api/urls` → shortener, `/api/stats` → stats, `/app` → frontend, `/` → redirect.
3. **Service de Kubernetes** reparte entre las réplicas *listas* de cada microservicio. Las sondas `readinessProbe` sacan del balanceo a los pods que no responden o que se están apagando.

Se eligió Traefik y no ingress-nginx porque el proyecto comunitario ingress-nginx se retiró en marzo de 2026 y ya no recibe parches de seguridad.

## F5 · Seguridad

Ver [seguridad.md](seguridad.md).

## F6 · Servicio web / API

API REST documentada con **OpenAPI 3** (`services/shortener/openapi.yaml`), servida con Swagger UI en `/docs`. Se despliega en contenedores (imágenes Docker sin root, construidas por GitHub Actions).

## F7 · Microservicios sobre Kubernetes con observabilidad

- 4 Deployments + 2 StatefulSets en AKS, configurados con Kustomize (base + overlays local/azure).
- **Observabilidad**: cada servicio expone `/metrics` (Prometheus) en un puerto interno, junto con `/healthz` y `/readyz`. kube-prometheus-stack recolecta métricas de servicios, pods y nodos; hay un dashboard propio en Grafana y alertas de SLO. Los logs se escriben en JSON (`kubectl logs`).
- **Resiliencia**: réplicas en nodos distintos, PodDisruptionBudgets, apagado ordenado (SIGTERM → deja de estar listo → termina las peticiones en curso), *fallback* a MySQL si Redis cae y reintentos en el consumidor de eventos.

## Flujo de una redirección

```mermaid
sequenceDiagram
  participant V as Visitante
  participant T as Traefik
  participant R as redirect
  participant C as Redis
  participant M as MySQL
  participant S as stats
  V->>T: GET /aB3xY9k
  T->>R: (réplica elegida por el Service)
  R->>C: GET url:aB3xY9k
  alt en caché
    C-->>R: https://destino
  else no está / Redis caído
    R->>M: SELECT long_url WHERE code=?
    M-->>R: https://destino
    R->>C: SET url:aB3xY9k (TTL 24 h)
  end
  R--)C: XADD clicks (asíncrono)
  R-->>V: 302 Location: https://destino
  S->>C: XREADGROUP (lote de 200)
  S->>M: INSERT IGNORE INTO clicks
  S->>C: XACK
```
