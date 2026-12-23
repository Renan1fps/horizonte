import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarMusica } from '../client/sintese/musica.js';
import { criarSom, forcaDoMotor, iniciarNoGesto, nivelDoRonco, nivelDosInsetos } from '../client/som.js';

/** Contexto de áudio falso: conta os nós que ainda estão ligados em alguma coisa. */
function contextoFalso() {
  const ligados = new Set();
  const param = () => {
    const p = { value: 0 };
    for (const f of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) {
      p[f] = (v, t) => {
        assert.ok(Number.isFinite(v) && Number.isFinite(t), `${f}(${v}, ${t})`);
        if (f.startsWith('exp')) assert.ok(v > 0, 'rampa exponencial não chega a zero');
        p.value = v;
      };
    }
    return p;
  };
  const no = (nomes = []) => {
    const n = {
      connect(para) { ligados.add(n); return para; },
      disconnect() { ligados.delete(n); },
      start() { n.tocando = true; },
      stop() { n.tocando = false; },
    };
    for (const nome of nomes) n[nome] = param();
    return n;
  };
  const ganhos = []; // na ordem em que nascem: o geral, o do mundo e os das vozes
  const ctx = {
    ganhos, currentTime: 0, sampleRate: 100, ligados,
    destination: no(),
    listener: Object.fromEntries(['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ'].map((p) => [p, param()])),
    createGain: () => (ganhos.push(no(['gain'])), ganhos.at(-1)),
    createOscillator: () => no(['frequency']),
    createBufferSource: () => no(['playbackRate']),
    createBiquadFilter: () => no(['frequency', 'Q']),
    createPanner: () => no(['positionX', 'positionY', 'positionZ']),
    createConvolver: () => no(),
    createDynamicsCompressor: () => no(['threshold', 'knee', 'ratio', 'attack', 'release']),
    createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n) }),
  };
  return ctx;
}

const memoriaFalsa = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

function visaoFalsa() {
  const eu = { id: 'a', camada: 'Mata', ar: 80, estado: 'ativo' };
  return {
    meuId: 'a', eu, eventos: [], distMaquina: 100, mundo: {},
    camera: { x: 0, y: 70, z: 200, rotY: 0, rotX: 0 },
    estado: {
      planetaMin: 5, motorRestaSeg: null, iscas: [], guincho: { pos: 0 },
      jogadores: [eu, { id: 'b', camada: 'Mata' }],
      maquina: { x: 0, z: 300, rotY: 0, estado: 'vagar' },
    },
  };
}

test('pass 22: insetos somem em 1,5 s abaixo de 40 m e voltam em 4 s', () => {
  const dt = 1 / 60;
  const ate = (nivel, dist, alvo) => {
    let s = 0;
    for (; nivel !== alvo; s += dt) nivel = nivelDosInsetos(nivel, dist, dt);
    return s;
  };
  assert.ok(Math.abs(ate(1, 39.9, 0) - 1.5) < 2 * dt);
  assert.ok(Math.abs(ate(0, 40, 1) - 4) < 2 * dt);
  // A máquina cruza 40 m indo e voltando, a 6,5 m/s.
  let nivel = 1;
  let dist = 50;
  const em = (s, v) => {
    for (let t = 0; t < s; t += dt) nivel = nivelDosInsetos(nivel, dist += v * dt, dt);
  };
  em(1.5, -6.5); // 40,25 m
  assert.equal(nivel, 1);
  em(1, -6.5);
  assert.ok(nivel > 0 && nivel < 0.5);
  em(0.7, -6.5);
  assert.equal(nivel, 0);
  em(1.6, 6.5); // volta a cerca de 39,6 m
  assert.equal(nivel, 0);
  em(2.1, 6.5);
  assert.ok(nivel > 0.4 && nivel < 0.6);
  em(2.2, 0);
  assert.equal(nivel, 1);
});

test('motor e ronco do planeta crescem', () => {
  assert.deepEqual([60, 30, 0].map(forcaDoMotor), [0, 0.5, 1]);
  const longe = [0, 10, 17.5, 25, 30].map((min) => nivelDoRonco(min, 100));
  assert.deepEqual(longe.slice(0, 2), [0, 0]);
  assert.ok(longe[2] > 0 && longe[2] < longe[3] && longe[3] < 0.5);
  assert.equal(longe[4], 1);
  assert.ok(nivelDoRonco(30, 5) < 0.5, 'recua com a máquina perto');
});

test('nada toca antes de iniciar(), e o volume fica guardado', () => {
  const memoria = memoriaFalsa();
  let criou = 0;
  const som = criarSom({ memoria, criarContexto: () => (criou++, contextoFalso()) });
  som.atualizar(0.016, visaoFalsa());
  assert.equal(criou, 0);
  assert.equal(som.volume(), 0.8);
  som.volume(0.35);
  assert.equal(criarSom({ memoria }).volume(), 0.35);
  som.volume(7);
  assert.equal(som.volume(), 1);
  som.iniciar();
  som.iniciar();
  assert.equal(criou, 1);
  assert.equal(criarSom({ memoria: { getItem: () => 'x' } }).volume(), 0.8);
});

test('ao recarregar no meio da partida, clique ou tecla libera o som', () => {
  for (const tipo of ['pointerdown', 'keydown']) {
    let criou = 0;
    const som = criarSom({ memoria: memoriaFalsa(), criarContexto: () => (criou++, contextoFalso()) });
    const janela = new EventTarget();
    iniciarNoGesto(janela, () => som.iniciar());
    assert.equal(criou, 0);
    janela.dispatchEvent(new Event(tipo));
    janela.dispatchEvent(new Event(tipo));
    assert.equal(criou, 1, tipo);
  }
});

test('1.000 eventos não passam de 32 vozes nem deixam nós soltos', () => {
  const ctx = contextoFalso();
  const som = criarSom({ criarContexto: () => ctx, memoria: memoriaFalsa() });
  som.iniciar();
  const fixos = ctx.ligados.size;
  const visao = visaoFalsa();
  som.atualizar(0.016, visao);
  const parado = ctx.ligados.size;
  const nomes = ['passo', 'tiro', 'acerto', 'coleta', 'atordoada', 'decolou', 'aceno', 'mudouCamada', 'capsula', 'recarga', 'socorrido'];
  const estados = ['vagar', 'escutar', 'investigar', 'cacar', 'vigiar', 'atordoada'];
  let maior = 0;
  for (let i = 0; i < 100; i++) {
    ctx.currentTime += 0.016;
    visao.eventos = Array.from({ length: 10 }, (_, k) => ({
      nome: nomes[(i + k) % nomes.length], x: k - 5, z: 200 + k, autor: k % 2 ? 'a' : 'b', dados: { postura: 'correndo' },
    }));
    visao.estado.maquina = { x: 0, z: 210 + i * 0.1, rotY: 0, estado: estados[Math.floor(i / 5) % 6] };
    visao.estado.motorRestaSeg = 60 - i * 0.5;
    visao.estado.planetaMin = 25 + i * 0.05;
    visao.estado.guincho.pos = i / 100;
    visao.estado.iscas = [{ id: `k${i % 9}`, x: 2, z: 205, restaSeg: 8 - (i % 8) }];
    visao.eu.ar = 20 - i * 0.2;
    visao.eu.camada = ['Crista', 'Mata', 'Fundo'][i % 3];
    som.atualizar(0.016, visao);
    maior = Math.max(maior, som.quantasVozes());
    assert.ok(som.quantasVozes() <= 32);
  }
  assert.equal(maior, 32, 'o teste precisa chegar ao limite');

  // Tudo volta ao normal: sobram só vento e insetos.
  Object.assign(visao, visaoFalsa());
  visao.eu.camada = 'Mata';
  for (let i = 0; i < 20; i++) {
    ctx.currentTime += 1;
    som.atualizar(0.016, visao);
  }
  assert.equal(som.quantasVozes(), 2);
  assert.equal(ctx.ligados.size, parado);
  som.silenciar();
  assert.equal(som.quantasVozes(), 0);
  assert.equal(ctx.ligados.size, fixos);
});

test('fora do alcance da regra, o som não toca', () => {
  const som = criarSom({ criarContexto: contextoFalso, memoria: memoriaFalsa() });
  som.iniciar();
  const visao = visaoFalsa();
  const tocou = (evento) => {
    som.silenciar();
    visao.eventos = [];
    som.atualizar(0.016, visao);
    const antes = som.quantasVozes();
    visao.eventos = [evento];
    som.atualizar(0.016, visao);
    return som.quantasVozes() > antes;
  };
  for (const [postura, alcance] of [['agachado', 2], ['pe', 16.5], ['correndo', 25]]) {
    const passo = (d) => ({ nome: 'passo', autor: 'b', x: 0, z: 200 + d, dados: { postura } });
    assert.ok(tocou(passo(alcance - 0.5)), postura);
    assert.ok(!tocou(passo(alcance + 0.5)), postura);
  }
  for (const nome of ['capsula', 'recarga', 'socorrido']) {
    const cuidado = (z, deQuem) => ({ nome, autor: nome === 'socorrido' ? 'b' : deQuem, x: 0, z, dados: { quem: deQuem } });
    assert.ok(tocou(cuidado(214, 'b')), nome);
    assert.ok(!tocou(cuidado(216, 'b')), nome);
    assert.ok(tocou(cuidado(400, 'a')), `${nome}: quem recebeu ouve sempre`);
  }
  assert.ok(tocou({ nome: 'tiro', autor: 'b', x: 0, z: 439, dados: {} }));
  assert.ok(!tocou({ nome: 'tiro', autor: 'b', x: 0, z: 441, dados: {} }));
});

test('no fim, o voo cresce e tudo cala antes de o tempo acabar; na partida seguinte, volta', () => {
  const ctx = contextoFalso();
  const som = criarSom({ criarContexto: () => ctx, memoria: null });
  som.iniciar();
  const v = visaoFalsa();
  const mundo = ctx.ganhos[1];
  v.estado.colapsoRestaSeg = 5;
  som.atualizar(0.1, v);
  assert.equal(mundo.gain.value, 1);
  v.estado.colapsoRestaSeg = 0.2;
  som.atualizar(0.1, v);
  assert.equal(mundo.gain.value, 0);
  som.silenciar();
  assert.equal(mundo.gain.value, 1);
});

test('a música espera o som ser liberado, não dobra, e solta tudo quando sai', () => {
  const ctx = contextoFalso();
  const marcados = new Map();
  let n = 0;
  const musica = criarMusica(ctx, ctx.destination, { cada: (fn) => (marcados.set(++n, fn), n), parar: (id) => marcados.delete(id) });
  musica.tocar();
  const ligados = ctx.ligados.size;
  assert.ok(ligados > 20);
  musica.tocar();
  assert.equal(ctx.ligados.size, ligados, 'pedir de novo não toca duas vezes');
  for (let i = 0; i < 60; i++) {
    ctx.currentTime += 1;
    marcados.get(1)();
  }
  assert.ok(ctx.ligados.size > ligados, 'continua marcando notas');
  musica.parar();
  musica.tocar(); // voltou antes de sumir: a mesma música sobe de novo
  assert.equal(marcados.size, 1);
  musica.parar();
  marcados.get(n)();
  assert.equal(ctx.ligados.size, 0);
  assert.equal(marcados.size, 0);
  assert.equal(musica.tocando(), false);

  let criou = 0;
  const som = criarSom({ criarContexto: () => (criou++, contextoFalso()), memoria: memoriaFalsa() });
  som.musica(true);
  assert.equal(criou, 0);
  som.musica(false);
  som.iniciar();
  assert.equal(som.quantasVozes(), 0);
});

test('o alarme do batedor toca enquanto ele avisa, e para quando ele perde a pessoa ou morre', () => {
  const ctx = contextoFalso();
  const som = criarSom({ criarContexto: () => ctx, memoria: memoriaFalsa() });
  som.iniciar();
  const visao = visaoFalsa();
  const tocando = (batedores) => {
    visao.estado.batedores = batedores;
    for (let i = 0; i < 4; i++) {
      ctx.currentTime += 1;
      som.atualizar(0.001, visao);
    }
    return som.quantasVozes();
  };
  const b = { id: 'v1', x: 0, y: 78, z: 300, rotY: 0, estado: 'rondar' };
  const calmo = tocando([b]);
  assert.equal(tocando([{ ...b, estado: 'avisar' }]), calmo + 1);
  assert.equal(tocando([b]), calmo);
  assert.equal(tocando([{ ...b, estado: 'avisar' }]), calmo + 1);
  assert.equal(tocando([]), calmo);
});
