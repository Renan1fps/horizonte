import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarPartida } from '../server/partida.js';
import { SURPRESAS, criarSurpresa } from '../server/surpresa.js';
import { CABANAS } from '../shared/cabanas.js';
import { CONFIG } from '../shared/config.js';
import { gerador } from '../shared/terreno.js';

const DT = 1 / CONFIG.tickHz;
const S = CONFIG.surpresas;
const montar = (tipo, quantos = 1, { emSeg = 1, pecas = [], arma = 'lancadora', trocas = {} } = {}) => {
  const p = criarPartida({ partidaId: 'p', semente: 9, jogadores: ['a', 'b', 'c', 'd'].slice(0, quantos).map((id, cor) => ({ id, nome: id, cor,
    equipamento: { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 }, arma, pecas } })) },
  { surpresa: { tipo, emSeg }, batedores: 0, ...trocas });
  const eventos = [];
  const avisados = new Map(); // cada pedaço, como apareceu
  const t = { p, eventos, avisados, eu: () => p.estado().jogadores[0], s: () => p.estado().surpresa,
    passar(seg) { for (let i = 0; i < Math.round(seg / DT); i++) { p.passo(DT); eventos.push(...p.drenarEventos()); for (const a of p.estado().surpresa?.alvos ?? []) if (!avisados.has(a.id)) avisados.set(a.id, a); } },
    ir(alvo) {
      for (let i = 0; i < 9000; i++) {
        const j = t.eu();
        const d = Math.hypot(alvo.x - j.x, alvo.z - j.z);
        if (d < 0.05) return;
        const m = Math.min(0.15, d);
        p.mover('a', { x: j.x + ((alvo.x - j.x) / d) * m, z: j.z + ((alvo.z - j.z) / d) * m, rotY: 0, rotX: 0, postura: 'pe' });
        t.passar(DT);
      }
    } };
  return t;
};
const nomes = (t) => t.eventos.filter((e) => e.nome.startsWith('surpresa')).map((e) => e.nome);

test('sorteio: no máximo um por partida, na janela certa, e às vezes nenhum', () => {
  const vistos = {};
  for (let s = 0; s < 300; s++) {
    const { tipo } = criarSurpresa({ aleatorio: gerador(s) });
    vistos[tipo] = (vistos[tipo] ?? 0) + 1;
  }
  assert.ok(vistos.null > 50 && vistos.null < 130, JSON.stringify(vistos));
  for (const tipo of SURPRESAS) assert.ok(vistos[tipo] > 40, JSON.stringify(vistos));
});

test('tempestade: avisa, gasta mais ar ao relento, poupa quem está sob um teto, e acaba', () => {
  const t = montar('tempestade');
  const c = CABANAS[0];
  t.ir({ x: 0, z: 34 });
  assert.equal(t.s().fase, 'aviso');
  t.passar(S.avisoSeg);
  assert.equal(t.s().fase, 'agora');
  const gasto = (seg) => { const { ar } = t.eu(); t.passar(seg); return ar - t.eu().ar; };
  const fora = gasto(4);
  t.ir(c);
  const dentro = gasto(4);
  assert.ok(Math.abs(fora / dentro - S.tempestade.arMult) < 0.02, `${fora} ${dentro}`);
  t.passar(S.tempestade.duraSeg);
  assert.equal(t.s(), null);
  assert.deepEqual(nomes(t), ['surpresaAviso', 'surpresaComecou', 'surpresaAcabou']);
});

test('tempestade: a máquina ouve de menos longe', () => {
  let alcance = 0;
  const maquina = { passo: () => ({ derrubados: [] }), ouvir: (s) => { if (s.tipo === 'tiro') alcance = s.alcance; }, acertar() {}, estado: () => ({ x: 0, z: 400, rotY: 0, estado: 'vagar' }) };
  for (const [pecas, mult] of [[[], S.tempestade.somMult], [['silenciador'], S.tempestade.somMult * CONFIG.pecas.silenciador.ruidoMult]]) {
    alcance = 0;
    const t = montar('tempestade', 1, { pecas, trocas: { criarMaquina: () => maquina } });
    t.passar(S.avisoSeg + 2);
    t.p.atirar('a', { rotY: 0, rotX: 0 });
    t.passar(0.1);
    assert.ok(Math.abs(alcance - CONFIG.armas.lancadora.ruido * mult) < 1e-6, `${alcance}`);
    const tiro = t.eventos.find((e) => e.nome === 'tiro');
    assert.equal(tiro.dados.silenciado === true, pecas.length > 0);
  }
});

test('destroços: cada um mostra antes onde cai, tira ar sem derrubar, e deixa itens com os cristais', () => {
  const t = montar('destrocos');
  t.ir({ x: 0, z: 34 });
  const antes = new Set(t.p.mundo().itens.map((i) => i.id));
  const { avisados } = t;
  let ar = null;
  for (let i = 0; i < 45 / DT; i++) {
    t.passar(DT);
    for (const a of t.s()?.alvos ?? []) {
      if (a.id === 'd2' && a.restaSeg < 3 && ar === null) { t.ir(a); ar = t.eu().ar; }
    }
  }
  const caidos = t.eventos.filter((e) => e.nome === 'destrocoCaiu');
  assert.equal(caidos.length, S.destrocos.quantos);
  for (const e of caidos) assert.ok(Math.hypot(e.x - avisados.get(e.dados.id).x, e.z - avisados.get(e.dados.id).z) < 0.02);
  assert.ok([...avisados.values()].every((a) => a.restaSeg > S.destrocos.marcaSeg - 0.1));
  const novos = t.p.mundo().itens.filter((i) => !antes.has(i.id));
  assert.equal(novos.filter((i) => i.tipo === 'cristal').length, S.destrocos.cristais);
  assert.equal(novos.length, S.destrocos.quantos);
  assert.ok(t.eventos.some((e) => e.nome === 'atingido' && e.autor === 'a'));
  assert.equal(t.eu().estado, 'ativo');
  assert.equal(t.s(), null);
});

test('destroços: quem fica na nave não é alvo, e ao sair não cai tudo de uma vez', () => {
  const t = montar('destrocos');
  t.passar(S.avisoSeg + 10);
  assert.equal(t.avisados.size, 0);
  t.ir({ x: 0, z: CONFIG.nave.z + CONFIG.nave.raio + 1 });
  t.passar(1);
  assert.equal(t.s().alvos.length, 1);
});

test('ninho: longe de todos, com prêmio, dentro do limite de bichos, e acaba quando os sifões dele morrem', () => {
  for (const quantos of [1, 4]) {
    const t = montar('ninho', quantos, { emSeg: 5 });
    t.passar(6);
    const aviso = t.s();
    assert.ok(aviso.z >= S.ninho.zMin - 3 && aviso.z <= S.ninho.zMax + 3);
    const itens = t.p.mundo().itens.length;
    t.passar(S.avisoSeg);
    const agora = t.s();
    assert.deepEqual([agora.x, agora.z, agora.restaSeg], [aviso.x, aviso.z, null]);
    assert.ok(agora.sifoes.length >= 3 && agora.sifoes.length <= S.ninho.sifoes[quantos - 1]);
    assert.ok(t.p.estado().sifoes.length <= S.ninho.vivosMax);
    assert.equal(t.p.mundo().itens.length - itens, S.ninho.cristais[quantos - 1]);
    for (const id of agora.sifoes) {
      const s = t.p.estado().sifoes.find((o) => o.id === id);
      assert.ok(Math.hypot(s.x - aviso.x, s.z - aviso.z) < 14);
    }
  }
});

test('com o motor ligado antes, não começa; e cada peça muda a arma', () => {
  const t = montar('tempestade', 1, { emSeg: 10 });
  t.p.depurar('motor');
  t.passar(40);
  assert.deepEqual(nomes(t), []);
  const com = montar(null, 1, { pecas: ['pente'], arma: 'agulha' });
  const sem = montar(null, 1, { arma: 'agulha' });
  assert.deepEqual([com.eu().municao, sem.eu().municao], [3, 2]);
  assert.equal(com.eu().municao + com.eu().reserva, sem.eu().municao + sem.eu().reserva, 'não traz mais balas');
  assert.deepEqual(com.eu().pecas, ['pente']);
});
