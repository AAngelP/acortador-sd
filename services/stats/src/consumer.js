'use strict';

const log = require('../../common/logger');
const { client: prom, register } = require('../../common/metrics');
const { entryToRow, fieldsToObject } = require('./parse');

const processed = new prom.Counter({
  name: 'clicks_processed_total',
  help: 'Clics guardados en MySQL',
  registers: [register],
});
const delay = new prom.Histogram({
  name: 'click_processing_delay_seconds',
  help: 'Tiempo entre el clic y su registro en estadísticas',
  buckets: [0.1, 0.5, 1, 2, 5, 10, 30, 60, 300],
  registers: [register],
});
const pendingGauge = new prom.Gauge({
  name: 'clicks_stream_pending',
  help: 'Eventos entregados a un consumidor pero sin confirmar (XPENDING)',
  registers: [register],
});
const lagGauge = new prom.Gauge({
  name: 'clicks_stream_lag',
  help: 'Eventos en el stream que el grupo todavía no ha leído',
  registers: [register],
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Consumidor de Redis Streams con "consumer group":
// - Cada réplica del servicio es un consumidor distinto (nombre = pod).
// - Redis reparte los eventos entre las réplicas -> escala horizontal.
// - Un evento solo se confirma (XACK) después de guardarse en MySQL.
// - Si una réplica muere, otra reclama sus eventos pendientes (XAUTOCLAIM).
// - INSERT IGNORE + event_id como llave evita contar dos veces un clic.
class ClickConsumer {
  constructor({ redis, pool, stream, group, consumer }) {
    this.redis = redis;
    this.reader = redis.duplicate(); // conexión aparte para el XREADGROUP bloqueante
    this.pool = pool;
    this.stream = stream;
    this.group = group;
    this.consumer = consumer;
    this.running = false;
    this.timers = [];
  }

  async ensureGroup() {
    try {
      await this.redis.xgroup('CREATE', this.stream, this.group, '0', 'MKSTREAM');
      log.info('grupo de consumidores creado', { group: this.group });
    } catch (err) {
      if (!String(err.message).includes('BUSYGROUP')) throw err;
    }
  }

  async handle(entries) {
    if (!entries || entries.length === 0) return;
    const rows = entries.map(entryToRow).filter(Boolean);
    if (rows.length > 0) {
      await this.pool.query(
        'INSERT IGNORE INTO clicks (event_id, code, clicked_at, referrer_host, ua_family) VALUES ?',
        [rows],
      );
      const now = Date.now();
      rows.forEach((r) => delay.observe(Math.max(0, (now - r[2].getTime()) / 1000)));
      processed.inc(rows.length);
    }
    await this.redis.xack(this.stream, this.group, ...entries.map(([id]) => id));
  }

  async loop() {
    // Primero lo que este consumidor ya tenía pendiente (por si reinició).
    let cursor = '0';
    while (this.running) {
      try {
        const res = await this.reader.xreadgroup(
          'GROUP', this.group, this.consumer,
          'COUNT', '200',
          'BLOCK', '5000',
          'STREAMS', this.stream, cursor,
        );
        const entries = res ? res[0][1] : [];
        if (cursor === '0' && entries.length === 0) cursor = '>';
        await this.handle(entries);
      } catch (err) {
        if (!this.running) break;
        log.warn('error leyendo el stream, se reintenta', { error: err.message });
        await sleep(2000);
      }
    }
  }

  async reclaim() {
    try {
      const [, entries] = await this.redis.xautoclaim(
        this.stream, this.group, this.consumer, '60000', '0-0', 'COUNT', '200',
      );
      if (entries && entries.length > 0) {
        log.info('eventos reclamados de un consumidor caído', { count: entries.length });
        await this.handle(entries.filter((e) => Array.isArray(e) && e[1]));
      }
    } catch (err) {
      log.warn('error en XAUTOCLAIM', { error: err.message });
    }
  }

  async updateGauges() {
    try {
      const pending = await this.redis.xpending(this.stream, this.group);
      pendingGauge.set(Number(pending[0]) || 0);
      const groups = await this.redis.xinfo('GROUPS', this.stream);
      const mine = groups.map(fieldsToObject).find((g) => g.name === this.group);
      if (mine && mine.lag !== null && mine.lag !== undefined) lagGauge.set(Number(mine.lag) || 0);
    } catch {
      // Si Redis no está disponible, las métricas simplemente no se actualizan.
    }
  }

  async start() {
    await this.ensureGroup();
    this.running = true;
    this.loop();
    this.timers.push(setInterval(() => this.reclaim(), 30000));
    this.timers.push(setInterval(() => this.updateGauges(), 10000));
    log.info('consumidor de clics iniciado', { consumer: this.consumer });
  }

  async stop() {
    this.running = false;
    this.timers.forEach(clearInterval);
    this.reader.disconnect();
  }
}

module.exports = { ClickConsumer };
