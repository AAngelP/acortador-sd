'use strict';

const mysql = require('mysql2/promise');
const { env, envInt } = require('./config');

// Conexión cifrada (TLS) hacia MySQL. MySQL 8.4 autentica con
// caching_sha2_password, que exige un canal cifrado para mandar la contraseña.
//   DB_SSL_MODE=require  (por defecto) cifra; acepta el certificado
//                        autofirmado que genera MySQL dentro del clúster.
//   DB_SSL_MODE=verify   cifra y además valida el certificado del servidor
//                        (para Azure Database for MySQL, que usa CA pública).
//   DB_SSL_MODE=off      sin cifrado (no recomendado).
function sslOptions() {
  const mode = env('DB_SSL_MODE', 'require').toLowerCase();
  if (mode === 'off') return undefined;
  if (mode === 'verify') return { rejectUnauthorized: true };
  return { rejectUnauthorized: false };
}

// Cada servicio se conecta con SU usuario y SU base de datos
// (database-per-service + menor privilegio).
function createPool() {
  return mysql.createPool({
    host: env('DB_HOST', 'localhost'),
    port: envInt('DB_PORT', 3306),
    database: env('DB_NAME'),
    user: env('DB_USER'),
    password: env('DB_PASSWORD'),
    waitForConnections: true,
    connectionLimit: envInt('DB_POOL_SIZE', 10),
    enableKeepAlive: true,
    timezone: 'Z', // todas las fechas se guardan y leen en UTC
    dateStrings: false,
    ssl: sslOptions(),
  });
}

async function pingDb(pool) {
  await pool.query('SELECT 1');
}

module.exports = { createPool, pingDb };
