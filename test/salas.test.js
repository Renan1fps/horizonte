// Várias salas: códigos, limites e partidas que não se misturam, por conexões simuladas.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarPartida } from '../server/partida.js';
import { criarSalas } from '../server/salas.js';
import { lerCodigo, mostrarCodigo } from '../shared/convite.js';

const EQUIPAMENTO = { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } };

function montar(opcoes = {}) {
  const terminadas = [];
  const salas = criarSalas({ criarPartida, aoTerminar: (r) => terminadas.push(r), ...opcoes });
  function conexao(endereco = 'casa') {
    const p = { recebidas: [] };
    Object.assign(p, salas.conectar((m) => p.recebidas.push(m), () => {}, endereco));
    p.ultima = (tipo) => p.recebidas.findLast((m) => m.tipo === tipo);
    p.mandar = (tipo, dados) => {
      p.receber({ tipo, ...dados });
      return p.recebidas.findLast((m) => m.tipo === 'bemvindo' || m.tipo === 'recusado');
    };
    return p;
  }
  const passar = (seg) => {
    for (let i = 0; i < seg * 4; i++) salas.passo(0.25);
  };
  return { salas, conexao, passar, terminadas };
}
const pronto = (p) => p.mandar('pronto', { equipamento: EQUIPAMENTO });

test('lê o código com espaço, traço ou dentro do link', () => {
  for (const texto of ['471928', ' 471 928 ', '471-928', '#sala=471928', 'https://x.app/?a=123456#sala=471928']) {
    assert.equal(lerCodigo(texto), '471928', texto);
  }
  for (const texto of ['', '47192', '4719280', 'vale-7391', '#sala=Vale-7391', null, 471928, {}]) {
    assert.equal(lerCodigo(texto), '');
  }
  assert.equal(mostrarCodigo('471928'), '471 928');
});

test('duas salas com partidas independentes', () => {
  const { conexao, passar, terminadas } = montar();
  const [a, b, c, d] = [conexao(), conexao(), conexao(), conexao()];
  const { codigo: um } = a.mandar('criar', { nome: 'Ana' });
  const { codigo: dois } = c.mandar('criar', { nome: 'Caio' });
  assert.match(um, /^\d{6}$/);
  assert.notEqual(um, dois);
  assert.equal(b.mandar('entrar', { nome: 'Bia', codigo: mostrarCodigo(um) }).codigo, um);
  assert.equal(d.mandar('entrar', { nome: 'Davi', codigo: dois }).codigo, dois);
  assert.deepEqual(a.ultima('sala').jogadores.map((j) => j.nome), ['Ana', 'Bia']);
  assert.deepEqual(c.ultima('sala').jogadores.map((j) => j.nome), ['Caio', 'Davi']);

  pronto(a);
  pronto(b);
  passar(5);
  assert.ok(a.ultima('estado').tSeg > 4);
  assert.equal(c.ultima('estado'), undefined, 'a outra sala continua na base');
  pronto(c);
  pronto(d);
  passar(5);
  assert.notEqual(a.ultima('comecou').partidaId, c.ultima('comecou').partidaId);
  assert.ok(a.ultima('estado').tSeg - c.ultima('estado').tSeg > 4, 'cada uma com o seu relógio');

  // Andar numa sala não mexe na outra.
  const { x, z } = a.ultima('estado').jogadores[0];
  const antes = c.ultima('estado').jogadores;
  a.mandar('mover', { x, z: z + 0.3, rotY: 1, rotX: 0, postura: 'pe' });
  passar(0.25);
  assert.equal(a.ultima('estado').jogadores[0].z, z + 0.3);
  assert.deepEqual(c.ultima('estado').jogadores.map((j) => [j.x, j.z]), antes.map((j) => [j.x, j.z]));

  // A primeira sala perde todo mundo e termina; a segunda segue.
  a.fechar();
  b.fechar();
  passar(130);
  assert.deepEqual(terminadas.map((r) => r.partidaId), [a.ultima('comecou').partidaId]);
  assert.equal(c.ultima('fim'), undefined);
  assert.ok(c.ultima('estado').tSeg > 130);
});

test('código inexistente, sala cheia, partida em andamento, e a mesma conexão tenta de novo', () => {
  const { conexao } = montar();
  const { codigo } = conexao().mandar('criar', { nome: 'A' });
  const outro = codigo === '000000' ? '000001' : '000000';
  const quinta = conexao();
  for (const errado of [outro, 'abc', 7, undefined]) {
    assert.deepEqual(quinta.mandar('entrar', { nome: 'E', codigo: errado }), { tipo: 'recusado', motivo: 'codigo' });
  }
  const grupo = [1, 2, 3].map(() => conexao());
  for (const p of grupo) assert.equal(p.mandar('entrar', { nome: 'x', codigo }).tipo, 'bemvindo');
  assert.equal(quinta.mandar('entrar', { nome: 'E', codigo }).motivo, 'cheia');

  const { codigo: outra } = grupo[0].mandar('sair') && grupo[0].mandar('criar', { nome: 'x' });
  assert.notEqual(outra, codigo);
  pronto(grupo[0]);
  assert.equal(quinta.mandar('entrar', { nome: 'E', codigo: outra }).motivo, 'em-andamento');
  assert.equal(quinta.mandar('entrar', { nome: 'E', codigo }).tipo, 'bemvindo', 'a vaga de quem saiu');
});

test('voltar com o token devolve o lugar; o token não vale em outra sala', () => {
  const { conexao, passar } = montar();
  const a = conexao();
  const { id, token, codigo } = a.mandar('criar', { nome: 'A' });
  const { codigo: outra } = conexao().mandar('criar', { nome: 'B' });
  pronto(a);
  passar(1);
  a.fechar();
  assert.notEqual(conexao().mandar('entrar', { nome: 'A', codigo: outra, token }).id, id);
  const volta = conexao();
  assert.equal(volta.mandar('entrar', { nome: 'A', codigo, token }).id, id);
  assert.equal(volta.ultima('comecou').partidaId, a.ultima('comecou').partidaId);
});

test('sala vazia some depois de 5 minutos; com alguém, não', () => {
  const { salas, conexao, passar } = montar();
  const a = conexao();
  const { codigo } = a.mandar('criar', { nome: 'A' });
  passar(400);
  assert.equal(salas.quantas(), 1);
  a.fechar();
  passar(290);
  const b = conexao();
  assert.equal(b.mandar('entrar', { nome: 'B', codigo }).tipo, 'bemvindo');
  b.fechar();
  passar(310);
  assert.equal(salas.quantas(), 0);
  assert.equal(conexao().mandar('entrar', { nome: 'B', codigo }).motivo, 'codigo');
});

test('limites: total de salas, salas por endereço e códigos errados', () => {
  const cheio = montar({ maxSalas: 2 });
  for (const quem of ['x', 'y']) assert.equal(cheio.conexao(quem).mandar('criar', {}).tipo, 'bemvindo');
  assert.equal(cheio.conexao('z').mandar('criar', {}).motivo, 'sem-salas');

  const { conexao, passar } = montar();
  let ultima;
  for (let i = 0; i < 8; i++) ultima = conexao('x').mandar('criar', {});
  const { codigo } = ultima;
  assert.equal(conexao('x').mandar('criar', {}).motivo, 'espera');
  const dona = conexao('y');
  const { token, codigo: dela } = dona.mandar('criar', {});
  dona.fechar();

  const errado = ['000000', '000001', '000002'].find((c) => c !== codigo && c !== dela);
  // Trocar de conexão não zera a conta.
  for (let i = 0; i < 20; i++) assert.equal(conexao('y').mandar('entrar', { codigo: errado }).motivo, 'codigo');
  assert.equal(conexao('y').mandar('entrar', { codigo }).motivo, 'espera');
  assert.equal(conexao('z').mandar('entrar', { codigo }).tipo, 'bemvindo', 'os outros endereços seguem');
  assert.equal(conexao('y').mandar('entrar', { codigo: dela, token }).tipo, 'bemvindo', 'quem tem lugar volta');
  passar(61);
  assert.equal(conexao('y').mandar('entrar', { codigo }).tipo, 'bemvindo');
});

test('um erro numa partida fecha só a sala dela', (t) => {
  t.mock.method(console, 'error', () => {});
  let quebrar = false;
  let criadas = 0;
  const { salas, conexao, passar } = montar({
    criarPartida(opcoes) {
      const partida = criarPartida(opcoes);
      if (criadas++ > 0) return partida;
      const { passo } = partida;
      return Object.assign(partida, { passo(dt) { if (quebrar) throw new Error('teste'); passo(dt); } });
    },
  });
  const [a, b] = [conexao(), conexao()];
  for (const p of [a, b]) {
    p.mandar('criar', {});
    pronto(p);
  }
  quebrar = true;
  passar(1);
  assert.equal(a.ultima('recusado').motivo, 'codigo');
  assert.equal(b.ultima('recusado'), undefined);
  assert.ok(b.ultima('estado').tSeg > 0.9);
  assert.equal(salas.quantas(), 1);
  assert.equal(a.mandar('criar', {}).tipo, 'bemvindo');
});

test('ping responde antes e depois de entrar, e lixo é ignorado', () => {
  const { conexao } = montar();
  const a = conexao();
  a.receber({ tipo: 'ping', t: 5 });
  assert.deepEqual(a.recebidas, [{ tipo: 'pong', t: 5 }]);
  for (const ruim of [null, 7, 'x', [], {}, { tipo: 'mover' }, { tipo: 'sair' }, { tipo: 'ping', t: {} }]) a.receber(ruim);
  assert.equal(a.recebidas.length, 1);
});
