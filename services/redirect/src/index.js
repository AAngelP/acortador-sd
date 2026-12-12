'use strict';

const { env, envInt } = require('../../common/config');
const { createPool, pingDb } = require('../../common/db');
const { createRedis } = require('../../common/redis');
const { createApp, start } = require('../../common/server');
const { client: prom, register } = require('../../common/metrics');
const log = require('../../common/logger');

const CACHE_TTL = envInt('CACHE_TTL_SECONDS', 86400);
const STREAM = env('CLICKS_STREAM', 'clicks');
const STREAM_MAXLEN = envInt('CLICKS_STREAM_MAXLEN', 100000);
const CODE_REGEX = /^[A-Za-z0-9]{4,16}$/;

const pool = createPool(); // usuario de SOLO LECTURA sobre urls_db.urls
const redis = createRedis();

const cacheLookups = new prom.Counter({
  name: 'cache_lookups_total',
  help: 'Búsquedas en la caché de Redis',
  labelNames: ['result'], // hit | miss | error
  registers: [register],
});
const redirects = new prom.Counter({
  name: 'redirects_total',
  help: 'Redirecciones atendidas',
  labelNames: ['result'], // found | not_found
  registers: [register],
});
const clickEvents = new prom.Counter({
  name: 'click_events_total',
  help: 'Eventos de clic publicados en Redis Streams',
  labelNames: ['result'], // published | dropped
  registers: [register],
});

const app = createApp();

function notFoundPage(res) {
  redirects.inc({ result: 'not_found' });
  return res
    .status(404)
    .type('html')
    .send(
      '<!doctype html><html lang="es"><meta charset="utf-8"><title>No encontrado</title>' +
        '<body style="font-family:system-ui;text-align:center;padding:4rem">' +
        '<h1>Este enlace no existe</h1><p><a href="/app/">Crear un enlace corto</a></p></body></html>',
    );
}

// Busca primero en Redis (cache-aside). Si Redis falla o no lo tiene,
// consulta MySQL y vuelve a guardar en caché.
async function resolve(code) {
  try {
    const cached = await redis.get(`url:${code}`);
    if (cached) {
      cacheLookups.inc({ result: 'hit' });
      return cached;
    }
    cacheLookups.inc({ result: 'miss' });
  } catch (err) {
    cacheLookups.inc({ result: 'error' });
    log.warn('Redis no disponible, se consulta MySQL', { error: err.message });
  }

  const [rows] = await pool.execute('SELECT long_url FROM urls WHERE code = ? LIMIT 1', [code]);
  if (rows.length === 0) return null;
  const longUrl = rows[0].long_url;
  redis.set(`url:${code}`, longUrl, 'EX', CACHE_TTL).catch(() => {});
  return longUrl;
}

// Publica el clic de forma ASÍNCRONA en un Redis Stream. El servicio de
// estadísticas lo procesa después; así la redirección no espera a MySQL.
function publishClick(code, req) {
  redis
    .xadd(
      STREAM,
      'MAXLEN',
      '~',
      String(STREAM_MAXLEN),
      '*',
      'code',
      code,
      'ts',
      String(Date.now()),
      'ref',
      (req.get('referer') || '').slice(0, 300),
      'ua',
      (req.get('user-agent') || '').slice(0, 300),
    )
    .then(() => clickEvents.inc({ result: 'published' }))
    .catch((err) => {
      clickEvents.inc({ result: 'dropped' });
      log.warn('no se pudo publicar el clic', { code, error: err.message });
    });
}

// La raíz manda al panel web.
app.get('/', (_req, res) => res.redirect(302, '/app/'));

app.get('/:code', async (req, res, next) => {
  try {
    const { code } = req.params;
    if (!CODE_REGEX.test(code)) return notFoundPage(res);

    const longUrl = await resolve(code);
    if (!longUrl) return notFoundPage(res);

    publishClick(code, req);
    redirects.inc({ result: 'found' });
    // no-store: que el navegador no guarde la redirección y cada clic cuente.
    res.set('Cache-Control', 'no-store');
    return res.redirect(302, longUrl);
  } catch (err) {
    return next(err);
  }
});

start({
  app,
  readinessChecks: [() => pingDb(pool)],
  onShutdown: async () => {
    await pool.end();
    redis.disconnect();
  },
});
