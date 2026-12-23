import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// No Node não há CSS nem página: o estilo vira um módulo vazio e o documento é de mentira.
registerHooks({
  load: (url, contexto, seguir) => (url.endsWith('.css')
    ? { format: 'module', source: '', shortCircuit: true } : seguir(url, contexto)),
});

let mudancas = 0;
class Elemento {
  constructor(tag) {
    Object.assign(this, { tag, filhos: [], atributos: {}, className: '', escondido: false, texto: '', variaveis: {} });
    this.style = { setProperty: (n, v) => { mudancas++; this.variaveis[n] = v; } };
  }
  append(...filhos) { this.filhos.push(...filhos); }
  replaceChildren(...filhos) { mudancas++; this.filhos = filhos; }
  remove() { mudancas++; this.removido = true; }
  setAttribute(n, v) { mudancas++; this.atributos[n] = v; }
  set textContent(v) { mudancas++; this.texto = v; this.filhos = []; }
  set hidden(v) { mudancas++; this.escondido = v; }
  achar(classe) {
    if (this.className.split(' ').includes(classe)) return this;
    for (const f of this.filhos) {
      const achado = f instanceof Elemento && f.achar(classe);
      if (achado) return achado;
    }
    return null;
  }
  tudo() {
    if (this.escondido) return '';
    return this.texto + this.filhos.map((f) => (typeof f === 'string' ? f : f.tudo())).join('');
  }
}
globalThis.document = { createElement: (tag) => new Elemento(tag) };

const { criarHud, lerAmigo, lerAr, lerMare, lerCabine, lerItens, lerOuviu, lerQueda, lerTeclas, valorCarregado } = await import('../client/hud.js');

const jogador = (id, extra = {}) => ({
  id, nome: id.toUpperCase(), cor: 0, x: 0, z: 200, rotY: 0, rotX: 0, postura: 'pe', camada: 'Mata',
  ritmo: 2, fator: 1, ar: 80, estado: 'ativo', restaSeg: 0, mochila: [], espacos: 6, municao: 6, iscas: 2,
  nucleo: false, noGuincho: false, alvo: null, progresso: 0, ...extra,
});

function visao(eu = {}, estado = {}, eventos = []) {
  const jogadores = [jogador('a', eu), jogador('b', { cor: 1 })];
  return {
    meuId: 'a', eu: jogadores[0], eventos, distMaquina: 90, mundo: {}, camera: {},
    estado: {
      planetaMin: 10, ritmo: 2, motorRestaSeg: null, jogadores, maquina: { estado: 'vagar' }, ...estado,
    },
  };
}

test('textos de ar, Maré e fator em 10 estados', () => {
  const casos = [
    // ar, fator, restaSeg, planetaMin, ritmo -> número, ×N, situação do ar, relógio, situação da Maré
    [100, 1, 0, 0, 1, '100', '', 'normal', '60:00', 'normal'],
    [79.2, 1, 0, 12.5, 2, '80', '', 'normal', '47:30', 'normal'],
    [64, 8, 0, 20, 8, '64', '×8', 'pagando', '40:00', 'normal'],
    [50, 4, 0, 33.01, 8, '50', '×4', 'pagando', '27:00', 'normal'],
    [20, 2, 0, 49.99, 2, '20', '×2', 'pagando', '10:01', 'normal'],
    [19.4, 1, 0, 50, 1, '20', '', 'baixo', '10:00', 'perto'],
    [5, 8, 0, 56.9, 8, '5', '×8', 'baixo', '03:06', 'perto'],
    [0.2, 1, 0, 57, 1, '1', '', 'baixo', '03:00', 'urgente'],
    [0, 1, 22.3, 59.99, 1, '0', '', 'vazio', '00:01', 'urgente'],
    [0, 8, 4, 61, 8, '0', '×8', 'vazio', '00:00', 'urgente'],
  ];
  for (const [ar, fator, restaSeg, planetaMin, ritmo, numero, vezes, situacao, relogio, mare] of casos) {
    const a = lerAr(jogador('a', { ar, fator, restaSeg }));
    assert.deepEqual([a.numero, a.vezes, a.situacao], [numero, vezes, situacao], `ar ${ar}`);
    const m = lerMare({ planetaMin, ritmo });
    assert.deepEqual([m.relogio, m.situacao, m.vezes], [relogio, mare, `×${ritmo}`], `Maré ${planetaMin}`);
  }
  assert.match(lerAr(jogador('a', { ar: 0, restaSeg: 22.3 })).nota, /23 s/);
  assert.equal(lerMare({ planetaMin: 0, ritmo: 8 }).ritmo, 'Cada minuto seu são 8 do planeta');
});

test('amigos, valor e motivo da queda', () => {
  assert.deepEqual(lerAmigo(jogador('b', { estado: 'caido', restaSeg: 41.2, camada: 'Fundo' })), { linha: 'Caiu na camada Fundo', destaque: '42 s' });
  assert.equal(lerAmigo(jogador('b')).destaque, '80% de ar');
  assert.equal(valorCarregado(jogador('a', { mochila: ['sucata', 'cristal'], nucleo: true })), 24);
  const grupo = [jogador('a'), jogador('b', { nome: 'Lia' })];
  assert.equal(lerQueda({ motivo: 'maquina', som: 'tiro', autorDoSom: 'a' }, 'a', grupo), 'Seu tiro atraiu a máquina.');
  assert.equal(lerQueda({ motivo: 'maquina', som: 'passo', autorDoSom: 'b' }, 'a', grupo), 'Os passos de Lia atraíram a máquina.');
  assert.equal(lerQueda({ motivo: 'maquina', som: 'motor', autorDoSom: null }, 'a', grupo), 'O motor da nave atraiu a máquina.');
  assert.equal(lerQueda({ motivo: 'maquina', som: 'tiro', autorDoSom: 'saiu' }, 'a', grupo), 'Um barulho atraiu a máquina.');
  assert.equal(lerQueda({ motivo: 'ar' }, 'a', grupo), 'Seu ar acabou.');
  assert.equal(lerQueda(undefined, 'a', grupo), 'A máquina alcançou você.');
});

test('a página só muda quando o valor mostrado muda', () => {
  const raiz = new Elemento('div');
  const hud = criarHud({ raiz });
  hud.atualizar(0.016, visao({ ar: 80 }));
  mudancas = 0;
  for (let i = 0; i < 100; i++) hud.atualizar(0.016, visao({ ar: 80 - i * 0.005 }));
  assert.equal(mudancas, 0);
  hud.atualizar(0.016, visao({ ar: 78.9 }));
  assert.equal(mudancas, 2, 'o número e a barra');
});

test('avisos: um por vez, na ordem, e os de primeira vez não repetem', () => {
  const raiz = new Elemento('div');
  const hud = criarHud({ raiz });
  const aviso = raiz.achar('aviso');
  const naTela = () => (aviso.atributos['data-mostra'] === 'sim' ? aviso.texto : '');
  const desceu = { nome: 'mudouCamada', autor: 'b', dados: { de: 'Mata', para: 'Fundo' } };

  hud.atualizar(0, visao({}, {}, [{ ...desceu, autor: 'a' }]));
  assert.equal(naTela(), '', 'quem mudou não recebe o aviso');
  hud.atualizar(0, visao({ fator: 4 }, {}, [desceu]));
  assert.equal(naTela(), 'O tempo dele não é o seu.');
  hud.atualizar(3.9, visao({ fator: 4 }, {}, [desceu]));
  assert.equal(naTela(), 'O tempo dele não é o seu.', 'fica por 4 s');
  hud.atualizar(0.2, visao({ fator: 4 }));
  assert.equal(naTela(), '');
  hud.atualizar(0.5, visao({ fator: 4 }));
  assert.equal(naTela(), 'Você está mais alto. Seu ar paga a diferença.');
  hud.atualizar(4.1, visao({ fator: 4 }, {}, [desceu, { nome: 'mareProxima', dados: { faltamMin: 10 } }]));
  hud.atualizar(1, visao({ fator: 4 }));
  assert.equal(naTela(), 'Maré em 10 minutos do planeta.');
  hud.atualizar(5, visao({ fator: 4 }, {}, [{ nome: 'mareProxima', dados: { faltamMin: 3 } }]));
  hud.atualizar(1, visao({ fator: 4 }));
  assert.match(naTela(), /^Maré em 3 minutos/);
});

test('com o motor ligado, a tela diz o que fazer e avisa quem já está a bordo', () => {
  const raiz = new Elemento('div');
  const hud = criarHud({ raiz });
  hud.atualizar(0.1, visao({ z: 200 }, { motorRestaSeg: 50 }));
  assert.match(raiz.tudo(), /Motor ligado\. Decola em 50 sVolte para a nave/);
  hud.atualizar(0.1, visao({ z: 23 }, { motorRestaSeg: 50 }));
  assert.match(raiz.tudo(), /segure E para entrar na nave/);
  hud.atualizar(0.1, visao({ z: 15, naNave: true }, { motorRestaSeg: 50 }));
  assert.match(raiz.tudo(), /Você está a bordo\. Decola em 50 sFalta gente/);
});

test('sozinho e derrubado: a tela ainda diz o que houve', () => {
  const raiz = new Elemento('div');
  const hud = criarHud({ raiz });
  const queda = { nome: 'caiu', autor: 'a', dados: { motivo: 'maquina', som: 'tiro', autorDoSom: 'a' } };
  hud.atualizar(0.1, visao({ estado: 'perdido' }, {}, [queda]));
  assert.match(raiz.tudo(), /Você caiu.*Seu tiro atraiu a máquina.*A expedição acabou/);
});

test('caído, morto, motor e conexão aparecem', () => {
  const raiz = new Elemento('div');
  const hud = criarHud({ raiz });
  const queda = { nome: 'caiu', autor: 'a', dados: { motivo: 'maquina', som: 'tiro', autorDoSom: 'a' } };
  hud.atualizar(0.1, visao({ estado: 'caido', restaSeg: 48.5 }, { motorRestaSeg: 30.2 }, [queda]));
  assert.match(raiz.tudo(), /Você caiu.*Seu tiro atraiu a máquina\..*49 s/);
  assert.match(raiz.tudo(), /Decola em 31 s/);
  hud.atualizar(0.1, visao({ estado: 'morto' }));
  assert.match(raiz.tudo(), /Você morreu/);
  assert.doesNotMatch(raiz.tudo(), /Motor ligado/);
  hud.conexao('ruim', 312);
  hud.atualizar(0.1, visao());
  assert.match(raiz.tudo(), /Conexão ruim: 310 ms/);
  assert.doesNotMatch(raiz.tudo(), /Você morreu/);
  hud.conexao('reconectando', 0);
  hud.atualizar(0.1, visao());
  assert.match(raiz.tudo(), /Reconectando/);
});

test('o que a máquina ouviu e o que a cabine faz viram texto', () => {
  const eu = jogador('a', { x: 0, z: 200 });
  const grupo = [eu, { ...jogador('b'), nome: 'Lia' }];
  const evento = (som, autor) => ({ nome: 'maquinaOuviu', x: 0, z: 281, autor, dados: { som } });
  assert.equal(lerOuviu(evento('tiro', 'a'), 'a', eu, grupo), 'A máquina ouviu seu tiro, a 80 m de você.');
  assert.equal(lerOuviu(evento('isca', 'b'), 'a', eu, grupo), 'A máquina ouviu a isca de Lia, a 80 m de você.');
  assert.equal(lerOuviu(evento('motor'), 'a', eu, grupo), '');
  assert.match(lerCabine({ destino: 1 }), /Descendo/);
  assert.match(lerCabine({ destino: null }), /parou/);
});

test('mochila aberta: quantos de cada, quanto valem e as teclas que servem agora', () => {
  const eu = jogador('a', { mochila: ['sucata', 'capsula', 'sucata'], ar: 60 });
  assert.deepEqual(lerItens(eu).map(({ tipo, quantos }) => [tipo, quantos]), [['sucata', 2], ['cristal', 0], ['capsula', 1]]);
  assert.equal(valorCarregado(eu), 2);
  assert.match(lerTeclas(eu), /I abre.*F guarda.*R usa/);
  assert.match(lerTeclas({ ...eu, armaGuardada: true, mochila: [] }), /F saca a arma · T pega a isca$/);

  assert.match(lerTeclas(eu, true), /Clique lança a isca/);

  const pedidos = [];
  const raiz = new Elemento('div');
  const hud = criarHud({ raiz, aoAgir: (...p) => pedidos.push(p) });
  hud.atualizar(0.016, { ...visao({ mochila: eu.mochila }), inventario: false });
  const painel = raiz.achar('inventario');
  assert.equal(painel.escondido, true);
  hud.atualizar(0.016, { ...visao({ mochila: eu.mochila }), inventario: true });
  assert.equal(painel.escondido, false);
  const botoes = painel.filhos.find((f) => f.tag === 'ul').filhos.flatMap((li) => li.filhos).filter((f) => f.tag === 'button');
  for (const b of botoes) b.onclick();
  assert.deepEqual(pedidos, [
    ['largarItem', { item: 'sucata' }], ['largarItem', { item: 'cristal' }], ['usarCapsula'], ['largarItem', { item: 'capsula' }],
  ]);
});
