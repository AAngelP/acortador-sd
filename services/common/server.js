'use strict';

const express = require('express');
const { envInt } = require('./config');
const { register, httpMetrics } = require('./metrics');
const log = require('./logger');

// Estado compartido: cuando el pod se está apagando deja de estar "listo"
// para que Kubernetes ya no le mande tráfico.
const state = { shuttingDown: false };

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Solo hay un salto de proxy (Traefik en K8s / nginx en compose).
  app.set('trust proxy', 1);
  app.use(httpMetrics);
  app.use(express.json({ limit: '10kb' }));
  return app;
}

function errorHandler(err, req, res, _next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es JSON válido' });
  }
  log.error('error no controlado', { error: err.message, path: req.path });
  return res.status(500).json({ error: 'Error interno' });
}

// Servidor "admin" en otro puerto: /metrics, /healthz y /readyz.
// No se expone por el Ingress, solo Prometheus y el kubelet lo usan.
function createAdminApp(readinessChecks) {
  const admin = express();
  admin.disable('x-powered-by');
  admin.get('/metrics', async (_req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  });
  admin.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  admin.get('/readyz', async (_req, res) => {
    if (state.shuttingDown) return res.status(503).json({ status: 'apagando' });
    try {
      await Promise.all(readinessChecks.map((check) => check()));
      return res.json({ status: 'listo' });
    } catch (err) {
      return res.status(503).json({ status: 'no-listo', error: err.message });
    }
  });
  return admin;
}

function start({ app, readinessChecks = [], onShutdown }) {
  app.use(errorHandler);
  const port = envInt('PORT', 3000);
  const adminPort = envInt('ADMIN_PORT', 9464);
  const server = app.listen(port, () => log.info('servicio escuchando', { port }));
  const adminServer = createAdminApp(readinessChecks).listen(adminPort, () =>
    log.info('admin escuchando', { port: adminPort }),
  );

  // Apagado ordenado: dejar de estar listo, esperar a que el Service
  // saque al pod, terminar las peticiones en curso y cerrar conexiones.
  const shutdown = (signal) => {
    if (state.shuttingDown) return;
    state.shuttingDown = true;
    log.info('apagando', { signal });
    setTimeout(() => {
      server.close(async () => {
        adminServer.close();
        try {
          if (onShutdown) await onShutdown();
        } catch (err) {
          log.warn('error al cerrar', { error: err.message });
        }
        process.exit(0);
      });
    }, envInt('SHUTDOWN_DELAY_MS', 5000));
    setTimeout(() => process.exit(1), 25000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  return server;
}

module.exports = { createApp, start, state };
