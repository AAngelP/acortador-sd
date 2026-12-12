'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateUrl, isValidCode } = require('../src/validate');

test('acepta URLs http y https', () => {
  assert.equal(validateUrl('https://www.ipn.mx/escom').ok, true);
  assert.equal(validateUrl('  http://example.com/a?b=1  ').url, 'http://example.com/a?b=1');
});

test('rechaza valores que no son URL', () => {
  assert.equal(validateUrl(undefined).ok, false);
  assert.equal(validateUrl('').ok, false);
  assert.equal(validateUrl('hola mundo').ok, false);
  assert.equal(validateUrl(`https://a.com/${'x'.repeat(3000)}`).ok, false);
});

test('rechaza protocolos peligrosos y hosts sin dominio', () => {
  assert.equal(validateUrl('javascript:alert(1)').ok, false);
  assert.equal(validateUrl('ftp://example.com').ok, false);
  assert.equal(validateUrl('http://intranet').ok, false);
  assert.equal(validateUrl('https://user:pass@example.com').ok, false);
});

test('rechaza enlaces al propio acortador', () => {
  const r = validateUrl('https://acortador.example.com/abc1234', {
    blockedHosts: ['acortador.example.com'],
  });
  assert.equal(r.ok, false);
});

test('valida el formato de los códigos', () => {
  assert.equal(isValidCode('aB3xY9k'), true);
  assert.equal(isValidCode('abc'), false);
  assert.equal(isValidCode('abc-123'), false);
  assert.equal(isValidCode('../etc'), false);
});
