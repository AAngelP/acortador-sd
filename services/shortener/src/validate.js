'use strict';

const MAX_LENGTH = 2048;

// Valida la URL que se va a acortar. No se hace ninguna petición a la URL
// (el servicio nunca la visita), solo se revisa el formato.
function validateUrl(input, { blockedHosts = [] } = {}) {
  if (typeof input !== 'string') {
    return { ok: false, error: 'El campo "url" es obligatorio y debe ser texto' };
  }
  const value = input.trim();
  if (value.length === 0 || value.length > MAX_LENGTH) {
    return { ok: false, error: `La URL debe tener entre 1 y ${MAX_LENGTH} caracteres` };
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, error: 'La URL no es válida' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Solo se permiten URLs http o https' };
  }
  if (!parsed.hostname.includes('.')) {
    return { ok: false, error: 'La URL debe tener un dominio válido' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'La URL no puede incluir usuario o contraseña' };
  }
  // Evita acortar enlaces del propio acortador (bucles de redirección).
  if (blockedHosts.includes(parsed.hostname.toLowerCase())) {
    return { ok: false, error: 'No se pueden acortar enlaces de este mismo servicio' };
  }
  return { ok: true, url: parsed.toString() };
}

const CODE_REGEX = /^[A-Za-z0-9]{4,16}$/;

function isValidCode(code) {
  return typeof code === 'string' && CODE_REGEX.test(code);
}

module.exports = { validateUrl, isValidCode, MAX_LENGTH };
