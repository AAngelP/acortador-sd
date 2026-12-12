#!/bin/bash
# Se ejecuta UNA sola vez, cuando el volumen de MySQL está vacío
# (docker-entrypoint-initdb.d). Crea dos bases de datos (una por dominio)
# y un usuario por microservicio con el MÍNIMO privilegio necesario.
set -eo pipefail

: "${SHORTENER_DB_PASSWORD:?falta SHORTENER_DB_PASSWORD}"
: "${REDIRECT_DB_PASSWORD:?falta REDIRECT_DB_PASSWORD}"
: "${STATS_DB_PASSWORD:?falta STATS_DB_PASSWORD}"

mysql -uroot -p"${MYSQL_ROOT_PASSWORD}" <<SQL
-- ===================== urls_db (dueño: shortener) =====================
CREATE DATABASE IF NOT EXISTS urls_db CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS urls_db.urls (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code        VARCHAR(16)  NULL,
  long_url    VARCHAR(2048) NOT NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_urls_code (code)
) ENGINE=InnoDB;

-- ===================== stats_db (dueño: stats) =====================
CREATE DATABASE IF NOT EXISTS stats_db CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- Tabla PARTICIONADA por hash del código (PARTITION BY KEY).
-- Todas las consultas de un enlace filtran por code, así que MySQL lee
-- una sola partición (partition pruning). La llave incluye code porque
-- MySQL exige que la columna de partición forme parte de toda llave única.
-- event_id es el id del evento en Redis Streams: INSERT IGNORE evita
-- contar dos veces un clic si un evento se reprocesa.
CREATE TABLE IF NOT EXISTS stats_db.clicks (
  event_id       VARCHAR(32)  NOT NULL,
  code           VARCHAR(16)  NOT NULL,
  clicked_at     DATETIME(3)  NOT NULL,
  referrer_host  VARCHAR(100) NOT NULL DEFAULT '(directo)',
  ua_family      VARCHAR(20)  NOT NULL DEFAULT 'Desconocido',
  PRIMARY KEY (event_id, code),
  KEY idx_code_time (code, clicked_at)
) ENGINE=InnoDB
  PARTITION BY KEY (code) PARTITIONS 4;

-- ===================== Usuarios con menor privilegio =====================
-- shortener: crea URLs (INSERT) y asigna el código (UPDATE) en urls_db
CREATE USER IF NOT EXISTS 'shortener'@'%' IDENTIFIED BY '${SHORTENER_DB_PASSWORD}';
GRANT SELECT, INSERT, UPDATE ON urls_db.urls TO 'shortener'@'%';

-- redirect: SOLO lectura de urls_db.urls
CREATE USER IF NOT EXISTS 'redirect'@'%' IDENTIFIED BY '${REDIRECT_DB_PASSWORD}';
GRANT SELECT ON urls_db.urls TO 'redirect'@'%';

-- stats: lee y escribe solo en stats_db.clicks (no ve urls_db)
CREATE USER IF NOT EXISTS 'stats'@'%' IDENTIFIED BY '${STATS_DB_PASSWORD}';
GRANT SELECT, INSERT ON stats_db.clicks TO 'stats'@'%';

FLUSH PRIVILEGES;
SQL

echo "Inicialización de bases de datos terminada"
