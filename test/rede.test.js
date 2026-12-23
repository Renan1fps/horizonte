import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { WebSocket as WS } from 'ws';
import { criarRede } from '../client/rede.js';
import { iniciarServidor } from '../server/index.js';

// O critério da T03 são 30 s: DURACAO_REDE_SEG=30 npm test. No dia a dia, 3 s bastam.
const DURACAO_SEG = Number(process.env.DURACAO_REDE_SEG ?? 3);
const EQUIPAMENTO = { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } };

const jogador = (x, z, rotY) => ({ id: 'a', x, z, rotY, rotX: 0, ar: 50 });
const estado = (tSeg, extra = {}) => ({
  seq: 0, tSeg, planetaMin: tSeg, ritmo: 1, motorRestaSeg: null, jogadores: [],
  maquina: { x: 0, z: 0, rotY: 0, estado: 'vagar' },
  guincho: { pos: 0, operador: null, passageiros: [] },
  nucleo: { x: 0, z: 540, ativo: false, portador: null }, iscas: [], ...extra,
});

function criarPartidaFalsa() {
  let tSeg = 0;
  const nada = () => {};
  return {
    mover: () => null, interagir: nada, largar: nada, atirar: nada, lancarIsca: nada, acenar: nada,
    ausentar: nada, voltar: nada, depurar: nada,
    passo(dt) { tSeg += dt; },
    estado: () => estado(tSeg),
    mundo: () => ({ versao: 0, itens: [], capsulas: [], recargasDaNave: 2 }),
    drenarEventos: () => [], resultado: () => null, resumo: () => ({}),
  };
}

const subir = () => iniciarServidor({ porta: 0, criarPartida: criarPartidaFalsa, aoTerminar() {} });

/** Troca os globais do navegador que rede.js usa. */
function navegador(t, { host = 'teste', WebSocket = globalThis.WebSocket } = {}) {
  const guardado = new Map();
  const novos = {
    WebSocket,
    location: { protocol: 'http:', host },
    sessionStorage: {
      getItem: (c) => guardado.get(c) ?? null,
      setItem: (c, v) => guardado.set(c, v),
    },
  };
  for (const [nome, value] of Object.entries(novos)) {
    const antes = Object.getOwnPropertyDescriptor(globalThis, nome);
    Object.defineProperty(globalThis, nome, { value, configurable: true, writable: true });
    t.after(() => {
      if (antes) Object.defineProperty(globalThis, nome, antes);
      else delete globalThis[nome];
    });
  }
}

class SocketFalso {
  static OPEN = 1;
  static criados = [];
  readyState = 0;
  enviadas = [];
  constructor() { SocketFalso.criados.push(this); }
  send(dados) { this.enviadas.push(JSON.parse(dados)); }
  close() { this.readyState = 3; }
  abrir() { this.readyState = 1; this.onopen(); }
  chegar(msg) { this.onmessage({ data: JSON.stringify(msg) }); }
}

/** rede.js com socket e relógio falsos. */
async function redeFalsa(t) {
  SocketFalso.criados = [];
  navegador(t, { WebSocket: SocketFalso });
  let agora = 1000;
  t.mock.method(performance, 'now', () => agora);
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const status = [];
  const mensagens = [];
  const rede = criarRede({
    aoMensagem: (m) => mensagens.push(m),
    aoStatus: (...s) => status.push(s.filter(Boolean).join(':')),
  });
  t.after(() => rede.fechar());
  await Promise.resolve();
  const avancar = (ms) => {
    for (let i = 0; i < ms; i += 100) {
      agora += 100;
      t.mock.timers.tick(100);
    }
  };
  const travar = (ms) => { agora += ms; }; // o relógio anda e nenhum timer roda
  return { rede, status, mensagens, avancar, travar, socket: () => SocketFalso.criados.at(-1), agora: () => agora };
}

test('interpola entre dois estados, com ângulo pelo caminho curto', async (t) => {
  const { rede, socket, agora } = await redeFalsa(t);
  assert.equal(rede.estadoEm(agora()), null);
  socket().abrir();
  // Os dois chegam juntos, como numa rajada: vale o tSeg, não a hora de chegada.
  socket().chegar({ tipo: 'estado', ...estado(1, { jogadores: [jogador(0, 10, 3.1)] }) });
  socket().chegar({ tipo: 'estado', ...estado(1.05, {
    jogadores: [{ ...jogador(2, 20, -3.1), ar: 40 }],
    maquina: { x: 4, z: 8, rotY: 1, estado: 'cacar' },
    guincho: { pos: 0.5, operador: 'a', passageiros: [] },
  }) });

  const meio = rede.estadoEm(agora() + 100 - 25);
  const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} e ${b}`);
  perto(meio.jogadores[0].x, 1);
  perto(meio.jogadores[0].z, 15);
  perto(meio.jogadores[0].rotY, Math.PI);
  assert.equal(meio.jogadores[0].ar, 40);
  perto(meio.maquina.x, 2);
  assert.equal(meio.maquina.estado, 'cacar');
  perto(meio.guincho.pos, 0.25);
  assert.equal(rede.estadoEm(agora() + 5000).jogadores[0].x, 2, 'sem estado novo, congela');
  assert.equal(rede.estadoEm(agora() - 5000).jogadores[0].x, 0);
});

test('guarda o token e repete a entrada ao reconectar', async (t) => {
  const { rede, status, socket, avancar } = await redeFalsa(t);
  rede.enviar('criar', { nome: 'Ana' });
  const primeiro = socket();
  primeiro.abrir();
  assert.deepEqual(primeiro.enviadas, [{ tipo: 'criar', nome: 'Ana' }]);
  primeiro.chegar({ tipo: 'bemvindo', id: 'a', token: 'tk', codigo: '471928' });
  assert.equal(rede.lugar(), '471928');
  primeiro.onclose({ code: 1006 });
  avancar(1900);
  assert.equal(socket(), primeiro);
  avancar(100);
  assert.notEqual(socket(), primeiro);
  socket().abrir();
  assert.deepEqual(socket().enviadas, [{ tipo: 'entrar', nome: 'Ana', codigo: '471928', token: 'tk' }]);
  socket().chegar({ tipo: 'bemvindo', id: 'a', token: 'tk', codigo: '471928' });
  assert.deepEqual(status, ['conectando', 'conectado', 'reconectando', 'conectado']);
  rede.enviar('entrar', { nome: 'Ana', codigo: '111222' });
  assert.deepEqual(socket().enviadas.at(-1), { tipo: 'entrar', nome: 'Ana', codigo: '111222' }, 'o token é só da sala dele');
  socket().chegar({ tipo: 'recusado', motivo: 'codigo' });
  assert.equal(rede.lugar(), '');
});

test('3 s de silêncio viram "reconectando"', async (t) => {
  const { status, socket, avancar } = await redeFalsa(t);
  socket().abrir();
  avancar(3000);
  assert.deepEqual(status, ['conectando', 'conectado']);
  avancar(1000);
  assert.deepEqual(status, ['conectando', 'conectado', 'reconectando']);
});

test('página travada não conta como silêncio do servidor', async (t) => {
  const { status, socket, avancar, travar } = await redeFalsa(t);
  socket().abrir();
  avancar(1000);
  travar(6000);
  avancar(3000);
  assert.deepEqual(status, ['conectando', 'conectado'], 'dá tempo de a fila chegar');
  avancar(1000);
  assert.deepEqual(status, ['conectando', 'conectado', 'reconectando'], 'o silêncio de verdade continua valendo');
});

test('avisa conexão ruim acima de 250 ms e volta ao normal', async (t) => {
  const { rede, status, socket, agora } = await redeFalsa(t);
  socket().abrir();
  const responder = (ms) => socket().chegar({ tipo: 'pong', t: agora() - ms });
  responder(400);
  assert.equal(rede.atrasoMs(), 400);
  for (let i = 0; i < 5; i++) responder(0);
  assert.deepEqual(status, ['conectando', 'conectado', 'ruim', 'conectado']);
});

test('recusado e substituído informam o motivo, e substituído não reconecta', async (t) => {
  const { rede, status, socket, avancar } = await redeFalsa(t);
  rede.enviar('entrar', { nome: 'Ana' });
  socket().abrir();
  socket().chegar({ tipo: 'recusado', motivo: 'cheia' });
  rede.enviar('entrar', { nome: 'Ana' });
  socket().chegar({ tipo: 'bemvindo', id: 'a', token: 'tk' });
  socket().onclose({ code: 4001 });
  avancar(5000);
  assert.equal(SocketFalso.criados.length, 1);
  assert.deepEqual(status, ['conectando', 'recusado:cheia', 'conectado', 'recusado:substituida']);
});

test('1.000 mensagens inválidas não derrubam o servidor', async (t) => {
  const servidor = await subir();
  t.after(() => servidor.fechar());
  const url = `ws://127.0.0.1:${servidor.porta}/ws`;
  const abrir = async () => {
    const ws = new WS(url);
    await new Promise((ok, falhou) => ws.once('open', ok).once('error', falhou));
    return ws;
  };
  const responde = (ws) => new Promise((ok) => {
    ws.on('message', (dados) => {
      const msg = JSON.parse(dados);
      if (msg.tipo === 'pong' && msg.t === 42) ok(true);
    });
    ws.once('close', () => ok(false));
    ws.send('{"tipo":"ping","t":42}');
  });

  const ruins = ['', '{', 'null', '[]', '"x"', '{"tipo":1}', '{"tipo":"mover","x":1e999}',
    '{"tipo":"entrar","nome":{}}', Buffer.from([0, 255, 1]), `{"tipo":"ping","t":1,"a":"${'x'.repeat(2000)}"}`];
  // 90 por conexão ficam abaixo do limite de 100 por segundo.
  for (let enviadas = 0; enviadas < 1000;) {
    const ws = await abrir();
    for (let i = 0; i < 90 && enviadas < 1000; i++) ws.send(ruins[enviadas++ % ruins.length]);
    assert.equal(await responde(ws), true, 'a conexão continua de pé');
    ws.terminate();
  }

  const apressado = await abrir();
  for (let i = 0; i < 150; i++) apressado.send('{');
  assert.equal(await responde(apressado), false, 'mais de 100 por segundo fecha a conexão');
  assert.equal(await responde(await abrir()), true);
});

test('o servidor não entrega nada fora de dist', async (t) => {
  const servidor = await subir();
  t.after(() => servidor.fechar());
  for (const caminho of ['/..%2fpackage.json', '/..%5cpackage.json', '/%2e%2e/package.json', '/%', '/%00']) {
    const resposta = await fetch(`http://127.0.0.1:${servidor.porta}${caminho}`);
    assert.equal(resposta.status, 404, caminho);
  }
});

test(`duas conexões reais recebem estado a 20 Hz por ${DURACAO_SEG} s`, async (t) => {
  const servidor = await subir();
  t.after(() => servidor.fechar());
  navegador(t, { host: `127.0.0.1:${servidor.porta}` });
  let contando = false;
  const clientes = ['A', 'B'].map((nome) => {
    const c = { estados: 0 };
    c.entrou = new Promise((ok) => {
      c.rede = criarRede({
        aoStatus() {},
        aoMensagem(msg) {
          if (msg.tipo === 'bemvindo') ok();
          if (msg.tipo === 'estado' && contando) c.estados++;
        },
      });
    });
    c.rede.enviar('criar', { nome });
    t.after(() => c.rede.fechar());
    return c;
  });
  // Cada uma na sua sala, com a sua partida.
  await Promise.all(clientes.map((c) => c.entrou));
  for (const c of clientes) c.rede.enviar('pronto', { equipamento: EQUIPAMENTO });
  await esperar(500);

  contando = true;
  const inicio = performance.now();
  await esperar(DURACAO_SEG * 1000);
  contando = false;
  const seg = (performance.now() - inicio) / 1000;
  for (const c of clientes) {
    const media = c.estados / seg;
    t.diagnostic(`${media.toFixed(2)} estados/s, atraso ${c.rede.atrasoMs().toFixed(1)} ms`);
    assert.ok(media >= 19 && media <= 21, `${media} por segundo`);
    assert.ok(c.rede.estadoEm(performance.now()).tSeg > 0);
  }
});
