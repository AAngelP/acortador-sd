'use strict';

const log = require('./logger');

// Límite de peticiones por IP con ventana fija, guardado en Redis para que
// todas las réplicas compartan el mismo contador.
// Si Redis falla se deja pasar la petición (fail-open): preferimos
// disponibilidad a bloquear a todos.
function rateLimit(redis, { prefix, limit, windowSec }) {
  return async (req, res, next) => {
    const windowId = Math.floor(Date.now() / 1000 / windowSec);
    const key = `rl:${prefix}:${req.ip}:${windowId}`;
    try {
      const count = await redis.incr(key);
      if (count === 1) await redis.expire(key, windowSec);
      res.set('X-RateLimit-Limit', String(limit));
      res.set('X-RateLimit-Remaining', String(Math.max(0, limit - count)));
      if (count > limit) {
        res.set('Retry-After', String(windowSec));
        return res.status(429).json({ error: 'Demasiadas solicitudes, intenta más tarde' });
      }
    } catch (err) {
      log.warn('rate limit sin Redis, se permite la petición', { error: err.message });
    }
    return next();
  };
}

module.exports = { rateLimit };
