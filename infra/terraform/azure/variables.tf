variable "subscription_id" {
  description = "ID de la suscripción Azure for Students (az account show --query id -o tsv)"
  type        = string
}

variable "prefix" {
  description = "Prefijo corto para nombrar recursos (solo minúsculas y números)"
  type        = string
  default     = "acortador"
}

variable "location" {
  description = "Región PERMITIDA por tu suscripción (Azure Policy > 'Allowed resource deployment regions')"
  type        = string
  default     = "northcentralus"
}

variable "node_vm_size" {
  description = "Tamaño de los nodos: 2 vCPU y 4 GB mínimo. Verificado: Standard_B2als_v2 disponible en northcentralus"
  type        = string
  default     = "Standard_B2als_v2"
}

variable "node_count" {
  description = "Nodos del clúster. 2 nodos de 2 vCPU (cuota de la región: 6 vCPU)"
  type        = number
  default     = 2
}

variable "alert_email" {
  description = "Correo para las alertas de presupuesto"
  type        = string
}

variable "monthly_budget" {
  description = "Presupuesto mensual en USD para la alerta"
  type        = number
  default     = 30
}

variable "create_budget" {
  description = "Crear la alerta de presupuesto (ponlo en false si ya la tienes de la Práctica 1)"
  type        = bool
  default     = true
}

variable "admin_ip_cidrs" {
  description = "IPs autorizadas para usar kubectl (ej. [\"201.x.x.x/32\"]). Vacío = cualquier IP"
  type        = list(string)
  default     = []
}
