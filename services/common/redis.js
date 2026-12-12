'use strict';

const Redis = require('ioredis');
const { env } = require('./config');
const log = require('./logger');

function createRedis() {
  const client = new Redis(env('REDIS_URL', 'redis://localhost:6379'), {
    password: process.env.REDIS_PASSWORD || undefined,
    // Si Redis no responde, falla rápido para que el servicio use la BD.
    maxRetriesPerRequest: 1,
    // Sin cola offline: si Redis está caído el comando falla al instante
    // y el servicio usa MySQL en lugar de quedarse esperando.
    enableOfflineQueue: false,
    connectTimeout: 2000,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });
  client.on('error', (err) => log.warn('error de Redis', { error: err.message }));
  client.on('ready', () => log.info('conectado a Redis'));
  return client;
}

async function pingRedis(client) {
  const res = await client.ping();
  if (res !== 'PONG') throw new Error('Redis no respondió PONG');
}

module.exports = { createRedis, pingRedis };
