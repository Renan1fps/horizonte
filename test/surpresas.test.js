import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene, Vector3 } from 'three';
import { CONFIG } from '../shared/config.js';
import { altura } from '../shared/terreno.js';
import { bocaAvanca, pecasCompradas } from '../client/modelos/acessorios.js';
import { criarSurpresas } from '../client/modelos/surpresas.js';
import { quantoVenta } from '../client/tempestade.js';

const passar = (s, surpresa, seg = 0.1) => s.atualizar(seg, { estado: { surpresa } });

test('toda peça comprada aparece em toda arma, e o silenciador leva a boca para a frente', () => {
  for (const arma of Object.keys(CONFIG.armas)) {
    for (const peca of Object.keys(CONFIG.pecas)) {
      const partes = pecasCompradas(arma, [peca]);
      assert.ok(partes.length > 3, `${arma} ${peca}`);
      for (const g of partes) assert.ok(g.attributes.position.array.every(Number.isFinite));
    }
    assert.equal(bocaAvanca(arma, ['mira']), 0);
    // A luz do tiro nasce logo depois da ponta da lata, nunca dentro dela.
    const ponta = Math.min(...pecasCompradas(arma, ['silenciador']).map((g) => { g.computeBoundingBox(); return g.boundingBox.min.z; }));
    const luz = -0.64 - bocaAvanca(arma, ['silenciador']);
    assert.ok(luz < ponta && luz > ponta - 0.05, `${arma}: ${luz} ${ponta}`);
  }
});

test('o destroço cai no ponto marcado, fica no chão e não passa do limite', () => {
  const scene = new Scene();
  const s = criarSurpresas({ scene });
  const alvo = { id: 'd1', x: 3, z: 250 };
  passar(s, { tipo: 'destrocos', fase: 'agora', restaSeg: 18, alvos: [{ ...alvo, restaSeg: 3.5 }] });
  assert.deepEqual([s.sinais.count, s.pedacos.count], [1, 0]); // só o aro
  passar(s, { tipo: 'destrocos', fase: 'agora', restaSeg: 15, alvos: [{ ...alvo, restaSeg: 0.01 }] });
  const lugar = new Vector3().setFromMatrixPosition({ elements: [...s.pedacos.instanceMatrix.array.slice(0, 16)] });
  assert.ok(lugar.distanceTo(new Vector3(3, altura(250), 250)) < 1);
  for (let i = 0; i < 12; i++) s.bater({ x: i, z: 250, dados: { id: 'x' + i } });
  passar(s, null, 2);
  assert.deepEqual([s.sinais.count, s.pedacos.count], [0, CONFIG.surpresas.destrocos.quantos]);
  s.destruir();
  assert.equal(scene.children.length, 0);
});

test('o ninho cresce no aviso, e depois fica apagado no lugar', () => {
  const s = criarSurpresas({ scene: new Scene() });
  passar(s, null);
  assert.equal(s.ninho.visible, false);
  for (let i = 0; i < 80; i++) passar(s, { tipo: 'ninho', fase: 'aviso', restaSeg: 12, x: 4, z: 300 });
  assert.ok(s.ninho.visible && s.ninho.scale.y === 1 && s.sinais.count === 1);
  for (let i = 0; i < 40; i++) passar(s, null);
  assert.ok(s.ninho.visible && s.sinais.count === 0);
  s.destruir();
});

test('a tempestade se anuncia, chega inteira e passa', () => {
  let v = 0;
  const por = (surpresa, seg) => { for (let t = 0; t < seg; t += 0.1) v = quantoVenta(v, surpresa, 0.1); return v; };
  assert.equal(por({ tipo: 'ninho', fase: 'agora', restaSeg: null }, 2), 0);
  const aviso = por({ tipo: 'tempestade', fase: 'aviso', restaSeg: 5 }, 5);
  assert.ok(aviso > 0.1 && aviso < 0.4);
  assert.equal(por({ tipo: 'tempestade', fase: 'agora', restaSeg: 40 }, 4), 1);
  assert.equal(por(null, 6), 0);
});
