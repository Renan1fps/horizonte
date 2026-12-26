// Telas de entrada, base, resumo e mensagem. Mostra o perfil e avisa main.js; não fala com o servidor.
import { CONFIG } from '../shared/config.js';
import { lerCodigo, mostrarCodigo } from '../shared/convite.js';
import { ARMA_PADRAO, validarArma, comprarMelhoria, comprarPeca, custoExtras, perfilNovo, validarPerfil } from '../shared/economia.js';
import { PANOS, PARTES, lerAparencia, sortearAparencia } from './aparencia.js';
import './base.css';

/** @typedef {import('../shared/contratos.js').Perfil} Perfil */
/** @typedef {import('../shared/contratos.js').Resultado} Resultado */

const CHAVE_DO_PERFIL = 'horizonte.perfil';
const CHAVE_DA_ARMA = 'horizonte.arma';
const { perfil: REGRAS } = CONFIG;

// As mesmas chaves e limites de jogador.js, que as lê no começo de cada descida.
const SENSIBILIDADE = { chave: 'horizonte.sensibilidade', padrao: 1, min: 0.2, max: 4 };
const CHAVE_DO_BALANCO = 'horizonte.balanco';

const TECLAS = [
  ['W A S D', 'andar'],
  ['Shift', 'correr, com barulho'],
  ['C', 'agachar, quase sem som'],
  ['Espaço', 'pular'],
  ['E', 'segurar para interagir'],
  ['G', 'largar o Núcleo, sair do guincho ou da nave'],
  ['Q', 'acenar'],
  ['I', 'abrir a mochila e largar itens'],
  ['R', 'recarregar a arma'],
  ['V', 'respirar uma cápsula de ar da mochila'],
  ['F', 'guardar ou sacar a arma: sem ela, anda mais rápido'],
  ['Botão esquerdo', 'atirar; com a Matraca, segurar atira sem parar'],
  ['Botão direito', 'segurar para mirar: mais certeiro, mais lento'],
  ['T', 'pôr a isca na mão; o botão esquerdo lança, T guarda'],
  ['X ou botão do meio', 'marcar para o grupo o que está na mira'],
  ['B', 'ligar ou desligar o tremor e o balanço da câmera'],
  ['Esc', 'soltar o mouse'],
];

const MELHORIAS = [
  {
    nome: 'tanque',
    titulo: 'Tanque',
    efeito: (n) => (n === 0 ? 'gasto normal de ar' : `${Math.round(REGRAS.tanquePorNivel * n * 100)}% menos gasto de ar`),
  },
  {
    nome: 'mochila',
    titulo: 'Mochila',
    efeito: (n) => `${REGRAS.mochila + REGRAS.mochilaPorNivel * n} espaços`,
  },
  {
    nome: 'coldre',
    titulo: 'Coldre',
    efeito: (n, { municao, porColdre }) => `${municao + porColdre * n} tiros`,
  },
];

const ARMAS = [
  { nome: 'lancadora', resumo: '8 tiros pesados, pente de 4. Três acertos atordoam a máquina.' },
  { nome: 'matraca', resumo: 'Automática: 50 balas, pente de 10. Cada bala fere menos.' },
  { nome: 'agulha', resumo: 'Luneta e 4 balas, pente de 2. Duas matam a máquina, e uma mata o sifão.' },
];

const EXTRAS = [
  { nome: 'municao', titulo: 'Tiro extra', um: 'tiro' },
  { nome: 'iscas', titulo: 'Isca extra', um: 'isca' },
];

const DIFICULDADES = { 1: 'fácil', 2: 'média', 3: 'difícil' };

const MOTIVOS = {
  decolagem: ['A nave decolou', 'Quem estava dentro trouxe o que carregava.'],
  mare: ['A Maré chegou', 'O planeta fechou o vale antes da decolagem.'],
  'todos-perdidos': ['Ninguém voltou', 'O vale ficou com tudo.'],
};

/** Cria um elemento. Textos entram sempre como texto, nunca como HTML. */
function el(tag, props = {}, ...filhos) {
  const no = document.createElement(tag);
  for (const [nome, valor] of Object.entries(props)) {
    if (nome.startsWith('on')) no.addEventListener(nome.slice(2), valor);
    else if (valor !== false && valor != null) no.setAttribute(nome, valor === true ? '' : valor);
  }
  no.append(...filhos.filter((f) => f != null));
  return no;
}

const pontos = (n) => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;

function relogio(seg) {
  const total = Math.round(seg);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function lerNumero(chave, padrao) {
  try {
    const n = Number.parseFloat(localStorage.getItem(chave));
    return Number.isFinite(n) ? n : padrao;
  } catch {
    return padrao;
  }
}
function guardar(chave, valor) {
  try {
    localStorage.setItem(chave, String(valor));
  } catch {
    // Sem armazenamento, a descida usa o padrão.
  }
}

let armaNaMemoria = ARMA_PADRAO;
function lerArma() {
  try {
    return validarArma(localStorage.getItem(CHAVE_DA_ARMA) ?? armaNaMemoria);
  } catch {
    return armaNaMemoria;
  }
}
function salvarArma(nome) {
  armaNaMemoria = nome;
  try {
    localStorage.setItem(CHAVE_DA_ARMA, nome);
  } catch {
    // Como no perfil: vale enquanto a página estiver aberta.
  }
}

let perfilNaMemoria = null; // usado só se o navegador bloquear o localStorage

/** Lê o perfil salvo. Falha de leitura ou perfil inválido vira perfil novo. @returns {Perfil} */
export function lerPerfil() {
  try {
    const texto = localStorage.getItem(CHAVE_DO_PERFIL);
    if (texto !== null) return validarPerfil(JSON.parse(texto));
  } catch {
    // Texto que não é JSON, ou localStorage bloqueado.
  }
  return perfilNaMemoria ?? perfilNovo();
}

/** @param {Perfil} perfil */
export function salvarPerfil(perfil) {
  perfilNaMemoria = perfil;
  try {
    localStorage.setItem(CHAVE_DO_PERFIL, JSON.stringify(perfil));
  } catch {
    // Sem armazenamento, o perfil dura enquanto a página estiver aberta.
  }
}

/**
 * Dados de cada tela em `mostrar(tela, dados)`:
 * - `entrada`: `{ nome?, codigo?, erro? }`, o menu. Com `codigo` ou `erro`, abre direto em Jogar, e entrar nessa
 *   sala vira a ação principal
 * - `base`: `{ meuId, jogadores, codigo, missoes? }`, com os jogadores da mensagem `sala` e o código do
 *   convite. Relê o perfil a cada vez. Com `missoes`, da mesma mensagem, mostra a
 *   escolha da missão.
 *   Com o resumo aberto, espera a pessoa clicar em "Voltar à base".
 * - `resumo`: `{ meuId, resultado }`
 * - `mensagem`: `{ texto, botao?, aoClicar? }`
 *
 * @param {Object} opcoes
 * @param {HTMLElement} opcoes.raiz
 * @param {(nome: string) => void} opcoes.aoCriar
 * @param {(nome: string, codigo: string) => void} opcoes.aoEntrar
 * @param {(extras: {municao:number, iscas:number}, arma: string) => void} opcoes.aoPronto  quem recebe paga os
 *   extras com iniciarExpedicao e salva o perfil
 * @param {() => void} opcoes.aoSair  sair da sala, só na base
 * @param {(id: string|null) => void} opcoes.aoMissao  a pessoa trocou a missão do grupo; nulo é descer sem missão
 * @param {{nivel:string, desfoque:boolean}} opcoes.graficos  a escolha de agora, de graficos.js
 * @param {(graficos: {nivel:string, desfoque:boolean}) => void} opcoes.aoGraficos  mudou a escolha
 * @param {(v?: number) => number} opcoes.volume  de som.js: lê e, com um valor de 0 a 1, muda
 * @param {(vista: 'titulo'|'boneco'|null) => void} opcoes.aoFundo  o que aparece atrás da tela, de menu.js
 * @param {(rad: number) => void} opcoes.aoGirar  a pessoa girou o boneco
 * @param {(aparencia: import('./aparencia.js').Aparencia) => void} opcoes.aoAparencia  quem recebe guarda e avisa a sala
 */
export function criarBase({
  raiz, aoCriar, aoEntrar, aoPronto, aoSair, aoMissao, graficos, aoGraficos, volume, aoFundo, aoGirar, aoAparencia,
}) {
  let fundo = null;
  let aba = 'inicio'; // do menu: inicio, jogar, boneco, opcoes ou teclas
  let dadosDaEntrada = {};
  let vestindoNaBase = false;
  let telaAtual = null;
  let dadosDaBase = { meuId: null, jogadores: [], codigo: '' };
  let conviteCopiado = false;
  let extras = { municao: 0, iscas: 0 };
  let arma = lerArma();
  let pronto = false;
  let prontoNaSala = false;

  /** Três níveis e o desfoque. Vale na hora e fica guardado neste computador. */
  function escolhaDeGraficos() {
    const mudar = (novo) => {
      graficos = { ...graficos, ...novo };
      aoGraficos(graficos);
      desfoque.disabled = graficos.nivel === 'baixa';
    };
    const desfoque = el('input', {
      id: 'b-desfoque', type: 'checkbox', checked: graficos.desfoque, disabled: graficos.nivel === 'baixa',
      onchange: (e) => mudar({ desfoque: e.target.checked }),
    });
    return el('fieldset', { class: 'graficos' },
      el('legend', {}, 'Gráficos'),
      ...[['baixa', 'Baixo'], ['media', 'Médio'], ['alta', 'Alto']].map(([nivel, titulo]) =>
        el('label', { class: 'nivel-grafico' },
          el('input', {
            id: `b-grafico-${nivel}`, type: 'radio', name: 'b-graficos', checked: graficos.nivel === nivel,
            onchange: () => mudar({ nivel }),
          }), titulo)),
      el('label', {}, desfoque, 'Desfoque de movimento'),
      el('small', {}, 'Se o jogo engasgar, desça um nível.'));
  }

  function mostrarFundo(vista) {
    if (vista === fundo) return;
    fundo = vista;
    aoFundo(vista);
  }

  /** Troca o conteúdo sem perder o foco de quem usa só o teclado. */
  function desenhar(tela, conteudo, vista = null) {
    const focado = raiz.contains(document.activeElement) ? document.activeElement.id : '';
    const mudou = telaAtual !== tela;
    telaAtual = tela;
    raiz.replaceChildren(el('main', { class: `tela tela-${tela}${vista ? ' sobre-a-cena' : ''}` }, conteudo));
    mostrarFundo(vista);
    const alvo = mudou
      ? raiz.querySelector('[data-foco]')
      : focado && raiz.querySelector(`#${CSS.escape(focado)}`);
    alvo?.focus({ preventScroll: true });
  }

  function irPara(nova) {
    aba = nova;
    desenharMenu();
  }

  const ITENS = [['jogar', 'Jogar'], ['boneco', 'Personalizar'], ['opcoes', 'Opções'], ['teclas', 'Como jogar']];
  function desenharMenu() {
    if (aba === 'boneco') {
      desenharBoneco('Voltar', () => irPara('inicio'));
      return;
    }
    const paineis = { jogar: painelJogar, opcoes: painelDeOpcoes, teclas: painelDeTeclas };
    desenhar(`entrada ${aba}`, el('div', { class: 'miolo' },
      el('h1', {}, 'Horizonte'),
      aba === 'inicio'
        ? el('div', { class: 'capa' },
          el('p', { class: 'chamada' }, 'Desçam o vale, tragam o que vale algo e decolem antes da Maré.'),
          el('nav', { 'aria-label': 'Menu' }, ...ITENS.map(([nome, titulo], n) =>
            el('button', { id: `b-${nome}`, 'data-foco': n === 0, onclick: () => irPara(nome) }, titulo))))
        : el('div', { class: 'painel', onkeydown: (e) => { if (e.key === 'Escape') irPara('inicio'); } },
          paineis[aba](dadosDaEntrada),
          el('button', { id: 'b-voltar', class: 'discreto', onclick: () => irPara('inicio') }, 'Voltar ao menu'))),
    'titulo');
  }

  /** O boneco fica à direita, na cena; aqui, só as escolhas. */
  function desenharBoneco(sair, aoSairDaqui) {
    const veste = lerAparencia();
    const mudar = (nova) => {
      aoAparencia(nova);
      desenharBoneco(sair, aoSairDaqui);
    };
    const opcao = (parte, titulo, n) => el('label', { class: parte === 'cor' ? 'amostra' : 'ficha', title: titulo },
      el('input', {
        id: `b-${parte}-${n}`, type: 'radio', name: `b-${parte}`, checked: veste[parte] === n,
        onchange: () => mudar({ ...lerAparencia(), [parte]: n }),
      }),
      parte === 'cor'
        ? el('span', { style: `--pano:${PANOS[n][0]};--escuro:${PANOS[n][1]}`, role: 'img', 'aria-label': titulo })
        : el('span', {}, titulo));
    const girador = el('div', { class: 'girador', 'aria-hidden': 'true' }, el('small', {}, 'Arraste para girar'));
    girador.addEventListener('pointerdown', (e) => girador.setPointerCapture(e.pointerId));
    girador.addEventListener('pointermove', (e) => {
      if (girador.hasPointerCapture(e.pointerId)) aoGirar(e.movementX * 0.011);
    });
    desenhar('boneco', el('div', { class: 'miolo', onkeydown: (e) => { if (e.key === 'Escape') aoSairDaqui(); } },
      el('section', { class: 'painel', 'aria-labelledby': 'b-titulo' },
        el('h1', { id: 'b-titulo' }, 'Personalizar'),
        ...PARTES.map(({ nome, titulo, opcoes }) => el('fieldset', { class: 'parte' },
          el('legend', {}, titulo, nome === 'cor' ? el('small', {}, ` ${opcoes[veste.cor]}`) : null),
          el('div', {}, ...opcoes.map((o, n) => opcao(nome, o, n))))),
        el('p', { class: 'nota' }, 'Os ombros, a mochila e o símbolo ficam na cor da sua vaga na sala. É por ela que os amigos acham você.'),
        el('div', { class: 'linha' },
          el('button', { id: 'b-feito', class: 'principal', 'data-foco': true, onclick: aoSairDaqui }, sair),
          el('button', { id: 'b-sortear', onclick: () => mudar(sortearAparencia()) }, 'Sortear'))),
      girador), 'boneco');
  }

  function painelDeOpcoes() {
    const controle = (id, titulo, { min, max, passo, valor, mostrar, aoMudar }) => {
      const quanto = el('output', { for: id }, mostrar(valor));
      return el('div', { class: 'controle' }, el('label', { for: id }, titulo),
        el('input', {
          id, type: 'range', min, max, step: passo, value: valor,
          oninput(e) {
            aoMudar(Number(e.target.value));
            quanto.textContent = mostrar(Number(e.target.value));
          },
        }), quanto);
    };
    return el('section', { 'aria-labelledby': 'b-titulo' },
      el('h2', { id: 'b-titulo' }, 'Opções'),
      escolhaDeGraficos(),
      controle('b-volume', 'Volume', {
        min: 0, max: 1, passo: 0.05, valor: volume(), mostrar: (v) => `${Math.round(v * 100)}%`, aoMudar: volume,
      }),
      controle('b-sensibilidade', 'Sensibilidade do mouse', {
        min: SENSIBILIDADE.min, max: SENSIBILIDADE.max, passo: 0.1, valor: lerNumero(SENSIBILIDADE.chave, SENSIBILIDADE.padrao),
        mostrar: (v) => v.toFixed(1).replace('.', ','), aoMudar: (v) => guardar(SENSIBILIDADE.chave, v.toFixed(2)),
      }),
      el('label', { class: 'marca' },
        el('input', {
          id: 'b-balanco', type: 'checkbox', checked: lerNumero(CHAVE_DO_BALANCO, 1) !== 0,
          onchange: (e) => guardar(CHAVE_DO_BALANCO, e.target.checked ? 1 : 0),
        }), el('span', {}, 'Tremor e balanço da câmera', el('small', {}, 'Desligue se o movimento enjoar. No jogo, é a tecla B.'))));
  }

  const painelDeTeclas = () => el('section', { 'aria-labelledby': 'b-titulo' },
    el('h2', { id: 'b-titulo' }, 'Como jogar'),
    el('p', {}, 'Quanto mais fundo no vale, mais devagar o tempo passa para você, e mais ar gasta quem ficou em cima. A máquina caça pelo som.'),
    el('dl', { class: 'teclas' }, ...TECLAS.flatMap(([tecla, acao]) => [
      el('dt', {}, el('kbd', {}, tecla)), el('dd', {}, acao),
    ])));

  function painelJogar({ nome = '', codigo = '', erro = '' }) {
    const convidado = codigo !== '';
    const campo = el('input', {
      id: 'b-nome', maxlength: 16, autocomplete: 'off', spellcheck: 'false', value: nome,
      'aria-describedby': 'b-erro', 'data-foco': !nome || !convidado,
    });
    const campoDoCodigo = el('input', {
      id: 'b-codigo', inputmode: 'numeric', autocomplete: 'off', spellcheck: 'false',
      placeholder: '000 000', value: convidado ? mostrarCodigo(codigo) : '',
      'aria-describedby': 'b-erro',
    });
    const aviso = el('p', { id: 'b-erro', class: 'erro', role: 'alert' }, erro);

    function reclamar(texto, onde) {
      aviso.textContent = texto;
      onde.focus();
    }
    function criar() {
      const limpo = campo.value.trim();
      if (limpo) aoCriar(limpo);
      else reclamar('Escreva seu nome para criar a sala.', campo);
    }
    function entrar() {
      const limpo = campo.value.trim();
      const lido = lerCodigo(campoDoCodigo.value);
      if (!limpo) reclamar('Escreva seu nome para entrar.', campo);
      else if (!lido) reclamar('O código tem 6 números. Confira com quem chamou você.', campoDoCodigo);
      else aoEntrar(limpo, lido);
    }
    // Enter no nome faz a ação principal; no código, sempre entra.
    const comEnter = (acao) => (e) => {
      if (e.key !== 'Enter' || e.repeat || e.isComposing) return;
      e.preventDefault();
      acao();
    };
    campo.addEventListener('keydown', comEnter(convidado ? entrar : criar));
    campoDoCodigo.addEventListener('keydown', comEnter(entrar));

    const criarSala = el('div', { class: 'opcao' },
      el('h2', {}, convidado ? 'Ou comece outra' : 'Começar um grupo'),
      el('button', { id: 'b-criar', class: convidado ? null : 'principal', onclick: criar }, 'Criar sala'));
    const entrarNaSala = el('div', { class: 'opcao' },
      el('h2', {}, el('label', { for: 'b-codigo' }, convidado && !erro ? 'Seu convite' : 'Entrar com código')),
      el('div', { class: 'linha' }, campoDoCodigo,
        el('button', {
          id: 'b-entrar', class: convidado ? 'principal' : null, 'data-foco': convidado && nome !== '', onclick: entrar,
        }, 'Entrar')));
    const formulario = el('div', { class: 'entrar' },
      el('label', { for: 'b-nome' }, 'Seu nome'),
      campo,
      el('div', { class: 'opcoes' }, ...(convidado ? [entrarNaSala, criarSala] : [criarSala, entrarNaSala])),
      aviso);

    return el('section', {}, formulario,
      el('p', { class: 'aviso' }, 'Use fone: é pelo som que vocês percebem a máquina. O jogo não tem voz, então abram uma chamada antes de descer.'));
  }

  function linhaDaMelhoria(perfil, { nome, titulo, efeito }) {
    const nivel = perfil.niveis[nome];
    const custo = REGRAS.custoMelhoria[nivel];
    const maximo = custo === undefined;
    const falta = maximo ? 0 : Math.max(0, custo - perfil.pontos);
    const bloqueado = maximo || falta > 0 || pronto;
    return el('li', { class: 'melhoria' },
      el('div', { class: 'nome' },
        el('h3', {}, titulo),
        el('span', { class: 'nivel' },
          el('span', { class: 'marcas', 'aria-hidden': 'true' },
            ...REGRAS.custoMelhoria.map((_, i) => el('i', { class: i < nivel ? 'cheia' : null }))),
          `Nível ${nivel}`)),
      el('p', { class: 'efeito' },
        el('span', {}, `Agora: ${efeito(nivel, CONFIG.armas[arma])}`),
        maximo ? null : el('span', {}, `Próximo: ${efeito(nivel + 1, CONFIG.armas[arma])}`)),
      el('button', {
        id: `b-comprar-${nome}`,
        'aria-disabled': String(bloqueado),
        'aria-label': maximo ? `${titulo} no máximo` : `Melhorar ${titulo} por ${pontos(custo)}`,
        onclick() {
          if (pronto) return;
          const novo = comprarMelhoria(lerPerfil(), nome);
          if (!novo) return;
          salvarPerfil(novo);
          desenharBase();
        },
      },
      el('span', {}, maximo ? 'No máximo' : `Melhorar: ${custo}`),
      falta > 0 ? el('small', {}, `faltam ${falta}`) : null));
  }

  /** Todas estão sempre liberadas. A escolha fica guardada neste computador. */
  function linhaDaArma({ nome, resumo }) {
    return el('label', { class: 'arma' },
      el('input', {
        id: `b-arma-${nome}`, type: 'radio', name: 'b-arma', checked: arma === nome, disabled: pronto && arma !== nome,
        onchange() {
          arma = nome;
          salvarArma(nome);
          desenharBase();
        },
      }),
      el('span', {}, el('strong', {}, CONFIG.armas[nome].nome), el('small', {}, resumo)));
  }

  /** Peça da arma escolhida: compra uma vez, e vale em toda descida com ela. */
  function linhaDaPeca(perfil, [peca, { nome, custo, texto }]) {
    const tem = perfil.pecas[arma].includes(peca);
    const falta = Math.max(0, custo - perfil.pontos);
    return el('li', { class: tem ? 'peca tem' : 'peca' },
      el('div', {}, el('h3', {}, nome), el('small', {}, texto)),
      el('button', {
        id: `b-peca-${peca}`,
        'aria-disabled': String(tem || falta > 0 || pronto),
        'aria-label': tem ? `${nome}: já está na arma` : `Comprar ${nome} por ${pontos(custo)}`,
        onclick() {
          if (pronto) return;
          const novo = comprarPeca(lerPerfil(), arma, peca);
          if (!novo) return;
          salvarPerfil(novo);
          desenharBase();
        },
      }, el('span', {}, tem ? 'Na arma' : `Comprar: ${custo}`), !tem && falta > 0 ? el('small', {}, `faltam ${falta}`) : null));
  }

  function linhaDoExtra(perfil, { nome, titulo, um }) {
    const mudar = (passo) => {
      const novos = { ...extras, [nome]: extras[nome] + passo };
      const cabe = novos[nome] >= 0 && novos[nome] <= REGRAS.extraMax && custoExtras(novos) <= perfil.pontos;
      if (pronto || !cabe) return;
      extras = novos;
      desenharBase();
    };
    const temMais = extras[nome] < REGRAS.extraMax && custoExtras(extras) + REGRAS.compraExtra <= perfil.pontos;
    return el('li', { class: 'extra' },
      el('div', {}, el('h3', {}, titulo), el('small', {}, `${nome === 'municao' && CONFIG.armas[arma].porExtra > 1 ? `vale ${CONFIG.armas[arma].porExtra} balas, ` : ''}${pontos(REGRAS.compraExtra)}, até ${REGRAS.extraMax}`)),
      el('div', { class: 'contador' },
        el('button', {
          id: `b-menos-${nome}`, 'aria-label': `Menos ${um}`,
          'aria-disabled': String(pronto || extras[nome] === 0), onclick: () => mudar(-1),
        }, '−'),
        el('output', { 'aria-label': titulo }, String(extras[nome])),
        el('button', {
          id: `b-mais-${nome}`, 'aria-label': `Mais ${um}`,
          'aria-disabled': String(pronto || !temMais), onclick: () => mudar(1),
        }, '+')));
  }

  /** Uma das missões, ou descer sem nenhuma (id nulo). Qualquer um troca, e todos veem quem trocou por último. */
  function opcaoDeMissao({ id, titulo, texto, premio, dificuldade }) {
    const { missoes, jogadores, meuId } = dadosDaBase;
    const vale = missoes.escolhida === id;
    const quem = vale && jogadores.find((j) => j.id === missoes.quem);
    return el('label', { class: 'opcao-missao' },
      el('input', { id: `b-missao-${id ?? 'nenhuma'}`, type: 'radio', name: 'b-missao', checked: vale, onchange: () => aoMissao(id) }),
      el('span', { class: 'pedido' }, el('strong', {}, titulo), el('small', {}, texto)),
      el('span', { class: premio ? 'premio' : 'premio sem' }, premio ? `+${pontos(premio)}` : 'Sem prêmio',
        dificuldade ? el('small', {}, ` ${DIFICULDADES[dificuldade]}`) : null),
      quem ? el('span', { class: 'quem-escolheu' },
        el('small', {}, quem.id === meuId ? 'Você escolheu' : `Escolha de ${quem.nome}`),
        el('span', { class: `numero cor-${quem.cor}`, 'aria-hidden': 'true' }, String(quem.cor + 1))) : null);
  }

  function escolhaDeMissao() {
    if (!dadosDaBase.missoes) return null;
    return el('fieldset', { class: 'missoes' },
      el('legend', {}, 'Missão do grupo', el('small', {}, 'Qualquer um pode trocar. O prêmio vai para cada um que voltar na nave.')),
      el('div', {}, ...dadosDaBase.missoes.oferta.map(opcaoDeMissao),
        opcaoDeMissao({ id: null, titulo: 'Sem missão', texto: 'Só descer, juntar o que der e voltar.' })));
  }

  function linhaDoAmigo(jogador) {
    const { id, nome, cor, conectado } = jogador;
    const estado = !conectado ? 'sem conexão' : jogador.pronto ? 'pronto' : 'se preparando';
    return el('li', { class: `amigo cor-${cor}${conectado ? '' : ' fora'}` },
      el('span', { class: 'numero', 'aria-hidden': 'true' }, String(cor + 1)),
      el('span', { class: 'quem' }, nome, id === dadosDaBase.meuId ? el('small', {}, ' (você)') : null),
      el('span', { class: jogador.pronto && conectado ? 'estado sim' : 'estado' }, estado));
  }

  async function copiarConvite() {
    const link = `${location.origin}${location.pathname}#sala=${dadosDaBase.codigo}`;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Sem permissão, ou aberto por http: o jeito antigo, com um campo temporário.
      const campo = el('textarea', { readonly: true, class: 'copia' }, link);
      raiz.append(campo);
      campo.select();
      const copiou = document.execCommand('copy');
      campo.remove();
      if (!copiou) {
        prompt('Copie o link do convite:', link);
        return;
      }
    }
    conviteCopiado = true;
    if (telaAtual === 'base') desenharBase();
    raiz.querySelector('#b-convite')?.focus({ preventScroll: true });
    setTimeout(() => {
      conviteCopiado = false;
      if (telaAtual === 'base') desenharBase();
    }, 2500);
  }

  function desenharBase() {
    if (vestindoNaBase) {
      if (telaAtual !== 'boneco') desenharBoneco('Voltar à base', () => { vestindoNaBase = false; desenharBase(); });
      return;
    }
    const perfil = lerPerfil();
    if (!pronto && custoExtras(extras) > perfil.pontos) extras = { municao: 0, iscas: 0 };
    const custo = custoExtras(extras);
    const { jogadores, codigo } = dadosDaBase;
    const vagas = Math.max(0, CONFIG.maxJogadores - jogadores.length);

    desenhar('base', el('div', { class: 'miolo' },
      el('header', {},
        el('h1', {}, 'Base'),
        el('p', { class: 'saldo', 'aria-live': 'polite' }, el('strong', {}, String(perfil.pontos)), perfil.pontos === 1 ? ' ponto' : ' pontos'),
        el('button', { id: 'b-vestir', 'aria-disabled': String(pronto), onclick() { if (!pronto) { vestindoNaBase = true; desenharBase(); } } }, 'Personalizar'),
        escolhaDeGraficos()),
      escolhaDeMissao(),
      el('p', { class: 'missao' }, el('strong', {}, 'O Núcleo'), ` é o motor de uma nave que caiu no fundo do vale antes de vocês, e ele mexe com o tempo. Vale ${CONFIG.nucleo.valor} pontos para cada um que voltar com ele na nave. Buscar é opcional: fora do suporte, ele faz a Maré chegar mais cedo.`),
      el('fieldset', { class: 'armas' },
        el('legend', {}, 'Arma'),
        el('div', {}, ...ARMAS.map(linhaDaArma))),
      el('section', { class: 'pecas', 'aria-labelledby': 'b-pecas' },
        el('h2', { id: 'b-pecas' }, `Peças da ${CONFIG.armas[arma].nome}, para sempre`),
        el('ul', {}, ...Object.entries(CONFIG.pecas).map((p) => linhaDaPeca(perfil, p)))),
      el('section', { class: 'melhorias', 'aria-labelledby': 'b-melhorias' },
        el('h2', { id: 'b-melhorias' }, 'Melhorias, para sempre'),
        el('ul', {}, ...MELHORIAS.map((m) => linhaDaMelhoria(perfil, m)))),
      el('section', { class: 'extras', 'aria-labelledby': 'b-extras' },
        el('h2', { id: 'b-extras' }, 'Extras, só para esta descida'),
        el('ul', {}, ...EXTRAS.map((e) => linhaDoExtra(perfil, e))),
        el('p', { class: 'nota' }, 'Se você não for extraído, eles se perdem. Os que sobrarem voltam como pontos.')),
      el('section', { class: 'grupo', 'aria-labelledby': 'b-grupo' },
        el('div', { class: 'convite' },
          el('div', {},
            el('h2', { id: 'b-grupo' }, 'Sala'),
            el('strong', { class: 'codigo' }, mostrarCodigo(codigo))),
          el('button', { id: 'b-convite', onclick: copiarConvite },
            el('span', { 'aria-live': 'polite' }, conviteCopiado ? 'Link copiado' : 'Copiar convite'))),
        el('ul', {}, ...jogadores.map(linhaDoAmigo)),
        el('div', { class: 'rodape' },
          el('p', { class: 'nota' }, vagas === 0 ? 'Grupo completo' : vagas === 1 ? '1 vaga livre' : `${vagas} vagas livres`),
          el('button', { id: 'b-sair', class: 'discreto', onclick: aoSair }, 'Sair da sala'))),
      el('div', { class: 'partir' },
        el('button', {
          id: 'b-pronto', class: 'principal', 'data-foco': true, 'aria-disabled': String(pronto),
          onclick() {
            if (pronto) return;
            pronto = true;
            prontoNaSala = false;
            aoPronto({ ...extras }, arma);
            if (telaAtual === 'base') desenharBase();
          },
        }, pronto ? 'Esperando o grupo' : custo > 0 ? `Pronto, por ${pontos(custo)}` : 'Pronto'),
        el('p', { class: 'nota' }, 'A descida começa quando todos os conectados estiverem prontos.'))));
  }

  function linhaDoResultado(j, meuId, maiorTempo) {
    const total = j.ganho + j.extrasDevolvidos;
    const tempos = CONFIG.camadas.map(({ nome }) => [nome, j.segPorCamada[nome] ?? 0]);
    return el('tr', { class: j.extraido ? 'voltou' : 'ficou' },
      el('th', { scope: 'row' }, j.nome, j.id === meuId ? el('small', {}, ' (você)') : null),
      el('td', {},
        el('strong', {}, j.extraido ? `+${pontos(total)}` : 'Perdeu o que levava'),
        el('small', {}, !j.extraido ? 'não foi extraído'
          : j.extrasDevolvidos > 0 ? `extraído, com ${pontos(j.extrasDevolvidos)} de extras não usados` : 'extraído')),
      ...tempos.map(([nome, seg]) => el('td', { class: 'tempo' },
        relogio(seg),
        el('span', { class: `barra ${nome.toLowerCase()}`, style: `--parte:${maiorTempo ? seg / maiorTempo : 0}`, 'aria-hidden': 'true' }))),
      el('td', { class: 'tempo' }, `${Math.round(j.arGasto)}%`));
  }

  /** @param {NonNullable<Resultado['missao']>} missao */
  function fimDaMissao({ titulo, texto, premio, meta, feito, cumprida }) {
    return el('p', { class: `fim-da-missao${cumprida ? ' cumprida' : ''}` },
      el('span', { class: 'selo' }, cumprida ? 'Missão cumprida' : 'Missão não cumprida'),
      el('span', {}, el('strong', {}, titulo), el('small', {}, texto, !cumprida && meta > 1 && feito < meta ? ` Vocês chegaram a ${feito} de ${meta}.` : null)),
      el('span', { class: 'premio' }, cumprida ? `+${pontos(premio)}` : 'Sem prêmio',
        cumprida ? el('small', {}, 'para cada um que voltou, já na soma') : null));
  }

  /** @param {{meuId:string, resultado:Resultado}} dados */
  function desenharResumo({ meuId, resultado }) {
    const [titulo, frase] = MOTIVOS[resultado.motivo];
    const maiorTempo = Math.max(0, ...resultado.jogadores.flatMap((j) => Object.values(j.segPorCamada)));
    desenhar('resumo', el('div', { class: 'miolo' },
      el('header', {},
        el('h1', {}, titulo),
        el('p', { class: 'chamada' }, frase, resultado.nucleoExtraido ? ' O Núcleo veio junto.' : null)),
      el('p', { class: 'relogios' },
        'Para vocês passaram ', el('strong', {}, relogio(resultado.duracaoSeg)),
        ' minutos. Para o planeta, ', el('strong', {}, relogio(resultado.planetaMin * 60)), '.'),
      resultado.missao ? fimDaMissao(resultado.missao) : null,
      el('table', {},
        el('thead', {}, el('tr', {},
          el('th', { scope: 'col' }, 'Quem'), el('th', { scope: 'col' }, 'Resultado'),
          ...CONFIG.camadas.map(({ nome }) => el('th', { scope: 'col' }, `Tempo: ${nome}`)),
          el('th', { scope: 'col' }, 'Ar gasto'))),
        el('tbody', {}, ...resultado.jogadores.map((j) => linhaDoResultado(j, meuId, maiorTempo)))),
      el('button', { id: 'b-voltar', class: 'principal', 'data-foco': true, onclick: desenharBase }, 'Voltar à base')));
  }

  function desenharMensagem({ texto, botao, aoClicar }) {
    desenhar('mensagem', el('div', { class: 'miolo' },
      el('p', { role: 'status', tabindex: -1, 'data-foco': !botao }, texto),
      botao ? el('button', { id: 'b-acao', class: 'principal', 'data-foco': true, onclick: aoClicar }, botao) : null));
  }

  function soltarPronto() {
    pronto = false;
    prontoNaSala = false;
    extras = { municao: 0, iscas: 0 };
  }

  return {
    /** @param {'entrada'|'base'|'resumo'|'mensagem'} tela */
    mostrar(tela, dados = {}) {
      if (tela === 'base') {
        dadosDaBase = dados;
        // A sala confirma o pronto. Se depois ele cair, por reconexão ou fim, a escolha recomeça.
        const naSala = dados.jogadores.find(({ id }) => id === dados.meuId)?.pronto ?? false;
        if (prontoNaSala && !naSala) soltarPronto();
        else if (naSala) pronto = prontoNaSala = true;
        if (telaAtual !== 'resumo') desenharBase();
      } else if (tela === 'entrada') {
        dadosDaEntrada = dados;
        irPara(dados.codigo || dados.erro ? 'jogar' : 'inicio');
      } else if (tela === 'resumo') {
        vestindoNaBase = false;
        soltarPronto();
        desenharResumo(dados);
      } else if (tela === 'mensagem') {
        vestindoNaBase = false;
        desenharMensagem(dados);
      }
    },
    esconder() {
      telaAtual = null;
      vestindoNaBase = false;
      mostrarFundo(null);
      soltarPronto();
      raiz.replaceChildren();
    },
  };
}
