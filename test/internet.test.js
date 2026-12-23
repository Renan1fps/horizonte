// O que muda quando o jogo sai deste computador: endereço, código de acesso e atraso da rede.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { PerspectiveCamera } from 'three';
import { WebSocket as WS, WebSocketServer } from 'ws';
import { criarJogador } from '../client/jogador.js';
import { criarRede } from '../client/rede.js';
import { iniciarServidor, lerAmbiente } from '../server/index.js';
import { criarPartida } from '../server/partida.js';
import { gravarRegistro } from '../server/registro.js';
import { centroDaTrilha } from '../shared/terreno.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));

test('sem variáveis, só neste computador; com elas, avisa se faltar o código', () => {
  assert.deepEqual(lerAmbiente({}), { opcoes: { porta: 47311, endereco: '127.0.0.1', codigo: '' }, avisos: [] });
  const aberto = lerAmbiente({ PORT: '8080', HOST: '0.0.0.0' });
  assert.deepEqual(aberto.opcoes, { porta: 8080, endereco: '0.0.0.0', codigo: '' });
  assert.equal(aberto.avisos.length, 1);
  assert.deepEqual(lerAmbiente({ HOST: '0.0.0.0', CODIGO_SALA: ' vale ' }).avisos, []);
  for (const PORT of ['abc', '-1', '70000', '80.5']) assert.throws(() => lerAmbiente({ PORT }), /PORT inválida/);
});

test('com código, só entra quem o tem, e quem erra não ocupa vaga', async (t) => {
  const servidor = await iniciarServidor({ porta: 0, codigo: 'Vale-7391' });
  const abertas = [];
  t.after(() => {
    for (const ws of abertas) ws.terminate();
    return servidor.fechar();
  });
  const conectar = async () => {
    const ws = new WS(`ws://127.0.0.1:${servidor.porta}/ws`);
    abertas.push(ws);
    const recebidas = [];
    ws.on('message', (dados) => recebidas.push(JSON.parse(dados)));
    await new Promise((pronto) => ws.once('open', pronto));
    return async (dados) => {
      const antes = recebidas.length;
      ws.send(JSON.stringify({ tipo: 'entrar', nome: 'Lia', ...dados }));
      while (recebidas.length === antes) await esperar(5);
      return recebidas[antes];
    };
  };
  const curiosa = await conectar();
  for (const dados of [{}, { codigo: 'errado' }, { codigo: 7 }, { token: 'x' }]) {
    assert.deepEqual(await curiosa(dados), { tipo: 'recusado', motivo: 'codigo' });
  }
  assert.equal((await curiosa({ codigo: 'Vale-7391' })).motivo, 'codigo', 'logo depois de errar, nem o certo passa');
  await esperar(1050);
  assert.equal((await curiosa({ codigo: 'vale-7391' })).tipo, 'bemvindo');
  // As quatro vagas continuam lá para quem tem o código.
  for (let i = 0; i < 3; i++) assert.equal((await (await conectar())({ codigo: 'Vale-7391' })).tipo, 'bemvindo');
  assert.equal((await (await conectar())({ codigo: 'Vale-7391' })).motivo, 'cheia');
});

test('disco só de leitura: o registro falha sozinho, sem derrubar nada', async () => {
  const resultado = { partidaId: '12345678', jogadores: [] };
  // Um arquivo no lugar da pasta: criar registros/ ali dentro é impossível, como num disco travado.
  const promessa = gravarRegistro(resultado, {}, join(RAIZ, 'package.json', 'registros'));
  await assert.rejects(promessa);
});

test('num Linux: todo import tem as mesmas maiúsculas do arquivo', () => {
  const arquivos = execFileSync('git', ['ls-files', 'client', 'server', 'shared'], { cwd: RAIZ, encoding: 'utf8' })
    .split('\n').filter((a) => a.endsWith('.js'));
  assert.ok(arquivos.length > 20);
  const existe = (arquivo) => {
    let pasta = RAIZ;
    return relative(RAIZ, arquivo).split(sep).every((parte) => {
      const tem = readdirSync(pasta).includes(parte);
      pasta = join(pasta, parte);
      return tem;
    });
  };
  for (const arquivo of arquivos) {
    const texto = execFileSync('git', ['show', `:${arquivo}`], { cwd: RAIZ, encoding: 'utf8' });
    for (const [, alvo] of texto.matchAll(/^\s*(?:import|export)[^'"]*?['"](\.[^'"]+)['"]/gm)) {
      assert.ok(existe(resolve(RAIZ, dirname(arquivo), alvo)), `${arquivo} importa ${alvo}`);
    }
  }
});

/** Um intermediário que segura cada mensagem 75 ms, mais até 25 ms de variação, sem trocar a ordem. */
function atrasar(porta) {
  const servidor = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  servidor.on('connection', (deLa) => {
    const deCa = new WS(`ws://127.0.0.1:${porta}/ws`);
    const aberta = new Promise((pronto) => deCa.once('open', pronto));
    const passar = (origem, destino) => {
      let ultima = 0;
      origem.on('message', (dados) => {
        ultima = Math.max(ultima, performance.now() + 75 + Math.random() * 25);
        setTimeout(async () => {
          await aberta;
          if (destino.readyState === WS.OPEN) destino.send(dados.toString());
        }, ultima - performance.now());
      });
      origem.on('close', () => destino.close());
    };
    passar(deLa, deCa);
    passar(deCa, deLa);
  });
  return servidor;
}

test('com 150 ms de ida e volta: anda, corre, atira, embarca e desce sem correção', { timeout: 60_000 }, async (t) => {
  const maquinaParada = () => ({
    ouvir() {}, acertar() {}, passo: () => ({ derrubados: [] }), estado: () => ({ x: 0, z: 555, rotY: 0, estado: 'vagar' }),
  });
  let partida;
  const servidor = await iniciarServidor({
    porta: 0, criarPartida: (o) => (partida = criarPartida(o, { criarMaquina: maquinaParada })), aoTerminar() {},
  });
  const meio = atrasar(servidor.porta);
  await new Promise((pronto) => meio.once('listening', pronto));

  // O cliente de verdade, com uma página de mentira.
  const memoria = () => {
    const m = new Map();
    return { getItem: (c) => m.get(c) ?? null, setItem: (c, v) => m.set(c, v) };
  };
  const falsos = {
    window: new EventTarget(), localStorage: memoria(), sessionStorage: memoria(),
    document: Object.assign(new EventTarget(), { pointerLockElement: null, exitPointerLock() {} }),
    location: { protocol: 'http:', host: `127.0.0.1:${meio.address().port}` },
  };
  for (const [nome, value] of Object.entries(falsos)) Object.defineProperty(globalThis, nome, { value, configurable: true, writable: true });

  let meuId;
  let comecou = false;
  const correcoes = [];
  const elemento = new EventTarget();
  elemento.requestPointerLock = () => { document.pointerLockElement = elemento; };
  const rede = criarRede({
    aoStatus() {},
    aoMensagem(msg) {
      if (msg.tipo === 'bemvindo') meuId = msg.id;
      if (msg.tipo === 'comecou') comecou = true;
      if (msg.tipo === 'corrigir') {
        const { x, z } = jogador.posicao();
        correcoes.push(`${etapa}: ${Math.hypot(msg.x - x, msg.z - z).toFixed(2)} m`);
        jogador.corrigir(msg.x, msg.z);
      }
    },
  });
  const camera = new PerspectiveCamera();
  const jogador = criarJogador({ camera, elemento, enviar: rede.enviar });
  let etapa = 'início';
  t.after(async () => {
    jogador.destruir();
    rede.fechar();
    for (const ws of meio.clients) ws.terminate();
    meio.close();
    await servidor.fechar();
  });
  const evento = (alvo, tipo, dados) => alvo.dispatchEvent(Object.assign(new Event(tipo), dados));
  const tecla = (code, baixo) => evento(window, baixo ? 'keydown' : 'keyup', { code });
  const ate = async (condicao, seg = 8) => {
    const limite = performance.now() + seg * 1000;
    while (!condicao()) {
      assert.ok(performance.now() < limite, `${etapa}: esperou demais por ${condicao}`);
      await esperar(10);
    }
  };
  let eu;
  let estado;
  let antes = performance.now();
  const quadro = () => {
    const agora = performance.now();
    estado = rede.estadoEm(agora);
    eu = estado?.jogadores.find(({ id }) => id === meuId);
    if (eu) jogador.atualizar((agora - antes) / 1000, { meuId, eu, estado, eventos: [] });
    antes = agora;
  };
  /** Quadros de verdade por \`seg\` segundos, com o olhar na trilha. */
  const andar = async (seg, sentido) => {
    const fim = performance.now() + seg * 1000;
    while (performance.now() < fim) {
      quadro();
      const { x, z } = jogador.posicao();
      const alvo = Math.atan2(-(centroDaTrilha(z + 5 * sentido) - x), -5 * sentido);
      const gira = Math.atan2(Math.sin(alvo - camera.rotation.y), Math.cos(alvo - camera.rotation.y));
      evento(document, 'mousemove', { movementX: Math.max(-200, Math.min(200, (-gira / 0.0022) * 0.3)), movementY: 0 });
      await esperar(12);
    }
  };

  await esperar(300);
  rede.enviar('entrar', { nome: 'Longe' });
  await ate(() => meuId);
  rede.enviar('pronto', { equipamento: { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } } });
  await ate(() => comecou);
  await ate(() => (quadro(), eu));
  evento(elemento, 'mousedown', { button: 0 });

  etapa = 'andar';
  tecla('KeyW', true);
  await andar(2, 1);
  etapa = 'correr até cansar';
  tecla('ShiftLeft', true);
  await andar(6.5, 1);
  tecla('ShiftLeft', false);
  etapa = 'agachar';
  tecla('KeyC', true);
  await andar(1.5, 1);
  tecla('KeyC', true);
  etapa = 'atirar e virar';
  evento(elemento, 'mousedown', { button: 0 });
  await andar(1, -1);
  assert.equal(eu.municao, 5);
  tecla('KeyW', false);
  await andar(0.5, -1);
  const { x, z } = jogador.posicao();
  assert.ok(Math.hypot(eu.x - x, eu.z - z) < 0.1, 'o servidor chegou ao mesmo lugar');
  assert.ok(rede.atrasoMs() > 140, `${rede.atrasoMs()} ms`);
  assert.deepEqual(correcoes, []);

  etapa = 'nave';
  partida.depurar('camada', { id: meuId, camada: 'Crista' });
  partida.depurar('motor');
  await andar(0.5, -1);
  jogador.corrigir(eu.x, eu.z);
  correcoes.length = 0;
  tecla('KeyW', true);
  await andar(1.4, -1);
  tecla('KeyW', false);
  await ate(() => (quadro(), eu.alvo?.tipo === 'embarcar'));
  tecla('KeyE', true);
  await ate(() => (quadro(), eu.naNave));
  tecla('KeyE', false);
  await andar(0.3, 1);
  tecla('KeyG', true);
  await ate(() => (quadro(), !eu.naNave));
  tecla('KeyW', true);
  await andar(1.5, 1);
  tecla('KeyW', false);
  assert.deepEqual(correcoes, [], 'descer da nave');
});
