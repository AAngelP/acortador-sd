output "resource_group" {
  value = azurerm_resource_group.rg.name
}

output "aks_name" {
  value = azurerm_kubernetes_cluster.aks.name
}

output "key_vault_name" {
  value = azurerm_key_vault.kv.name
}

output "tenant_id" {
  value = data.azurerm_client_config.current.tenant_id
}

output "kv_identity_client_id" {
  description = "Identidad del add-on de Key Vault (va en el SecretProviderClass)"
  value       = azurerm_kubernetes_cluster.aks.key_vault_secrets_provider[0].secret_identity[0].client_id
}

output "location" {
  value = azurerm_resource_group.rg.location
}

output "dns_label" {
  description = "Etiqueta DNS sugerida para la IP pública: <label>.<region>.cloudapp.azure.com"
  value       = local.name
}
