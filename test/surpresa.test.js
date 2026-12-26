import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarPartida } from '../server/partida.js';
import { criarSifao } from '../server/sifao.js';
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

test('ninho: quem vive nele não se muda, e volta depois de perder a pessoa', () => {
  const casa = { x: 0, z: 300, raio: S.ninho.raio };
  const longe = (b) => Math.hypot(b.estado().x - casa.x, b.estado().z - casa.z);
  for (let semente = 1; semente <= 12; semente++) {
    const b = criarSifao({ x: 4, z: 300, aleatorio: gerador(semente) });
    b.morar(casa);
    // Foge à frente dele por 60 m, e some.
    for (let z = 306; z < 366; z += 2.6 * DT) b.passo(DT, [{ id: 'a', x: 0, z, estado: 'ativo', postura: 'pe', ar: 100 }]);
    assert.ok(longe(b) > 30, `semente ${semente}: perseguiu, ${longe(b)}`);
    for (let i = 0; i < 60 / DT; i++) b.passo(DT, []);
    for (let i = 0; i < 300 / DT; i++) {
      b.passo(DT, []);
      assert.ok(longe(b) < casa.raio + 4, `semente ${semente}: ${longe(b)}`);
    }
  }
});

test('ninho: acaba quando levam todo o prêmio, mesmo com os sifões vivos, ou quando eles morrem', () => {
  const relogio = () => {
    const s = criarSurpresa({ aleatorio: gerador(1), tipo: 'ninho', emSeg: 0 });
    const passo = (vivos, noChao, dt = DT) => s.passo(dt, { tSeg: 1, pode: true, grupo: [], vivos: new Set(vivos), noChao: new Set(noChao), acharNinho: () => ({ x: 0, z: 300 }), porNoChao: (p) => p });
    passo([], []);
    assert.ok(passo([], [], S.avisoSeg + 1).comecou);
    s.habitar(['s1', 's2'], ['i1', 'c1']);
    return { s, passo };
  };
  const a = relogio();
  assert.ok(!a.passo(['s1', 's2'], ['c1', 'i1', 'x']).acabou);
  assert.ok(!a.passo(['s2'], ['c1', 'x']).acabou);
  const fim = a.passo(['s2'], ['x']);
  assert.deepEqual([fim.acabou, fim.recolhido, a.s.estado()], [true, true, null]);
  const b = relogio();
  const morreram = b.passo([], ['c1']);
  assert.deepEqual([morreram.acabou, morreram.recolhido], [true, false]);
});

test('ninho na partida: recolher tudo o fecha, e avisa uma vez só', () => {
  const parada = { passo: () => ({ derrubados: [] }), ouvir() {}, acertar() {}, estado: () => ({ x: 0, z: 560, rotY: 0, estado: 'vagar' }) };
  const t = montar('ninho', 1, { emSeg: 1, trocas: { criarMaquina: () => parada } });
  const antes = new Set([...t.p.mundo().itens, ...t.p.mundo().capsulas].map((i) => i.id));
  t.passar(S.avisoSeg + 2);
  const { sifoes } = t.s();
  const premio = () => [...t.p.mundo().itens, ...t.p.mundo().capsulas].filter((i) => !antes.has(i.id));
  assert.equal(premio().length, S.ninho.cristais[0] + 1);
  t.p.depurar('camada', { id: 'a', camada: t.s().z >= CONFIG.camadas[2].zMin ? 'Fundo' : 'Mata' });
  for (let i = 0; i < 40 && premio().length > 0; i++) {
    const alvo = premio()[0];
    t.p.depurar('ar', { id: 'a' });
    t.ir(alvo);
    t.p.interagir('a', true);
    t.passar(1.5);
    t.p.interagir('a', false);
    t.passar(0.1);
  }
  assert.equal(premio().length, 0, 'pegou tudo');
  assert.equal(t.s(), null);
  assert.ok(sifoes.some((id) => t.p.estado().sifoes.some((o) => o.id === id)), 'com sifões vivos');
  const fins = t.eventos.filter((e) => e.nome === 'surpresaAcabou');
  assert.deepEqual(fins.map((e) => e.dados), [{ tipo: 'ninho', recolhido: true }]);
});
