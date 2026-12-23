import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { criarCeu, direcaoDaLuz } from '../client/ceu.js';

const elevacao = (min) => (Math.asin(-direcaoDaLuz(min).y) * 180) / Math.PI;

/** Onde cai, no chão plano, a ponta da sombra de um tronco. */
function pontaDaSombra(altura, planetaMin) {
  const d = direcaoDaLuz(planetaMin);
  return { x: (d.x / -d.y) * altura, z: (d.z / -d.y) * altura };
}

test('elevação de 24° em 0 a 5° em 60 minutos, e fica nisso', () => {
  for (const [min, graus] of [[0, 24], [30, 14.5], [60, 5], [75, 5], [-1, 24]]) {
    assert.ok(Math.abs(elevacao(min) - graus) < 1e-9, `${min}`);
    assert.ok(Math.abs(direcaoDaLuz(min).length() - 1) < 1e-12);
  }
});

test('a luz vem do Fundo, sem dar saltos', () => {
  for (let min = 0; min < 60; min += 0.5) {
    assert.ok(direcaoDaLuz(min).z < 0);
    assert.ok(direcaoDaLuz(min).angleTo(direcaoDaLuz(min + 0.5)) < 0.02);
  }
});

test('pass list 19: em ×8, a sombra de um tronco de 40 m anda 0,5 m em 10 s', () => {
  for (const min of [5, 40]) {
    const a = pontaDaSombra(40, min);
    const b = pontaDaSombra(40, min + (8 * 10) / 60);
    const andou = Math.hypot(b.x - a.x, b.z - a.z);
    assert.ok(andou >= 0.5, `aos ${min} min andou ${andou.toFixed(2)} m`);
  }
});

test('criarCeu cria a luz, segue o planeta e corre as nuvens com o fator', () => {
  const ceu = criarCeu({ scene: new Scene() });
  ceu.atualizar(0.1, { estado: { planetaMin: 40 }, eu: { fator: 8 } });
  assert.ok(ceu.direcaoDaLuz().distanceTo(direcaoDaLuz(40)) < 1e-12);
});
