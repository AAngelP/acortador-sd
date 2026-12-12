# SLOs y cómo se miden

Todos los SLI salen de métricas que exponen los propios servicios (`/metrics`) y que recolecta Prometheus cada 15 s.

| # | SLI | SLO | Consulta PromQL |
|---|---|---|---|
| 1 | Disponibilidad de redirecciones = respuestas no 5xx / total | **≥ 99.5 %** en 30 días (≈ 3.6 h de error permitidas al mes) | `1 - sum(rate(http_request_duration_seconds_count{service="redirect",status=~"5.."}[30d])) / sum(rate(http_request_duration_seconds_count{service="redirect"}[30d]))` |
| 2 | Latencia de redirección p95 | **< 100 ms** | `histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket{service="redirect"}[5m])))` |
| 3 | Latencia de creación p95 | **< 300 ms** | igual, con `service="shortener", route="/api/urls"` |
| 4 | Frescura de estadísticas: retraso entre el clic y su registro | **p99 < 30 s** | `histogram_quantile(0.99, sum by (le) (rate(click_processing_delay_seconds_bucket[5m])))` |
| 5 | Eficiencia de caché (indicador, no SLO) | > 90 % de aciertos | `sum(rate(cache_lookups_total{result="hit"}[5m])) / sum(rate(cache_lookups_total[5m]))` |

**Por qué estos valores**
- 99.5 % es alcanzable con 2 nodos y una sola instancia de MySQL. Un 99.9 % exigiría una base de datos con alta disponibilidad.
- 100 ms en el servicio deja margen para la latencia de red del usuario (México → región de Azure ≈ 40–80 ms) sin que la redirección se sienta lenta.
- Las estadísticas no necesitan ser instantáneas; 30 s permite procesar por lotes.

**Presupuesto de error.** Si en una ventana se consume el presupuesto (por ejemplo, más de 0.5 % de errores), se congelan los cambios y se prioriza la confiabilidad.

**Alertas configuradas** (`k8s/monitoring/prometheusrule.yaml`): RedireccionesConErrores, RedireccionesLentas, CreacionLenta, EstadisticasAtrasadas, ServicioSinReplicas.

## Resultados medidos (llenar después de la prueba de carga)

| SLI | Objetivo | Medido | ¿Cumple? | Evidencia |
|---|---|---|---|---|
| Disponibilidad redirect | ≥ 99.5 % | | | captura de Grafana + salida de k6 |
| p95 redirect | < 100 ms | | | |
| p95 creación | < 300 ms | | | |
| Retraso de estadísticas p99 | < 30 s | | | |
| Disponibilidad durante el failover | ≥ 99.5 % | | | salida de `failover-demo.sh` |
