'use strict';

// Funciones puras (sin BD ni red) para que se puedan probar fácilmente.

// Redis devuelve los campos de un stream como ['k1','v1','k2','v2',...]
function fieldsToObject(fields) {
  const obj = {};
  for (let i = 0; i + 1 < fields.length; i += 2) obj[fields[i]] = fields[i + 1];
  return obj;
}

function referrerHost(ref) {
  if (!ref) return '(directo)';
  try {
    return new URL(ref).hostname.slice(0, 100) || '(directo)';
  } catch {
    return '(desconocido)';
  }
}

// Clasificación sencilla del navegador. El orden importa: Edge y Chrome
// también dicen "Safari" en su user-agent.
function userAgentFamily(ua) {
  if (!ua) return 'Desconocido';
  if (/k6\//i.test(ua)) return 'k6';
  if (/curl\//i.test(ua)) return 'curl';
  if (/bot|crawler|spider/i.test(ua)) return 'Bot';
  if (/Edg\//.test(ua)) return 'Edge';
  if (/OPR\//.test(ua)) return 'Opera';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Chrome\//.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua)) return 'Safari';
  return 'Otro';
}

const CODE_REGEX = /^[A-Za-z0-9]{4,16}$/;

// Convierte una entrada del stream en una fila para la tabla clicks.
// Devuelve null si el evento viene mal formado (se descarta).
function entryToRow([id, fields]) {
  const f = fieldsToObject(fields);
  if (!CODE_REGEX.test(f.code || '')) return null;
  const ts = Number(f.ts);
  const clickedAt = Number.isFinite(ts) && ts > 0 ? new Date(ts) : new Date();
  return [id, f.code, clickedAt, referrerHost(f.ref), userAgentFamily(f.ua)];
}

module.exports = { fieldsToObject, referrerHost, userAgentFamily, entryToRow };
