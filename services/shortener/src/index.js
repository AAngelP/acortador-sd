'use strict';

const path = require('node:path');
// hashids publica el constructor como export por defecto
const hashidsModule = require('hashids');

const Hashids = hashidsModule.default || hashidsModule;
const { env, envInt } = require('../../common/config');
const { createPool, pingDb } = require('../../common/db');
const { createRedis, pingRedis } = require('../../common/redis');
const { createApp, start } = require('../../common/server');
const { rateLimit } = require('../../common/ratelimit');
const { client: prom, register } = require('../../common/metrics');
const log = require('../../common/logger');
const { validateUrl, isValidCode } = require('./validate');

const PUBLIC_BASE_URL = env('PUBLIC_BASE_URL', 'http://localhost:8080').replace(/\/$/, '');
const CACHE_TTL = envInt('CACHE_TTL_SECONDS', 86400);
const hashids = new Hashids(env('HASHIDS_SALT'), 7);
const blockedHosts = [new URL(PUBLIC_BASE_URL).hostname.toLowerCase()];

const pool = createPool();
const redis = createRedis();

const urlsCreated = new prom.Counter({
  name: 'urls_created_total',
  help: 'URLs cortas creadas',
  registers: [register],
});

const app = createApp();

function toDto(row) {
  return {
    code: row.code,
    shortUrl: `${PUBLIC_BASE_URL}/${row.code}`,
    longUrl: row.long_url,
    createdAt: row.created_at,
  };
}

// Crear una URL corta.
// 1) se inserta la URL larga y MySQL asigna un id
// 2) el id se convierte en código con Hashids (único porque el id es único)
// 3) se guarda el código y se precarga la caché de Redis
app.post(
  '/api/urls',
  rateLimit(redis, {
    prefix: 'create',
    limit: envInt('CREATE_LIMIT_PER_MINUTE', 10),
    windowSec: 60,
  }),
  async (req, res, next) => {
    try {
      const result = validateUrl(req.body && req.body.url, { blockedHosts });
      if (!result.ok) return res.status(400).json({ error: result.error });

      const [insert] = await pool.execute('INSERT INTO urls (long_url) VALUES (?)', [result.url]);
      const code = hashids.encode(insert.insertId);
      await pool.execute('UPDATE urls SET code = ? WHERE id = ?', [code, insert.insertId]);

      redis.set(`url:${code}`, result.url, 'EX', CACHE_TTL).catch((err) =>
        log.warn('no se pudo precargar la caché', { error: err.message }),
      );
      urlsCreated.inc();
      log.info('url creada', { code });

      return res.status(201).json(toDto({ code, long_url: result.url, created_at: new Date() }));
    } catch (err) {
      return next(err);
    }
  },
);

// Listado de las URLs más recientes (para el panel web).
app.get('/api/urls', async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 50);
    const [rows] = await pool.query(
      'SELECT code, long_url, created_at FROM urls WHERE code IS NOT NULL ORDER BY id DESC LIMIT ?',
      [limit],
    );
    return res.json(rows.map(toDto));
  } catch (err) {
    return next(err);
  }
});

// Detalle de una URL corta.
app.get('/api/urls/:code', async (req, res, next) => {
  try {
    const { code } = req.params;
    if (!isValidCode(code)) return res.status(400).json({ error: 'Código inválido' });
    const [rows] = await pool.execute(
      'SELECT code, long_url, created_at FROM urls WHERE code = ? LIMIT 1',
      [code],
    );
    if (rows.length === 0) return res.status(404).json({ error: 'No existe esa URL corta' });
    return res.json(toDto(rows[0]));
  } catch (err) {
    return next(err);
  }
});

// Documentación OpenAPI (Swagger UI se carga desde un CDN).
app.get('/api/openapi.yaml', (_req, res) => {
  res.type('application/yaml').sendFile(path.join(__dirname, '..', 'openapi.yaml'));
});
app.get('/docs', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>API · Acortador SD</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: '/api/openapi.yaml', dom_id: '#ui' });</script>
</body></html>`);
});

start({
  app,
  readinessChecks: [() => pingDb(pool)],
  onShutdown: async () => {
    await pool.end();
    redis.disconnect();
  },
});

// Redis no es obligatorio para estar "listo" (si falla, se sigue creando
// en MySQL), pero sí se reporta en el log al arrancar.
pingRedis(redis).catch((err) => log.warn('Redis no disponible al arrancar', { error: err.message }));
