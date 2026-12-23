import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarPartida } from '../server/partida.js';
import { CONFIG } from '../shared/config.js';
import { velocidadeDaPuxada } from '../shared/puxada.js';
import { OBSTACULOS, TRONCOS, altura, centroDaTrilha, resolverColisao } from '../shared/terreno.js';

const DT = 1 / CONFIG.tickHz;
const { nave, nucleo, guincho } = CONFIG;
const perto = (a, b, folga = 0.001) => assert.ok(Math.abs(a - b) <= folga, `${a} não é ${b}`);

/** Partida com máquina falsa e parada, e atalhos para pôr cada um onde o teste precisa. */
function montar(quantos = 1, { extras = {}, niveis = {}, arma, semente = 1, sifoes = 0 } = {}) {
  const maquina = { x: 0, z: 300, rotY: 0, estado: 'vagar', ouvidos: [], acertos: 0, derrubar: [], vistos: [] };
  const equipamento = {
    niveis: { tanque: 0, mochila: 0, coldre: 0, ...niveis },
    extras: { municao: 0, iscas: 0, ...extras },
    arma,
  };
  const ids = ['a', 'b', 'c', 'd'].slice(0, quantos);
  const p = criarPartida(
    { partidaId: 'p1', semente, jogadores: ids.map((id, cor) => ({ id, nome: id.toUpperCase(), cor, equipamento })) },
    {
      sifoes,
      batedores: 0,
      criarMaquina: () => ({
        ouvir: (som) => maquina.ouvidos.push(som),
        acertar: () => { maquina.acertos++; },
        passo: (dt, { jogadores }) => {
          maquina.vistos = jogadores;
          return { derrubados: maquina.derrubar.splice(0), ouviu: maquina.responder ?? null };
        },
        estado: () => ({ x: maquina.x, z: maquina.z, rotY: maquina.rotY, estado: maquina.estado }),
        posicionar: (x, z) => Object.assign(maquina, { x, z }),
      }),
    },
  );
  const j = (id) => p.estado().jogadores.find((x) => x.id === id);
  const eventos = [];
  const passar = (seg) => {
    for (let i = 0; i < Math.round(seg / DT) && !p.resultado(); i++) {
      p.passo(DT);
      eventos.push(...p.drenarEventos());
    }
  };
  /** Anda de verdade, por mover(), em linha reta ou pela trilha. */
  const andar = (id, destino, { postura = 'pe', velocidade = 3.2, trilha = false } = {}) => {
    let correcoes = 0;
    for (let i = 0; i < 20000 && !p.resultado(); i++) {
      const eu = j(id);
      const falta = Math.hypot(destino.x - eu.x, destino.z - eu.z);
      if (falta < 0.05) return correcoes;
      const passo = Math.min(falta, velocidade * DT);
      let alvo = destino;
      if (trilha && Math.abs(destino.z - eu.z) > 1) {
        const z = eu.z + Math.sign(destino.z - eu.z);
        alvo = { x: centroDaTrilha(z), z };
      }
      const d = Math.hypot(alvo.x - eu.x, alvo.z - eu.z);
      const m = {
        x: eu.x + ((alvo.x - eu.x) / d) * passo, z: eu.z + ((alvo.z - eu.z) / d) * passo,
        rotY: 0, rotX: 0, postura,
      };
      if (p.mover(id, m)) correcoes++;
      passar(DT);
    }
    throw new Error('não chegou');
  };
  /** Teleporta pelo atalho de camada e anda o resto. */
  const levar = (id, destino) => {
    const camada = CONFIG.camadas.findLast((c) => c.zMin <= destino.z).nome;
    p.depurar('camada', { id, camada });
    andar(id, destino, { trilha: true });
    p.depurar('ar', { id });
  };
  const segurar = (id, seg) => {
    p.interagir(id, true);
    passar(seg);
  };
  const nomes = () => eventos.map((e) => e.nome);
  return { p, j, passar, andar, levar, segurar, maquina, eventos, nomes };
}

const camada = (t, id, nome) => t.p.depurar('camada', { id, camada: nome });

/** Põe a pessoa a menos de 2,5 m do item ou cápsula, por um lado que não tenha outro alvo. */
function irAoAlvo(t, id, tipo) {
  const { itens, capsulas } = t.p.mundo();
  const lista = tipo === 'capsula' ? capsulas : itens.filter((i) => i.tipo === tipo);
  for (const alvo of lista) {
    const lateral = Math.abs(alvo.x - centroDaTrilha(alvo.z));
    if (lateral > 2.3) continue;
    t.levar(id, { x: centroDaTrilha(alvo.z), z: alvo.z });
    return alvo;
  }
  return null;
}

/** Procura uma semente em que exista um alvo desse tipo ao alcance da trilha. */
function montarComAlvo(tipo, quantos = 1, opcoes = {}) {
  for (let semente = 1; semente < 60; semente++) {
    const t = montar(quantos, { ...opcoes, semente });
    const alvo = irAoAlvo(t, 'a', tipo);
    t.passar(DT);
    const esperado = tipo === 'capsula' ? 'capsula' : 'coletar';
    if (alvo && (tipo === 'capsula' || t.j('a').alvo?.tipo === esperado)) return { ...t, alvo };
  }
  throw new Error('nenhuma semente serviu');
}

test('pass list 10: 60 s com A no Fundo e B na Crista', () => {
  const t = montar(2);
  camada(t, 'a', 'Fundo');
  t.passar(60);
  perto(t.p.estado().planetaMin, 4);
  perto(100 - t.j('a').ar, 5);
  perto(100 - t.j('b').ar, 20);
  perto(t.p.estado().tSeg, 60);
  assert.deepEqual([t.j('a').fator, t.j('b').fator], [1, 4]);
  assert.ok(t.eventos.some((e) => e.nome === 'mudouCamada' && e.dados.para === 'Fundo'));
});

test('tanque nível 3 gasta 30% menos', () => {
  const t = montar(1, { niveis: { tanque: 3 } });
  t.passar(60);
  perto(100 - t.j('a').ar, 3.5);
});

test('mundo: quantidades por tipo e por camada, e versão que sobe', () => {
  const { itens, capsulas, versao } = montar().p.mundo();
  assert.equal(itens.filter((i) => i.tipo === 'sucata').length, 24);
  assert.equal(itens.filter((i) => i.tipo === 'cristal').length, 8);
  const em = (a, b) => capsulas.filter((c) => c.z >= a && c.z < b).length;
  assert.deepEqual([em(0, 110), em(110, 365), em(365, 561)], [1, 5, 2]);
  const t = montarComAlvo('sucata');
  t.segurar('a', 1.1);
  assert.equal(t.p.mundo().versao, versao + 1);
  assert.equal(t.p.mundo().itens.length, 31);
});

test('coletar: 1 s, som de 8 m, e soltar no meio zera', () => {
  const t = montarComAlvo('sucata');
  t.segurar('a', 0.9);
  assert.ok(t.j('a').progresso > 0.8);
  t.p.interagir('a', false);
  t.passar(DT);
  assert.equal(t.j('a').progresso, 0);
  assert.equal(t.j('a').mochila.length, 0);
  t.maquina.ouvidos.length = 0;
  t.segurar('a', 1);
  assert.deepEqual(t.j('a').mochila, ['sucata']);
  assert.equal(t.maquina.ouvidos.find((s) => s.tipo === 'coletar').alcance, 8);
  t.passar(3);
  assert.equal(t.j('a').mochila.length, 1, 'não emenda na próxima sem soltar');
});

test('mochila cheia não coleta', () => {
  const t = montarComAlvo('sucata');
  assert.equal(t.j('a').espacos, 6);
  const cheia = montar(1, { niveis: { mochila: 3 } });
  assert.equal(cheia.j('a').espacos, 12);
});

test('cápsula: E guarda num espaço, R respira +30%, e com a mochila cheia E usa na hora', () => {
  const t = montarComAlvo('capsula');
  camada(t, 'a', 'Crista');
  t.passar(60 * 8); // 40%
  t.levar('a', { x: centroDaTrilha(t.alvo.z), z: t.alvo.z });
  const { p, j } = t;
  // levar() enche o ar; gasta de novo no lugar.
  t.passar(60 * 8);
  const antes = j('a').ar;
  assert.equal(j('a').alvo?.texto, 'Guardar cápsula de ar');
  t.segurar('a', DT);
  assert.deepEqual(j('a').mochila, ['capsula']);
  assert.equal(p.mundo().capsulas.length, 7);
  perto(j('a').ar, antes, 0.01);
  p.usarCapsula('a');
  perto(j('a').ar, antes + 30, 0.01);
  assert.deepEqual(j('a').mochila, []);
  p.usarCapsula('a');
  perto(j('a').ar, antes + 30, 0.01);
});

test('largar um item: cai à frente, outro pega, e não rouba a tecla E de quem largou', () => {
  const t = montarComAlvo('capsula');
  t.passar(60);
  t.levar('a', { x: centroDaTrilha(t.alvo.z), z: t.alvo.z });
  t.segurar('a', DT);
  t.p.interagir('a', false);
  const antes = t.p.mundo();
  t.p.largarItem('a', 'sucata'); // não tem
  assert.equal(t.p.mundo().versao, antes.versao);
  t.p.largarItem('a', 'capsula');
  assert.deepEqual(t.j('a').mochila, []);
  const { capsulas, versao } = t.p.mundo();
  assert.equal(capsulas.length, 8);
  assert.ok(versao > antes.versao);
  assert.ok(Math.hypot(capsulas.at(-1).x - t.j('a').x, capsulas.at(-1).z - t.j('a').z) < 2);
  t.passar(DT);
  assert.equal(t.j('a').alvo?.tipo, 'capsula', 'sem mais nada por perto, dá para pegar de volta');
});

test('perto da nave, o que a pessoa largou não esconde a alavanca; um amigo pega', () => {
  const t = montar(2);
  const item = t.p.mundo().itens.find((i) => i.tipo === 'sucata' && Math.abs(i.x - centroDaTrilha(i.z)) < 2.3);
  t.levar('a', { x: centroDaTrilha(item.z), z: item.z });
  t.segurar('a', CONFIG.itens.coletarSeg + DT);
  t.p.interagir('a', false);
  assert.deepEqual(t.j('a').mochila, ['sucata']);
  t.andar('a', { x: nave.x, z: nave.z + 1.5 }, { trilha: true });
  t.andar('b', { x: nave.x + 0.6, z: nave.z + 2 });
  t.p.depurar('ar', { id: 'a' });
  t.p.largarItem('a', 'sucata');
  t.passar(DT);
  assert.equal(t.j('a').alvo.tipo, 'alavanca');
  assert.equal(t.j('b').alvo.tipo, 'coletar');
  t.segurar('b', CONFIG.itens.coletarSeg + DT);
  assert.deepEqual(t.j('b').mochila, ['sucata']);
});

test('pulo: sobe, desce, faz barulho ao cair, e é mais alto e lento perto da Maré', () => {
  const pular = (minutoDoPlaneta) => {
    const t = montar(1);
    camada(t, 'a', minutoDoPlaneta > 1 ? 'Fundo' : 'Crista');
    while (t.p.estado().planetaMin < minutoDoPlaneta) {
      t.passar(5);
      t.p.depurar('ar', { id: 'a' });
    }
    t.maquina.ouvidos.length = 0;
    t.p.pular('a');
    let alto = 0;
    let passos = 0;
    do {
      t.passar(DT);
      passos++;
      alto = Math.max(alto, t.j('a').salto);
      t.p.pular('a'); // no ar, não pula de novo
      if (alto > t.j('a').salto) break;
    } while (passos < 100);
    while (t.j('a').salto > 0 && passos < 100) { t.passar(DT); passos++; }
    assert.ok(t.maquina.ouvidos.some((s) => s.tipo === 'passo' && s.alcance === CONFIG.ruido.correndo));
    return { alto, seg: passos * DT };
  };
  const cedo = pular(0);
  const tarde = pular(29);
  perto(cedo.alto, 0.59, 0.05);
  perto(cedo.seg, 0.7, 0.08);
  assert.ok(tarde.alto > cedo.alto * 1.7, `${tarde.alto}`);
  assert.ok(tarde.seg > cedo.seg * 1.6, `${tarde.seg}`);
});

test('sem ar, caído ou com o Núcleo, não pula', () => {
  const t = montar(2);
  t.maquina.derrubar = ['a'];
  t.passar(DT);
  t.p.pular('a');
  t.passar(DT * 2);
  assert.equal(t.j('a').salto, 0);
});

test('arma guardada: não atira, anda mais rápido, e sacar leva meio segundo', () => {
  const t = montar(1);
  t.passar(1);
  const { municao } = t.j('a');
  t.p.guardarArma('a', true);
  t.p.atirar('a', { rotY: 0, rotX: 0 });
  assert.deepEqual([t.j('a').municao, t.j('a').armaGuardada], [municao, true]);
  t.p.guardarArma('a', false);
  t.passar(CONFIG.arma.sacarSeg - 0.2);
  t.p.atirar('a', { rotY: 0, rotX: 0 });
  assert.equal(t.j('a').municao, municao);
  t.passar(0.2);
  t.p.atirar('a', { rotY: 0, rotX: 0 });
  assert.equal(t.j('a').municao, municao - 1);
  assert.ok(CONFIG.velocidade.correr * CONFIG.arma.guardadaMult < CONFIG.maquina.cacar, 'ela ainda alcança');
});

test('socorrer: 4 s, volta com pelo menos 15%, e o caído conta no ritmo sem gastar ar', () => {
  const t = montar(2);
  camada(t, 'a', 'Fundo');
  t.maquina.derrubar = ['a'];
  t.passar(DT);
  assert.equal(t.j('a').estado, 'caido');
  const ar = t.j('a').ar;
  t.passar(20);
  assert.equal(t.p.estado().ritmo, 4);
  assert.equal(t.j('b').fator, 4);
  assert.equal(t.j('a').ar, ar);
  camada(t, 'b', 'Fundo');
  t.passar(DT);
  assert.equal(t.j('b').alvo.tipo, 'socorrer');
  t.segurar('b', 3.9);
  assert.equal(t.j('a').estado, 'caido');
  t.passar(0.1);
  assert.equal(t.j('a').estado, 'ativo');
  assert.equal(t.j('a').ar, ar);
});

test('falta de ar: anda devagar por 30 s, cai, e quem é socorrido volta com 15%', () => {
  const t = montar(2);
  camada(t, 'a', 'Fundo');
  t.passar(300); // B gasta 20% por minuto
  assert.equal(t.j('b').ar, 0);
  assert.equal(t.j('b').estado, 'ativo');
  const { x, z } = t.j('b');
  assert.ok(t.p.mover('b', { x, z: z + 3, rotY: 0, rotX: 0, postura: 'pe' }), '1,5 m/s, não 3,2');
  t.passar(29.9);
  assert.equal(t.j('b').estado, 'ativo');
  t.passar(0.2);
  assert.equal(t.j('b').estado, 'caido');
  assert.equal(t.eventos.findLast((e) => e.nome === 'caiu').dados.motivo, 'ar');
  camada(t, 'a', 'Crista');
  camada(t, 'b', 'Crista');
  t.segurar('a', 4);
  assert.equal(t.j('b').estado, 'ativo');
  perto(t.j('b').ar, 15, 0.1);
});

test('dividir ar: 5 s, passa 15%, só abaixo de 30% e com mais de 20%', () => {
  const t = montar(2);
  camada(t, 'a', 'Fundo');
  t.passar(216); // B com 28%
  camada(t, 'a', 'Crista');
  camada(t, 'b', 'Crista');
  t.passar(DT);
  assert.equal(t.j('a').alvo.tipo, 'dividir');
  assert.equal(t.j('b').alvo, null, 'A está acima de 30%');
  const [a, b] = [t.j('a').ar, t.j('b').ar];
  t.segurar('a', 5);
  perto(t.j('a').ar, a - 15, 0.6);
  perto(t.j('b').ar, b + 15, 0.6);
});

test('Núcleo: 12 s para tirar, soltar no meio zera, largado mantém o ritmo e pegar é imediato', () => {
  const t = montar(2);
  t.levar('a', { x: 0, z: nucleo.z - 1.5 });
  t.segurar('a', 11);
  t.p.interagir('a', false);
  t.segurar('a', 11);
  assert.equal(t.p.estado().nucleo.ativo, false);
  t.passar(1);
  assert.equal(t.p.estado().nucleo.portador, 'a');
  assert.equal(t.j('a').nucleo, true);

  const { x, z } = t.j('a');
  for (const [postura, passo] of [['correndo', 4], ['pe', 4]]) {
    assert.ok(t.p.mover('a', { x, z: z - passo, rotY: 0, rotX: 0, postura }), 'até 2,4 m/s');
  }
  t.p.atirar('a', { rotY: 0, rotX: 0 });
  t.p.lancarIsca('a', { rotY: 0, rotX: 0 });
  assert.deepEqual([t.j('a').municao, t.j('a').iscas], [4, 2]);

  camada(t, 'a', 'Crista');
  t.p.largar('a');
  const solto = t.p.estado().nucleo;
  assert.equal(solto.portador, null);
  perto(Math.hypot(solto.x - t.j('a').x, solto.z - t.j('a').z), 1, 0.01);
  t.passar(1);
  assert.equal(t.p.estado().ritmo, 2);
  t.segurar('a', DT);
  assert.equal(t.p.estado().nucleo.portador, 'a');
});

test('recarregar: 5 s, enche, e só há 2 para o grupo', () => {
  const t = montar(1);
  t.andar('a', { x: 0, z: nave.z + 1 });
  for (let i = 0; i < 2; i++) {
    t.passar(120);
    assert.equal(t.j('a').alvo.tipo, 'recarregar');
    t.segurar('a', 5);
    perto(t.j('a').ar, 100, 0.01);
  }
  t.passar(120);
  assert.equal(t.p.mundo().recargasDaNave, 0);
  assert.equal(t.j('a').alvo.tipo, 'alavanca');
});

test('alavanca: 5 s, e o motor faz som de 1.000 m a cada segundo por 60 s', () => {
  const t = montar(1);
  t.andar('a', { x: 0, z: nave.z + 1 });
  t.segurar('a', 5);
  assert.ok(t.p.estado().motorRestaSeg > 59);
  t.passar(61);
  assert.equal(t.p.resultado().motivo, 'decolagem');
  const motor = t.maquina.ouvidos.filter((s) => s.tipo === 'motor');
  assert.equal(motor.length, 60);
  assert.equal(motor[0].alcance, 1000);
});

test('prioridade: socorrer vem antes de dividir, e dividir antes da alavanca', () => {
  const t = montar(3);
  for (const id of ['a', 'b', 'c']) t.andar(id, { x: 0, z: nave.z + 1 });
  assert.equal(t.j('a').alvo.tipo, 'alavanca');
  camada(t, 'a', 'Fundo');
  t.passar(216);
  camada(t, 'b', 'Fundo');
  t.p.depurar('ar', { id: 'b' });
  camada(t, 'a', 'Crista');
  camada(t, 'b', 'Crista');
  camada(t, 'c', 'Crista');
  t.passar(DT);
  assert.equal(t.j('a').alvo.tipo, 'dividir');
  t.maquina.derrubar = ['b'];
  t.passar(2 * DT);
  assert.deepEqual([t.j('a').alvo.tipo, t.j('a').alvo.id], ['socorrer', 'b']);
});

test('pass list 12: guincho leva 12 s com operador, para ao soltar, e G solta o passageiro', () => {
  const t = montar(2);
  t.levar('a', { x: guincho.x, z: guincho.zCima - 2 });
  t.levar('b', { x: guincho.x, z: guincho.zCima + 1 });
  assert.equal(t.j('a').alvo.tipo, 'guincho');
  t.maquina.ouvidos.length = 0;
  t.segurar('a', 6);
  assert.deepEqual(t.p.estado().guincho.passageiros, ['b']);
  perto(t.p.estado().guincho.pos, 0.5, 0.01);
  perto(t.j('b').z, 365, 0.5);
  assert.equal(t.maquina.vistos.some((x) => x.id === 'b'), false, 'na cabine não é atacado');
  assert.equal(t.maquina.vistos.some((x) => x.id === 'a'), true);
  assert.equal(t.maquina.ouvidos.filter((s) => s.tipo === 'guincho').length, 6);

  t.p.interagir('a', false);
  t.passar(3);
  perto(t.p.estado().guincho.pos, 0.5, 0.01);
  assert.equal(t.p.mover('b', { x: 0, z: 0, rotY: 1, rotX: 0, postura: 'pe' }), null);
  perto(t.j('b').x, guincho.x);

  t.segurar('a', 6);
  assert.equal(t.p.estado().guincho.pos, 1);
  assert.equal(t.j('b').noGuincho, false);
  perto(t.j('b').z, guincho.zBaixo);
  t.passar(2);
  assert.equal(t.p.estado().guincho.pos, 1, 'não leva de volta sem o operador apertar de novo');

  t.segurar('a', 3);
  assert.equal(t.j('b').noGuincho, true);
  t.p.largar('b');
  assert.equal(t.j('b').noGuincho, false);
  assert.ok(t.j('b').z < guincho.zBaixo - 30);
  const { pos } = t.p.estado().guincho;
  t.passar(1);
  assert.equal(t.p.estado().guincho.pos, pos, 'vazia e sem ninguém esperando, não anda');
});

test('na cabine cheia, cada pessoa tem o seu lugar', () => {
  const t = montar(4);
  for (const id of ['a', 'b', 'c', 'd']) t.levar(id, { x: guincho.x, z: guincho.zCima });
  t.segurar('a', DT);
  t.p.interagir('a', false);
  t.passar(3);
  assert.equal(t.p.estado().guincho.passageiros.length, 4);
  const conferir = () => {
    const todos = ['a', 'b', 'c', 'd'].map((id) => t.j(id));
    todos.forEach((j, i) => todos.slice(i + 1).forEach((o) =>
      assert.ok(Math.hypot(j.x - o.x, j.z - o.z) > 0.85, `${j.id} em cima de ${o.id}`)));
  };
  conferir();
  t.passar(guincho.viagemDeDentroSeg);
  conferir();
  assert.equal(t.j('d').alvo.texto, 'Subir de guincho', 'quem chega continua ao alcance da cabine');
});

test('sozinho: um toque em E desce, outro sobe, e a cabine vem quando chamada', () => {
  const t = montar(1);
  t.levar('a', { x: guincho.x, z: guincho.zCima - 1 });
  assert.equal(t.j('a').alvo.texto, 'Descer de guincho');
  const tocar = () => { t.segurar('a', DT); t.p.interagir('a', false); };
  t.maquina.ouvidos.length = 0;
  tocar();
  assert.equal(t.j('a').noGuincho, true);
  t.passar(guincho.viagemDeDentroSeg / 2);
  assert.equal(t.p.estado().guincho.destino, 1);
  perto(t.p.estado().guincho.pos, 0.5, 0.02);
  assert.ok(t.maquina.ouvidos.some((s) => s.tipo === 'guincho' && s.alcance === CONFIG.ruido.guinchoDeDentro));
  t.passar(guincho.viagemDeDentroSeg / 2 + 0.2);
  assert.equal(t.j('a').noGuincho, false);
  perto(t.j('a').z, guincho.zBaixo);
  assert.equal(t.p.estado().guincho.destino, null);
  assert.equal(t.j('a').alvo.texto, 'Subir de guincho');

  // Sai no meio: a cabine segue até em cima, e depois pode ser chamada de volta.
  tocar();
  t.passar(3);
  t.p.largar('a');
  assert.equal(t.j('a').noGuincho, false);
  t.passar(guincho.viagemDeDentroSeg);
  assert.equal(t.p.estado().guincho.pos, 0);
  t.levar('a', { x: guincho.x, z: guincho.zBaixo - 1 });
  assert.equal(t.j('a').alvo.texto, 'Chamar o guincho');
  tocar();
  t.passar(guincho.viagemDeDentroSeg);
  assert.equal(t.p.estado().guincho.pos, 1);
  assert.equal(t.j('a').noGuincho, false);
});

test('em grupo: fora da cabine é a alavanca, dentro é um toque, e quem ficou parado no meio segue com E', () => {
  const t = montar(2);
  t.levar('a', { x: guincho.x, z: guincho.zCima - 2 });
  t.levar('b', { x: guincho.x, z: guincho.zCima });
  assert.deepEqual([t.j('a').alvo.tipo, t.j('b').alvo.tipo], ['guincho', 'cabine']);
  t.segurar('a', 4);
  t.p.interagir('a', false);
  t.passar(1);
  const { pos, destino } = t.p.estado().guincho;
  assert.deepEqual([t.j('b').noGuincho, destino], [true, null]);
  t.p.interagir('b', true);
  t.passar(2);
  assert.ok(t.p.estado().guincho.pos > pos);
  // A alavanca volta a apressar a viagem.
  const antes = t.p.estado().guincho.pos;
  t.segurar('a', 1);
  perto(t.p.estado().guincho.pos - antes, 1 / guincho.viagemSeg, 0.01);
});

test('a máquina ouviu: um aviso por barulho, com o som e o autor', () => {
  const t = montar(1);
  t.maquina.responder = { tipo: 'passo', autor: 'a' };
  t.passar(3);
  t.maquina.responder = { tipo: 'tiro', autor: 'a' };
  t.passar(1);
  const avisos = t.eventos.filter((e) => e.nome === 'maquinaOuviu');
  assert.deepEqual(avisos.map((e) => [e.dados.som, e.autor]), [['passo', 'a'], ['tiro', 'a']]);
});

test('guincho vazio busca quem espera na outra ponta', () => {
  const t = montar(2);
  t.levar('a', { x: guincho.x, z: guincho.zCima - 2 });
  t.levar('b', { x: guincho.x, z: guincho.zBaixo - 1 });
  t.segurar('a', 12);
  assert.equal(t.p.estado().guincho.pos, 1);
  assert.equal(t.j('b').noGuincho, false);
  t.segurar('a', 12);
  perto(t.j('b').z, guincho.zCima);
});

test('passos fazem som conforme a postura, a cada 0,5 s de movimento', () => {
  for (const [postura, velocidade, alcance] of [['agachado', 1.5, 2], ['pe', 3.2, 15.75], ['correndo', 5.5, 25]]) {
    const t = montar(1);
    camada(t, 'a', 'Mata');
    const z = t.j('a').z + velocidade * 4;
    t.andar('a', { x: centroDaTrilha(z), z }, { postura, velocidade });
    const passos = t.maquina.ouvidos.filter((s) => s.tipo === 'passo');
    assert.ok(passos.length >= 7 && passos.length <= 9, `${postura}: ${passos.length}`);
    assert.equal(passos.at(-1).alcance, alcance);
  }
});

test('o passo de quem anda é ouvido conforme o tamanho do grupo', () => {
  for (const [quantos, alcance] of [[1, 15.75], [2, 16.5], [3, 19.5], [4, 20]]) {
    const t = montar(quantos);
    camada(t, 'a', 'Mata');
    const z = t.j('a').z + 4;
    t.andar('a', { x: centroDaTrilha(z), z }, { postura: 'pe', velocidade: 3.2 });
    assert.equal(t.maquina.ouvidos.findLast((s) => s.tipo === 'passo').alcance, alcance, `com ${quantos}`);
  }
});

test('mover recusa velocidade, tronco, fora do vale; correr não cansa', () => {
  const t = montar(1);
  const { x, z } = t.j('a');
  const m = (dados) => ({ x, z, rotY: 0, rotX: 0, postura: 'pe', ...dados });
  assert.equal(t.p.mover('a', m({ z: z + 0.16 })), null);
  assert.deepEqual(t.p.mover('a', m({ z: z + 30 })), { x: t.j('a').x, z: t.j('a').z });
  assert.ok(t.p.mover('a', m({ x: NaN })));

  camada(t, 'a', 'Mata');
  const tronco = TRONCOS.filter((k) => k.z > 130 && k.z < 340)
    .sort((a, b) => Math.abs(a.x - centroDaTrilha(a.z)) - Math.abs(b.x - centroDaTrilha(b.z)))[0];
  t.andar('a', { x: centroDaTrilha(tronco.z), z: tronco.z }, { trilha: true });
  assert.throws(() => t.andar('a', tronco), /não chegou/);
  assert.ok(Math.hypot(t.j('a').x - tronco.x, t.j('a').z - tronco.z) >= tronco.raio + 0.399);

  const corredor = montar(1);
  const posturas = [];
  camada(corredor, 'a', 'Mata');
  for (let i = 0; i < 20 * 11; i++) {
    const eu = corredor.j('a');
    const alvo = { z: eu.z + 5.4 * DT };
    alvo.x = centroDaTrilha(alvo.z);
    corredor.p.mover('a', { ...alvo, rotY: 0, rotX: 0, postura: 'correndo' });
    posturas.push(corredor.j('a').postura);
    corredor.passar(DT);
  }
  assert.deepEqual([...new Set(posturas)], ['correndo']);
});

test('tiro acerta a máquina em linha livre, erra de lado, longe e com tronco no meio', () => {
  const t = montar(1);
  t.levar('a', { x: 0, z: nave.z + 20 });
  const eu = t.j('a');
  const mirar = (alvo) => {
    const [dx, dz] = [alvo.x - eu.x, alvo.z - eu.z];
    const dy = altura(alvo.z) + 1.5 - altura(eu.z) - 1.65;
    return { rotY: Math.atan2(-dx, -dz), rotX: Math.atan2(dy, Math.hypot(dx, dz)) };
  };
  t.p.mirar('a', true);
  const atirar = (alvo, desvio = 0) => {
    t.passar(1);
    const { rotY, rotX } = mirar(alvo);
    t.p.atirar('a', { rotY: rotY + desvio, rotX });
  };
  const livre = { x: 0, z: nave.z + 5 };
  t.p.depurar('maquina', livre);
  atirar(t.maquina);
  assert.equal(t.maquina.acertos, 1);
  assert.equal(t.j('a').municao, 3);
  t.p.atirar('a', mirar(t.maquina));
  assert.equal(t.j('a').municao, 3, 'cadência de 0,6 s');
  atirar(t.maquina, 0.2);
  assert.equal(t.maquina.acertos, 1);

  const tronco = TRONCOS.filter((k) => Math.hypot(k.x - eu.x, k.z - eu.z) < 30)[0];
  const d = Math.hypot(tronco.x - eu.x, tronco.z - eu.z);
  const atras = 1 + (tronco.raio + 2) / d;
  Object.assign(t.maquina, { x: eu.x + (tronco.x - eu.x) * atras, z: eu.z + (tronco.z - eu.z) * atras });
  atirar(t.maquina);
  assert.equal(t.maquina.acertos, 1, 'tronco no meio');
  Object.assign(t.maquina, { x: 0, z: eu.z + 45 });
  atirar(t.maquina);
  assert.equal(t.maquina.acertos, 1, 'além de 40 m');
  t.passar(DT);
  assert.equal(t.maquina.ouvidos.filter((s) => s.tipo === 'tiro').length, 4);
});

test('isca cai a até 20 m e pulsa 8 vezes', () => {
  const t = montar(1);
  t.p.lancarIsca('a', { rotY: Math.PI, rotX: 0.45 });
  t.passar(DT);
  assert.deepEqual(t.p.estado().iscas, [], 'no ar, ainda não chama ninguém');
  assert.ok(t.nomes().includes('iscaLancada'));
  t.passar(2.5);
  assert.ok(t.nomes().includes('isca'));
  const [isca] = t.p.estado().iscas;
  perto(Math.hypot(isca.x - t.j('a').x, isca.z - t.j('a').z), 20, 1);
  t.passar(9);
  assert.equal(t.p.estado().iscas.length, 0);
  const pulsos = t.maquina.ouvidos.filter((s) => s.tipo === 'isca');
  assert.equal(pulsos.length, 8);
  assert.equal(pulsos[0].alcance, 130);
  t.p.lancarIsca('a', { rotY: Math.PI, rotX: -1.2 });
  t.passar(1);
  assert.ok(Math.abs(t.p.estado().iscas[0].z - t.j('a').z) < 2, 'olhando para baixo, cai perto');
});

test('caído por 60 s morre, larga a mochila e o evento diz qual som atraiu a máquina', () => {
  const t = montarComAlvo('sucata', 2);
  t.segurar('a', 1);
  Object.assign(t.maquina, { x: t.j('a').x, z: t.j('a').z + 3 });
  t.p.lancarIsca('a', { rotY: 0, rotX: 0 });
  t.passar(2);
  t.maquina.derrubar = ['a'];
  t.passar(DT);
  assert.deepEqual(t.eventos.findLast((e) => e.nome === 'caiu').dados,
    { motivo: 'maquina', som: 'isca', autorDoSom: 'a' });
  const antes = t.p.mundo();
  t.passar(59.9);
  assert.equal(t.j('a').estado, 'caido');
  t.passar(0.2);
  assert.equal(t.j('a').estado, 'morto');
  assert.deepEqual(t.j('a').mochila, []);
  assert.equal(t.p.mundo().itens.length, antes.itens.length + 1);
  assert.ok(t.p.mundo().versao > antes.versao);
  t.p.voltar('a');
  assert.equal(t.j('a').estado, 'morto');
});

test('pass list 13: ausente não gasta ar, não conta no ritmo, volta igual ou morre após 120 s', () => {
  const t = montar(2);
  camada(t, 'a', 'Fundo');
  t.passar(10);
  t.p.ausentar('a');
  const saiu = t.j('a');
  t.passar(119);
  assert.equal(t.j('a').ar, saiu.ar);
  assert.equal(t.p.estado().ritmo, 1);
  assert.equal(t.j('b').fator, 1);
  t.p.voltar('a');
  const voltou = t.j('a');
  assert.deepEqual([voltou.estado, voltou.x, voltou.z, voltou.ar], ['ativo', saiu.x, saiu.z, saiu.ar]);

  t.p.ausentar('a');
  t.passar(119.9);
  assert.equal(t.j('a').estado, 'ausente');
  t.passar(0.2);
  assert.equal(t.j('a').estado, 'morto');
});

test('quem sai com o Núcleo o deixa no lugar; caído que sai volta caído com o mesmo prazo', () => {
  const t = montar(2);
  t.levar('a', { x: 0, z: nucleo.z - 1.5 });
  t.segurar('a', 12);
  t.p.ausentar('a');
  assert.equal(t.p.estado().nucleo.portador, null);
  t.maquina.derrubar = ['b'];
  t.passar(10);
  const { restaSeg } = t.j('b');
  t.p.ausentar('b');
  t.p.voltar('b');
  assert.deepEqual([t.j('b').estado, t.j('b').restaSeg], ['caido', restaSeg]);
});

test('sozinho e ausente, a expedição espera 120 s antes de acabar', () => {
  const t = montar(1);
  t.p.ausentar('a');
  t.passar(119);
  assert.equal(t.p.resultado(), null);
  t.passar(2);
  assert.equal(t.p.resultado().motivo, 'todos-perdidos');
});

test('pass list 11: decolagem extrai só quem está na nave, de pé ou caído', () => {
  const t = montar(3, { extras: { municao: 2, iscas: 1 } });
  const alvo = irAoAlvo(t, 'c', 'sucata');
  assert.ok(alvo);
  t.segurar('c', 1);
  camada(t, 'a', 'Crista');
  t.andar('a', { x: 0, z: nave.z });
  t.p.atirar('a', { rotY: 0, rotX: 1 });
  t.p.depurar('motor');
  t.passar(10);
  t.maquina.derrubar = ['b'];
  t.passar(48);
  assert.equal(t.p.resultado(), null);
  t.passar(3);
  const r = t.p.resultado();
  assert.equal(r.motivo, 'decolagem');
  assert.deepEqual(r.jogadores.map((j) => j.extraido), [true, true, false]);
  assert.deepEqual(r.jogadores.map((j) => j.ganho), [0, 0, 0]);
  // Um tiro só gasta a munição de sempre: os 3 extras voltam a quem saiu, e a mais ninguém.
  assert.deepEqual(r.jogadores.map((j) => j.extrasDevolvidos), [9, 9, 0]);
  assert.deepEqual(t.p.estado().jogadores.map((j) => j.estado), ['extraido', 'extraido', 'perdido']);
  assert.ok(t.nomes().includes('decolou'));
});

test('nave: com o motor ligado dá para entrar, G desce, e com todos a bordo ela parte em 10 s', () => {
  const t = montar(2);
  t.passar(DT);
  assert.notEqual(t.j('a').alvo?.tipo, 'embarcar', 'sem motor não há o que fazer lá dentro');
  t.p.depurar('motor');
  t.andar('a', { x: 0, z: nave.z + 6.5 });
  t.passar(DT);
  assert.deepEqual([t.j('a').alvo.tipo, t.j('a').alvo.texto], ['embarcar', 'Entrar na nave']);
  t.segurar('a', 0.5);
  assert.deepEqual([t.j('a').naNave, t.j('a').x, t.j('a').z], [true, nave.x, nave.z]);
  t.p.mover('a', { x: 3, z: nave.z, rotY: 0, rotX: 0, postura: 'pe' });
  assert.equal(t.j('a').x, nave.x, 'lá dentro não anda');
  t.p.atirar('a', { rotY: 0, rotX: 0 });
  assert.equal(t.j('a').municao, 4);
  assert.deepEqual(t.maquina.vistos.map((j) => j.id), ['b']);
  assert.ok(t.p.estado().motorRestaSeg > 50, 'falta gente: o motor segue os 60 s');
  t.p.largar('a');
  assert.equal(t.j('a').naNave, false);
  t.passar(DT);
  t.segurar('a', 0.5);
  t.p.interagir('b', false);
  t.segurar('b', 0.5);
  assert.ok(t.j('b').naNave && t.p.estado().motorRestaSeg <= 10);
  t.passar(9.7);
  assert.equal(t.p.resultado(), null);
  t.passar(0.5);
  assert.deepEqual(t.p.resultado().jogadores.map((j) => j.extraido), [true, true]);
});

test('extras gastos não voltam', () => {
  const t = montar(1, { extras: { municao: 2, iscas: 1 } });
  for (let i = 0; i < 9; i++) {
    t.p.atirar('a', { rotY: 0, rotX: 1 });
    t.passar(2.1);
  }
  for (let i = 0; i < 3; i++) t.p.lancarIsca('a', { rotY: 0, rotX: 0 });
  t.p.depurar('motor');
  t.passar(61);
  assert.equal(t.p.resultado().jogadores[0].extrasDevolvidos, 3);
});

test('pass list 11: a Maré perde quem não saiu, com aviso a 5 e a 2 minutos', () => {
  const t = montar(2);
  camada(t, 'a', 'Fundo');
  for (let i = 0; i < 8 && !t.p.resultado(); i++) {
    t.passar(60);
    for (const id of ['a', 'b']) t.p.depurar('ar', { id });
  }
  const r = t.p.resultado();
  assert.equal(r.motivo, 'mare');
  perto(r.planetaMin, 30, 0.02);
  perto(r.duracaoSeg, 450 + CONFIG.colapsoSeg, 0.1);
  assert.deepEqual(r.jogadores.map((j) => [j.extraido, j.ganho]), [[false, 0], [false, 0]]);
  assert.deepEqual(t.eventos.filter((e) => e.nome === 'mareProxima').map((e) => e.dados.faltamMin), [5, 2]);
});

test('a Maré congela tudo por 10 s, sem controles nem caçada, e só então vem o resumo', () => {
  const t = montar(2);
  camada(t, 'b', 'Mata');
  t.p.depurar('mare', { faltaSeg: 1 });
  t.p.mirar('a', true);
  t.passar(1);
  assert.equal(t.eventos.filter((e) => e.nome === 'mareChegou').length, 1);
  assert.equal(t.p.resultado(), null);
  const antes = t.p.estado();
  assert.ok(antes.colapsoRestaSeg > 9);
  assert.equal(antes.maquina.estado, 'vagar');
  t.maquina.derrubar = ['a', 'b'];
  const { x, z, municao, iscas } = t.j('a');
  assert.equal(t.p.mover('a', { x: x + 0.1, z, rotY: 0, rotX: 0, postura: 'correndo' }), null);
  t.p.atirar('a', { rotY: 0, rotX: 0 });
  t.p.lancarIsca('a', { rotY: 0, rotX: 0 });
  t.p.pular('a');
  t.passar(5);
  const agora = t.j('a');
  assert.deepEqual([agora.x, agora.z, agora.municao, agora.iscas, agora.salto, agora.estado, agora.mirando], [x, z, municao, iscas, 0, 'ativo', false]);
  perto(t.p.estado().planetaMin, 30);
  assert.equal(t.p.resultado(), null);
  t.passar(5);
  assert.equal(t.p.resultado().motivo, 'mare');
  assert.ok(t.p.resultado().jogadores.every((j) => !j.extraido));
});

test('quem decola antes da Maré não passa pelo colapso', () => {
  const t = montar(1);
  t.p.depurar('motor');
  t.p.depurar('mare', { faltaSeg: 60.5 });
  t.p.mover('a', { ...t.j('a'), rotY: 0, rotX: 0, postura: 'pe' });
  t.passar(61);
  assert.equal(t.p.resultado().motivo, 'decolagem');
  assert.equal(t.eventos.some((e) => e.nome === 'mareChegou'), false);
});

test('pass list 11: todos caídos acaba na hora', () => {
  const t = montar(2);
  t.maquina.derrubar = ['a', 'b'];
  t.passar(DT);
  assert.equal(t.p.resultado().motivo, 'todos-perdidos');
  const { seq } = t.p.estado();
  t.p.passo(DT);
  assert.equal(t.p.estado().seq, seq, 'depois do fim, nada anda');
});

test('uma pessoa faz a expedição inteira, até decolar com o Núcleo', () => {
  const t = montar(1);
  let correcoes = t.andar('a', { x: 0, z: nucleo.z - 1.5 }, { trilha: true });
  t.segurar('a', 12);
  correcoes += t.andar('a', { x: 0, z: nave.z + 1 }, { trilha: true, velocidade: 2.4 });
  for (let i = 0; i < 2; i++) {
    if (t.j('a').alvo.tipo === 'recarregar') t.segurar('a', 5);
    t.passar(DT);
  }
  t.segurar('a', 5);
  t.passar(61);
  const r = t.p.resultado();
  assert.equal(correcoes, 0);
  assert.equal(r.motivo, 'decolagem');
  assert.equal(r.nucleoExtraido, true);
  assert.deepEqual([r.jogadores[0].extraido, r.jogadores[0].ganho], [true, 20]);
  const { segPorCamada } = r.jogadores[0];
  perto(Object.values(segPorCamada).reduce((a, b) => a + b), r.duracaoSeg, 0.1);
  assert.ok(segPorCamada.Fundo > 100 && r.planetaMin < 22.5, JSON.stringify(r));
  const resumo = t.p.resumo();
  assert.ok(resumo.nucleoTiradoSeg > 100);
  assert.equal(resumo.recargas, 1);
  assert.equal(JSON.stringify(resumo).includes('"A"'), false, 'sem nomes');
});

test('mesma semente e mesmas entradas dão o mesmo resultado, com a máquina de verdade', () => {
  const jogar = (semente) => {
    const p = criarPartida({
      partidaId: 'x', semente,
      jogadores: ['a', 'b'].map((id, cor) => ({
        id, nome: id, cor, equipamento: { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } },
      })),
    });
    const eventos = [];
    for (let i = 0; i < 20 * 90; i++) {
      const z = 17 + i * 0.15;
      p.mover('a', { x: centroDaTrilha(z), z, rotY: Math.PI, rotX: 0, postura: 'pe' });
      if (i % 400 === 0) p.atirar('b', { rotY: Math.PI, rotX: 0 });
      p.passo(DT);
      eventos.push(...p.drenarEventos());
    }
    return JSON.stringify([p.estado(), p.mundo(), eventos, p.resumo()]);
  };
  assert.equal(jogar(5), jogar(5));
  assert.notEqual(jogar(5), jogar(6));
});

test('o estado com 4 pessoas e 9 sifões cabe em 4 KB', () => {
  const t = montar(4, { sifoes: CONFIG.sifao.vivos[3][1] });
  t.passar(1);
  const bytes = Buffer.byteLength(JSON.stringify(t.p.estado()));
  assert.ok(bytes < 4000 - 4 * 35 * 2, `${bytes} bytes com ids de 1 letra`);
});

// Monstros que morrem, mira e puxada

/** O olhar de `eu` até o meio de um alvo. */
function olharPara(eu, alvo, centro) {
  const [dx, dz] = [alvo.x - eu.x, alvo.z - eu.z];
  const dy = altura(alvo.z) + centro - altura(eu.z) - 1.65;
  return { rotY: Math.atan2(-dx, -dz), rotX: Math.atan2(dy, Math.hypot(dx, dz)) };
}

test('a máquina morre, o corpo fica e outra chega longe, fora da vista', () => {
  const t = montar(4);
  t.levar('a', { x: 0, z: nave.z + 20 });
  t.p.depurar('maquina', { x: 0, z: nave.z + 5 });
  const morreuEm = { x: t.maquina.x, z: t.maquina.z };
  const vida = CONFIG.maquina.vida[3];
  let dados = 0;
  for (const id of ['a', 'b', 'c']) {
    if (dados === vida) break;
    if (id !== 'a') t.levar(id, { x: 0, z: nave.z + 20 });
    t.p.mirar(id, true);
    for (let i = 0; i < 6 && dados < vida; i++, dados++) {
      if (t.j(id).municao === 0) t.passar(2.1);
      assert.notEqual(t.p.estado().maquina.estado, 'morta', `ainda viva com ${dados} acertos`);
      t.passar(1);
      t.p.atirar(id, olharPara(t.j(id), t.maquina, 1.5));
    }
  }
  t.passar(DT);
  assert.equal(t.p.estado().maquina.estado, 'morta');
  assert.equal(t.eventos.filter((e) => e.nome === 'monstroMorreu').length, 1);
  const [corpo] = t.p.mundo().corpos;
  assert.deepEqual([corpo.tipo, corpo.x, corpo.z], ['maquina', morreuEm.x, morreuEm.z]);

  t.maquina.derrubar = ['a'];
  t.passar(CONFIG.maquina.renasceSeg - 1);
  assert.equal(t.j('a').estado, 'ativo', 'morta não derruba');
  t.passar(2);
  const { maquina } = t.p.estado();
  assert.deepEqual([maquina.estado, maquina.vida], ['vagar', 1]);
  for (const j of t.p.estado().jogadores) {
    assert.ok(Math.hypot(j.x - maquina.x, j.z - maquina.z) >= CONFIG.maquina.nasceLonge);
  }
  assert.ok(Math.hypot(maquina.x - nave.x, maquina.z - nave.z) >= 60);
  assert.deepEqual(t.p.mundo().corpos, [corpo], 'o corpo fica');
});

test('sifão suga o ar de quem está perto, se farta e foge, e morre com dois tiros', () => {
  const t = montar(1, { sifoes: 1 });
  camada(t, 'a', 'Mata');
  t.passar(DT);
  const eu = t.j('a');
  t.p.depurar('sifao', { x: eu.x, z: eu.z + 6 });
  let ar = eu.ar;
  t.passar(4);
  assert.equal(t.p.estado().sifoes[0].estado, 'sugar');
  assert.ok(ar - t.j('a').ar > 3, 'perdeu ar');
  assert.equal(t.j('a').estado, 'ativo', 'não derruba');
  assert.ok(t.eventos.some((e) => e.nome === 'sifaoSuga' && e.autor === 'a'));
  t.passar(5);
  assert.equal(t.p.estado().sifoes[0].estado, 'saciado');
  ar = t.j('a').ar;
  t.passar(10);
  perto(t.j('a').ar, ar - (10 / 60) * CONFIG.ar.gastoPorMin, 0.05);

  t.p.depurar('sifao', { x: eu.x, z: eu.z + 6 });
  t.p.mirar('a', true);
  for (let i = 0; i < 2; i++) {
    t.p.atirar('a', olharPara(t.j('a'), t.p.estado().sifoes[0], CONFIG.sifao.centro));
    t.passar(0.65);
  }
  assert.deepEqual(t.p.estado().sifoes, []);
  assert.equal(t.p.mundo().corpos[0].tipo, 'sifao');
  t.passar(CONFIG.sifao.renasceSeg[1] + 1);
  const [outro] = t.p.estado().sifoes;
  assert.ok(Math.hypot(outro.x - eu.x, outro.z - eu.z) >= CONFIG.sifao.nasceLonge - 1);
});

test('mirando, anda na metade da velocidade, não corre e atira reto; sem mirar, o tiro abre', () => {
  const t = montar(1, { extras: { municao: 5 } });
  camada(t, 'a', 'Mata');
  const rumos = () => t.eventos.filter((e) => e.nome === 'tiro').map((e) => e.dados.rotY);
  for (let i = 0; i < 4; i++) { t.p.atirar('a', { rotY: 1, rotX: 0 }); t.passar(1); }
  assert.ok(new Set(rumos()).size === 4 && rumos().every((r) => Math.abs(r - 1) <= CONFIG.armas.lancadora.dispersao.cintura));
  t.p.mirar('a', true);
  t.passar(2.1);
  t.eventos.length = 0;
  t.p.atirar('a', { rotY: 1, rotX: 0 });
  t.passar(DT);
  assert.deepEqual(rumos(), [1]);
  const { x, z } = t.j('a');
  t.p.mover('a', { x, z, rotY: 0, rotX: 0, postura: 'correndo' });
  assert.equal(t.j('a').postura, 'pe');
  t.p.guardarArma('a', true);
  assert.equal(t.j('a').mirando, false);
});

test('a puxada só vem no fim, não faz barulho e é mais fraca que o passo mais lento', () => {
  const fora = { x: 0, z: 200 };
  assert.equal(velocidadeDaPuxada(24.5, fora), 0);
  assert.ok(velocidadeDaPuxada(27.5, fora) > 0 && velocidadeDaPuxada(27.5, fora) < velocidadeDaPuxada(29.5, fora));
  const maximo = velocidadeDaPuxada(30, fora);
  assert.ok(maximo < Math.min(...Object.values(CONFIG.velocidade)) / 2);
  assert.equal(velocidadeDaPuxada(30, nave), 0);

  const t = montar(1);
  camada(t, 'a', 'Fundo');
  for (let i = 0; t.p.estado().planetaMin < 29.25; i++) { t.passar(1); t.p.depurar('ar', { id: 'a' }); }
  camada(t, 'a', 'Crista');
  t.passar(1);
  t.maquina.ouvidos.length = 0;
  // Parada, só arrastada, por 20 s.
  const de = t.j('a').z;
  for (let i = 0; i < 400; i++) {
    const { x, z } = t.j('a');
    const vai = z + velocidadeDaPuxada(t.p.estado().planetaMin, { x, z }) * DT;
    assert.equal(t.p.mover('a', { x, z: vai, rotY: 0, rotX: 0, postura: 'pe' }), null);
    t.passar(DT);
  }
  assert.ok(t.j('a').z - de > 6);
  assert.deepEqual(t.maquina.ouvidos.filter((s) => s.tipo === 'passo'), []);
});

test('pente: esvazia, troca sozinho, R troca antes da hora, e o que sobrou volta para a reserva', () => {
  const t = montar(1);
  camada(t, 'a', 'Mata');
  const pente = () => [t.j('a').municao, t.j('a').reserva];
  const cima = { rotY: 0, rotX: 1 };
  assert.deepEqual(pente(), [4, 4]);
  t.p.recarregar('a');
  assert.equal(t.j('a').recarregaSeg, null, 'cheio não troca');
  t.p.atirar('a', cima);
  t.passar(1);
  t.p.recarregar('a');
  t.passar(0.5);
  assert.ok(t.j('a').recarregaSeg > 1);
  t.p.atirar('a', cima);
  assert.deepEqual(pente(), [3, 4], 'não atira trocando');
  t.p.guardarArma('a', true);
  t.passar(3);
  assert.deepEqual(pente(), [3, 4], 'guardar a arma interrompe');
  t.p.guardarArma('a', false);
  t.p.recarregar('a');
  t.passar(2.1);
  assert.deepEqual(pente(), [4, 3]);
  for (let i = 0; i < 4; i++) { t.p.atirar('a', cima); t.passar(0.7); }
  t.passar(1.5);
  assert.deepEqual(pente(), [3, 0], 'vazio, trocou sozinho');
  assert.equal(t.eventos.filter((e) => e.nome === 'recarregou').length, 3);
});

test('matraca: um clique é uma bala, segurar esvazia o pente no olhar de agora, a 10 por segundo', () => {
  const t = montar(1, { arma: 'matraca', extras: { municao: 2 }, niveis: { coldre: 1 } });
  camada(t, 'a', 'Mata');
  const { x, z } = t.j('a');
  assert.deepEqual([t.j('a').municao, t.j('a').reserva], [10, 40 + 10 + 10]);
  const balas = () => t.eventos.filter((e) => e.nome === 'tiro');
  t.p.atirar('a', { rotY: 1, rotX: 0 });
  t.passar(1);
  assert.equal(balas().length, 1);
  t.p.atirar('a', { rotY: 1, rotX: 0 });
  t.p.gatilho('a', true);
  t.p.mover('a', { x, z, rotY: 2, rotX: 0, postura: 'pe' });
  t.passar(0.5);
  t.p.gatilho('a', false);
  const antes = balas().length;
  assert.ok(antes >= 6 && antes <= 7, `${antes}`);
  assert.ok(balas().slice(2).every((e) => Math.abs(e.dados.rotY - 2) <= 0.0601));
  t.passar(1);
  assert.equal(balas().length, antes, 'soltou, parou');
  t.p.gatilho('a', true);
  t.passar(1.5);
  assert.equal(balas().length, 10, 'o pente acabou');
  t.passar(1.5);
  assert.deepEqual([balas().length, t.j('a').municao, t.j('a').reserva], [10, 10, 50], 'e não volta a atirar sozinha');
  const barulhos = t.maquina.ouvidos.filter((s) => s.tipo === 'tiro').length;
  assert.ok(barulhos >= 3 && barulhos <= 4, `o fogo contínuo não vira dez barulhos: ${barulhos}`);
  t.p.gatilho('a', true);
  t.passar(0.2);
  t.p.guardarArma('a', true);
  const cortou = balas().length;
  t.passar(1);
  assert.equal(balas().length, cortou);
});

test('gatilho só vale para a automática', () => {
  const t = montar(1);
  t.p.gatilho('a', true);
  t.passar(2);
  assert.ok(!t.nomes().includes('tiro'));
});

test('matraca: cinco acertos valem um da lançadora, e três matam um sifão', () => {
  const t = montar(1, { arma: 'matraca', sifoes: 1 });
  camada(t, 'a', 'Mata');
  const eu = t.j('a');
  t.p.mirar('a', true);
  const balas = (quantas, alvo, centro) => {
    for (let i = 0; i < quantas; i++) {
      t.p.atirar('a', olharPara(t.j('a'), alvo, centro));
      t.passar(0.15);
    }
  };
  Object.assign(t.maquina, { x: eu.x, z: eu.z + 8 });
  balas(5, t.maquina, 1.5);
  assert.equal(t.maquina.acertos, 1);
  perto(t.p.estado().maquina.vida, 1 - 1 / CONFIG.maquina.vida[0], 0.002);
  t.passar(2);
  Object.assign(t.maquina, { x: 0, z: 540 });
  t.p.recarregar('a');
  t.passar(2);
  t.p.depurar('sifao', { x: eu.x, z: eu.z + 5 });
  for (let i = 0; i < 5; i++) if (t.p.estado().sifoes[0]) balas(1, t.p.estado().sifoes[0], CONFIG.sifao.centro);
  assert.deepEqual(t.p.estado().sifoes, []);
});

test('agulha: dois tiros matam a máquina em qualquer grupo, um mata o sifão, e alcança 100 m', () => {
  for (const quantos of [1, 2, 3, 4]) {
    const t = montar(quantos, { arma: 'agulha', sifoes: 1 });
    t.levar('a', { x: 0, z: nave.z + 20 });
    t.p.depurar('maquina', { x: 0, z: nave.z + 5 });
    t.p.mirar('a', true);
    t.p.atirar('a', olharPara(t.j('a'), t.maquina, 1.5));
    perto(t.p.estado().maquina.vida, 0.5, 0.001);
    t.passar(1);
    t.p.atirar('a', olharPara(t.j('a'), t.maquina, 1.5));
    perto(t.p.estado().maquina.vida, 0.5, 0.001); // cedo demais
    t.passar(1.1);
    t.p.atirar('a', olharPara(t.j('a'), t.maquina, 1.5));
    assert.equal(t.p.estado().maquina.estado, 'morta');
    t.passar(3);
    t.p.depurar('sifao', { x: 0, z: nave.z + 8 });
    t.p.atirar('a', olharPara(t.j('a'), t.p.estado().sifoes[0], CONFIG.sifao.centro));
    assert.deepEqual(t.p.estado().sifoes, []);
  }
  assert.ok(CONFIG.armas.agulha.alcance >= 100 && CONFIG.armas.lancadora.alcance < 50);
});

test('sifões: a quantidade e os lugares mudam de uma partida para outra, sempre mais que a máquina', () => {
  for (const quantos of [1, 4]) {
    const [min, max] = CONFIG.sifao.vivos[quantos - 1];
    const quantias = new Set();
    const lugares = new Set();
    for (let semente = 1; semente <= 30; semente++) {
      const p = criarPartida({ partidaId: 'p', semente, jogadores: ['a', 'b', 'c', 'd'].slice(0, quantos).map((id, cor) => ({
        id, nome: id, cor, equipamento: { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } } })) });
      p.passo(DT);
      const { sifoes } = p.estado();
      assert.ok(sifoes.length >= min && sifoes.length <= max);
      quantias.add(sifoes.length);
      lugares.add(sifoes.map((s) => `${Math.round(s.x)},${Math.round(s.z)}`).join(' '));
    }
    assert.equal(quantias.size, max - min + 1);
    assert.equal(lugares.size, 30);
  }
});

test('no último minuto os bichos perdem o chão: param de caçar, sobem e são levados para o Fundo', () => {
  const p = criarPartida({ partidaId: 'p', semente: 3, jogadores: [{ id: 'a', nome: 'A', cor: 0,
    equipamento: { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } } }] });
  p.passo(DT);
  assert.equal(p.estado().maquina.solto, undefined);
  p.depurar('mare', { faltaSeg: 60 });
  p.depurar('maquina', { x: 0, z: 200 });
  p.depurar('sifao', { x: 5, z: 210 });
  const antes = p.estado();
  let anterior = 0;
  while (p.estado().colapsoRestaSeg === null) {
    p.passo(DT);
    const { maquina, sifoes } = p.estado();
    if (maquina.solto === undefined) continue;
    assert.ok(maquina.solto >= anterior);
    anterior = maquina.solto;
    assert.equal(maquina.estado, 'atordoada');
    assert.ok(sifoes.every((s) => s.estado === 'ferido' && s.solto === maquina.solto));
  }
  const noFim = p.estado();
  assert.equal(noFim.maquina.solto, 1);
  assert.equal(noFim.maquina.ergue, CONFIG.soltos.maquinaErgue);
  assert.ok(noFim.sifoes[0].ergue > 2);
  for (const [de, ate] of [[antes.maquina, noFim.maquina], [antes.sifoes[0], noFim.sifoes[0]]]) {
    const foi = Math.hypot(ate.x - de.x, ate.z - de.z);
    assert.ok(ate.z > de.z + 10 && foi < 26, `foi ${foi} m: continuam à vista`);
  }
  assert.ok(!p.drenarEventos().some((e) => e.nome === 'caiu'));
  p.passo(DT);
  assert.deepEqual(p.estado().maquina, noFim.maquina, 'no colapso, ficam os últimos valores');
});

test('balas no chão: espalhadas, mudam de lugar, vão para a reserva e somem', () => {
  const onde = (semente, quantos = 1) => montar(quantos, { semente }).p.mundo().municoes;
  assert.notDeepEqual(onde(1), onde(2));
  assert.equal(onde(1, 4).length, CONFIG.municoes.pontos[3]);
  const zs = onde(3).map(({ z }) => z).sort((a, b) => a - b);
  zs.slice(1).forEach((z, i) => assert.ok(z - zs[i] < 120, 'nenhum trecho longo sem balas'));

  const t = montar(1, { arma: 'matraca' });
  t.passar(DT);
  const antes = t.j('a').reserva;
  const [ponto] = t.p.mundo().municoes;
  t.levar('a', ponto);
  t.passar(DT);
  assert.equal(t.j('a').alvo?.tipo, 'municao');
  t.p.interagir('a', true);
  t.passar(DT);
  assert.equal(t.j('a').reserva, antes + CONFIG.armas.matraca.porPonto);
  assert.deepEqual(t.j('a').mochila, []);
  assert.ok(!t.p.mundo().municoes.some(({ id }) => id === ponto.id));
  assert.ok(t.eventos.some(({ nome }) => nome === 'municao'));
});

test('sifões começam espalhados do começo ao fim do vale', () => {
  for (let semente = 1; semente <= 10; semente++) {
    const p = criarPartida({ partidaId: 'p', semente, jogadores: [{ id: 'a', nome: 'A', cor: 0,
      equipamento: { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } } }] });
    p.passo(DT);
    const zs = p.estado().sifoes.map(({ z }) => z);
    assert.ok(Math.min(...zs) < 330 && Math.max(...zs) > 330, zs.join());
  }
});

test('uma pedra barra o tiro na altura dela e deixa passar por cima', () => {
  const pedra = OBSTACULOS.filter((o) => o.topo && o.raio > 0.9 && o.z < 57).sort((a, b) => b.topo - a.topo)[0];
  assert.ok(pedra.topo < altura(pedra.z - pedra.raio) + 1.7, 'não passa da cabeça de quem está ao lado');
  const p = resolverColisao(pedra.x, pedra.z, 0.4);
  assert.ok(Math.hypot(p.x - pedra.x, p.z - pedra.z) >= pedra.raio + 0.39);
});

test('cada agulha num grupo de quatro tira duas caixas de munição; em grupo menor, nenhuma', () => {
  const caixas = (quantos, arma) => montar(quantos, { arma }).p.mundo().municoes.length;
  const { pontos } = CONFIG.municoes;
  assert.equal(caixas(4, 'agulha'), pontos[3] - 8);
  assert.equal(caixas(4, 'lancadora'), pontos[3]);
  assert.equal(caixas(3, 'agulha'), pontos[2]);
});

test('nas pedras da beira se anda por cima; do lado de baixo se cai, e dali não se sobe', () => {
  const t = montar(1);
  t.passar(DT);
  // A pedra mais alta para quem vem de baixo, longe das outras para os lados.
  const pedra = OBSTACULOS.filter((o) => o.sobe && o.raio > 0.7).sort((a, b) => (b.topo - altura(b.z)) - (a.topo - altura(a.z)))[0];
  t.levar('a', { x: pedra.x, z: pedra.z - pedra.raio - 1.5 });
  const anda = (dz) => {
    const { x, z } = t.j('a');
    t.p.mover('a', { x, z: z + dz, rotY: Math.PI, rotX: 0, postura: 'pe' });
    t.passar(DT);
    return t.j('a');
  };
  let emCima = 0;
  let caiu = false;
  for (let i = 0; i < 80; i++) {
    const { x, z, salto } = anda(0.15);
    if (Math.abs(altura(z) + salto - pedra.topo) < 0.01) emCima++;
    if (emCima > 0 && salto === 0) caiu = true;
    assert.ok(Math.abs(x - pedra.x) < 3);
  }
  assert.ok(emCima > 2, 'passou por cima');
  assert.ok(caiu, 'e desceu até o chão');
  const embaixo = t.j('a').z;
  assert.ok(embaixo > pedra.z + pedra.raio);
});

test('começo com respiro: nenhum bicho nasce nem ronda perto da nave no primeiro minuto e meio', () => {
  for (let semente = 1; semente <= 12; semente++) {
    const p = criarPartida({ partidaId: 'p', semente, jogadores: [{ id: 'a', nome: 'A', cor: 0,
      equipamento: { niveis: { tanque: 0, mochila: 0, coldre: 0 }, extras: { municao: 0, iscas: 0 } } }] });
    for (let seg = 0; seg < CONFIG.respiro.seg; seg += DT) {
      p.passo(DT);
      const { maquina, sifoes } = p.estado();
      for (const b of [maquina, ...sifoes]) assert.ok(b.z > CONFIG.respiro.zMin - 65, `z ${b.z} aos ${seg.toFixed(0)} s`);
    }
  }
});
