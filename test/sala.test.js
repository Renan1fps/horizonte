import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarSala } from '../server/sala.js';

const EQUIPAMENTO = { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } };

/** Partida falsa com o contrato da seção 5: anota as chamadas e deixa o teste mandar no resto. */
function montar() {
  const falsa = { chamadas: [], versao: 0, eventos: [], resultado: null, correcao: null, criada: null };
  const anotar = (nome) => (...args) => {
    falsa.chamadas.push([nome, ...args]);
  };
  const terminadas = [];
  const sala = criarSala({
    codigo: '471928',
    criarPartida(opcoes) {
      falsa.criada = opcoes;
      return {
        ...Object.fromEntries(['interagir', 'largar', 'atirar', 'lancarIsca', 'acenar',
          'ausentar', 'voltar', 'depurar'].map((nome) => [nome, anotar(nome)])),
        mover(...args) {
          falsa.chamadas.push(['mover', ...args]);
          return falsa.correcao;
        },
        passo() {},
        estado: () => ({ seq: 1 }),
        mundo: () => ({ versao: falsa.versao }),
        drenarEventos: () => falsa.eventos.splice(0),
        resultado: () => falsa.resultado,
        resumo: () => ({ resumo: true }),
      };
    },
    aoTerminar: (...args) => terminadas.push(args),
  });

  function pessoa(nome, token) {
    const p = { recebidas: [], encerrada: false };
    Object.assign(p, sala.conectar((msg) => p.recebidas.push(msg), () => { p.encerrada = true; }));
    p.ultima = (tipo) => p.recebidas.findLast((m) => m.tipo === tipo);
    p.quantas = (tipo) => p.recebidas.filter((m) => m.tipo === tipo).length;
    p.receber({ tipo: 'entrar', nome, token });
    return p;
  }
  const pronto = (p) => p.receber({ tipo: 'pronto', equipamento: EQUIPAMENTO });
  const passar = (seg) => {
    for (let i = 0; i < seg * 4; i++) sala.passo(0.25);
  };
  return { sala, falsa, pessoa, pronto, passar, terminadas };
}

test('o quinto a entrar é recusado e as cores não se repetem', () => {
  const { pessoa } = montar();
  const grupo = ['A', 'B', 'C', 'D'].map((n) => pessoa(n));
  const quinto = pessoa('E');
  assert.deepEqual(quinto.recebidas, [{ tipo: 'recusado', motivo: 'cheia' }]);
  assert.deepEqual(grupo[0].ultima('sala').jogadores.map((j) => j.cor), [0, 1, 2, 3]);
  assert.equal(grupo[0].ultima('sala').fase, 'base');
});

test('quem chega no meio recebe "em andamento"', () => {
  const { pessoa, pronto } = montar();
  pronto(pessoa('A'));
  assert.deepEqual(pessoa('B').recebidas, [{ tipo: 'recusado', motivo: 'em-andamento' }]);
});

test('começa só quando todos os conectados estão prontos', () => {
  const { pessoa, pronto, falsa } = montar();
  const [a, b, c] = ['A', 'B', 'C'].map((n) => pessoa(n));
  pronto(a);
  pronto(b);
  assert.equal(falsa.criada, null);
  c.fechar();
  assert.deepEqual(falsa.criada.jogadores.map((j) => j.nome), ['A', 'B']);
  assert.deepEqual(a.recebidas.slice(-4).map((m) => m.tipo), ['sala', 'comecou', 'mundo', 'estado']);
  assert.equal(a.ultima('comecou').partidaId, falsa.criada.partidaId);
  assert.equal(a.ultima('sala').fase, 'expedicao');
});

test('voltar aos 119 s devolve a mesma pessoa; aos 121 s, não', () => {
  for (const [seg, volta] of [[119, true], [121, false]]) {
    const { pessoa, pronto, passar, falsa } = montar();
    const a = pessoa('A');
    const b = pessoa('B');
    pronto(a);
    pronto(b);
    const { id, token } = b.ultima('bemvindo');
    b.fechar();
    assert.deepEqual(falsa.chamadas.at(-1), ['ausentar', id]);
    assert.equal(a.ultima('sala').jogadores[1].conectado, false);
    passar(seg);

    const deNovo = pessoa('B', token);
    if (volta) {
      assert.deepEqual(deNovo.ultima('bemvindo'), { tipo: 'bemvindo', id, token, codigo: '471928' });
      assert.deepEqual(falsa.chamadas.at(-1), ['voltar', id]);
      assert.deepEqual(deNovo.recebidas.map((m) => m.tipo),
        ['bemvindo', 'sala', 'comecou', 'mundo', 'estado']);
    } else {
      assert.deepEqual(deNovo.recebidas, [{ tipo: 'recusado', motivo: 'em-andamento' }]);
      assert.equal(falsa.chamadas.some(([nome]) => nome === 'voltar'), false);
    }
  }
});

test('a segunda conexão com o mesmo token substitui a primeira', () => {
  const { pessoa, pronto, falsa, sala } = montar();
  const a = pessoa('A');
  pronto(a);
  const { id, token } = a.ultima('bemvindo');
  const nova = pessoa('A', token);
  assert.equal(a.encerrada, true);
  assert.equal(nova.ultima('bemvindo').id, id);
  a.fechar(); // o socket antigo fecha depois e não pode derrubar a pessoa
  a.receber({ tipo: 'largar' });
  assert.deepEqual(falsa.chamadas, []);
  const antes = a.recebidas.length;
  sala.passo(0.05);
  assert.equal(a.recebidas.length, antes);
  assert.equal(nova.quantas('estado'), 2);
});

test('na base, quem caiu cede a vaga para quem chega', () => {
  const { pessoa } = montar();
  const grupo = ['A', 'B', 'C', 'D'].map((n) => pessoa(n));
  grupo[1].fechar();
  const novo = pessoa('E');
  assert.equal(novo.ultima('sala').jogadores.length, 4);
  assert.equal(novo.ultima('sala').jogadores.find((j) => j.nome === 'E').cor, 1);
});

test('repassa as mensagens válidas e devolve a correção', () => {
  const { pessoa, pronto, falsa } = montar();
  const a = pessoa('A');
  pronto(a);
  const { id } = a.ultima('bemvindo');
  const olhar = { rotY: 1, rotX: 0 };
  const passo = { x: 1, z: 2, ...olhar, postura: 'pe' };
  falsa.correcao = { x: 0, z: 0 };
  a.receber({ tipo: 'mover', ...passo, intruso: 1 });
  a.receber({ tipo: 'interagir', segurando: true });
  a.receber({ tipo: 'atirar', ...olhar });
  a.receber({ tipo: 'lancarIsca', ...olhar });
  a.receber({ tipo: 'largar' });
  a.receber({ tipo: 'acenar' });
  assert.deepEqual(falsa.chamadas, [
    ['mover', id, passo], ['interagir', id, true], ['atirar', id, olhar],
    ['lancarIsca', id, olhar], ['largar', id], ['acenar', id],
  ]);
  assert.deepEqual(a.ultima('corrigir'), { tipo: 'corrigir', x: 0, z: 0 });
});

test('depurar só passa com DEBUG_JOGO=1', (t) => {
  const antes = process.env.DEBUG_JOGO;
  t.after(() => {
    if (antes === undefined) delete process.env.DEBUG_JOGO;
    else process.env.DEBUG_JOGO = antes;
  });
  const { pessoa, pronto, falsa } = montar();
  const a = pessoa('A');
  pronto(a);
  delete process.env.DEBUG_JOGO;
  a.receber({ tipo: 'depurar', cmd: 'mare', arg: 59 });
  assert.deepEqual(falsa.chamadas, []);
  process.env.DEBUG_JOGO = '1';
  a.receber({ tipo: 'depurar', cmd: 'mare', arg: 59 });
  assert.deepEqual(falsa.chamadas, [['depurar', 'mare', 59]]);
});

test('mensagens inválidas não chegam à partida', () => {
  const { pessoa, pronto, falsa } = montar();
  const a = pessoa('A');
  pronto(a);
  const ruins = [
    null, undefined, 7, 'x', [], {}, { tipo: 'nada' }, { tipo: '__proto__' }, { tipo: 'passo' },
    { tipo: 'mover' }, { tipo: 'mover', x: NaN, z: 0, rotY: 0, rotX: 0, postura: 'pe' },
    { tipo: 'mover', x: 1, z: '2', rotY: 0, rotX: 0, postura: 'pe' },
    { tipo: 'mover', x: 1, z: 2, rotY: 0, rotX: 0, postura: 'voando' },
    { tipo: 'interagir', segurando: 1 }, { tipo: 'atirar', rotY: Infinity, rotX: 0 },
    { tipo: 'lancarIsca' }, { tipo: 'largarItem' }, { tipo: 'largarItem', item: 3 }, { tipo: 'guardarArma', guardada: 'sim' }, { tipo: 'ping', t: {} }, { tipo: 'pronto' }, { tipo: 'entrar' },
  ];
  const antes = a.recebidas.length;
  for (const ruim of ruins) a.receber(ruim);
  assert.deepEqual(falsa.chamadas, []);
  assert.equal(a.recebidas.length, antes);
});

test('nome: limpa controles, limita a 16 e nunca fica vazio', () => {
  const { pessoa } = montar();
  const nomes = ['  A\u0000na\n ', 'x'.repeat(40), { a: 1 }].map((n) => pessoa(n));
  assert.deepEqual(nomes.at(-1).ultima('sala').jogadores.map((j) => j.nome),
    ['Ana', 'x'.repeat(16), 'Jogador 3']);
});

test('quem sai da base libera a vaga na hora, e o grupo que ficou pronto começa', () => {
  const { pessoa, pronto, falsa } = montar();
  const a = pessoa('A');
  const b = pessoa('B');
  pronto(a);
  b.receber({ tipo: 'sair' });
  assert.equal(b.dentro(), false);
  assert.deepEqual(falsa.criada.jogadores.map((j) => j.nome), ['A']);
  a.receber({ tipo: 'sair' });
  assert.equal(a.dentro(), true, 'na expedição, sair é só fechar a página');
});

test('mundo só vai quando a versão muda; eventos vão para todos', () => {
  const { sala, pessoa, pronto, falsa } = montar();
  const a = pessoa('A');
  pronto(a);
  sala.passo(0.05);
  sala.passo(0.05);
  assert.equal(a.quantas('mundo'), 1);
  assert.equal(a.quantas('estado'), 3);
  falsa.versao = 1;
  falsa.eventos.push({ nome: 'coleta' });
  sala.passo(0.05);
  assert.equal(a.quantas('mundo'), 2);
  assert.deepEqual(a.ultima('evento'), { tipo: 'evento', nome: 'coleta' });
});

test('o fim devolve todos à base, e quem estava fora recebe o resultado ao voltar', () => {
  const { sala, pessoa, pronto, falsa, terminadas } = montar();
  const a = pessoa('A');
  const b = pessoa('B');
  pronto(a);
  pronto(b);
  b.fechar();
  falsa.resultado = { partidaId: 'p', motivo: 'mare' };
  sala.passo(0.05);
  assert.deepEqual(a.ultima('fim'), { tipo: 'fim', partidaId: 'p', motivo: 'mare' });
  assert.deepEqual(a.recebidas.at(-1).fase, 'base');
  assert.equal(a.recebidas.at(-1).jogadores[0].pronto, false);
  assert.deepEqual(terminadas, [[falsa.resultado, { resumo: true }]]);

  const { token } = b.ultima('bemvindo');
  assert.equal(pessoa('B', token).ultima('fim').partidaId, 'p');
  falsa.resultado = null;
  pessoa('C');
  assert.equal(a.ultima('sala').jogadores.length, 3);
});

test('a aparência é validada, muda na base e chega à sala e à partida', () => {
  const { pessoa, pronto, falsa } = montar();
  const a = pessoa('A');
  const b = pessoa('B');
  const zero = { corpo: 0, capacete: 0, cor: 0, detalhe: 0 };
  assert.deepEqual(b.ultima('sala').jogadores[0].aparencia, zero);
  a.receber({ tipo: 'aparencia', aparencia: { corpo: 3, capacete: 99, cor: -1, detalhe: '2', outro: 'x'.repeat(999) } });
  const vale = { corpo: 3, capacete: 7, cor: 0, detalhe: 0 };
  assert.deepEqual(b.ultima('sala').jogadores[0].aparencia, vale);
  a.receber({ tipo: 'aparencia', aparencia: null });
  a.receber({ tipo: 'aparencia', aparencia: vale });
  pronto(a);
  pronto(b);
  assert.deepEqual(falsa.criada.jogadores.map((j) => j.aparencia), [vale, zero]);
  a.receber({ tipo: 'aparencia', aparencia: zero });
  assert.deepEqual(falsa.criada.jogadores[0].aparencia, vale, 'não muda no meio');
});

test('missões: qualquer um escolhe uma das três, todos veem, e ela vai para a partida', () => {
  const { pessoa, pronto, falsa } = montar();
  const a = pessoa('Ana');
  const b = pessoa('Bia');
  const { oferta, escolhida } = a.ultima('sala').missoes;
  assert.equal(oferta.length, 3);
  assert.equal(escolhida, null);
  b.receber({ tipo: 'missao', id: oferta[1].id });
  const vista = a.ultima('sala').missoes;
  assert.equal(vista.escolhida, oferta[1].id);
  assert.equal(vista.quem, a.ultima('sala').jogadores[1].id);
  for (const id of ['nada', 7, undefined, '__proto__']) b.receber({ tipo: 'missao', id });
  assert.equal(a.ultima('sala').missoes.escolhida, oferta[1].id, 'inválida não muda nada');
  pronto(a);
  pronto(b);
  assert.equal(falsa.criada.missao, oferta[1].id);
  assert.equal(a.ultima('sala').missoes, undefined, 'na expedição ela vem no estado');
});

test('missões: null desce sem nenhuma, e na volta a escolha recomeça', () => {
  const { sala, pessoa, pronto, falsa } = montar();
  const a = pessoa('Ana');
  a.receber({ tipo: 'missao', id: a.ultima('sala').missoes.oferta[0].id });
  a.receber({ tipo: 'missao', id: null });
  pronto(a);
  assert.equal(falsa.criada.missao, null);
  falsa.resultado = { partidaId: 'p', jogadores: [] };
  sala.passo(0.05);
  assert.equal(a.ultima('sala').missoes.escolhida, null);
  assert.equal(a.ultima('sala').missoes.oferta.length, 3);
});
