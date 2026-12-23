// Telas de entrada, base, resumo e mensagem. Mostra o perfil e avisa main.js; não fala com o servidor.
import { CONFIG } from '../shared/config.js';
import { comprarMelhoria, custoExtras, perfilNovo, validarPerfil } from '../shared/economia.js';
import './base.css';

/** @typedef {import('../shared/contratos.js').Perfil} Perfil */
/** @typedef {import('../shared/contratos.js').Resultado} Resultado */

const CHAVE_DO_PERFIL = 'horizonte.perfil';
const { perfil: REGRAS } = CONFIG;

const TECLAS = [
  ['W A S D', 'andar'],
  ['Shift', 'correr, com barulho'],
  ['C', 'agachar, quase sem som'],
  ['E', 'segurar para interagir'],
  ['G', 'largar o Núcleo, sair do guincho ou da nave'],
  ['Q', 'acenar'],
  ['Botão esquerdo', 'atirar'],
  ['Botão direito', 'lançar isca'],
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
    efeito: (n) => `${REGRAS.municao + REGRAS.coldrePorNivel * n} tiros`,
  },
];

const EXTRAS = [
  { nome: 'municao', titulo: 'Tiro extra', um: 'tiro' },
  { nome: 'iscas', titulo: 'Isca extra', um: 'isca' },
];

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
 * - `entrada`: `{ nome?, codigo? }`. Com `codigo`, mesmo vazio, a tela pede o código da sala
 * - `base`: `{ meuId, jogadores }`, com os jogadores da mensagem `sala`. Relê o perfil a cada vez.
 *   Com o resumo aberto, espera a pessoa clicar em "Voltar à base".
 * - `resumo`: `{ meuId, resultado }`
 * - `mensagem`: `{ texto, botao?, aoClicar? }`
 *
 * @param {Object} opcoes
 * @param {HTMLElement} opcoes.raiz
 * @param {(nome: string, codigo?: string) => void} opcoes.aoEntrar
 * @param {(extras: {municao:number, iscas:number}) => void} opcoes.aoPronto  quem recebe paga os
 *   extras com iniciarExpedicao e salva o perfil
 */
export function criarBase({ raiz, aoEntrar, aoPronto }) {
  let telaAtual = null;
  let dadosDaBase = { meuId: null, jogadores: [] };
  let extras = { municao: 0, iscas: 0 };
  let pronto = false;
  let prontoNaSala = false;

  /** Troca o conteúdo sem perder o foco de quem usa só o teclado. */
  function desenhar(tela, conteudo) {
    const focado = raiz.contains(document.activeElement) ? document.activeElement.id : '';
    const mudou = telaAtual !== tela;
    telaAtual = tela;
    raiz.replaceChildren(el('main', { class: `tela tela-${tela}` }, conteudo));
    const alvo = mudou
      ? raiz.querySelector('[data-foco]')
      : focado && raiz.querySelector(`#${CSS.escape(focado)}`);
    alvo?.focus({ preventScroll: true });
  }

  function desenharEntrada({ nome = '', codigo }) {
    const pedeCodigo = codigo !== undefined;
    const campo = el('input', {
      id: 'b-nome', name: 'nome', maxlength: 16, required: true, autocomplete: 'off',
      spellcheck: 'false', value: nome, 'data-foco': pedeCodigo ? null : true,
    });
    const campoDoCodigo = pedeCodigo && el('input', {
      id: 'b-codigo', name: 'codigo', maxlength: 64, required: true, autocomplete: 'off',
      spellcheck: 'false', value: codigo, 'data-foco': true, 'aria-describedby': 'b-codigo-nota',
    });
    const formulario = el('form', {
      class: 'entrar',
      onsubmit(e) {
        e.preventDefault();
        const limpo = campo.value.trim();
        if (limpo) aoEntrar(limpo, campoDoCodigo ? campoDoCodigo.value.trim() : undefined);
        else campo.focus();
      },
    },
    ...(pedeCodigo ? [
      el('label', { for: 'b-codigo' }, 'Código da sala'),
      el('div', { class: 'linha' }, campoDoCodigo),
      el('p', { id: 'b-codigo-nota', class: 'aviso' }, codigo
        ? 'Este código não abriu a sala. Confira com quem chamou você.'
        : 'Esta sala pede um código. Peça a quem chamou você.'),
    ] : []),
    el('label', { for: 'b-nome' }, 'Seu nome'),
    el('div', { class: 'linha' }, campo, el('button', { id: 'b-entrar', class: 'principal' }, 'Entrar')));

    desenhar('entrada', el('div', { class: 'miolo' },
      el('section', {},
        el('h1', {}, 'Horizonte'),
        el('p', { class: 'chamada' }, 'Desçam o vale, tragam o que vale algo e decolem antes da Maré. Quanto mais fundo, mais devagar o tempo passa para você, e mais ar gasta quem ficou em cima.'),
        formulario,
        el('p', { class: 'aviso' }, 'Use fone: a máquina caça pelo som, e é pelo som que vocês a percebem. O jogo não tem voz, então abram uma chamada antes de descer.')),
      el('section', { 'aria-labelledby': 'b-teclas' },
        el('h2', { id: 'b-teclas' }, 'Teclas'),
        el('dl', { class: 'teclas' }, ...TECLAS.flatMap(([tecla, acao]) => [
          el('dt', {}, el('kbd', {}, tecla)), el('dd', {}, acao),
        ])))));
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
          `Nível ${nivel} de ${REGRAS.custoMelhoria.length}`)),
      el('p', { class: 'efeito' },
        el('span', {}, `Agora: ${efeito(nivel)}`),
        maximo ? null : el('span', {}, `Próximo: ${efeito(nivel + 1)}`)),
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
      el('div', {}, el('h3', {}, titulo), el('small', {}, `${pontos(REGRAS.compraExtra)}, até ${REGRAS.extraMax}`)),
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

  function linhaDoAmigo(jogador) {
    const { id, nome, cor, conectado } = jogador;
    const estado = !conectado ? 'sem conexão' : jogador.pronto ? 'pronto' : 'se preparando';
    return el('li', { class: `amigo cor-${cor}${conectado ? '' : ' fora'}` },
      el('span', { class: 'numero', 'aria-hidden': 'true' }, String(cor + 1)),
      el('span', { class: 'quem' }, nome, id === dadosDaBase.meuId ? el('small', {}, ' (você)') : null),
      el('span', { class: jogador.pronto && conectado ? 'estado sim' : 'estado' }, estado));
  }

  function desenharBase() {
    const perfil = lerPerfil();
    if (!pronto && custoExtras(extras) > perfil.pontos) extras = { municao: 0, iscas: 0 };
    const custo = custoExtras(extras);
    const { jogadores } = dadosDaBase;
    const vagas = Math.max(0, CONFIG.maxJogadores - jogadores.length);

    desenhar('base', el('div', { class: 'miolo' },
      el('header', {},
        el('h1', {}, 'Base'),
        el('p', { class: 'saldo', 'aria-live': 'polite' }, el('strong', {}, String(perfil.pontos)), perfil.pontos === 1 ? ' ponto' : ' pontos')),
      el('section', { class: 'melhorias', 'aria-labelledby': 'b-melhorias' },
        el('h2', { id: 'b-melhorias' }, 'Melhorias, para sempre'),
        el('ul', {}, ...MELHORIAS.map((m) => linhaDaMelhoria(perfil, m)))),
      el('section', { class: 'extras', 'aria-labelledby': 'b-extras' },
        el('h2', { id: 'b-extras' }, 'Extras, só para esta descida'),
        el('ul', {}, ...EXTRAS.map((e) => linhaDoExtra(perfil, e))),
        el('p', { class: 'nota' }, 'Se você não for extraído, eles se perdem. Os que sobrarem voltam como pontos.')),
      el('section', { class: 'grupo', 'aria-labelledby': 'b-grupo' },
        el('h2', { id: 'b-grupo' }, 'Grupo'),
        el('ul', {}, ...jogadores.map(linhaDoAmigo)),
        vagas > 0 ? el('p', { class: 'nota' }, vagas === 1 ? '1 vaga livre' : `${vagas} vagas livres`) : null),
      el('div', { class: 'partir' },
        el('button', {
          id: 'b-pronto', class: 'principal', 'data-foco': true, 'aria-disabled': String(pronto),
          onclick() {
            if (pronto) return;
            pronto = true;
            prontoNaSala = false;
            aoPronto({ ...extras });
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
        desenharEntrada(dados);
      } else if (tela === 'resumo') {
        soltarPronto();
        desenharResumo(dados);
      } else if (tela === 'mensagem') {
        desenharMensagem(dados);
      }
    },
    esconder() {
      telaAtual = null;
      soltarPronto();
      raiz.replaceChildren();
    },
  };
}
