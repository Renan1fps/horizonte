import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarBatedor, linhaLivre } from '../server/batedor.js';
import { criarPartida } from '../server/partida.js';
import { CABANAS, MEDIDAS, doLado } from '../shared/cabanas.js';
import { CONFIG } from '../shared/config.js';
import { TRONCOS, altura, gerador } from '../shared/terreno.js';

const DT = 1 / CONFIG.tickHz;
const { batedor: B } = CONFIG;
const ABERTO = { x: 3, z: 420 }; // Fundo, sem troncos por perto
const pessoa = (mais) => ({ id: 'a', estado: 'ativo', postura: 'pe', ...ABERTO, ...mais });

/** Um batedor `atras` metros antes da pessoa, olhando para ela ou de costas. */
function montar({ atras = 15, rotY = Math.PI, ...mais } = {}) {
  const j = pessoa(mais);
  const b = criarBatedor({ x: j.x, z: j.z - atras, aleatorio: gerador(5) });
  b.posicionar(j.x, j.z - atras, rotY);
  const t = { b, j, chamadas: [], viu: null, perdeu: null, seg: 0,
    passar(seg) {
      for (let i = 0; i < Math.round(seg / DT); i++) {
        t.seg += DT;
        const r = b.passo(DT, [j]);
        if (r.viu) t.viu = t.seg;
        if (r.perdeu) t.perdeu = t.seg;
        if (r.chama) t.chamadas.push({ ...r.chama, seg: t.seg });
      }
    } };
  return t;
}

test('vê à frente, para no ar, e chama só depois de um tempo', () => {
  const t = montar();
  t.passar(6);
  assert.ok(t.viu >= B.reparaSeg - DT && t.viu < B.reparaSeg + 0.3, `viu em ${t.viu}`);
  assert.ok(t.chamadas[0].seg - t.viu >= B.chamaDepoisSeg - DT);
  const parado = t.b.estado();
  t.passar(1);
  assert.deepEqual([t.b.estado().x, t.b.estado().z], [parado.x, parado.z]);
  assert.equal(parado.estado, 'avisar');
  assert.equal(parado.quem, 'a');
  assert.ok(Math.abs(parado.y - altura(parado.z) - B.voa) < 1);
});

test('de costas, longe ou com a pessoa agachada a distância, não vê', () => {
  const semVer = (o, seg = 1.2) => { const t = montar(o); t.passar(seg); return t.viu === null; };
  assert.ok(semVer({ rotY: 0 }));
  assert.ok(semVer({ atras: B.ve.pe + 5 }));
  assert.ok(semVer({ atras: B.ve.agachado + 7, postura: 'agachado' }));
  assert.ok(!semVer({ atras: B.ve.agachado + 7 }));
});

test('debaixo do teto ele perde a pessoa, cala em instantes e volta a rondar', () => {
  for (const c of CABANAS) {
    const fora = doLado(c, 0, 5);
    const t = montar({ ...fora, atras: 0 });
    const longe = doLado(c, 0, 12);
    t.b.posicionar(longe.x, longe.z, c.rotY + Math.PI);
    t.passar(2);
    if (t.viu === null) continue; // um tronco na frente
    Object.assign(t.j, { x: c.x, z: c.z });
    const entrou = t.seg;
    t.passar(B.esqueceSeg + 0.2);
    assert.ok(t.perdeu !== null && t.perdeu - entrou <= B.esqueceSeg + 0.15, c.id);
    assert.equal(t.b.estado().estado, 'rondar');
    const chamadas = t.chamadas.length;
    t.passar(20);
    assert.equal(t.chamadas.length, chamadas, `${c.id}: continuou chamando`);
  }
});

test('tronco corta a visão', () => {
  const k = TRONCOS.find((o) => o.z > 200 && o.raio > 1.2);
  const de = { x: k.x, y: altura(k.z) + B.voa, z: k.z - 6 };
  assert.equal(linhaLivre(de, { x: k.x, y: altura(k.z) + 1.6, z: k.z + 6 }), false);
});

function partida(arma = 'lancadora', quantos = 1) {
  const p = criarPartida({ partidaId: 'p', semente: 4, jogadores: ['a', 'b', 'c', 'd'].slice(0, quantos).map((id, cor) => ({ id, nome: id, cor,
    equipamento: { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 }, arma } })) }, { sifoes: 1 });
  p.passo(DT);
  return p;
}
const andarAte = (p, id, { x, z }) => {
  for (let i = 0; i < 6000; i++) {
    const j = p.estado().jogadores.find((o) => o.id === id);
    const d = Math.hypot(x - j.x, z - j.z);
    if (d < 0.05) return;
    const passo = Math.min(0.15, d);
    p.mover(id, { x: j.x + ((x - j.x) / d) * passo, z: j.z + ((z - j.z) / d) * passo, rotY: 0, rotX: 0, postura: 'pe' });
    p.passo(DT);
  }
};

test('1 tiro da agulha derruba; das outras, poucos; o corpo cai no chão e outro chega depois', () => {
  for (const [arma, max] of [['agulha', 1], ['lancadora', 2], ['matraca', 6]]) {
    const p = partida(arma);
    p.depurar('maquina', { x: 0, z: 550 });
    andarAte(p, 'a', { x: 0, z: 40 });
    let tiros = 0;
    p.drenarEventos();
    for (let i = 0; i < 12 && p.estado().batedores.length > 0; i++) {
      p.depurar('batedor', { x: 0, z: 52, rotY: 0 });
      p.mirar('a', true);
      const [b] = p.estado().batedores;
      const j = p.estado().jogadores[0];
      const plano = Math.hypot(b.x - j.x, b.z - j.z);
      p.atirar('a', { rotY: Math.atan2(-(b.x - j.x), -(b.z - j.z)), rotX: Math.atan2(b.y - altura(j.z) - 1.65, plano) });
      tiros += p.drenarEventos().filter(({ nome }) => nome === 'tiro').length;
      for (let k = 0; k < 45; k++) p.passo(DT);
    }
    assert.ok(tiros >= 1 && tiros <= max, `${arma}: ${tiros} tiros`);
    const corpo = p.mundo().corpos.find(({ tipo }) => tipo === 'batedor');
    assert.ok(corpo.caiDe > 8);
    for (let k = 0; k < B.renasceSeg[0][1] / DT + 40; k++) p.passo(DT);
    assert.equal(p.estado().batedores.length, 1);
  }
});

test('a sirene traz a máquina e o sifão ao lugar, e o teto barra o tiro de quem está dentro', () => {
  const p = partida('lancadora', 2); // sozinho, a máquina ouve a sirene só de mais perto
  const c = CABANAS[0];
  const fora = doLado(c, 0, 5);
  andarAte(p, 'a', fora);
  p.depurar('maquina', { x: 0, z: fora.z + 45 });
  p.depurar('sifao', { x: -5, z: fora.z + 28 });
  const longe = (b) => Math.hypot(b.x - fora.x, b.z - fora.z);
  const antes = p.estado();
  for (let k = 0; k < 6 / DT; k++) {
    if (k % 20 === 0 && p.estado().batedores[0].estado === 'rondar') p.depurar('batedor', { x: fora.x - 8, z: fora.z, rotY: -Math.PI / 2 });
    p.passo(DT);
  }
  const depois = p.estado();
  assert.ok(p.drenarEventos().some(({ nome, autor }) => nome === 'batedorViu' && autor === 'a'));
  assert.ok(longe(depois.maquina) < longe(antes.maquina) - 5, 'a máquina vem');
  assert.ok(longe(depois.sifoes[0]) < longe(antes.sifoes[0]) - 4, 'o sifão vem');

  andarAte(p, 'a', c);
  const acima = doLado(c, 0, -MEDIDAS.fundo);
  p.depurar('batedor', { ...acima, rotY: 0 });
  p.drenarEventos();
  const [b] = p.estado().batedores;
  const j = p.estado().jogadores[0];
  p.atirar('a', { rotY: Math.atan2(-(b.x - j.x), -(b.z - j.z)), rotX: Math.atan2(b.y - altura(j.z) - 1.65, Math.hypot(b.x - j.x, b.z - j.z)) });
  const nomes = p.drenarEventos().map(({ nome }) => nome);
  assert.ok(nomes.includes('tiro') && !nomes.includes('acerto'), nomes.join());
});

test('no máximo 1 sozinho e 2 em grupo, e nenhum perto da nave no começo', () => {
  for (const quantos of [1, 2, 4]) {
    const p = partida('lancadora', quantos);
    for (let seg = 0; seg < 85; seg += DT) {
      p.passo(DT);
      const { batedores } = p.estado();
      assert.ok(batedores.length <= (quantos === 1 ? 1 : 2));
      for (const b of batedores) assert.ok(b.z > 140, `z ${b.z}`);
    }
  }
});

test('a sirene tem fôlego: cala mesmo vendo a pessoa, e demora a poder tocar de novo', () => {
  const t = montar();
  t.passar(B.reparaSeg + B.folegoSeg + 1);
  assert.ok(t.perdeu !== null && t.perdeu - t.viu <= B.folegoSeg + 0.1);
  t.viu = null;
  t.passar(B.descansaSeg - 2);
  assert.equal(t.viu, null);
});
