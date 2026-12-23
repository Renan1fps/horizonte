import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forcaDaAtracao } from '../shared/atracao.js';
import { CONFIG } from '../shared/config.js';

const FIM = CONFIG.mareMin;

test('a atração vai de 0 a 1 sem nunca diminuir', () => {
  assert.equal(forcaDaAtracao(0), 0);
  assert.equal(forcaDaAtracao(FIM), 1);
  assert.equal(forcaDaAtracao(-5), 0);
  assert.equal(forcaDaAtracao(FIM * 1.25), 1);
  for (let m = 1; m <= FIM; m++) assert.ok(forcaDaAtracao(m) > forcaDaAtracao(m - 1));
});

test('é quase nula no começo e sobe forte no fim', () => {
  assert.ok(forcaDaAtracao(FIM / 3) < 0.02);
  assert.ok(forcaDaAtracao(FIM / 2) < 0.1);
  const [antes, perto] = [FIM * 4 / 6, FIM * 5 / 6].map(forcaDaAtracao);
  assert.ok(perto > 0.4 && perto < 0.6);
  assert.ok(1 - perto > perto - antes);
});
