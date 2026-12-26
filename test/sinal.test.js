import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { altura } from '../shared/terreno.js';
import { criarMarcas } from '../client/modelos/marcas.js';

const jogadores = [{ id: 'a', cor: 0 }, { id: 'b', cor: 1 }];
const chao = (quem, resto) => ({ quem, tipo: 'chao', x: 1, y: altura(60) + 0.3, z: 60, restaSeg: 8, ...resto });

test('uma marca por pessoa, na cor dela, e nada quando acabam', () => {
  const scene = new Scene();
  const m = criarMarcas({ scene });
  const { cor } = m.malha.geometry.attributes;
  m.atualizar(1 / 60, { estado: { jogadores } });
  assert.equal(m.malha.count, 0);
  m.atualizar(1 / 60, { estado: { jogadores, marcas: [chao('b'), chao('a', { x: 4 })] } });
  assert.equal(m.malha.count, 2);
  assert.ok(cor.getZ(0) > cor.getX(0) && cor.getX(1) > cor.getZ(1)); // azul e âmbar
  assert.ok([...cor.array, ...m.malha.instanceMatrix.array].every(Number.isFinite));
  m.atualizar(1 / 60, { estado: { jogadores, marcas: [chao('a', { y: altura(60) + 3 })] } });
  assert.equal(m.malha.count, 0); // num tronco
  m.atualizar(1 / 60, { estado: { jogadores, marcas: [] } });
  assert.equal(m.malha.count, 0);
  m.destruir();
  assert.equal(scene.children.length, 0);
});

test('a nova chega fechando, e a velha some aos poucos', () => {
  const m = criarMarcas({ scene: new Scene() });
  const { cor, medida } = m.malha.geometry.attributes;
  const passar = (marca) => { m.atualizar(0.1, { estado: { jogadores, marcas: [marca] } }); return [medida.getX(0), cor.getW(0)]; };
  const [largo] = passar(chao('a'));
  let certo;
  for (let i = 1; i < 6; i++) certo = passar(chao('a', { restaSeg: 8 - i / 10 }));
  assert.ok(largo > certo[0] * 1.5 && certo[1] === 1);
  assert.ok(passar(chao('a', { restaSeg: 0.2 }))[1] < 0.3);
  assert.ok(passar(chao('a', { x: 9 }))[0] > certo[0] * 1.5); // marcou de novo
  m.destruir();
});
