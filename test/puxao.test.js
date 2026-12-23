import assert from 'node:assert/strict';
import { test } from 'node:test';
import { raioDoBuraco } from '../client/ceu.js';
import { tremor } from '../client/puxao.js';
import { B_CRITICO, seguirRaio } from '../client/shaders/buraco.js';
import { CONFIG } from '../shared/config.js';

const LINHAS = 256;

test('raio dentro da sombra cai no buraco; fora dela, escapa', () => {
  assert.equal(seguirRaio(B_CRITICO * 0.99, LINHAS).at(-1), 0.5);
  assert.equal(seguirRaio(B_CRITICO * 1.05, LINHAS).at(-1), 0);
});

test('longe do buraco, a luz se curva como Einstein previu: 4/b', () => {
  const b = 100;
  const raio = seguirRaio(b, 4001, 1);
  const saiu = raio.findIndex((u, i) => i > 1 && u === 0) * ((Math.PI * 2) / 4000);
  assert.ok(Math.abs(saiu - Math.PI - 4 / b) < 0.005, `curvou ${saiu - Math.PI}`);
  assert.ok(seguirRaio(b, LINHAS).every((u) => u >= 0 && u <= 0.5));
});

test('o buraco negro cresce o tempo todo, e quase tudo no fim', () => {
  for (let m = 1; m <= CONFIG.mareMin; m++) assert.ok(raioDoBuraco(m) > raioDoBuraco(m - 1));
  assert.ok(raioDoBuraco(CONFIG.mareMin / 3) / raioDoBuraco(0) < 1.1);
  assert.ok(raioDoBuraco(CONFIG.mareMin) / raioDoBuraco(0) > 3.5);
});

test('o tremor não existe no começo e nunca passa de 0,2 grau', () => {
  let maior = 0;
  for (let t = 0; t < 120; t += 0.016) {
    assert.ok(tremor(t, 0.05).x === 0);
    const { x, z } = tremor(t, 1);
    maior = Math.max(maior, Math.abs(x), Math.abs(z));
  }
  assert.ok(maior > 0.001 && maior < (0.2 * Math.PI) / 180, `${maior}`);
});
