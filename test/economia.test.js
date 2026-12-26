import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  aplicarResultado, cancelarExpedicao, comprarMelhoria, custoExtras, iniciarExpedicao, perfilNovo,
  validarEquipamento, validarPerfil,
} from '../shared/economia.js';

function congelar(obj) {
  for (const v of Object.values(obj)) if (v && typeof v === 'object') congelar(v);
  return Object.freeze(obj);
}

// Congelado, qualquer função que tentasse alterar o perfil recebido quebraria o teste.
const comPontos = (pontos, extra = {}) => congelar({ ...perfilNovo(), pontos, ...extra });
const resultado = (partidaId, ganho, extrasDevolvidos = 0) => congelar({
  partidaId, jogadores: [{ id: 'eu', ganho, extrasDevolvidos }, { id: 'outro', ganho: 99, extrasDevolvidos: 0 }],
});

test('compra até o nível 3 e não passa dele', () => {
  for (const nome of ['tanque', 'mochila', 'coldre']) {
    let perfil = comPontos(100);
    const pontos = [];
    for (let i = 0; i < 3; i++) {
      perfil = congelar(comprarMelhoria(perfil, nome));
      pontos.push(perfil.pontos);
    }
    assert.deepEqual(pontos, [90, 65, 15]);
    assert.equal(perfil.niveis[nome], 3);
    assert.equal(comprarMelhoria(comPontos(999, { niveis: perfil.niveis }), nome), null);
  }
});

test('compra sem pontos ou de melhoria desconhecida é recusada', () => {
  assert.equal(comprarMelhoria(comPontos(9), 'tanque'), null);
  assert.equal(comprarMelhoria(comPontos(10), 'tanque').pontos, 0);
  assert.equal(comprarMelhoria(comPontos(999), 'toString'), null);
});

test('o mesmo resultado duas vezes soma uma vez só', () => {
  const uma = congelar(aplicarResultado(comPontos(5), resultado('p1', 20), 'eu'));
  assert.equal(uma.pontos, 25);
  assert.deepEqual(aplicarResultado(uma, resultado('p1', 20), 'eu'), uma);
  assert.equal(aplicarResultado(uma, resultado('p2', 20), 'eu').pontos, 45);
});

test('guarda só as últimas 20 partidas', () => {
  let perfil = comPontos(0);
  for (let i = 1; i <= 25; i++) perfil = congelar(aplicarResultado(perfil, resultado(`p${i}`, 1), 'eu'));
  assert.equal(perfil.pontos, 25);
  assert.equal(perfil.partidasAplicadas.length, 20);
  assert.equal(perfil.partidasAplicadas.at(-1), 'p25');
});

test('resultado sem mim não muda nada', () => {
  const perfil = comPontos(5, { emExpedicao: { custo: 6 } });
  assert.deepEqual(aplicarResultado(perfil, resultado('p1', 20), 'ninguem'), perfil);
});

test('extras são pagos ao começar, perdidos na derrota e devolvidos na extração', () => {
  const extras = { municao: 2, iscas: 1 };
  assert.equal(custoExtras(extras), 9);
  assert.equal(iniciarExpedicao(comPontos(8), extras), null);
  const { perfil, equipamento } = congelar(iniciarExpedicao(comPontos(10), extras));
  assert.equal(perfil.pontos, 1);
  assert.deepEqual(perfil.emExpedicao, { custo: 9 });
  assert.deepEqual(equipamento, { niveis: perfil.niveis, extras, arma: 'lancadora', pecas: [] });

  const perdeu = aplicarResultado(perfil, resultado('p1', 0, 0), 'eu');
  assert.equal(perdeu.pontos, 1);
  assert.equal(perdeu.emExpedicao, null);
  assert.equal(aplicarResultado(perfil, resultado('p1', 20, 6), 'eu').pontos, 27);
});

test('expedição que some devolve os extras, uma vez só', () => {
  const { perfil } = congelar(iniciarExpedicao(comPontos(10), { municao: 3, iscas: 0 }));
  const devolvido = congelar(cancelarExpedicao(perfil));
  assert.deepEqual(devolvido, comPontos(10));
  assert.deepEqual(cancelarExpedicao(devolvido), devolvido);
  assert.equal(iniciarExpedicao(perfil, { municao: 0, iscas: 0 }).perfil.pontos, 10);
});

test('10 perfis corrompidos viram perfil novo', () => {
  const bom = perfilNovo();
  const ruins = [
    null, undefined, 'texto', [], {}, { ...bom, versao: 2 }, { ...bom, pontos: -1 },
    { ...bom, pontos: NaN }, { ...bom, niveis: { tanque: 9, mochila: 0, coldre: 0 } },
    { ...bom, niveis: null }, { ...bom, partidasAplicadas: [1] }, { ...bom, emExpedicao: { custo: 'x' } },
  ];
  assert.ok(ruins.length >= 10);
  for (const ruim of ruins) assert.deepEqual(validarPerfil(ruim), bom);
});

test('perfil bom sobrevive à ida e volta pelo JSON, sem campos estranhos', () => {
  const perfil = comPontos(42, {
    niveis: { tanque: 1, mochila: 2, coldre: 3 }, partidasAplicadas: ['a'], emExpedicao: { custo: 3 },
  });
  assert.deepEqual(validarPerfil(JSON.parse(JSON.stringify({ ...perfil, intruso: 1 }))), perfil);
});

test('equipamento é limitado a níveis 0–3 e extras 0–5', () => {
  assert.deepEqual(
    validarEquipamento({
      niveis: { tanque: 99, mochila: -1, coldre: 1.9, intruso: 1 }, extras: { municao: 'x', iscas: 50 },
    }),
    { niveis: { tanque: 3, mochila: 0, coldre: 1 }, extras: { municao: 0, iscas: 5 }, arma: 'lancadora', pecas: [] },
  );
  for (const [mandada, vale] of [['matraca', 'matraca'], ['bazuca', 'lancadora'], ['constructor', 'lancadora'], [{}, 'lancadora']]) {
    assert.equal(validarEquipamento({ arma: mandada }).arma, vale);
  }
  const zerado = { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 }, arma: 'lancadora', pecas: [] };
  for (const ruim of [undefined, null, 7, 'x', {}, { niveis: null }]) {
    assert.deepEqual(validarEquipamento(ruim), zerado);
  }
});

test('peças de arma: compra uma vez, vale só para aquela arma, e o perfil antigo continua valendo', async () => {
  const { armaCom, comprarPeca, iniciarExpedicao: iniciar, perfilNovo: novo, validarPerfil: validar } = await import('../shared/economia.js');
  const { CONFIG: C } = await import('../shared/config.js');
  const rico = { ...novo(), pontos: 100 };
  const com = comprarPeca(rico, 'matraca', 'silenciador');
  assert.equal(com.pontos, 100 - C.pecas.silenciador.custo);
  assert.deepEqual(com.pecas, { lancadora: [], matraca: ['silenciador'], agulha: [] });
  assert.deepEqual(rico.pecas.matraca, [], 'não altera o recebido');
  assert.equal(comprarPeca(com, 'matraca', 'silenciador'), null);
  assert.equal(comprarPeca(novo(), 'matraca', 'mira'), null, 'sem pontos');
  for (const [a, p] of [['nada', 'mira'], ['matraca', 'constructor']]) assert.equal(comprarPeca(rico, a, p), null);
  assert.deepEqual(iniciar(com, {}, 'matraca').equipamento.pecas, ['silenciador']);
  assert.deepEqual(iniciar(com, {}, 'agulha').equipamento.pecas, []);

  const { pecas, ...antigo } = { ...rico, niveis: { tanque: 2, mochila: 1, coldre: 0 } };
  assert.equal(validar(antigo).pontos, 100);
  assert.deepEqual(validar(antigo).pecas, novo().pecas);

  for (const nome of Object.keys(C.armas)) assert.deepEqual(armaCom(nome), C.armas[nome]);
  assert.deepEqual(['lancadora', 'matraca', 'agulha'].map((n) => armaCom(n, ['pente']).pente), [6, 15, 3]);
  assert.ok(armaCom('lancadora', ['silenciador', 'mira']).ruido < C.armas.lancadora.ruido);
});
