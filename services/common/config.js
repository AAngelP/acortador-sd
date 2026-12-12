'use strict';

// Lee variables de entorno. Si no hay valor por defecto y falta la variable,
// el servicio no arranca (es mejor fallar al inicio que a media demo).
function env(name, defaultValue) {
  const value = process.env[name];
  if (value === undefined || value === '') {
    if (defaultValue === undefined) {
      throw new Error(`Falta la variable de entorno ${name}`);
    }
    return defaultValue;
  }
  return value;
}

function envInt(name, defaultValue) {
  const raw = env(name, defaultValue === undefined ? undefined : String(defaultValue));
  const n = Number.parseInt(raw, 10);
  if (Number.isNaN(n)) throw new Error(`La variable ${name} debe ser un número entero`);
  return n;
}

function envBool(name, defaultValue = false) {
  return env(name, String(defaultValue)).toLowerCase() === 'true';
}

module.exports = { env, envInt, envBool };
