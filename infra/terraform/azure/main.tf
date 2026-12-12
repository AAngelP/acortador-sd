data "azurerm_client_config" "current" {}

resource "random_string" "suffix" {
  length  = 5
  special = false
  upper   = false
}

locals {
  name = "${var.prefix}-${random_string.suffix.result}"
  tags = {
    proyecto = "acortador-sd"
    materia  = "sistemas-distribuidos-7cv1"
  }
}

resource "azurerm_resource_group" "rg" {
  name     = "rg-${local.name}"
  location = var.location
  tags     = local.tags
}

# ---------------------------------------------------------------------------
# Red: VNet propia con una subred solo para los nodos de AKS.
# Los pods usan otra red (overlay) y Calico aplica las NetworkPolicies.
# ---------------------------------------------------------------------------
resource "azurerm_virtual_network" "vnet" {
  name                = "vnet-${local.name}"
  location            = azurerm_resource_group.rg.location
  resource_group_name = azurerm_resource_group.rg.name
  address_space       = ["10.10.0.0/16"]
  tags                = local.tags
}

resource "azurerm_subnet" "aks_nodes" {
  name                 = "snet-aks-nodes"
  resource_group_name  = azurerm_resource_group.rg.name
  virtual_network_name = azurerm_virtual_network.vnet.name
  address_prefixes     = ["10.10.1.0/24"]
}

# NSG de la subred: solo HTTP/HTTPS desde Internet (el resto lo bloquea la
# regla por defecto DenyAllInBound de Azure).
resource "azurerm_network_security_group" "aks_nodes" {
  name                = "nsg-aks-nodes-${local.name}"
  location            = azurerm_resource_group.rg.location
  resource_group_name = azurerm_resource_group.rg.name
  tags                = local.tags

  security_rule {
    name                       = "permitir-web"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_ranges    = ["80", "443"]
    source_address_prefix      = "Internet"
    destination_address_prefix = "*"
  }
}

resource "azurerm_subnet_network_security_group_association" "aks_nodes" {
  subnet_id                 = azurerm_subnet.aks_nodes.id
  network_security_group_id = azurerm_network_security_group.aks_nodes.id
}

# ---------------------------------------------------------------------------
# Clúster AKS (plano de control gratis con sku_tier = "Free")
# ---------------------------------------------------------------------------
resource "azurerm_kubernetes_cluster" "aks" {
  name                = "aks-${local.name}"
  location            = azurerm_resource_group.rg.location
  resource_group_name = azurerm_resource_group.rg.name
  dns_prefix          = local.name
  sku_tier            = "Free"
  tags                = local.tags

  default_node_pool {
    name                        = "system"
    vm_size                     = var.node_vm_size
    node_count                  = var.node_count
    vnet_subnet_id              = azurerm_subnet.aks_nodes.id
    os_disk_size_gb             = 30
    temporary_name_for_rotation = "tmppool"
    # OJO: con 6 vCPU de cuota apenas cabe el nodo extra que AKS crea al
    # actualizar la versión de Kubernetes. No actualicen durante el semestre.
  }

  identity {
    type = "SystemAssigned"
  }

  network_profile {
    network_plugin      = "azure"
    network_plugin_mode = "overlay"
    network_policy      = "calico"
    pod_cidr            = "192.168.0.0/16"
    service_cidr        = "10.20.0.0/16"
    dns_service_ip      = "10.20.0.10"
    load_balancer_sku   = "standard"
  }

  # Restringe quién puede hablar con la API de Kubernetes (opcional)
  dynamic "api_server_access_profile" {
    for_each = length(var.admin_ip_cidrs) > 0 ? [1] : []
    content {
      authorized_ip_ranges = var.admin_ip_cidrs
    }
  }

  # Add-on de Secrets Store CSI Driver para Azure Key Vault
  key_vault_secrets_provider {
    secret_rotation_enabled  = true
    secret_rotation_interval = "2m"
  }

  role_based_access_control_enabled = true
}

# AKS necesita permiso sobre la subred que le dimos
resource "azurerm_role_assignment" "aks_network" {
  scope                = azurerm_subnet.aks_nodes.id
  role_definition_name = "Network Contributor"
  principal_id         = azurerm_kubernetes_cluster.aks.identity[0].principal_id
}

# ---------------------------------------------------------------------------
# Key Vault: aquí viven TODAS las contraseñas. Acceso por RBAC:
#   - tú (quien corre terraform): Secrets Officer (crear/leer)
#   - identidad del add-on de AKS: Secrets User (solo leer)  <- menor privilegio
# ---------------------------------------------------------------------------
resource "azurerm_key_vault" "kv" {
  name                       = "kv-${replace(local.name, "-", "")}"
  location                   = azurerm_resource_group.rg.location
  resource_group_name        = azurerm_resource_group.rg.name
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "standard"
  enable_rbac_authorization  = true
  soft_delete_retention_days = 7
  purge_protection_enabled   = false
  tags                       = local.tags
}

resource "azurerm_role_assignment" "kv_admin" {
  scope                = azurerm_key_vault.kv.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_role_assignment" "kv_aks_reader" {
  scope                = azurerm_key_vault.kv.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_kubernetes_cluster.aks.key_vault_secrets_provider[0].secret_identity[0].object_id
}

# Los permisos RBAC tardan un poco en propagarse
resource "time_sleep" "wait_rbac" {
  depends_on      = [azurerm_role_assignment.kv_admin]
  create_duration = "60s"
}

# Contraseñas aleatorias (solo letras y números para evitar problemas de escape)
resource "random_password" "secrets" {
  for_each = toset([
    "mysql-root-password",
    "shortener-db-password",
    "redirect-db-password",
    "stats-db-password",
    "redis-password",
    "hashids-salt",
  ])
  length  = 24
  special = false
}

resource "azurerm_key_vault_secret" "secrets" {
  for_each     = random_password.secrets
  name         = each.key
  value        = each.value.result
  key_vault_id = azurerm_key_vault.kv.id
  depends_on   = [time_sleep.wait_rbac]
}

# ---------------------------------------------------------------------------
# Alerta de presupuesto (obligatoria según la convocatoria)
# ---------------------------------------------------------------------------
resource "azurerm_consumption_budget_subscription" "budget" {
  count           = var.create_budget ? 1 : 0
  name            = "presupuesto-${local.name}"
  subscription_id = "/subscriptions/${var.subscription_id}"
  amount          = var.monthly_budget
  time_grain      = "Monthly"

  time_period {
    start_date = formatdate("YYYY-MM-01'T'00:00:00Z", timestamp())
  }

  notification {
    enabled        = true
    threshold      = 50
    operator       = "GreaterThan"
    threshold_type = "Actual"
    contact_emails = [var.alert_email]
  }

  notification {
    enabled        = true
    threshold      = 80
    operator       = "GreaterThan"
    threshold_type = "Actual"
    contact_emails = [var.alert_email]
  }

  notification {
    enabled        = true
    threshold      = 100
    operator       = "GreaterThan"
    threshold_type = "Forecasted"
    contact_emails = [var.alert_email]
  }

  lifecycle {
    ignore_changes = [time_period]
  }
}
