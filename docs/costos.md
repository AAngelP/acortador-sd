# Costos estimados

Estimación hecha con la **calculadora de precios de Azure** (https://azure.microsoft.com/pricing/calculator/), región **North Central US**, pago por uso, USD. Total de la calculadora: **$88.81/mes**. Exporten el Excel y el enlace de "Compartir" y anéxenlos al reporte.

| Producto (calculadora) | Configuración | Mensual 24/7 |
|---|---|---|
| Azure Kubernetes Service: administración del clúster | Estándar, "Sin acuerdo de nivel de servicio (gratis)" | $0.00 |
| AKS: nodos | 2 × B2als v2 (2 vCPU, 4 GB, $0.0376/h) × 730 h, Linux | $54.90 |
| AKS: discos del SO | 2 × SSD Premium P4 (32 GB) | $10.56 |
| Equilibrio de carga | Estándar, 5 reglas, 5 GB procesados | $18.28 |
| Direcciones IP | Estándar (ARM), 1 IP estática × 730 h | $3.65 |
| Managed Disks (MySQL y Redis, 8 GiB c/u) | SSD estándar, LRS, 2 discos E2 (8 GiB) + 100 unidades de transacción | $1.40 |
| Key Vault | 10 000 operaciones estándar | $0.03 |
| Ancho de banda | 10 GB de salida (primeros 100 GB gratis) | $0.00 |
| GitHub Container Registry | imágenes públicas | $0.00 |
| **Total encendido todo el mes** | | **$88.81** |

⚠️ Encendido 24/7 se consume casi todo el crédito de $100 de Azure for Students en un mes.

**Qué cobra aunque el clúster esté apagado** (`./scripts/cluster.sh stop`): balanceador, IP pública y discos, ≈ **$33.9/mes** (~$1.1/día). Con el clúster apagado solo dejan de cobrar las VMs de los nodos ($0.075/h por los dos).

## Escenario real de uso

Clúster encendido ~6 h al día durante 2 semanas (84 h), y destruido al terminar:

| Concepto | Cálculo | Costo |
|---|---|---|
| VMs de los nodos | 2 × $0.0376 × 84 h | $6.32 |
| Balanceador, IP, discos y Key Vault | $33.92/mes × 14/30 días | $15.83 |
| **Total por 2 semanas** | | **≈ $22** |

Si se dejara creado el mes completo con ese mismo uso: $33.92 + $6.32 ≈ **$40.2/mes**.

**Decisiones para ahorrar**
- Plano de control de AKS en el nivel gratuito (el nivel Estándar con SLA costaría ~$73/mes más).
- B2als v2 en lugar de B2s: más barata ($0.0376/h contra $0.0416/h) y la única disponible en la suscripción.
- Imágenes en GitHub Container Registry en lugar de Azure Container Registry (~$5/mes).
- Grafana y Prometheus dentro del clúster en lugar de Azure Monitor / Managed Grafana.
- Apagar el clúster fuera de las sesiones de trabajo y destruirlo al cerrar el semestre (`./scripts/99-destroy.sh`).

## Costos reales vs. estimados (llenar para el reporte)

En el portal: *Cost Management → Cost analysis*, filtrado por el grupo de recursos `rg-acortador-*`.

| Periodo | Estimado | Real | Diferencia y por qué |
|---|---|---|---|
| | | | |

## Comparación con AWS (para justificar F1)

| | Azure AKS (este proyecto) | AWS EKS |
|---|---|---|
| Plano de control | $0 (nivel Free) | ~$0.10/h ≈ $73/mes, no entra en la capa gratuita |
| Nodos gratis | No (se usan créditos) | t2/t3.micro (1 GB) gratis 12 meses, insuficiente para Kubernetes con Prometheus |
| Conclusión | Cabe en los $100 de crédito | Rebasa la capa gratuita desde el primer día |
