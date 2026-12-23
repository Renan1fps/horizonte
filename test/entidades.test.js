import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene, Vector3 } from 'three';
import { criarEntidades } from '../client/entidades.js';
import { criarMaquinaVisivel } from '../client/modelos/maquina.js';
import { altura, gerador } from '../shared/terreno.js';

const jogador = (id, cor, extra = {}) => ({
  id, nome: `Pessoa ${id}`, cor, x: cor * 3, z: 200, rotY: 1, rotX: 0.1, postura: 'pe', camada: 'Mata',
  ritmo: 2, fator: 1, ar: 90, estado: 'ativo', restaSeg: 0, mochila: [], espacos: 6, municao: 6, iscas: 2,
  nucleo: false, noGuincho: false, alvo: null, progresso: 0, ...extra,
});

function visaoFalsa() {
  const sorteio = gerador(3);
  const lugar = (i) => ({ id: `i${i}`, x: sorteio() * 40 - 20, z: 100 + sorteio() * 400 });
  const jogadores = [
    jogador('a', 0), jogador('b', 1, { postura: 'correndo' }),
    jogador('c', 2, { estado: 'caido', camada: 'Fundo' }), jogador('d', 3, { postura: 'agachado', camada: 'Crista' }),
  ];
  return {
    meuId: 'a',
    eu: jogadores[0],
    estado: {
      seq: 1, tSeg: 0, planetaMin: 3, ritmo: 2, motorRestaSeg: 20, jogadores,
      maquina: { x: 4, z: 230, rotY: 0, estado: 'vagar' },
      guincho: { pos: 0.4, operador: null, passageiros: [] },
      nucleo: { x: 0, z: 540, ativo: true, portador: 'b' },
      iscas: [{ id: 'k', x: 1, z: 210, restaSeg: 5 }],
    },
    mundo: {
      versao: 1, recargasDaNave: 2,
      itens: Array.from({ length: 32 }, (_, i) => ({ ...lugar(i), tipo: i % 4 ? 'sucata' : 'cristal' })),
      capsulas: Array.from({ length: 8 }, (_, i) => lugar(100 + i)),
    },
    eventos: [],
    camera: { x: 0, y: altura(200) + 1.65, z: 200, rotY: 1, rotX: 0 },
    distMaquina: 30,
  };
}

/** Falha se alguma posição da cena deixar de ser número. */
function conferirNumeros(scene) {
  scene.traverse((o) => {
    assert.ok([...o.position.toArray(), ...o.quaternion.toArray()].every(Number.isFinite), o.type);
  });
}

test('4 jogadores, máquina e 40 itens por 100 quadros, e nada sobra na cena', () => {
  const scene = new Scene();
  const entidades = criarEntidades({ scene });
  const visao = visaoFalsa();
  const estados = ['vagar', 'escutar', 'investigar', 'cacar', 'vigiar', 'atordoada'];
  const doSifao = ['vagar', 'seguir', 'sugar', 'ferido', 'saciado', 'vagar'];
  visao.iscaNaMao = true;
  for (let i = 0; i < 100; i++) {
    visao.estado.jogadores[1].z += 5.5 / 60;
    visao.estado.maquina.z += 0.1;
    visao.estado.maquina.estado = estados[Math.floor(i / 17)];
    visao.estado.sifoes = [{ id: 's1', x: 2, z: 203 + i * 0.03, rotY: 1, estado: doSifao[Math.floor(i / 17)] }];
    visao.eventos = i === 10
      ? [
        { nome: 'tiro', x: 0, z: 200, autor: 'a', dados: { rotY: 1, rotX: 0 } },
        { nome: 'acerto', x: 4, z: 230, autor: 'a' }, { nome: 'isca', x: 1, z: 210, autor: 'a' },
        { nome: 'iscaLancada', x: 0, z: 200, autor: 'b', dados: { rotY: 1, rotX: 0.2, y: altura(200) + 1.6 } },
        { nome: 'acerto', x: 2, z: 203, autor: 'a', dados: { tipo: 'sifao', id: 's1' } },
        { nome: 'aceno', x: 3, z: 200, autor: 'b' }, { nome: 'passo', x: 0, z: 0 },
      ]
      : [];
    entidades.atualizar(1 / 60, visao);
    conferirNumeros(scene);
  }
  // Ninguém no estado, nada no mundo: só os lugares fixos e a máquina ficam.
  const cheia = scene.children.length;
  const objetosAVista = () => scene.children.filter((o) => o.isInstancedMesh && o.visible).length;
  const aVista = objetosAVista();
  visao.estado.jogadores = [];
  visao.estado.nucleo.portador = null;
  visao.estado.iscas = [];
  visao.estado.sifoes = [];
  visao.mundo = { versao: 2, itens: [], capsulas: [], recargasDaNave: 0 };
  entidades.atualizar(1 / 60, visao);
  assert.equal(cheia - scene.children.length, 3 * 2 + 1, 'corpo e contorno de 3 amigos e o sifão');
  // Os 4 tipos de objeto ficam prontos para voltar, mas escondidos.
  assert.equal(aVista - objetosAVista(), 4);
  entidades.destruir();
  assert.equal(scene.children.length, 0);
});

test('quem sou eu não é desenhado; morto e extraído somem; item pego some', () => {
  const scene = new Scene();
  const entidades = criarEntidades({ scene });
  const visao = visaoFalsa();
  entidades.atualizar(0.016, visao);
  const corpos = () => scene.children.filter((o) => o.isSkinnedMesh).length;
  assert.equal(corpos(), 2 + 3 * 2, 'máquina, batedor de reserva e 3 amigos com contorno');
  visao.estado.jogadores[1].estado = 'morto';
  visao.estado.jogadores[2].estado = 'extraido';
  visao.mundo.itens.pop();
  entidades.atualizar(0.016, visao);
  assert.equal(corpos(), 2 + 2);
  const quantos = scene.children.filter((o) => o.isInstancedMesh).map((o) => o.count);
  assert.ok(quantos.includes(23) && quantos.includes(8));
  entidades.destruir();
});

test('o pé apoiado da máquina não desliza, em cada velocidade e em curva', () => {
  for (const [estado, rapidez] of [['vagar', 1.5], ['investigar', 3], ['cacar', 6.5]]) {
    const scene = new Scene();
    const maquina = criarMaquinaVisivel({ scene });
    const m = { x: 0, z: 150, rotY: Math.PI, estado };
    const antes = maquina.pes.map(() => new Vector3());
    const passos = maquina.pes.map(() => 0);
    let estica = 0;
    for (let i = 0; i < 60 * 8; i++) {
      m.rotY += 0.004;
      m.x -= (Math.sin(m.rotY) * rapidez) / 60;
      m.z -= (Math.cos(m.rotY) * rapidez) / 60;
      const estavam = maquina.pes.map((p) => p.noAr);
      maquina.atualizar(1 / 60, m);
      maquina.pes.forEach((p, k) => {
        if (i > 0 && !p.noAr && !estavam[k]) assert.ok(p.chao.distanceTo(antes[k]) < 1e-9, `${estado}: deslizou`);
        if (!p.noAr) {
          assert.ok(Math.abs(p.chao.y - altura(p.chao.z)) < 1e-6);
          // Se a perna não alcança, o tornozelo se solta do pé.
          estica = Math.max(estica, Math.hypot(p.tornozelo.x - p.chao.x, p.tornozelo.z - p.chao.z));
        }
        if (p.noAr && !estavam[k]) passos[k]++;
        antes[k].copy(p.chao);
      });
    }
    assert.ok(passos.every((n) => n >= 3), `${estado}: ${passos}`);
    assert.ok(estica < 0.05, `${estado}: perna curta demais por ${estica.toFixed(2)} m`);
    maquina.destruir();
  }
});

test('parada, a máquina não sapateia', () => {
  const scene = new Scene();
  const maquina = criarMaquinaVisivel({ scene });
  const m = { x: 0, z: 150, rotY: 0, estado: 'vagar' };
  for (let i = 0; i < 60; i++) maquina.atualizar(1 / 60, { ...m, z: 150 - i * 0.025 });
  const fim = { ...m, z: 150 - 59 * 0.025, estado: 'escutar' };
  for (let i = 0; i < 180; i++) maquina.atualizar(1 / 60, fim);
  assert.ok(maquina.pes.every((p) => !p.noAr));
  maquina.destruir();
});

test('quem morre vira corpo no mesmo lugar, sem sobrar cópia, e o corpo fica quando chega outro', () => {
  const scene = new Scene();
  const entidades = criarEntidades({ scene });
  const visao = visaoFalsa();
  const { estado, mundo } = visao;
  estado.jogadores = [estado.jogadores[0]];
  estado.sifoes = [{ id: 's1', x: 2, z: 205, rotY: 1, estado: 'vagar' }];
  const passar = (seg) => {
    for (let i = 0; i < seg * 60; i++) {
      estado.tSeg += 1 / 60;
      entidades.atualizar(1 / 60, visao);
      visao.eventos = [];
    }
    conferirNumeros(scene);
  };
  const vistos = () => scene.children.filter((o) => o.isSkinnedMesh && o.visible).map((o) => Math.round(o.boundingSphere.center.z)).sort();
  passar(0.5);
  assert.deepEqual(vistos(), [205, 230]);

  // O corpo chega antes do estado, que ainda mostra os dois vivos.
  mundo.corpos = [
    { id: 'm1', tipo: 'maquina', x: 4, z: 230, rotY: 0, em: estado.tSeg + 0.1 },
    { id: 's1', tipo: 'sifao', x: 2, z: 205, rotY: 1, em: estado.tSeg + 0.1 },
  ];
  visao.eventos = [{ nome: 'monstroMorreu', x: 4, z: 230, dados: { tipo: 'maquina', id: 'm1' } }, { nome: 'monstroMorreu', x: 2, z: 205, dados: { tipo: 'sifao', id: 's1' } }];
  passar(0.05);
  assert.deepEqual(vistos(), [205, 230]);
  estado.maquina = { ...estado.maquina, estado: 'morta', vida: 0 };
  estado.sifoes = [];
  passar(5);
  assert.deepEqual(vistos(), [205, 230]);
  estado.maquina = { x: 0, z: 400, rotY: 0, estado: 'vagar', vida: 1 };
  passar(1);
  assert.deepEqual(vistos(), [205, 230, 400]);
  entidades.destruir();
  assert.equal(scene.children.length, 0);
});

test('dois batedores voam, um morre no ar e vira corpo no chão, sem sobrar cópia', () => {
  const scene = new Scene();
  const entidades = criarEntidades({ scene });
  const visao = visaoFalsa();
  const { estado, mundo } = visao;
  estado.jogadores = [estado.jogadores[0]];
  estado.maquina = { ...estado.maquina, z: 400 };
  const voando = (id, z) => ({ id, x: 2, y: altura(z) + 11, z, rotY: 0, estado: 'rondar' });
  const passar = (seg) => {
    for (let i = 0; i < seg * 60; i++) {
      estado.tSeg += 1 / 60;
      entidades.atualizar(1 / 60, visao);
      visao.eventos = [];
    }
    conferirNumeros(scene);
  };
  const noAr = () => scene.children.filter((o) => o.isSkinnedMesh && o.visible)
    .map(({ boundingSphere: { center: c } }) => [Math.round(c.z), c.y - altura(c.z) > 5]).filter(([z]) => z !== 400).sort((a, b) => a[0] - b[0]);
  passar(0.1);
  assert.deepEqual(noAr(), []);
  estado.batedores = [voando('v1', 205), voando('v2', 240)];
  passar(0.5);
  assert.deepEqual(noAr(), [[205, true], [240, true]]);

  mundo.corpos = [{ id: 'v1', tipo: 'batedor', x: 2, z: 205, rotY: 0, em: estado.tSeg + 0.1, caiDe: 11 }];
  visao.eventos = [{ nome: 'acerto', x: 2, z: 205, autor: 'a', dados: { tipo: 'batedor', id: 'v1' } }, { nome: 'monstroMorreu', x: 2, z: 205, dados: { tipo: 'batedor', id: 'v1' } }];
  passar(0.1);
  assert.deepEqual(noAr(), [[205, true], [240, true]]);
  estado.batedores = [voando('v2', 240)];
  passar(4);
  assert.deepEqual(noAr(), [[205, false], [240, true]]);
  estado.batedores = [];
  mundo.corpos = [];
  passar(0.1);
  assert.deepEqual(noAr(), []);
  entidades.destruir();
  assert.equal(scene.children.length, 0);
});
