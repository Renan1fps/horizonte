import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forcaDaAtracao } from '../shared/atracao.js';

test('a atração vai de 0 a 1 sem nunca diminuir', () => {
  assert.equal(forcaDaAtracao(0), 0);
  assert.equal(forcaDaAtracao(60), 1);
  assert.equal(forcaDaAtracao(-5), 0);
  assert.equal(forcaDaAtracao(75), 1);
  for (let m = 1; m <= 60; m++) assert.ok(forcaDaAtracao(m) > forcaDaAtracao(m - 1));
});

test('é quase nula no começo e sobe forte no fim', () => {
  assert.ok(forcaDaAtracao(20) < 0.02);
  assert.ok(forcaDaAtracao(30) < 0.1);
  assert.ok(forcaDaAtracao(50) > 0.4 && forcaDaAtracao(50) < 0.6);
  assert.ok(forcaDaAtracao(60) - forcaDaAtracao(50) > forcaDaAtracao(50) - forcaDaAtracao(40));
});
