import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apontar } from '../server/marcas.js';
import { criarPartida } from '../server/partida.js';
import { CABANAS, doLado } from '../shared/cabanas.js';
import { CONFIG } from '../shared/config.js';
import { TRONCOS, altura } from '../shared/terreno.js';

const DT = 1 / CONFIG.tickHz;
const olhoEm = (x, z) => ({ x, y: altura(z) + 1.65, z });
const para = (de, a) => ({ rotY: Math.atan2(-(a.x - de.x), -(a.z - de.z)), rotX: Math.atan2(a.y - de.y, Math.hypot(a.x - de.x, a.z - de.z)) });
const partida = (quantos = 2, missao = null) => criarPartida({ partidaId: 'p', semente: 3, missao,
  jogadores: ['a', 'b', 'c', 'd'].slice(0, quantos).map((id, cor) => ({ id, nome: id, cor,
    equipamento: { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } } })) });
const eu = (p, id = 'a') => p.estado().jogadores.find((j) => j.id === id);
const passar = (p, seg) => { for (let i = 0; i < seg / DT; i++) p.passo(DT); };

test('a mira acha o item, a cabana e o chão; no céu, nada; atrás de um tronco, não', () => {
  const olho = olhoEm(0, 20);
  const item = { tipo: 'sucata', alvo: 'i1', x: 1, y: altura(30) + 0.2, z: 30, raio: 0.35 };
  assert.equal(apontar(olho, para(olho, item), [item]).alvo, 'i1');
  assert.equal(apontar(olho, { rotY: Math.PI, rotX: 1.2 }, [item]), null);
  const chao = apontar(olho, { rotY: Math.PI, rotX: -0.6 }, []);
  assert.equal(chao.tipo, 'chao');
  assert.ok(Math.abs(chao.y - altura(chao.z)) < 0.3 && chao.z > olho.z);

  const c = CABANAS[0];
  const fora = doLado(c, 0, 8);
  const deFora = olhoEm(fora.x, fora.z);
  assert.deepEqual([apontar(deFora, para(deFora, { x: c.x, y: altura(c.z) + 1, z: c.z }), [])].map((m) => [m.tipo, m.alvo]), [['cabana', c.id]]);

  const k = TRONCOS.find((o) => o.z > 200 && Math.abs(o.x) < 20 && o.raio > 0.8);
  const daqui = olhoEm(k.x, k.z - 5);
  const escondido = { tipo: 'sifao', alvo: 's', x: k.x, y: altura(k.z + 6) + 0.75, z: k.z + 6, raio: 0.55 };
  assert.notEqual(apontar(daqui, para(daqui, escondido), [escondido])?.tipo, 'sifao');
});

test('marca em bicho o acompanha, some quando ele some, e a máquina não ouve', () => {
  const p = partida();
  passar(p, 0.1);
  const j = eu(p);
  p.depurar('batedor', { x: j.x, z: j.z + 14, rotY: Math.PI });
  p.drenarEventos();
  const [b] = p.estado().batedores;
  p.marcar('a', para({ x: j.x, y: altura(j.z) + 1.65, z: j.z }, b));
  const [m] = p.estado().marcas;
  assert.deepEqual([m.quem, m.tipo, m.alvo], ['a', 'batedor', b.id]);
  assert.ok(m.y > b.y);
  assert.deepEqual(p.drenarEventos().map((e) => e.nome), ['marcou']);
  passar(p, 2);
  const [depois] = p.estado().marcas;
  const agora = p.estado().batedores.find(({ id }) => id === b.id);
  assert.ok(Math.hypot(depois.x - agora.x, depois.z - agora.z) < 0.01);
  passar(p, CONFIG.marca.duraSeg);
  assert.deepEqual(p.estado().marcas, []);
});

test('uma marca por pessoa, a nova troca a antiga, e não dá para encher a rede', () => {
  const p = partida();
  passar(p, 0.1);
  p.drenarEventos();
  for (let i = 0; i < 5; i++) p.marcar('a', { rotY: Math.PI, rotX: -0.5 });
  assert.equal(p.drenarEventos().filter((e) => e.nome === 'marcou').length, 1);
  p.marcar('b', { rotY: Math.PI, rotX: -0.4 });
  const antes = p.estado().marcas.find((m) => m.quem === 'a').z;
  passar(p, 0.3);
  p.marcar('a', { rotY: Math.PI, rotX: -0.3 });
  const { marcas } = p.estado();
  assert.equal(marcas.length, 2);
  assert.ok(marcas.find((m) => m.quem === 'a').z > antes);
});

const decolar = (p) => {
  for (const id of p.estado().jogadores.map((j) => j.id)) {
    for (let i = 0; i < 400 && !eu(p, id).naNave; i++) {
      const j = eu(p, id);
      const d = Math.hypot(CONFIG.nave.x - j.x, CONFIG.nave.z - j.z);
      if (d > 1) p.mover(id, { x: j.x + ((CONFIG.nave.x - j.x) / d) * 0.14, z: j.z + ((CONFIG.nave.z - j.z) / d) * 0.14, rotY: 0, rotX: 0, postura: 'pe' });
      p.interagir(id, true);
      p.passo(DT);
    }
  }
  p.depurar('motor');
  for (let i = 0; i < 4000 && !p.resultado(); i++) p.passo(DT);
  return p.resultado();
};

test('missão: sem cumprir não há prêmio; sem missão, tudo como antes', () => {
  const p = partida(2, 'sucata');
  passar(p, 0.1);
  assert.deepEqual(p.estado().missao, { id: 'sucata', feito: 0, meta: 7, pronta: false, falhou: false });
  const r = decolar(p);
  assert.equal(r.motivo, 'decolagem');
  assert.deepEqual([r.missao.id, r.missao.feito, r.missao.cumprida], ['sucata', 0, false]);
  assert.ok(r.jogadores.every((j) => j.premio === 0 && j.ganho === 0));
  for (const id of [null, 'nada']) {
    const q = partida(2, id);
    passar(q, 0.1);
    assert.equal(q.estado().missao, null);
  }
  assert.equal(partida(1, 'todos').estado().missao, null);
});

test('missão cumprida: avisa uma vez e paga a todos os que saíram', () => {
  const p = partida(2, 'batedor');
  passar(p, 0.1);
  const j = eu(p);
  for (let i = 0; i < 12 && !p.estado().missao.pronta; i++) {
    p.depurar('batedor', { x: j.x, z: j.z + 14, rotY: 0 });
    const [b] = p.estado().batedores;
    p.mirar('a', true);
    p.atirar('a', para({ x: j.x, y: altura(j.z) + 1.65, z: j.z }, b));
    passar(p, 2);
  }
  assert.equal(p.estado().missao.pronta, true);
  passar(p, 1);
  assert.equal(p.drenarEventos().filter((e) => e.nome === 'missaoPronta').length, 1);
  const r = decolar(p);
  assert.equal(r.motivo, 'decolagem');
  assert.equal(r.missao.cumprida, true);
  assert.ok(r.jogadores.every((k) => k.extraido && k.premio === r.missao.premio && k.ganho === k.premio));
});
