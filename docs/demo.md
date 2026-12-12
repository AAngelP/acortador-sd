# Guion de la demo y de la exposición (12 min)

## Antes (30 min antes)

- [ ] `./scripts/cluster.sh start` y esperar a que los nodos estén `Ready` (~5 min)
- [ ] `kubectl get pods -A`: todo `Running`
- [ ] `./scripts/smoke-test.sh https://<dominio>`
- [ ] Crear 5–10 enlaces reales y abrirlos desde varios celulares/navegadores (así las gráficas tienen datos)
- [ ] Terminal 1: `kubectl port-forward -n monitoring svc/kps-grafana 3000:80`, con Grafana abierto en el dashboard
- [ ] Terminal 2: `kubectl get hpa -n acortador -w`
- [ ] Terminal 3: `kubectl get pods -n acortador -o wide -w`
- [ ] Plan B si falla Internet o Azure: video grabado de la demo + `docker compose up` en una laptop

## Exposición

| Min | Quién | Qué |
|---|---|---|
| 0–1 | Integrante 1 | Problema y usuarios; por qué un acortador es un buen caso de sistema distribuido (lectura ≫ escritura) |
| 1–3 | Integrante 1 | Arquitectura (diagrama del README): microservicios, caché, cola asíncrona, particionamiento |
| 3–4 | Integrante 2 | F1–F2: por qué Azure/AKS, SLOs |
| 4–5 | Integrante 2 | Seguridad: Key Vault, RBAC, NetworkPolicies (mostrar `BLOQUEADO`), TLS, usuarios de MySQL |
| 5–7 | Integrante 3 | **Demo funcional**: crear enlace en el panel → abrirlo desde un celular → ver la estadística |
| 7–9 | Integrante 3 | **Prueba de carga**: `./scripts/load-test.sh 60`; en Grafana suben req/s y CPU y el HPA crea réplicas |
| 9–11 | Integrante 4 | **Failover en vivo**: `./scripts/failover-demo.sh`; los pods se recrean y la disponibilidad se mantiene |
| 11–12 | Integrante 4 | Resultados vs. SLOs, costos reales, uso de IA, conclusiones |

## Preguntas individuales probables (cada quien debe poder responderlas)

1. ¿Qué pasa si se cae Redis? → redirect lee de MySQL; se pierden los clics de ese lapso (métrica `click_events_total{result="dropped"}`). El rate limit deja pasar las peticiones (*fail-open*).
2. ¿Cómo garantizan que un código es único? → Se genera con Hashids a partir del `id` autoincremental de MySQL, que es único; además hay un índice `UNIQUE`.
3. ¿Por qué el clic se registra de forma asíncrona? → Para que la redirección no espere una escritura en MySQL y para absorber picos. La cola es un Redis Stream.
4. ¿Qué pasa si una réplica de stats muere a la mitad de un lote? → Los eventos no confirmados se quedan pendientes; otra réplica los reclama con `XAUTOCLAIM`, y `INSERT IGNORE` sobre `event_id` evita duplicados.
5. ¿Cómo está particionada la tabla? → `PARTITION BY KEY(code)` en 4 particiones; las consultas por código solo leen una (`EXPLAIN`).
6. ¿Qué hace el HPA y con qué métrica? → Ajusta el número de réplicas según la CPU (objetivo 60 %), usando metrics-server.
7. ¿Qué es readiness vs. liveness? → Readiness decide si el pod recibe tráfico; liveness, si hay que reiniciarlo.
8. ¿Cómo llegan las contraseñas al pod? → Key Vault → CSI driver (identidad administrada con rol de solo lectura) → Secret → variable de entorno.
9. ¿Por qué no hay autoescalado de nodos? → La cuota de la región es de 6 vCPU: con 2 nodos usamos 4 y el margen se reserva para el nodo temporal que AKS crea al actualizarse.
10. ¿Cuál es el punto único de falla? → MySQL (una instancia). Mejora: base administrada con HA.

**Regla de oro de la convocatoria:** cada integrante debe poder explicar y modificar en vivo cualquier archivo. Ensayen cambios pequeños, por ejemplo subir `CREATE_LIMIT_PER_MINUTE` en `k8s/base/config.yaml`, aplicar y reiniciar con `kubectl rollout restart deployment/shortener -n acortador`.
