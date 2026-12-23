// Interface da expedição: ar, Maré, amigos, mochila, ação, avisos e conexão. Só lê a Visao.
import { CONFIG } from '../shared/config.js';
import './hud.css';

/** @typedef {import('../shared/contratos.js').Visao} Visao */
/** @typedef {import('../shared/contratos.js').JogadorEstado} JogadorEstado */
/** @typedef {import('../shared/contratos.js').Estado} Estado */

const AR_BAIXO = 20; // daqui para baixo, as bordas escurecem
const MARE_PERTO = 10;
const MARE_URGENTE = 3;
const AVISO_SEG = 4;
const PAUSA_SEG = 0.35; // entre dois avisos
const SIMBOLOS = ['circulo', 'triangulo', 'quadrado', 'losango']; // os mesmos do traje, em modelos/amigo.js

// Textos. São funções puras, para o teste.

/** @param {JogadorEstado} eu */
export function lerAr(eu) {
  const numero = String(Math.ceil(eu.ar));
  const vezes = eu.fator > 1 ? `×${Math.round(eu.fator * 10) / 10}` : '';
  if (eu.ar <= 0) return { numero: '0', vezes, situacao: 'vazio', nota: `Sem ar. Você cai em ${Math.ceil(eu.restaSeg)} s` };
  if (eu.ar < AR_BAIXO) return { numero, vezes, situacao: 'baixo', nota: vezes ? 'Ar baixo, e caindo rápido' : 'Ar baixo' };
  if (vezes) return { numero, vezes, situacao: 'pagando', nota: 'Alguém está mais fundo que você' };
  return { numero, vezes, situacao: 'normal', nota: '' };
}

/** @param {Pick<Estado, 'planetaMin'|'ritmo'>} estado */
export function lerMare({ planetaMin, ritmo }) {
  const restaMin = Math.max(0, CONFIG.mareMin - planetaMin);
  const segundos = Math.ceil(restaMin * 60 - 1e-6);
  const dois = (n) => String(n).padStart(2, '0');
  return {
    relogio: `${dois(Math.floor(segundos / 60))}:${dois(segundos % 60)}`,
    ritmo: ritmo > 1 ? `Cada minuto seu são ${ritmo} do planeta` : 'O planeta anda no seu tempo',
    vezes: `×${ritmo}`,
    situacao: restaMin <= MARE_URGENTE ? 'urgente' : restaMin <= MARE_PERTO ? 'perto' : 'normal',
  };
}

/** @param {JogadorEstado} amigo */
export function lerAmigo(amigo) {
  const resta = `${Math.ceil(amigo.restaSeg)} s`;
  switch (amigo.estado) {
    case 'caido': return { linha: `Caiu na camada ${amigo.camada}`, destaque: resta };
    case 'ausente': return { linha: 'Sem conexão', destaque: resta };
    case 'morto': return { linha: 'Morreu', destaque: '' };
    case 'extraido': return { linha: 'Voltou na nave', destaque: '' };
    case 'perdido': return { linha: 'Ficou no planeta', destaque: '' };
    default: return { linha: amigo.camada, destaque: `${Math.ceil(amigo.ar)}% de ar` };
  }
}

export function valorCarregado(eu) {
  const itens = eu.mochila.reduce((soma, tipo) => soma + CONFIG.itens[tipo].valor, 0);
  return itens + (eu.nucleo ? CONFIG.nucleo.valor : 0);
}

const SONS = {
  passo: ['Seus passos atraíram', 'Os passos de NOME atraíram'],
  coletar: ['O barulho da sua coleta atraiu', 'O barulho da coleta de NOME atraiu'],
  tiro: ['Seu tiro atraiu', 'O tiro de NOME atraiu'],
  isca: ['A sua isca atraiu', 'A isca de NOME atraiu'],
  guincho: ['O guincho atraiu', 'O guincho atraiu'],
  motor: ['O motor da nave atraiu', 'O motor da nave atraiu'],
};

/** Por que a pessoa caiu. `dados` vem do evento 'caiu' e pode faltar. */
export function lerQueda(dados, meuId, jogadores) {
  if (dados?.motivo === 'ar') return 'Seu ar acabou.';
  const frases = SONS[dados?.som];
  if (!frases) return 'A máquina alcançou você.';
  const [minha, alheia] = frases;
  const autor = jogadores.find(({ id }) => id === dados.autorDoSom);
  const frase = dados.autorDoSom === meuId || !autor ? minha : alheia.replace('NOME', autor.nome);
  // Sem autor conhecido, não dá para dizer que a culpa foi da pessoa.
  if (!autor && dados.autorDoSom !== meuId && minha !== alheia) return 'Um barulho atraiu a máquina.';
  return `${frase} a máquina.`;
}

// Montagem

function el(tag, classe, ...filhos) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  e.append(...filhos);
  return e;
}

/** @param {{raiz: HTMLElement}} opcoes */
export function criarHud({ raiz }) {
  const mostrado = new Map(); // elemento -> { campo: valor }

  /** O único lugar que muda a página, e só quando o valor é outro. */
  function por(e, campo, valor) {
    let campos = mostrado.get(e);
    if (!campos) mostrado.set(e, campos = {});
    if (campos[campo] === valor) return;
    campos[campo] = valor;
    if (campo === 'texto') e.textContent = valor;
    else if (campo === 'visivel') e.hidden = !valor;
    else if (campo.startsWith('--')) e.style.setProperty(campo, valor);
    else e.setAttribute(`data-${campo}`, valor);
  }

  const bordas = el('div', 'bordas');

  const arNumero = el('strong', 'grande');
  const arVezes = el('span', 'vezes');
  const arNota = el('p', 'nota');
  const ar = el('section', 'ar',
    el('div', 'linha', el('i', 'icone'), arNumero, el('span', 'unidade', '% de ar'), arVezes),
    el('div', 'barra', el('i')), arNota);

  const mareRelogio = el('strong', 'grande');
  const mareVezes = el('span', 'vezes');
  const mareNota = el('p', 'nota');
  const mare = el('section', 'mare',
    el('div', 'linha', el('span', 'unidade', 'Maré em'), mareRelogio, mareVezes), mareNota);

  const amigos = el('ul', 'amigos');
  const linhas = new Map();

  const espacos = el('div', 'espacos');
  const carga = el('span');
  const municao = el('strong');
  const iscas = el('strong');
  const valor = el('strong');
  const nucleo = el('p', 'com-nucleo', 'Você leva o Núcleo. G larga.');
  const mochila = el('section', 'mochila', nucleo,
    el('div', 'linha', carga, espacos),
    el('div', 'linha',
      el('span', '', el('i', 'icone tiro'), municao, ' tiros'),
      el('span', '', el('i', 'icone isca'), iscas, ' iscas'),
      el('span', '', el('i', 'icone valor'), valor, ' pontos')));

  const acaoTexto = el('span');
  const acao = el('div', 'acao', el('div', 'anel', el('kbd', '', 'E')), acaoTexto);
  const centro = el('div', 'centro', el('i', 'ponto'), acao);

  const motorConta = el('strong');
  const motor = el('p', 'motor', 'Motor ligado. Decola em ', motorConta);
  const avisoTexto = el('p', 'aviso');
  avisoTexto.setAttribute('role', 'status');
  const rede = el('p', 'rede');
  const topo = el('div', 'topo', rede, motor, avisoTexto);

  const telaTitulo = el('h2');
  const telaMotivo = el('p');
  const telaConta = el('strong', 'conta');
  const telaAjuda = el('p', 'nota');
  const tela = el('div', 'propria', telaTitulo, telaMotivo, telaConta, telaAjuda);

  const debug = el('pre', 'debug');
  const comDebug = new URLSearchParams(globalThis.location?.search ?? '').get('debug') === '1';

  const hud = el('div', 'hud', bordas, ar, mare, amigos, mochila, centro, tela, topo, debug);
  raiz.append(hud);

  // Avisos: um por vez
  const fila = [];
  let atual = null;
  let pausa = 0;
  const jaAvisou = new Set();
  let motivoDaQueda = '';
  let conexao = { status: 'conectado', atrasoMs: 0 };
  let fps = 60;
  let relogioDoDebug = 0;

  function aviso(texto, seg = AVISO_SEG) {
    if (atual?.texto !== texto && !fila.some((a) => a.texto === texto)) fila.push({ texto, seg });
  }

  function avisarUmaVez(chave, texto) {
    if (jaAvisou.has(chave)) return;
    jaAvisou.add(chave);
    aviso(texto);
  }

  function andarAvisos(dt) {
    if (atual) {
      atual.seg -= dt;
      if (atual.seg <= 0) {
        atual = null;
        pausa = PAUSA_SEG;
      }
    } else pausa = Math.max(0, pausa - dt);
    if (!atual && pausa === 0 && fila.length > 0) atual = fila.shift();
    if (atual) por(avisoTexto, 'texto', atual.texto);
    por(avisoTexto, 'mostra', atual ? 'sim' : 'nao');
  }

  function lerEventos({ eventos, meuId, estado, eu }) {
    for (const { nome, autor, dados } of eventos) {
      if (nome === 'mudouCamada' && autor !== meuId && eu.estado === 'ativo') {
        avisarUmaVez('camada', 'O tempo dele não é o seu.');
      } else if (nome === 'mareProxima') {
        aviso(dados.faltamMin <= MARE_URGENTE
          ? `Maré em ${dados.faltamMin} minutos do planeta. Volte para a nave.`
          : `Maré em ${dados.faltamMin} minutos do planeta.`);
      } else if (nome === 'caiu' && autor === meuId) motivoDaQueda = lerQueda(dados, meuId, estado.jogadores);
    }
    if (eu.fator > 1 && eu.estado === 'ativo') avisarUmaVez('fator', 'Você está mais alto. Seu ar paga a diferença.');
  }

  function mostrarAmigos({ estado, meuId }) {
    const vistos = new Set();
    for (const j of estado.jogadores) {
      if (j.id === meuId) continue;
      vistos.add(j.id);
      if (!linhas.has(j.id)) {
        const partes = { nome: el('strong'), linha: el('span', 'onde'), destaque: el('span', 'destaque'), barra: el('div', 'barra', el('i')) };
        partes.item = el('li', '', el('i', `simbolo ${SIMBOLOS[j.cor]} cor-${j.cor}`),
          partes.nome, partes.destaque, partes.linha, partes.barra);
        linhas.set(j.id, partes);
        amigos.append(partes.item);
      }
      const partes = linhas.get(j.id);
      const { linha, destaque } = lerAmigo(j);
      por(partes.nome, 'texto', j.nome);
      por(partes.linha, 'texto', linha);
      por(partes.destaque, 'texto', destaque);
      por(partes.item, 'estado', j.estado);
      por(partes.item, 'ar', j.ar < AR_BAIXO ? 'baixo' : 'normal');
      por(partes.barra, '--parte', (Math.ceil(j.ar) / 100).toFixed(2));
    }
    for (const [id, { item }] of linhas) {
      if (vistos.has(id)) continue;
      item.remove();
      linhas.delete(id);
    }
  }

  function mostrarMochila(eu) {
    // Os espaços só são refeitos quando a mochila muda.
    const chave = `${eu.mochila.join()}/${eu.espacos}`;
    if (mostrado.get(espacos)?.chave !== chave) {
      por(espacos, 'chave', chave);
      espacos.replaceChildren(...Array.from({ length: eu.espacos }, (_, i) => el('i', `espaco ${eu.mochila[i] ?? 'vazio'}`)));
    }
    por(carga, 'texto', `Mochila ${eu.mochila.length} de ${eu.espacos}`);
    por(municao, 'texto', String(eu.municao));
    por(municao, 'acabou', eu.municao === 0 ? 'sim' : 'nao');
    por(iscas, 'texto', String(eu.iscas));
    por(iscas, 'acabou', eu.iscas === 0 ? 'sim' : 'nao');
    por(valor, 'texto', String(valorCarregado(eu)));
    por(nucleo, 'visivel', eu.nucleo);
  }

  function mostrarTela(eu, reconectando) {
    const caido = eu.estado === 'caido';
    const morto = eu.estado === 'morto';
    por(tela, 'visivel', caido || morto || reconectando);
    por(hud, 'eu', reconectando ? 'reconectando' : eu.estado);
    if (reconectando) {
      por(telaTitulo, 'texto', 'Reconectando');
      por(telaMotivo, 'texto', 'A conexão caiu. Tentando de novo a cada 2 segundos.');
      por(telaAjuda, 'texto', `Seu lugar fica guardado por ${CONFIG.ausenteSeg / 60} minutos.`);
      por(telaConta, 'visivel', false);
    } else if (caido) {
      por(telaTitulo, 'texto', 'Você caiu');
      por(telaMotivo, 'texto', motivoDaQueda);
      por(telaConta, 'texto', `${Math.ceil(eu.restaSeg)} s`);
      por(telaConta, 'visivel', true);
      por(telaAjuda, 'texto', `Um amigo levanta você em ${CONFIG.caido.socorroSeg} s, se chegar a tempo.`);
    } else if (morto) {
      por(telaTitulo, 'texto', 'Você morreu');
      por(telaMotivo, 'texto', 'O que você levava ficou no chão. Alguém ainda pode buscar.');
      por(telaConta, 'visivel', false);
      por(telaAjuda, 'texto', 'Espere o grupo decolar para voltar à base.');
    }
  }

  function mostrarDebug(dt, { eu, estado, distMaquina }) {
    if (dt > 0) fps += (1 / dt - fps) * Math.min(1, dt * 2);
    relogioDoDebug -= dt;
    if (relogioDoDebug > 0) return;
    relogioDoDebug = 0.25;
    por(debug, 'texto', [
      `x ${eu.x.toFixed(1)}  z ${eu.z.toFixed(1)}  ${eu.camada}`,
      `ritmo ${eu.ritmo} de ${estado.ritmo}  fator ${eu.fator}`,
      `atraso ${Math.round(conexao.atrasoMs)} ms  ${conexao.status}`,
      `fps ${Math.round(fps)}`,
      `máquina ${estado.maquina.estado} a ${distMaquina.toFixed(0)} m`,
    ].join('\n'));
  }

  por(debug, 'visivel', comDebug);

  return {
    /** @param {number} dt @param {Visao} visao */
    atualizar(dt, visao) {
      const { eu, estado } = visao;
      lerEventos(visao);

      const lidoAr = lerAr(eu);
      por(ar, 'situacao', lidoAr.situacao);
      por(arNumero, 'texto', lidoAr.numero);
      por(arVezes, 'texto', lidoAr.vezes);
      por(arVezes, 'visivel', lidoAr.vezes !== '');
      por(arNota, 'texto', lidoAr.nota);
      por(ar, '--parte', (Math.ceil(eu.ar) / 100).toFixed(2));
      const escuro = eu.estado === 'ativo' ? Math.max(0, 1 - eu.ar / AR_BAIXO) : 0;
      por(bordas, '--escuro', (Math.round(escuro * 20) / 20).toFixed(2));

      const lidaMare = lerMare(estado);
      por(mare, 'situacao', lidaMare.situacao);
      por(mareRelogio, 'texto', lidaMare.relogio);
      por(mareVezes, 'texto', lidaMare.vezes);
      por(mareNota, 'texto', lidaMare.ritmo);

      mostrarAmigos(visao);
      mostrarMochila(eu);

      por(acao, 'visivel', Boolean(eu.alvo) && eu.estado === 'ativo');
      if (eu.alvo) por(acaoTexto, 'texto', eu.alvo.texto);
      por(acao, '--progresso', (Math.round(eu.progresso * 100) / 100).toFixed(2));

      por(motor, 'visivel', estado.motorRestaSeg !== null);
      if (estado.motorRestaSeg !== null) por(motorConta, 'texto', `${Math.ceil(estado.motorRestaSeg)} s`);
      por(rede, 'visivel', conexao.status === 'ruim');
      if (conexao.status === 'ruim') por(rede, 'texto', `Conexão ruim: ${Math.round(conexao.atrasoMs / 10) * 10} ms de atraso`);
      mostrarTela(eu, conexao.status === 'reconectando');
      andarAvisos(dt);
      if (comDebug) mostrarDebug(dt, visao);
    },
    aviso,
    /** Extra: a Visao não traz a conexão. main.js repassa o que vem de rede.js.
     *  @param {string} status @param {number} atrasoMs */
    conexao(status, atrasoMs) {
      conexao = { status, atrasoMs };
    },
    /** Extra: outra expedição começa, e os avisos de primeira vez voltam a valer. */
    reiniciar() {
      fila.length = 0;
      atual = null;
      motivoDaQueda = '';
      jaAvisou.clear();
    },
  };
}
