import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera } from 'three';
import { criarJogador, mover, movimentoEm } from '../client/jogador.js';
import { criarPartida } from '../server/partida.js';
import { CONFIG } from '../shared/config.js';
import { TRONCOS, altura, centroDaTrilha, gerador, resolverColisao } from '../shared/terreno.js';

const QUADRO = 1 / 60;
const PARADA = { frente: 0, lado: 0, correr: false, agachar: false, rotY: Math.PI, semAr: false, nucleo: false };
const perto = (a, b, folga) => assert.ok(Math.abs(a - b) <= folga, `${a} não é ${b}`);

function andar(m, entrada, seg, dt = QUADRO) {
  for (let i = 0; i < Math.round(seg / dt); i++) m = mover(m, { ...PARADA, ...entrada }, dt);
  return m;
}
const velocidade = (entrada, dt) => {
  const a = andar(movimentoEm(0, 480), entrada, 1, dt);
  const b = andar(a, entrada, 1, dt);
  return Math.hypot(b.x - a.x, b.z - a.z);
};

test('velocidades do CONFIG em qualquer taxa de quadros, e a diagonal não é mais rápida', () => {
  const v = CONFIG.velocidade;
  for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
    perto(velocidade({ frente: 1 }, dt), v.andar, 0.06);
    perto(velocidade({ frente: 1, lado: 1 }, dt), v.andar, 0.06);
    perto(velocidade({ frente: 1, lado: -1, correr: true }, dt), v.correr, 0.1);
    perto(velocidade({ frente: 1, armaGuardada: true }, dt), v.andar * CONFIG.arma.guardadaMult, 0.07);
    perto(velocidade({ frente: 1, correr: true, nucleo: true, armaGuardada: true }, dt), v.nucleo, 0.05);
    perto(velocidade({ lado: 1, agachar: true }, dt), v.agachar, 0.04);
    perto(velocidade({ frente: 1, correr: true, nucleo: true }, dt), v.nucleo, 0.05);
    perto(velocidade({ frente: 1, correr: true, semAr: true }, dt), v.semAr, 0.04);
  }
});

test('frente e lado seguem o olhar, e a aceleração leva uns 0,15 s', () => {
  const inicio = movimentoEm(0, 480);
  assert.ok(andar(inicio, { frente: 1, rotY: Math.PI }, 1).z > 482, 'π olha para o Fundo');
  assert.ok(andar(inicio, { frente: 1, rotY: 0 }, 1).z < 478);
  assert.ok(andar(inicio, { lado: 1, rotY: 0 }, 1).x > 2);
  const v = Math.hypot(...['vx', 'vz'].map((k) => andar(inicio, { frente: 1 }, 0.15)[k]));
  perto(v, 3.2 * 0.95, 0.05);
});

test('segurar Shift mantém a corrida, sem limite de tempo', () => {
  let m = movimentoEm(0, 480);
  for (let i = 0; i < 60 * 60; i++) {
    m = mover(m, { ...PARADA, correr: true, frente: i % 120 < 60 ? 1 : -1 }, QUADRO);
    assert.equal(m.postura, 'correndo');
  }
});

test('a automática: um clique é um tiro, segurar avisa o servidor, e soltar ou o pente vazio param', (t) => {
  const j = montar(t);
  j.visao.eu.arma = 'matraca';
  j.passar(0.1);
  j.clicar(0); // só captura o mouse
  j.clicar(0);
  j.soltarBotao(0);
  j.passar(0.5);
  assert.equal(j.tirar('atirar').length, 1);
  assert.equal(j.tirar('gatilho').length, 0);
  j.clicar(0);
  j.passar(0.4);
  assert.deepEqual(j.tirar('gatilho').map((g) => g.apertado), [true]);
  j.soltarBotao(0);
  assert.deepEqual(j.tirar('gatilho').map((g) => g.apertado), [true, false]);
  j.visao.eu.municao = 0;
  j.passar(0.2);
  j.clicar(0);
  assert.equal(j.tirar('atirar').length, 2);
  assert.equal(j.tirar('recarregar').length, 1, 'clicar vazio também recarrega');
  j.tecla('KeyR');
  assert.equal(j.tirar('recarregar').length, 2);
  j.tecla('KeyV');
  assert.equal(j.tirar('usarCapsula').length, 1);
});

test('andar contra um tronco desliza, sem travar nem tremer', () => {
  const tronco = TRONCOS.find((t) => t.z > 200 && Math.abs(t.x) < 20);
  for (const lateral of [0.05, 0.3, 0.8]) {
    let m = movimentoEm(tronco.x + lateral, tronco.z - tronco.raio - 1);
    let recuos = 0;
    for (let i = 0; i < 60 * 4; i++) {
      const novo = mover(m, { ...PARADA, frente: 1 }, QUADRO);
      if (novo.z < m.z - 1e-4 || novo.x < m.x - 1e-4) recuos++;
      m = novo;
    }
    assert.ok(m.z > tronco.z + tronco.raio, `passou, começando a ${lateral} m do centro`);
    assert.equal(recuos, 0);
  }
});

/** Uma pessoa apertando teclas ao acaso, com vontade de seguir a trilha. */
function criarPiloto(semente) {
  const sorteio = gerador(semente);
  let ate = 0;
  let entrada = PARADA;
  return (seg, m) => {
    if (seg >= ate) {
      ate = seg + 0.2 + sorteio() * 2;
      const naTrilha = sorteio() < 0.6;
      const dz = 6;
      const rumo = Math.atan2(-(centroDaTrilha(m.z + dz) - m.x), -dz);
      entrada = {
        ...PARADA,
        frente: naTrilha || sorteio() < 0.7 ? 1 : -1,
        lado: naTrilha ? 0 : Math.floor(sorteio() * 3) - 1,
        correr: sorteio() < 0.5,
        agachar: sorteio() < 0.2,
        rotY: naTrilha ? rumo : sorteio() * Math.PI * 2,
      };
    }
    return entrada;
  };
}

test('pass list 17: 60 s de percurso variado, 0 correções do servidor', () => {
  for (let semente = 1; semente <= 12; semente++) {
    const p = criarPartida(
      {
        partidaId: 'x', semente,
        jogadores: [{ id: 'a', nome: 'A', cor: 0, equipamento: {
          niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } } }],
      },
      { criarMaquina: () => ({
        ouvir() {}, acertar() {}, passo: () => ({ derrubados: [] }),
        estado: () => ({ x: 0, z: 0, rotY: 0, estado: 'vagar' }),
      }) },
    );
    p.depurar('camada', { id: 'a', camada: 'Mata' });
    const { x, z } = p.estado().jogadores[0];
    const sorteio = gerador(semente + 1000);
    const piloto = criarPiloto(semente);
    let m = movimentoEm(x, z);
    let fila = [];
    let envio = 0;
    let servidor = 0;
    let correcoes = 0;
    let andou = 0;
    for (let seg = 0; seg < 60;) {
      const dt = 1 / 144 + sorteio() * (1 / 40); // quadros irregulares
      seg += dt;
      const antes = m;
      m = mover(m, piloto(seg, m), dt);
      const passo = Math.hypot(m.x - antes.x, m.z - antes.z);
      andou += passo;
      assert.deepEqual(resolverColisao(m.x, m.z, 0.4), { x: m.x, z: m.z });
      envio += dt;
      if (envio >= 0.05) {
        envio -= 0.05;
        fila.push({ x: m.x, z: m.z, rotY: 0, rotX: 0, postura: m.postura });
      }
      servidor += dt;
      if (servidor >= 0.05) {
        servidor -= 0.05;
        if (sorteio() < 0.7) { // às vezes a rede segura as mensagens e solta juntas
          for (const msg of fila) if (p.mover('a', msg)) correcoes++;
          fila = [];
        }
        p.passo(0.05);
      }
    }
    assert.equal(correcoes, 0, `semente ${semente}`);
    assert.ok(andou > 100, `andou ${andou} m`);
  }
});

/** criarJogador com janela e documento falsos. */
function montar(t, extra = {}) {
  const guardado = new Map();
  const novos = {
    window: new EventTarget(),
    document: Object.assign(new EventTarget(), { pointerLockElement: null, exitPointerLock() {} }),
    localStorage: { getItem: (c) => guardado.get(c) ?? null, setItem: (c, v) => guardado.set(c, v) },
  };
  for (const [nome, value] of Object.entries(novos)) {
    const antes = Object.getOwnPropertyDescriptor(globalThis, nome);
    Object.defineProperty(globalThis, nome, { value, configurable: true, writable: true });
    t.after(() => {
      if (antes) Object.defineProperty(globalThis, nome, antes);
      else delete globalThis[nome];
    });
  }
  const elemento = new EventTarget();
  elemento.requestPointerLock = () => { document.pointerLockElement = elemento; };
  const enviadas = [];
  const camera = new PerspectiveCamera();
  const jogador = criarJogador({ camera, elemento, enviar: (tipo, dados) => enviadas.push([tipo, dados]) });
  const eu = {
    id: 'a', x: 0, z: 480, rotY: Math.PI, rotX: 0, ar: 100, nucleo: false, noGuincho: false,
    estado: 'ativo', municao: 6, iscas: 2, ...extra,
  };
  const amigos = [{ ...eu, id: 'b', x: 5, z: 470, estado: 'ativo' }, { ...eu, id: 'c', x: -5, z: 460, estado: 'caido' }];
  const visao = { meuId: 'a', eu, estado: { jogadores: [eu, ...amigos] } };
  const evento = (alvo, tipo, dados = {}) => alvo.dispatchEvent(Object.assign(new Event(tipo), dados));
  return {
    jogador, camera, eu, visao, amigos,
    tecla: (code, tipo = 'keydown') => evento(window, tipo, { code }),
    clicar: (button) => evento(elemento, 'mousedown', { button }),
    soltarBotao: (button) => evento(window, 'mouseup', { button }),
    mouse: (movementX, movementY) => evento(document, 'mousemove', { movementX, movementY }),
    desfocar: () => evento(window, 'blur'),
    passar(seg) { for (let i = 0; i < Math.round(seg * 60); i++) jogador.atualizar(QUADRO, visao); },
    tirar(tipo) { return enviadas.filter(([nome]) => nome === tipo).map(([, dados]) => dados); },
  };
}

test('envia mover a 20 Hz, com a posição local e a câmera na altura dos olhos', (t) => {
  const j = montar(t);
  j.tecla('KeyW');
  j.passar(2);
  const movs = j.tirar('mover');
  assert.ok(movs.length >= 39 && movs.length <= 40, `${movs.length}`);
  assert.ok(movs.at(-1).z > 485);
  perto(j.camera.position.y - altura(j.jogador.posicao().z), 1.65, 0.06);
  j.tecla('KeyC');
  j.tecla('KeyW', 'keyup');
  j.passar(1);
  perto(j.camera.position.y - altura(j.jogador.posicao().z), 1.05, 0.02);
  assert.equal(j.tirar('mover').at(-1).postura, 'agachado');
});

test('ações saem na hora, com cadência, e perder o foco solta as teclas', (t) => {
  const j = montar(t);
  j.passar(0.1);
  j.clicar(0); // só captura o mouse
  assert.equal(j.tirar('atirar').length, 0);
  j.clicar(0);
  j.clicar(0);
  assert.equal(j.tirar('atirar').length, 1);
  j.passar(0.7);
  j.clicar(0);
  assert.equal(j.tirar('atirar').length, 2);
  j.tecla('KeyT');
  assert.equal(j.jogador.maos().iscaNaMao, true);
  j.tecla('KeyT');
  j.passar(0.7);
  j.clicar(0);
  assert.equal(j.tirar('lancarIsca').length, 0, 'a segunda vez guarda');
  j.tecla('KeyT');
  j.clicar(0);
  assert.equal(j.tirar('lancarIsca').length, 1);
  assert.equal(j.jogador.maos().iscaNaMao, false);
  j.clicar(2);
  j.passar(0.5);
  assert.ok(j.camera.fov < 43, 'segurar o botão direito aproxima');
  j.soltarBotao(2);
  j.passar(1);
  assert.equal(j.camera.fov, 70);
  assert.deepEqual(j.tirar('mirar'), [{ mirando: true }, { mirando: false }]);
  j.tecla('KeyE');
  j.tecla('KeyE');
  j.tecla('KeyW');
  j.desfocar();
  assert.deepEqual(j.tirar('interagir'), [{ segurando: true }, { segurando: false }]);
  j.passar(0.5);
  const { z } = j.jogador.posicao();
  j.passar(0.5);
  assert.equal(j.jogador.posicao().z, z);
  j.eu.nucleo = true;
  j.passar(1);
  j.clicar(0);
  assert.equal(j.tirar('atirar').length, 3, 'com o Núcleo não atira');
});

test('mouse gira, com limite e sensibilidade salva', (t) => {
  const j = montar(t);
  j.passar(0.1);
  j.clicar(0);
  j.mouse(100, 0);
  j.passar(QUADRO);
  perto(Math.abs(j.camera.rotation.y), Math.PI - 0.22, 1e-6);
  j.mouse(0, -400);
  j.mouse(0, -400);
  j.passar(QUADRO);
  assert.equal(j.camera.rotation.x, 1.5);
  assert.equal(j.jogador.sensibilidade(9), 4);
  assert.equal(localStorage.getItem('horizonte.sensibilidade'), '4.00');
});

test('correção curta: posição na hora, câmera em 100 ms; longa, direto', (t) => {
  const j = montar(t);
  j.passar(0.1);
  j.jogador.corrigir(1, 480);
  assert.deepEqual(j.jogador.posicao(), { x: 1, z: 480 });
  j.passar(QUADRO);
  assert.ok(j.camera.position.x > 0.05 && j.camera.position.x < 0.5);
  j.passar(0.1);
  perto(j.camera.position.x, 1, 0.01);
  j.jogador.corrigir(-9, 480);
  j.passar(QUADRO);
  perto(j.camera.position.x, -9, 0.01);
});

test('caído olha mas não anda; na cabine segue o servidor; morto assiste e troca de amigo', (t) => {
  const j = montar(t);
  j.passar(0.1);
  j.tecla('KeyW');
  j.eu.estado = 'caido';
  j.passar(1);
  assert.equal(j.jogador.posicao().z < 480.4, true);
  perto(j.camera.position.y - altura(480), 0.45, 0.05);

  j.eu.estado = 'ativo';
  j.eu.noGuincho = true;
  Object.assign(j.eu, { x: 12, z: 400 });
  j.passar(0.1);
  assert.deepEqual(j.jogador.posicao(), { x: 12, z: 400 });
  j.eu.noGuincho = false;
  j.passar(QUADRO);
  perto(j.jogador.posicao().z, 400, 0.1);

  j.eu.estado = 'morto';
  j.passar(0.1);
  j.clicar(0);
  const enviados = j.tirar('mover').length;
  j.passar(0.5);
  assert.equal(j.tirar('mover').length, enviados);
  const longe = (amigo) => Math.hypot(j.camera.position.x - amigo.x, j.camera.position.z - amigo.z);
  perto(longe(j.amigos[0]), 3.2, 0.6);
  j.clicar(0);
  j.passar(QUADRO);
  perto(longe(j.amigos[1]), 3.2, 0.6);
  j.clicar(0);
  j.passar(QUADRO);
  perto(longe(j.amigos[0]), 3.2, 0.6);
});

test('a bordo, a câmera fica na cabine, sobe com a nave e volta ao chão ao descer', (t) => {
  const j = montar(t);
  j.passar(0.1);
  j.visao.estado.motorRestaSeg = 30;
  Object.assign(j.eu, { naNave: true, x: 0, z: 15 });
  j.passar(1);
  const noChao = j.camera.position.y;
  assert.ok(noChao - altura(15) > 5);
  j.clicar(0);
  j.clicar(0);
  assert.equal(j.tirar('atirar').length, 0);
  j.eu.estado = 'extraido';
  j.visao.naveSubiu = 40;
  j.passar(QUADRO);
  perto(j.camera.position.y - noChao, 40, 0.2);
  Object.assign(j.eu, { estado: 'ativo', naNave: false });
  j.passar(QUADRO);
  perto(j.jogador.posicao().z, 19.5, 0.2);
});

test('derrubado pela máquina: a câmera vira para ela e tomba, mesmo se a expedição acaba', (t) => {
  const j = montar(t);
  j.passar(0.1);
  const { x, z } = j.jogador.posicao();
  j.visao.estado.maquina = { x, z: z - 2, rotY: 0, estado: 'vigiar' };
  j.visao.eventos = [{ nome: 'caiu', autor: 'a', x, z, dados: { motivo: 'maquina' } }];
  j.eu.estado = 'perdido';
  j.passar(QUADRO);
  j.visao.eventos = [];
  j.passar(1.5);
  perto(Math.sin(j.camera.rotation.y), 0, 0.05);
  assert.ok(Math.cos(j.camera.rotation.y) > 0.9, 'olha para a máquina, que está atrás');
  assert.ok(j.camera.position.y - altura(z) < 0.7);
});

test('destruir tira todos os ouvintes', (t) => {
  const j = montar(t);
  j.passar(0.1);
  j.jogador.destruir();
  j.tecla('KeyQ');
  assert.equal(j.tirar('acenar').length, 0);
});

test('Espaço pula na hora, uma vez por aperto, e avisa o servidor', (t) => {
  const j = montar(t);
  j.passar(0.5);
  const chao = j.camera.position.y;
  j.tecla('Space');
  j.passar(0.35);
  assert.ok(j.camera.position.y - chao > 0.5);
  j.tecla('Space');
  j.passar(1.5);
  perto(j.camera.position.y, chao, 0.02);
  assert.equal(j.tirar('pular').length, 1);
  j.tecla('Space');
  j.passar(0.6);
  j.tecla('Space'); // quase no chão: vale ao cair
  j.passar(1.5);
  assert.equal(j.tirar('pular').length, 3);
  j.eu.nucleo = true;
  j.tecla('Space');
  assert.equal(j.tirar('pular').length, 3);
});

test('F guarda e saca; clicar com ela guardada só saca', (t) => {
  const j = montar(t);
  j.passar(1);
  j.clicar(0); // captura o mouse
  j.tecla('KeyF');
  j.clicar(0);
  assert.deepEqual(j.tirar('guardarArma'), [{ guardada: true }, { guardada: false }]);
  assert.equal(j.tirar('atirar').length, 0);
  j.passar(CONFIG.arma.sacarSeg + 0.05);
  j.clicar(0);
  assert.equal(j.tirar('atirar').length, 1);
});

test('I abre a mochila sem parar de andar; clicar no jogo fecha', (t) => {
  const j = montar(t);
  document.exitPointerLock = () => {
    document.pointerLockElement = null;
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  j.passar(0.1);
  j.clicar(0);
  j.tecla('KeyW');
  j.tecla('KeyI');
  assert.equal(j.jogador.inventarioAberto(), true);
  const { z } = j.jogador.posicao();
  j.passar(1);
  assert.ok(j.jogador.posicao().z > z + 2);
  j.clicar(0);
  assert.equal(j.jogador.inventarioAberto(), false);
  assert.equal(j.tirar('atirar').length, 0);
  j.tecla('KeyI');
  j.eu.estado = 'caido';
  j.passar(0.1);
  assert.equal(j.jogador.inventarioAberto(), false);
});
