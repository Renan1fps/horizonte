import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { PANOS, PARTES, aparenciaPossivel, sortearAparencia } from '../client/aparencia.js';
import { criarAmigos } from '../client/modelos/amigo.js';
import { geometriaDoTraje } from '../client/modelos/traje.js';
import { CONFIG } from '../shared/config.js';

const PADRAO = { corpo: 0, capacete: 0, cor: 0, detalhe: 0 };

test('o que falta, não existe ou não é inteiro vira a primeira opção', () => {
  for (const ruim of [undefined, null, 3, {}, { corpo: -1, capacete: 7, cor: 1.5, detalhe: '2' }]) {
    assert.deepEqual(aparenciaPossivel(ruim), PADRAO);
  }
  assert.deepEqual(aparenciaPossivel({ corpo: 3, capacete: 4, cor: 7, detalhe: 4, mais: 1 }), { corpo: 3, capacete: 4, cor: 7, detalhe: 4 });
  for (let i = 0; i < 50; i++) {
    const sorteada = sortearAparencia();
    assert.deepEqual(aparenciaPossivel(sorteada), sorteada);
  }
});

test('cada opção cabe no servidor, tem modelo próprio e é bem mais leve de longe', () => {
  assert.equal(PARTES.find(({ nome }) => nome === 'cor').opcoes.length, PANOS.length);
  for (const { nome, opcoes } of PARTES) {
    assert.ok(opcoes.length <= 8, nome);
    const formas = opcoes.map((_, n) => {
      const g = geometriaDoTraje(0, 'lancadora', { ...PADRAO, [nome]: n });
      const { position, color } = g.attributes;
      assert.ok(position.array.every(Number.isFinite), `${nome} ${n}`);
      const longe = geometriaDoTraje(0, 'lancadora', { ...PADRAO, [nome]: n }, 0.5);
      assert.ok(longe.attributes.position.count < position.count / 3, `${nome} ${n}`);
      return `${position.count} ${color.array.reduce((a, b) => a + b, 0).toFixed(2)}`;
    });
    assert.equal(new Set(formas).size, opcoes.length, nome);
  }
});

test('trocar de roupa muda a forma da mesma pessoa, sem criar outra', () => {
  const scene = new Scene();
  const amigos = criarAmigos({ scene, comNomes: false });
  const j = { id: 'b', nome: '', cor: 1, x: 0, z: 50, rotY: 0, rotX: 0, postura: 'pe', camada: 'Crista', estado: 'ativo' };
  const visao = { meuId: 'a', eu: { camada: 'Crista' }, estado: { jogadores: [j], nucleo: { portador: null } } };
  amigos.atualizar(1 / 60, visao, { x: 0, y: 105, z: 46 });
  const quantos = scene.children.length;
  const malha = scene.children[0];
  const antes = malha.geometry;
  j.aparencia = { corpo: 1, capacete: 2, cor: 3, detalhe: 4 };
  amigos.vestir(j);
  assert.notEqual(malha.geometry, antes);
  amigos.atualizar(1 / 60, visao, { x: 0, y: 105, z: CONFIG.vale.zMax });
  assert.equal(scene.children.length, quantos);
  amigos.destruir();
  assert.equal(scene.children.length, 0);
});
