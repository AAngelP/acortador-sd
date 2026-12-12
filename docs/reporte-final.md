# Reporte final — plantilla (10–15 cuartillas)

> Estructura que pide la convocatoria. Reemplacen el texto entre [corchetes] y peguen sus capturas y mediciones reales.

## Portada
Proyecto integrador · Sistemas Distribuidos 7CV1 · ESCOM-IPN · Semestre 27/1
Equipo: [nombres y boletas] · Profesor: [nombre] · Repositorio: [URL]

## 1. Problema y usuarios (½–1 cuartilla)
[Ver docs/arquitectura.md § Problema y usuarios. Expliquen por qué la lectura domina la escritura.]

## 2. Arquitectura final y decisiones por fase (4–5 cuartillas)
- Diagrama final (README) y diagrama de secuencia de una redirección.
- F1 Modelo de servicio y despliegue: CaaS en AKS; comparación Azure vs. AWS.
- F2 SLOs: tabla de docs/slos.md.
- F3 Partición y elasticidad: database-per-service, `PARTITION BY KEY`, caché, HPA, Redis Streams. [Captura de `EXPLAIN` mostrando una sola partición.]
- F4 Balanceo: Azure LB → Traefik → Services. [Captura de `kubectl get svc,ingress -A`.]
- F5 Seguridad: resumen (detalle en §4).
- F6 API: OpenAPI y Swagger UI. [Captura de /docs.]
- F7 Microservicios y observabilidad. [Captura de `kubectl get pods -o wide` y del dashboard.]
- Qué cambió respecto a las fases anteriores y por qué.

## 3. SLOs y su cumplimiento medido (1 cuartilla)
[Tabla "Resultados medidos" de docs/slos.md con valores reales y capturas de Grafana.]

## 4. Seguridad aplicada (1–1½ cuartillas)
[Resumen de docs/seguridad.md + extractos de evidencia-seguridad.txt.]

## 5. Resultados de la prueba de carga y del failover (1½–2 cuartillas)
- Configuración de k6 (usuarios, duración, umbrales).
- Resumen de k6: req/s, p95, % de errores, umbrales ✓/✗.
- Gráficas de Grafana durante la prueba: req/s, p95, CPU, **réplicas del HPA** (de 2 a N).
- Failover: salida de `failover-demo.sh` (peticiones totales, fallidas, disponibilidad) y tiempo de recuperación de cada componente.
- Análisis: cuello de botella observado y qué cambiarían.

## 6. Costos reales vs. estimados (½–1 cuartilla)
[Tabla de docs/costos.md + captura de Cost Management + captura de la alerta de presupuesto.]

## 7. Conclusiones (½ cuartilla)
[Qué aprendieron, límites del diseño (MySQL único, cuota) y trabajo futuro.]

## 8. Uso de IA
| Herramienta | Para qué se usó | Qué revisó o modificó el equipo |
|---|---|---|
| [p. ej. Claude] | [generar la base del código, manifiestos y documentación] | [qué probaron, corrigieron y entendieron] |

## 9. Tabla de contribución individual
| Integrante | Contribuciones principales | Commits | % |
|---|---|---|---|
| | | | |

## Anexos
- Enlace al repositorio y a la bitácora (BITACORA.md).
- Salidas completas de k6 y de los scripts.
