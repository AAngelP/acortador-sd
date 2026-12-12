'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fieldsToObject, referrerHost, userAgentFamily, entryToRow } = require('../src/parse');

test('convierte los campos del stream en objeto', () => {
  assert.deepEqual(fieldsToObject(['code', 'abc1234', 'ts', '1']), { code: 'abc1234', ts: '1' });
});

test('obtiene el host del referer', () => {
  assert.equal(referrerHost(''), '(directo)');
  assert.equal(referrerHost('https://www.facebook.com/x'), 'www.facebook.com');
  assert.equal(referrerHost('no-es-url'), '(desconocido)');
});

test('clasifica el navegador', () => {
  const chrome = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
  const edge = `${chrome} Edg/131.0`;
  assert.equal(userAgentFamily(chrome), 'Chrome');
  assert.equal(userAgentFamily(edge), 'Edge');
  assert.equal(userAgentFamily('Mozilla/5.0 Firefox/133.0'), 'Firefox');
  assert.equal(userAgentFamily('Grafana k6/0.55.0'), 'k6');
  assert.equal(userAgentFamily(''), 'Desconocido');
});

test('convierte una entrada en fila y descarta las inválidas', () => {
  const row = entryToRow(['1-0', ['code', 'aB3xY9k', 'ts', '1700000000000', 'ref', '', 'ua', 'curl/8.0']]);
  assert.equal(row[0], '1-0');
  assert.equal(row[1], 'aB3xY9k');
  assert.equal(row[2].getTime(), 1700000000000);
  assert.equal(row[3], '(directo)');
  assert.equal(row[4], 'curl');
  assert.equal(entryToRow(['2-0', ['code', 'mal código']]), null);
});
