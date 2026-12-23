import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pressaDoCeu, raioDoBuraco } from '../client/ceu.js';
import { quantoEngoliu, quantoEscureceu, voar } from '../client/voo.js';
import { CONFIG } from '../shared/config.js';

const DE = { x: 2, y: 106, z: 50, rotX: 0.4, rotY: 0, fov: 70 };
const RUMO = { x: 0.1, y: 0.22, z: Math.sqrt(1 - 0.01 - 0.0484) };
const passos = Array.from({ length: 101 }, (_, i) => i / 100);

test('antes da Maré nada é engolido; depois, o servidor conta até o fim', () => {
  assert.equal(quantoEngoliu({}), 0);
  assert.equal(quantoEngoliu({ colapsoRestaSeg: null }), 0);
  assert.equal(quantoEngoliu({ colapsoRestaSeg: CONFIG.colapsoSeg }), 0);
  assert.equal(quantoEngoliu({ colapsoRestaSeg: 0 }), 1);
});

test('o voo parte de onde a pessoa estava, sem salto, e só se aproxima', () => {
  const inicio = voar(DE, RUMO, 0, false);
  for (const eixo of ['x', 'y', 'z', 'rotX', 'rotY', 'fov']) assert.ok(Math.abs(inicio[eixo] - DE[eixo]) < 1e-9, eixo);
  const longe = passos.map((e) => voar(DE, RUMO, e, false)).map((v) => v.z);
  for (let i = 1; i < longe.length; i++) assert.ok(longe[i] >= longe[i - 1]);
  assert.ok(longe.at(-1) - DE.z > 200);
});

test('no fim todos olham para o buraco negro, até quem estava de costas', () => {
  const v = voar(DE, RUMO, 0.8, true);
  assert.ok(Math.abs(-Math.sin(v.rotY) * Math.cos(v.rotX) - RUMO.x) < 0.01);
  assert.ok(Math.abs(-Math.cos(v.rotY) * Math.cos(v.rotX) - RUMO.z) < 0.01);
});

test('com a tecla B o voo não gira nem treme, e a tela fica preta do mesmo jeito', () => {
  let antes = voar(DE, RUMO, 0, true);
  for (const e of passos) {
    const v = voar(DE, RUMO, e, true);
    assert.equal(v.rotZ, 0);
    assert.ok(Math.abs(v.rotY - antes.rotY) < 0.12);
    antes = v;
  }
  assert.ok(voar(DE, RUMO, 1, true).z < voar(DE, RUMO, 1, false).z);
  assert.equal(quantoEscureceu(0.5), 0);
  assert.equal(quantoEscureceu(quantoEngoliu({ colapsoRestaSeg: 0.35 })), 1);
});

test('na queda o buraco negro só cresce, até passar da tela, e o céu corre cada vez mais', () => {
  const { mareMin } = CONFIG;
  assert.equal(raioDoBuraco(mareMin, 0), raioDoBuraco(mareMin));
  for (let i = 1; i < passos.length; i++) assert.ok(raioDoBuraco(mareMin, passos[i]) >= raioDoBuraco(mareMin, passos[i - 1]));
  assert.ok(raioDoBuraco(mareMin, 0.9) > 1.2);
  assert.equal(pressaDoCeu(0, 0), 1);
  assert.ok(pressaDoCeu(1, 0) > 5 && pressaDoCeu(1, 1) > pressaDoCeu(1, 0));
});
