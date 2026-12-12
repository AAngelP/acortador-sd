'use strict';

const { env } = require('../../common/config');
const { createPool, pingDb } = require('../../common/db');
const { createRedis } = require('../../common/redis');
const { createApp, start } = require('../../common/server');
const log = require('../../common/logger');
const { ClickConsumer } = require('./consumer');

const CODE_REGEX = /^[A-Za-z0-9]{4,16}$/;
const STATS_CACHE_TTL = 10; // segundos: suficiente para aguantar picos de consultas

const pool = createPool(); // usuario con acceso solo a stats_db
const redis = createRedis();

const consumer = new ClickConsumer({
  redis,
  pool,
  stream: env('CLICKS_STREAM', 'clicks'),
  group: env('CLICKS_GROUP', 'stats'),
  consumer: process.env.HOSTNAME || `stats-${process.pid}`,
});

// Pequeña caché de lecturas en Redis para no recalcular en cada petición.
async function cached(key, compute) {
  try {
    const hit = await redis.get(key);
    if (hit) return JSON.parse(hit);
  } catch {
    // sin caché: se calcula directo
  }
  const value = await compute();
  redis.set(key, JSON.stringify(value), 'EX', STATS_CACHE_TTL).catch(() => {});
  return value;
}

const app = createApp();

app.get('/api/stats/summary', async (_req, res, next) => {
  try {
    const data = await cached('stats:summary', async () => {
      const [[row]] = await pool.query(
        `SELECT COUNT(*) AS total,
                COUNT(DISTINCT code) AS urls,
                COALESCE(SUM(clicked_at >= UTC_TIMESTAMP() - INTERVAL 1 HOUR), 0) AS last_hour
           FROM clicks`,
      );
      return {
        totalClicks: Number(row.total),
        urlsWithClicks: Number(row.urls),
        clicksLastHour: Number(row.last_hour),
      };
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

app.get('/api/stats/top', async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 10, 1), 50);
    const data = await cached(`stats:top:${limit}`, async () => {
      const [rows] = await pool.query(
        `SELECT code, COUNT(*) AS total, MAX(clicked_at) AS last_click
           FROM clicks GROUP BY code ORDER BY total DESC LIMIT ?`,
        [limit],
      );
      return rows.map((r) => ({ code: r.code, total: Number(r.total), lastClickAt: r.last_click }));
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

app.get('/api/stats/:code', async (req, res, next) => {
  try {
    const { code } = req.params;
    if (!CODE_REGEX.test(code)) return res.status(400).json({ error: 'Código inválido' });
    const data = await cached(`stats:code:${code}`, async () => {
      // Todas las consultas filtran por code -> MySQL solo lee UNA partición.
      const [[totals]] = await pool.query(
        'SELECT COUNT(*) AS total, MAX(clicked_at) AS last_click FROM clicks WHERE code = ?',
        [code],
      );
      const [byDay] = await pool.query(
        `SELECT DATE_FORMAT(clicked_at, '%Y-%m-%d') AS day, COUNT(*) AS clicks
           FROM clicks
          WHERE code = ? AND clicked_at >= UTC_TIMESTAMP() - INTERVAL 14 DAY
          GROUP BY day ORDER BY day`,
        [code],
      );
      const [referrers] = await pool.query(
        `SELECT referrer_host AS name, COUNT(*) AS clicks FROM clicks
          WHERE code = ? GROUP BY referrer_host ORDER BY clicks DESC LIMIT 5`,
        [code],
      );
      const [agents] = await pool.query(
        `SELECT ua_family AS name, COUNT(*) AS clicks FROM clicks
          WHERE code = ? GROUP BY ua_family ORDER BY clicks DESC LIMIT 5`,
        [code],
      );
      const num = (rows) => rows.map((r) => ({ ...r, clicks: Number(r.clicks) }));
      return {
        code,
        total: Number(totals.total),
        lastClickAt: totals.last_click,
        byDay: num(byDay),
        referrers: num(referrers),
        browsers: num(agents),
      };
    });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

start({
  app,
  readinessChecks: [() => pingDb(pool)],
  onShutdown: async () => {
    await consumer.stop();
    await pool.end();
    redis.disconnect();
  },
});

// El consumidor reintenta hasta que Redis esté disponible.
(async function startConsumer() {
  try {
    await consumer.start();
  } catch (err) {
    log.warn('no se pudo iniciar el consumidor, reintento en 5 s', { error: err.message });
    setTimeout(startConsumer, 5000);
  }
})();
