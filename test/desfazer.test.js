import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIG } from '../shared/config.js';
import { quantoDesfez, quantoEntorta } from '../client/desfazer.js';

test('o cenário só começa a se desfazer perto dos 45 minutos e acaba na Maré', () => {
  assert.equal(quantoDesfez(0), 0);
  assert.equal(quantoDesfez(CONFIG.mareMin - 16), 0);
  const aos45 = quantoDesfez(45);
  assert.ok(aos45 > 0 && aos45 < 0.05, `aos 45: ${aos45}`);
  assert.equal(quantoDesfez(CONFIG.mareMin), 1);
  assert.equal(quantoDesfez(CONFIG.mareMin + 30), 1);
});

test('a destruição nunca volta atrás', () => {
  for (let m = 1; m <= 70; m++) assert.ok(quantoDesfez(m) >= quantoDesfez(m - 1), `minuto ${m}`);
});

test('com menos balanço (tecla B) a imagem entorta bem menos', () => {
  assert.equal(quantoEntorta(1, true), 1);
  assert.ok(quantoEntorta(1, false) <= 0.25);
  assert.equal(quantoEntorta(0, true), 0);
});
