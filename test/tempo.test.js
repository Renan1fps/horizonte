import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  calcularTempo, camadaEm, gastoDeAr, multiplicadorDaFome, ritmoDaCamada,
} from '../shared/tempo.js';

const Z = { Crista: 50, Mata: 200, Fundo: 450 };
const SEM_NUCLEO = { x: 0, z: 540, ativo: false };
const j = (camada, extra = {}) => ({ x: 0, z: Z[camada], estado: 'ativo', ...extra });
const nucleoEm = (camada) => ({ x: 0, z: Z[camada], ativo: true });

// [situação, jogadores, núcleo, ritmo do planeta, ar por minuto (null: não gasta)]
const TABELA = [
  ['Crista, Crista', [j('Crista'), j('Crista')], SEM_NUCLEO, 1, [5, 5]],
  ['Mata, Crista', [j('Mata'), j('Crista')], SEM_NUCLEO, 2, [5, 10]],
  ['Fundo, Crista', [j('Fundo'), j('Crista')], SEM_NUCLEO, 8, [5, 40]],
  ['Fundo, Mata', [j('Fundo'), j('Mata')], SEM_NUCLEO, 8, [5, 20]],
  ['Fundo, Mata, Crista, Crista', [j('Fundo'), j('Mata'), j('Crista'), j('Crista')], SEM_NUCLEO, 8, [5, 20, 40, 40]],
  ['Fundo x4', [j('Fundo'), j('Fundo'), j('Fundo'), j('Fundo')], SEM_NUCLEO, 8, [5, 5, 5, 5]],
  ['Núcleo na Crista, outro a 5 m', [j('Crista'), j('Crista', { x: 5 })], nucleoEm('Crista'), 4, [5, 5]],
  ['Núcleo na Crista, outro a 30 m', [j('Crista'), j('Crista', { z: 80 })], nucleoEm('Crista'), 4, [5, 20]],
  ['Núcleo na Mata, outros na Crista e na Mata longe', [j('Mata'), j('Crista'), j('Mata', { z: 300 })], nucleoEm('Mata'), 4, [5, 20, 10]],
  ['Núcleo no Fundo, outro na Crista', [j('Fundo'), j('Crista')], nucleoEm('Fundo'), 8, [5, 40]],
  ['Fundo caído, Crista ativo', [j('Fundo', { estado: 'caido' }), j('Crista')], SEM_NUCLEO, 8, [null, 40]],
  ['Fundo ausente, Crista ativo', [j('Fundo', { estado: 'ausente' }), j('Crista')], SEM_NUCLEO, 1, [null, 5]],
];

for (const [nome, lista, nucleo, ritmo, ar] of TABELA) {
  test(`tabela: ${nome}`, () => {
    const jogadores = lista.map((dados, i) => ({ id: `j${i}`, ...dados }));
    const tempo = calcularTempo(jogadores, nucleo);
    assert.ok(Math.abs(tempo.ritmo - ritmo) <= 0.001, `ritmo ${tempo.ritmo}`);
    ar.forEach((esperado, i) => {
      if (esperado === null) return; // quem não está ativo não gasta: regra da partida
      const gasto = gastoDeAr(tempo.porId[`j${i}`].fator, 0, 60);
      assert.ok(Math.abs(gasto - esperado) <= 0.001, `j${i}: ${gasto}`);
    });
  });
}

test('a camada começa exatamente em zMin', () => {
  assert.deepEqual([0, 109.999, 110, 364.999, 365, 560].map(camadaEm),
    ['Crista', 'Crista', 'Mata', 'Mata', 'Fundo', 'Fundo']);
  assert.deepEqual(['Crista', 'Mata', 'Fundo'].map(ritmoDaCamada), [1, 2, 8]);
});

test('sem ninguém que conte, o ritmo é 1, mesmo com o Núcleo ativo', () => {
  assert.equal(calcularTempo([], SEM_NUCLEO).ritmo, 1);
  for (const estado of ['morto', 'ausente', 'extraido', 'perdido']) {
    const tempo = calcularTempo([{ id: 'a', ...j('Fundo', { estado }) }], nucleoEm('Fundo'));
    assert.deepEqual(tempo, { ritmo: 1, porId: { a: { ritmo: 8, fator: 1 } } });
  }
});

test('a bolha do Núcleo inclui a borda de 10 m', () => {
  const na = (x) => calcularTempo([{ id: 'a', ...j('Crista', { x }) }], nucleoEm('Crista')).porId.a.ritmo;
  assert.equal(na(10), 4);
  assert.equal(na(10.001), 1);
});

test('cada nível de tanque poupa 10%', () => {
  assert.ok(Math.abs(gastoDeAr(8, 3, 60) - 28) <= 0.001);
});

test('a fome cresce com o relógio do planeta', () => {
  assert.deepEqual([0, 20, 20.1, 40, 40.1, 60, 61].map(multiplicadorDaFome),
    [0.8, 0.8, 1, 1, 1.3, 1.3, 1.3]);
});
