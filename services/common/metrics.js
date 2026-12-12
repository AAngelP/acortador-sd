'use strict';

const client = require('prom-client');

const register = new client.Registry();
register.setDefaultLabels({ service: process.env.SERVICE_NAME || 'app' });
client.collectDefaultMetrics({ register });

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duración de las peticiones HTTP en segundos',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [register],
});

// Middleware: mide cada petición. Se usa la ruta "plantilla" (/:code)
// y no la URL real, para no crear una serie por cada código.
function httpMetrics(req, res, next) {
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    const route = req.route ? `${req.baseUrl}${req.route.path}` : 'sin_ruta';
    end({ method: req.method, route, status: String(res.statusCode) });
  });
  next();
}

module.exports = { client, register, httpMetrics };
