import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarMaquina } from '../server/maquina.js';
import { CABANAS, doLado } from '../shared/cabanas.js';
import { CONFIG } from '../shared/config.js';
import { TRONCOS, centroDaTrilha, gerador, resolverColisao } from '../shared/terreno.js';

const DT = 1 / CONFIG.tickHz;
const { nave } = CONFIG;
const PARADA = new Set(['escutar', 'vigiar', 'atordoada']);
const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** O Fundo tem poucos troncos: bom lugar para medir sem desvios. */
const LUGAR = { x: 0, z: 480 };

function montar({ semente = 1, em = LUGAR, jogadores = [], planetaMin = 15 } = {}) {
  const m = criarMaquina({ aleatorio: gerador(semente) });
  if (em) m.posicionar(em.x, em.z);
  const t = {
    m, jogadores, planetaMin, derrubados: [],
    estado: () => m.estado().estado,
    som: (alvo, alcance, tipo = 'teste') => m.ouvir({ x: alvo.x, z: alvo.z, alcance, tipo, autor: null }),
    passar(seg, aCada) {
      for (let i = 0; i < Math.round(seg / DT); i++) {
        aCada?.(i * DT);
        t.derrubados.push(...m.passo(DT, { jogadores: t.jogadores, planetaMin: t.planetaMin }).derrubados);
      }
    },
    ate(estado, limiteSeg = 60) {
      for (let seg = 0; seg < limiteSeg; seg += DT) {
        if (t.estado() === estado) return seg;
        t.passar(DT);
      }
      throw new Error(`não chegou a ${estado}: ${t.estado()}`);
    },
  };
  return t;
}
const aDistancia = (m, d) => ({ x: m.estado().x, z: m.estado().z - d });
const pessoa = (id, lugar, estado = 'ativo') => ({ id, x: lugar.x, z: lugar.z, estado });

test('pass list 14: segue o som de maior alcance × fome − distância', () => {
  // Com fome 1: 20 − 12 = 8 contra 40 − 25 = 15. Com fome 0,8: 16 − 12 = 4 contra 32 − 30 = 2.
  for (const [planetaMin, vence, dLonge] of [[15, 'longe', 25], [5, 'perto', 30]]) {
    const t = montar({ planetaMin });
    const { x, z } = t.m.estado();
    const perto = { x: x - 12, z };
    const longe = { x, z: z - dLonge };
    t.som(perto, 20);
    t.som(longe, 40);
    t.ate('escutar');
    const parou = t.m.estado();
    const alvo = vence === 'longe' ? longe : perto;
    assert.ok(distancia(parou, alvo) < 2, `${planetaMin} min: parou em ${JSON.stringify(parou)}`);
  }
});

test('só ouve dentro de alcance × fome', () => {
  for (const [planetaMin, d, ouve] of [[15, 19.9, true], [15, 20.1, false], [5, 16.1, false], [25, 25.9, true]]) {
    const t = montar({ planetaMin });
    t.som(aDistancia(t.m, d), 20);
    t.passar(DT);
    assert.equal(t.estado() === 'investigar', ouve, `${planetaMin} min, ${d} m`);
  }
});

test('vagar → escutar a cada 15 s → vagar depois de 4 s', () => {
  const t = montar();
  assert.equal(t.estado(), 'vagar');
  assert.ok(Math.abs(t.ate('escutar') - 15) < 0.2);
  const parou = t.m.estado();
  assert.ok(Math.abs(t.ate('vagar') - 4) < 0.2);
  assert.ok(distancia(parou, t.m.estado()) < 0.2);
});

test('um som → investigar a 3 m/s → escutar ao chegar; som novo muda o ponto', () => {
  const t = montar();
  t.som(aDistancia(t.m, 30), 40);
  t.passar(3);
  assert.equal(t.estado(), 'investigar');
  const antes = t.m.estado();
  t.passar(1);
  assert.ok(Math.abs(distancia(antes, t.m.estado()) - 3) < 0.1);
  const novo = { x: antes.x + 15, z: antes.z };
  t.som(novo, 40);
  t.ate('escutar');
  assert.ok(distancia(t.m.estado(), novo) < 1);
});

test('escutar → investigar ao ouvir', () => {
  const t = montar();
  t.ate('escutar');
  t.som(aDistancia(t.m, 20), 40);
  t.passar(DT);
  assert.equal(t.estado(), 'investigar');
});

test('3 sons em 6 s → cacar a 6,5 m/s; 3 sons em mais tempo, não', () => {
  const t = montar();
  for (let i = 0; i < 3; i++) {
    t.som({ x: 0, z: 400 }, 200);
    t.passar(1);
  }
  assert.equal(t.estado(), 'cacar');
  t.passar(1);
  const antes = t.m.estado();
  t.passar(1);
  assert.ok(Math.abs(distancia(antes, t.m.estado()) - 6.5) < 0.2);

  const calma = montar();
  for (let i = 0; i < 3; i++) {
    calma.som({ x: 0, z: 380 }, 200);
    calma.passar(3.5);
  }
  assert.equal(calma.estado(), 'investigar');
});

test('1 som a até 10 m → cacar', () => {
  const t = montar();
  t.som(aDistancia(t.m, 9.9), 20);
  t.passar(DT);
  assert.equal(t.estado(), 'cacar');
});

test('cacar → escutar após 12 s sem som novo, ou ao chegar', () => {
  const t = montar({ em: { x: 0, z: 550 } });
  for (let i = 0; i < 3; i++) t.som({ x: 0, z: 380 }, 300);
  t.passar(DT);
  assert.equal(t.estado(), 'cacar');
  assert.ok(Math.abs(t.ate('escutar') - 12) < 0.2);
  const u = montar();
  for (let i = 0; i < 3; i++) u.som(aDistancia(u.m, 20), 300);
  u.passar(DT);
  assert.ok(u.ate('escutar') < 6);
});

test('derruba a 2 m caçando ou investigando → vigiar a 15 m por 10 s → vagar', () => {
  for (const sons of [1, 3]) {
    const t = montar();
    const vitima = aDistancia(t.m, 25);
    t.jogadores = [pessoa('a', vitima), pessoa('b', { x: vitima.x + 0.5, z: vitima.z })];
    for (let i = 0; i < sons; i++) t.som(vitima, 60);
    t.ate('vigiar');
    assert.equal(t.derrubados.length, 1, 'um por ataque');
    t.jogadores = t.jogadores.map((j) => ({ ...j, estado: 'caido' }));
    const durou = t.ate('vagar');
    assert.ok(durou > 13 && durou < 18, `${durou}`);
    assert.ok(Math.abs(distancia(t.m.estado(), vitima) - 15) < 1.5);
  }
});

test('não ataca vagando nem escutando, e ignora caídos, mortos e ausentes', () => {
  const t = montar();
  t.passar(16, () => { t.jogadores = [pessoa('a', t.m.estado())]; });
  assert.deepEqual(t.derrubados, []);
  for (const estado of ['caido', 'morto', 'ausente']) {
    const u = montar();
    const lugar = aDistancia(u.m, 15);
    u.jogadores = [pessoa('a', lugar, estado)];
    for (let i = 0; i < 3; i++) u.som(lugar, 60);
    u.ate('escutar');
    assert.deepEqual(u.derrubados, [], estado);
  }
});

test('pass list 15: parado e calado a 5 m do caminho, ninguém é atacado em 60 s', () => {
  for (let semente = 1; semente <= 40; semente++) {
    const t = montar({ semente, em: { x: centroDaTrilha(480), z: 480 } });
    const alvo = { x: centroDaTrilha(420), z: 420 };
    t.jogadores = [pessoa('a', { x: centroDaTrilha(450) + 5, z: 450 })];
    for (let i = 0; i < 3; i++) t.som(alvo, 200);
    t.passar(60);
    assert.deepEqual(t.derrubados, [], `semente ${semente}`);
  }
});

test('pass list 16: 3 acertos em 5 s atordoam por 4 s, surda; 2 não, nem 3 espaçados', () => {
  const t = montar();
  t.m.acertar();
  t.passar(2);
  t.m.acertar();
  t.passar(2);
  assert.notEqual(t.estado(), 'atordoada');
  t.m.acertar();
  assert.equal(t.estado(), 'atordoada');
  const parou = t.m.estado();
  const durou = t.ate('escutar');
  assert.ok(Math.abs(durou - 4) < 0.11);
  assert.deepEqual([t.m.estado().x, t.m.estado().z], [parou.x, parou.z]);

  const surda = montar();
  for (let i = 0; i < 3; i++) surda.m.acertar();
  surda.passar(3, () => surda.som(LUGAR, 500));
  assert.equal(surda.estado(), 'atordoada');
  surda.ate('escutar');
  surda.passar(1);
  assert.equal(surda.estado(), 'escutar', 'o que tocou enquanto estava surda não conta');

  const lenta = montar();
  for (let i = 0; i < 4; i++) {
    lenta.m.acertar();
    lenta.passar(2.6);
  }
  assert.notEqual(lenta.estado(), 'atordoada');
});

test('uma isca a 30 m desvia a caçada de quem para de fazer som', () => {
  const t = montar();
  const vitima = aDistancia(t.m, 25);
  t.jogadores = [pessoa('a', vitima)];
  for (let i = 0; i < 3; i++) t.som(vitima, 60);
  t.passar(1);
  const { x, z } = t.m.estado();
  const isca = { x: Math.max(-28, x - 20), z: z + 22 };
  t.passar(8, (seg) => { if (Math.abs(seg - Math.round(seg)) < DT / 2) t.som(isca, 40); });
  assert.deepEqual(t.derrubados, []);
  assert.ok(distancia(t.m.estado(), isca) < 2);
});

/** Foge de uma caçada pela trilha. Com `parar`, corre 3 s e sai agachado para o lado. */
function fugir(semente, parar) {
  const t = montar({ semente, em: { x: centroDaTrilha(520), z: 520 } });
  // De 15 a 25 m: 25 m é até onde ela ouve uma corrida.
  const z = 520 - 15 - 10 * gerador(semente * 31)();
  const eu = pessoa('a', { x: centroDaTrilha(z), z });
  t.jogadores = [eu];
  const lado = semente % 2 ? 1 : -1;
  // A caçada já começou quando a pessoa dispara.
  for (let i = 0; i < 3; i++) t.som(eu, 60);
  t.passar(1);
  assert.equal(t.estado(), 'cacar');
  let passoSeg = 0;
  t.passar(parar ? 25 : 35, (seg) => {
    const correndo = !parar || seg < 3;
    const v = (correndo ? 5.5 : 1.5) * DT;
    if (correndo) {
      const curva = centroDaTrilha(eu.z - 0.5) - centroDaTrilha(eu.z + 0.5);
      eu.z -= v / Math.hypot(1, curva);
      eu.x = centroDaTrilha(eu.z);
    } else {
      Object.assign(eu, resolverColisao(eu.x + lado * v, eu.z, 0.4));
    }
    passoSeg += DT;
    if (passoSeg >= 0.5) {
      passoSeg = 0;
      t.som(eu, correndo ? 25 : 2);
    }
  });
  return t.derrubados.length > 0;
}

test('correr em linha reta não escapa; parar e sair agachado escapa em 70% ou mais', (t) => {
  let pegos = 0;
  let escaparam = 0;
  for (let semente = 1; semente <= 200; semente++) {
    if (fugir(semente, false)) pegos++;
    if (!fugir(semente, true)) escaparam++;
  }
  t.diagnostic(`correndo, pegos: ${pegos}/200; parando, escaparam: ${escaparam}/200`);
  assert.equal(pegos, 200);
  assert.ok(escaparam >= 140, `${escaparam}`);
});

test('não entra na nave: com o motor ligado, para na borda e escuta', () => {
  const t = montar({ em: { x: 0, z: 60 } });
  t.jogadores = [pessoa('a', nave)];
  const estados = new Set();
  t.passar(60, (seg) => {
    if (Math.abs(seg - Math.round(seg)) < DT / 2) t.som(nave, 1000);
    if (seg > 20) estados.add(t.estado());
    assert.ok(distancia(t.m.estado(), nave) >= nave.raio);
  });
  assert.deepEqual([...estados], ['escutar']);
  assert.deepEqual(t.derrubados, []);
});

test('começa a pelo menos 60 m de todos, dentro da faixa do CONFIG', () => {
  for (let semente = 1; semente <= 100; semente++) {
    const jogadores = [pessoa('a', { x: 0, z: 250 }), pessoa('b', { x: 0, z: 330 })];
    const t = montar({ semente, em: null, jogadores });
    t.passar(DT);
    for (const j of jogadores) assert.ok(distancia(t.m.estado(), j) >= 59.8);
    const { zMin, zMax } = CONFIG.maquina.inicio;
    assert.ok(t.m.estado().z > zMin - 4 && t.m.estado().z < zMax + 4);
  }
});

test('gira até 180° por segundo', () => {
  const t = montar();
  const { x, z } = t.m.estado();
  let antes = t.m.estado().rotY;
  t.som({ x, z: z + 30 }, 60);
  t.som({ x, z: z + 30 }, 60);
  t.passar(5, (seg) => {
    const { rotY } = t.m.estado();
    const giro = Math.abs(Math.atan2(Math.sin(rotY - antes), Math.cos(rotY - antes)));
    assert.ok(giro <= Math.PI * DT + 0.002);
    antes = rotY;
    if (Math.abs(seg - 1) < DT / 2) t.som({ x, z: z - 30 }, 90);
  });
});

// O critério da T06 são 200 simulações: SIMULACOES=200 npm test. No dia a dia, 20 bastam.
const SIMULACOES = Number(process.env.SIMULACOES ?? 20);
test(`${SIMULACOES} simulações de 20 min: nunca fica presa, nem entra em tronco`, (t) => {
  let pior = 0;
  for (let semente = 1; semente <= SIMULACOES; semente++) {
    const sorteio = gerador(semente * 977);
    const s = montar({ semente, em: null });
    let ancora = s.m.estado();
    let paradaSeg = 0;
    for (let seg = 0; seg < 1200; seg += DT) {
      if (sorteio() < DT / 8) {
        s.som({ x: sorteio() * 60 - 30, z: sorteio() * 560 }, [6, 25, 40, 60, 1000][Math.floor(sorteio() * 5)]);
      }
      s.planetaMin = seg / 40;
      s.passar(DT);
      const agora = s.m.estado();
      if (PARADA.has(agora.estado) || distancia(agora, ancora) > 1) {
        ancora = agora;
        paradaSeg = 0;
      } else {
        paradaSeg += DT;
        pior = Math.max(pior, paradaSeg);
      }
    }
    const fim = s.m.estado();
    for (const k of TRONCOS) assert.ok(distancia(fim, k) >= k.raio + CONFIG.maquina.raioCorpo - 0.01);
  }
  t.diagnostic(`maior tempo sem sair de 1 m, fora dos estados parados: ${pior.toFixed(2)} s`);
  assert.ok(pior <= 10, `${pior} s`);
});

test('a isca tira a máquina da caçada, mesmo com a presa andando perto', () => {
  const t = montar();
  const { x, z } = t.m.estado();
  for (let i = 0; i < 3; i++) t.som({ x, z: z - 20 }, 60, 'passo');
  t.passar(DT);
  assert.equal(t.estado(), 'cacar');
  const isca = { x, z: z + 25 };
  t.passar(8, (seg) => {
    if (Math.round(seg / DT) % 20 === 0) t.som(isca, CONFIG.ruido.isca, 'isca');
    if (Math.round(seg / DT) % 10 === 0) t.som({ x: x + 3, z: z - 20 }, 60, 'passo');
  });
  assert.ok(distancia(t.m.estado(), isca) < 2, 'chegou à isca');
});

test('ela ronda o grupo: de qualquer começo, passa a menos de 60 m em 3 minutos', () => {
  let perto = 0;
  for (let semente = 1; semente <= 40; semente++) {
    const t = montar({ semente, em: null, jogadores: [pessoa('a', { x: 0, z: 200 })] });
    let menor = Infinity;
    t.passar(180, () => { menor = Math.min(menor, distancia(t.m.estado(), t.jogadores[0])); });
    if (menor < 60) perto++;
    assert.equal(t.derrubados.length, 0, 'quem está calado não é atacado');
  }
  assert.ok(perto >= 38, `${perto} de 40`);
});

test('do começo da partida, um tiro na Crista já é ouvido', () => {
  for (let semente = 1; semente <= 40; semente++) {
    const t = montar({ semente, em: null, planetaMin: 1, jogadores: [pessoa('a', { x: 0, z: nave.z + 30 })] });
    t.passar(DT);
    t.som(t.jogadores[0], CONFIG.armas.lancadora.ruido, 'tiro');
    t.passar(DT);
    assert.equal(t.estado(), 'investigar', `semente ${semente}, máquina em z ${t.m.estado().z}`);
  }
});

test('andando, nem a cabeça da máquina nem o sifão entram num tronco, e ela contorna sem parar', () => {
  const { cabeca } = CONFIG.maquina;
  let menor = Infinity;
  for (let semente = 1; semente <= 10; semente++) {
    const s = montar({ semente, em: null });
    const sorteio = gerador(semente * 31);
    for (let seg = 0; seg < 300; seg += DT) {
      if (sorteio() < DT / 8) s.som({ x: sorteio() * 60 - 30, z: sorteio() * 560 }, 1000);
      s.passar(DT);
      const { x, z, rotY } = s.m.estado();
      const ponta = { x: x - Math.sin(rotY) * cabeca.aFrente, z: z - Math.cos(rotY) * cabeca.aFrente };
      for (const k of TRONCOS) menor = Math.min(menor, distancia(ponta, k) - k.raio);
    }
  }
  assert.ok(menor > 0, `a cabeça chegou a ${menor.toFixed(2)} m da casca`);
});

test('cabanas não prendem a máquina: ela acha a entrada, chega ao fundo e sai para o outro lado', () => {
  for (const c of CABANAS) {
    for (const [de, ate] of [[-7, 0], [0, -7]]) {
      const s = montar({ semente: 3, em: null });
      const inicio = doLado(c, 0, de);
      const fim = doLado(c, 0, ate);
      s.m.posicionar(inicio.x, inicio.z);
      let perto = Infinity;
      for (let seg = 0; seg < 25 && perto > 2; seg += DT) {
        s.som(fim, 40);
        s.passar(DT);
        perto = Math.min(perto, distancia(s.m.estado(), fim));
      }
      assert.ok(perto <= 2, `${c.id} de ${de} a ${ate}: parou a ${perto.toFixed(1)} m`);
    }
  }
});
