import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DoubleSide, Raycaster, Scene, Vector3 } from 'three';
import { criarCabanas } from '../client/modelos/cabanas.js';
import { CABANAS, MEDIDAS, doLado } from '../shared/cabanas.js';
import { altura } from '../shared/terreno.js';

test('o que se vê bate com as regras: teto inteiro, paredes fechadas e entrada livre', () => {
  const { malhas, destruir } = criarCabanas({ scene: new Scene() });
  const raio = new Raycaster();
  for (const malha of malhas) malha.material.side = DoubleSide;
  const toca = (de, rumo, ate) => {
    raio.set(new Vector3(...de), new Vector3(...rumo).normalize());
    raio.far = ate;
    return raio.intersectObjects(malhas).length > 0;
  };
  const { largo, fundo, entrada, altura: alto } = MEDIDAS;
  for (const c of CABANAS) {
    const chao = altura(c.z);
    const ponto = (lado, frente, y) => { const p = doLado(c, lado, frente); return [p.x, chao + y, p.z]; };
    const rumo = (lado, frente) => { const [a, b] = [doLado(c, 0, 0), doLado(c, lado, frente)]; return [b.x - a.x, 0, b.z - a.z]; };
    for (let l = -largo / 2 + 0.35; l < largo / 2; l += 0.4) {
      for (let f = -fundo / 2 + 0.35; f < fundo / 2; f += 0.4) assert.ok(toca(ponto(l, f, 1.7), [0, 1, 0], 3), `${c.id}: buraco no teto em ${l}, ${f}`);
    }
    for (const y of [0.4, 1.1, 1.8, 2.2]) {
      for (let l = -largo / 2 + 0.4; l < largo / 2 - 0.3; l += 0.23) assert.ok(toca(ponto(l, 0, y), rumo(0, -1), 3), `${c.id}: fundo aberto`);
      for (const s of [-1, 1]) for (let f = -1.3; f < 1.35; f += 0.23) assert.ok(toca(ponto(0, f, y), rumo(s, 0), 4), `${c.id}: lado aberto`);
      if (y < 2) for (let l = -entrada / 2 + 0.75; l < entrada / 2 - 0.1; l += 0.2) assert.ok(!toca(ponto(l, 0, y), rumo(0, 1), 4), `${c.id}: algo fecha a entrada em ${l}, ${y}`);
    }
    assert.ok(!toca(ponto(0, 0, alto - 0.6), [0, -1, 0], alto - 0.8), `${c.id}: algo no meio do cômodo`);
  }
  destruir();
});
