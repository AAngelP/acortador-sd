'use strict';

// Logs en JSON (una línea por evento) para que kubectl logs / cualquier
// colector los pueda filtrar por campo.
const service = process.env.SERVICE_NAME || 'app';
const pod = process.env.HOSTNAME || 'local';

function write(level, msg, extra = {}) {
  const line = { ts: new Date().toISOString(), level, service, pod, msg, ...extra };
  process.stdout.write(`${JSON.stringify(line)}\n`);
}

module.exports = {
  info: (msg, extra) => write('info', msg, extra),
  warn: (msg, extra) => write('warn', msg, extra),
  error: (msg, extra) => write('error', msg, extra),
};
