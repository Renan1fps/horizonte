import assert from 'node:assert/strict';
import { test } from 'node:test';
import { descreverMissao, embaralharMissoes, medirMissao, oferecerMissoes } from '../shared/missoes.js';
import { gerador } from '../shared/terreno.js';

const contas = (mais) => ({
  carga: { sucata: 0, cristal: 0 }, valor: 0, nucleo: false, mortos: { maquina: 0, sifao: 0, batedor: 0 },
  quantos: 3, noFundo: 0, quedas: 0, mortes: 0, ...mais,
});

test('sempre três ofertas, uma de cada dificuldade, e todas servem ao grupo', () => {
  const vistas = new Set();
  for (let s = 0; s < 60; s++) {
    const ordem = embaralharMissoes(gerador(s));
    for (const quantos of [1, 2, 3, 4]) {
      const oferta = oferecerMissoes(ordem, quantos);
      assert.deepEqual(oferta.map((m) => m.dificuldade), [1, 2, 3]);
      for (const m of oferta) {
        assert.ok(m.meta >= 1 && m.premio > 0 && m.texto.length > 5);
        vistas.add(m.id);
        if (quantos === 1) assert.notEqual(m.id, 'todos');
      }
    }
  }
  assert.equal(vistas.size, 8);
});

test('progresso para na meta; uma queda ou uma morte estragam as que dependem disso', () => {
  assert.deepEqual(medirMissao('cristais', contas({ carga: { sucata: 0, cristal: 9 } })), { id: 'cristais', feito: 4, meta: 4, pronta: true, falhou: false });
  assert.equal(medirMissao('sucata', contas()).pronta, false);
  assert.deepEqual(medirMissao('intactos', contas({ valor: 30, quedas: 1 })), { id: 'intactos', feito: 16, meta: 16, pronta: false, falhou: true });
  assert.equal(medirMissao('todos', contas({ noFundo: 3, mortes: 1 })).falhou, true);
  assert.equal(descreverMissao('todos', 1), null);
  assert.equal(descreverMissao('constructor', 2), null);
});
