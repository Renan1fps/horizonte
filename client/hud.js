// Interface da expedição: ar, Maré, amigos, mochila, ação, avisos e conexão. Só lê a Visao.
import { CONFIG } from '../shared/config.js';
import { armaCom, validarArma } from '../shared/economia.js';
import { descreverMissao } from '../shared/missoes.js';
import { AVISOS_DA_MARE_MIN } from '../shared/tempo.js';
import { altura } from '../shared/terreno.js';
import './hud.css';

/** @typedef {import('../shared/contratos.js').Visao} Visao */
/** @typedef {import('../shared/contratos.js').JogadorEstado} JogadorEstado */
/** @typedef {import('../shared/contratos.js').Estado} Estado */

const AR_BAIXO = 20; // daqui para baixo, as bordas escurecem
const [MARE_PERTO, MARE_URGENTE] = AVISOS_DA_MARE_MIN;
const AVISO_SEG = 4;
const PAUSA_SEG = 0.35; // entre dois avisos
const SIMBOLOS = ['circulo', 'triangulo', 'quadrado', 'losango']; // os mesmos do traje, em modelos/amigo.js

// Textos. São funções puras, para o teste.

/** Algum sifão está com a tromba nesta pessoa? */
export const estaoSugando = (eu, sifoes = []) => sifoes.some((s) => s.estado === 'sugar'
  && Math.hypot(s.x - eu.x, s.z - eu.z) <= CONFIG.sifao.soltaA + 1);

/** @param {JogadorEstado} eu @param {boolean} [sugado] */
export function lerAr(eu, sugado = false) {
  const numero = String(Math.ceil(eu.ar));
  const vezes = eu.fator > 1 ? `×${Math.round(eu.fator * 10) / 10}` : '';
  if (eu.ar <= 0) return { numero: '0', vezes, situacao: 'vazio', nota: `Sem ar. Você cai em ${Math.ceil(eu.restaSeg)} s` };
  if (sugado) return { numero, vezes, situacao: 'baixo', nota: 'Um sifão está sugando' };
  if (eu.ar < AR_BAIXO) return { numero, vezes, situacao: 'baixo', nota: vezes ? 'Ar baixo, e caindo rápido' : 'Ar baixo' };
  if (vezes) return { numero, vezes, situacao: 'pagando', nota: 'Alguém está mais fundo' };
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

const LUNETA_APARECE_SEG = 0.16; // o mesmo de entidades.js: quando a arma some da tela
const ITENS_DA_MOCHILA = { sucata: 'Sucata', cristal: 'Cristal', capsula: 'Cápsula de ar' };

/** As teclas que servem agora, ao lado da mochila. */
export function lerTeclas(eu, iscaNaMao = false) {
  if (iscaNaMao) return 'Clique lança a isca · T guarda';
  const teclas = ['I abre a mochila'];
  if (!eu.nucleo) teclas.push(eu.armaGuardada ? 'F saca a arma' : 'F guarda a arma');
  if (!eu.nucleo && !eu.armaGuardada && eu.reserva > 0 && eu.municao < armaCom(eu.arma, eu.pecas).pente) teclas.push('R recarrega');
  if (eu.iscas > 0 && !eu.nucleo) teclas.push('T pega a isca');
  if (eu.mochila.includes('capsula') && eu.ar < 100) teclas.push('V usa a cápsula');
  return teclas.join(' · ');
}

/** O que cada linha da mochila aberta diz. */
export function lerItens(eu) {
  return Object.entries(ITENS_DA_MOCHILA).map(([tipo, nome]) => {
    const quantos = eu.mochila.filter((t) => t === tipo).length;
    const { valor } = CONFIG.itens[tipo];
    const rende = valor === 0 ? `+${CONFIG.ar.capsula}% de ar` : `${valor} ${valor === 1 ? 'ponto' : 'pontos'} cada`;
    return { tipo, nome, quantos, rende };
  });
}

const SONS = {
  passo: ['Seus passos atraíram', 'Os passos de NOME atraíram'],
  coletar: ['O barulho da sua coleta atraiu', 'O barulho da coleta de NOME atraiu'],
  destroco: ['Um destroço atraiu', 'Um destroço atraiu'],
  sirene: ['A sirene do batedor atraiu', 'A sirene do batedor atraiu'],
  tiro: ['Seu tiro atraiu', 'O tiro de NOME atraiu'],
  isca: ['A sua isca atraiu', 'A isca de NOME atraiu'],
  guincho: ['O guincho atraiu', 'O guincho atraiu'],
  motor: ['O motor da nave atraiu', 'O motor da nave atraiu'],
};

const OUVIU = {
  passo: ['seus passos', 'os passos de NOME'], coletar: ['sua coleta', 'a coleta de NOME'],
  destroco: ['um destroço', 'um destroço'], sirene: ['a sirene do batedor', 'a sirene do batedor'],
  tiro: ['seu tiro', 'o tiro de NOME'], isca: ['sua isca', 'a isca de NOME'], guincho: ['o guincho', 'o guincho'],
};

/** O retorno de que ela ouviu, com a distância até a pessoa. Vazio se não há o que dizer. */
export function lerOuviu({ dados, autor, x, z }, meuId, eu, jogadores) {
  const frases = OUVIU[dados?.som];
  if (!frases) return '';
  const quem = jogadores.find(({ id }) => id === autor);
  const oque = autor === meuId || !quem ? frases[0] : frases[1].replace('NOME', quem.nome);
  return `A máquina ouviu ${oque}, a ${Math.round(Math.hypot(x - eu.x, z - eu.z) / 5) * 5} m de você.`;
}

/** O que dizer dentro da cabine do guincho. */
export function lerCabine({ destino }) {
  if (destino === null) return 'O guincho parou. E faz ele seguir, G sai.';
  return destino === 1 ? 'Descendo para o Fundo. G sai da cabine.' : 'Subindo para a Mata. G sai da cabine.';
}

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

// Onde o aviso de ação aparece

const ABERTURA = 70; // graus, a da câmera em cena.js; mirando ela fecha
const TOPO_DO_ITEM = { sucata: 0.35, cristal: 1.2, capsula: 0.72, municao: 0.42 };
const FAIXA = { x: 0.62, cima: 0.55, baixo: -0.6 }; // longe dos cantos, onde ficam ar, amigos e mochila

/**
 * O topo do item na tela, de -1 a 1 em cada eixo, com y para cima. Fora da faixa, encosta na borda dela.
 * @param {Visao['camera']} camera @param {{x:number,y:number,z:number}} ponto @param {number} aspecto
 */
export function ondeNaTela(camera, ponto, aspecto, faixa = FAIXA) {
  const [dx, dy, dz] = [ponto.x - camera.x, ponto.y - camera.y, ponto.z - camera.z];
  const [s, c] = [Math.sin(camera.rotY), Math.cos(camera.rotY)];
  const lado = dx * c - dz * s;
  const frente = -(dx * s + dz * c);
  const [sx, cx] = [Math.sin(camera.rotX), Math.cos(camera.rotX)];
  const fundo = frente * cx + dy * sx;
  const sobe = dy * cx - frente * sx;
  const meia = Math.tan(((camera.fov ?? ABERTURA) * Math.PI) / 360);
  if (fundo < 0.05) return { x: Math.sign(lado) * faixa.x, y: faixa.baixo, fora: true };
  const x = lado / fundo / meia / aspecto;
  const y = sobe / fundo / meia;
  return {
    x: Math.min(faixa.x, Math.max(-faixa.x, x)), y: Math.min(faixa.cima, Math.max(faixa.baixo, y)),
    fora: Math.abs(x) > 1 || y < -0.95,
  };
}

const NOMES_DA_MARCA = {
  maquina: 'Máquina', sifao: 'Sifão', batedor: 'Batedor', sucata: 'Sucata', cristal: 'Cristal', capsula: 'Cápsula de ar',
  municao: 'Munição', nucleo: 'Núcleo', cabana: 'Abrigo', chao: '',
};
const FAIXA_DAS_MARCAS = { x: 0.86, cima: 0.66, baixo: -0.62 };

const SURPRESAS = {
  tempestade: ['Tempestade chegando', 'Tempestade: ao relento o ar gasta mais. O vento cobre os sons.'],
  destrocos: ['Destroços vão cair', 'Destroços caindo. Saia de baixo, ou fique sob um teto.'],
  ninho: ['Sifões se juntam num ninho', ''],
};

/** A linha do evento surpresa, ou vazio. O ninho aberto só fica marcado no lugar. */
export function lerSurpresa(surpresa) {
  if (!surpresa) return '';
  const [chegando, agora] = SURPRESAS[surpresa.tipo] ?? ['', ''];
  return surpresa.fase === 'aviso' ? `${chegando} em ${Math.ceil(surpresa.restaSeg)} s` : agora;
}

/** O rótulo de uma marca: o que é e a quantos metros de mim. */
export const lerMarca = ({ tipo, x, z }, eu) =>
  `${NOMES_DA_MARCA[tipo] ?? ''} ${Math.round(Math.hypot(x - eu.x, z - eu.z))} m`.trim();

/** A missão em uma linha, ou null sem missão. @returns {{texto:string, situacao:string}|null} */
export function lerMissao(missao, quantos) {
  const descrita = missao && descreverMissao(missao.id, quantos);
  if (!descrita) return null;
  const { titulo } = descrita;
  if (missao.falhou) return { texto: `${titulo}: perdida`, situacao: 'falhou' };
  if (missao.pronta) return { texto: `${titulo}: feita, falta decolar`, situacao: 'pronta' };
  return { texto: `${titulo}: ${missao.feito} de ${missao.meta}`, situacao: 'andando' };
}

/** O que dizer enquanto o motor aquece. @returns {{situacao:string, nota:string}} */
export function lerMotor(eu, estado) {
  const { nave } = CONFIG;
  if (eu.naNave) {
    const vivos = estado.jogadores.filter((j) => ['ativo', 'caido', 'ausente'].includes(j.estado));
    return {
      situacao: 'Você está a bordo.',
      nota: vivos.every((j) => j.naNave) ? 'Todos a bordo. Segure firme.' : 'Falta gente a bordo. G desce.',
    };
  }
  if (Math.hypot(eu.x - nave.x, eu.z - nave.z) <= nave.raio + 6) return { situacao: 'Motor ligado.', nota: 'Vá até a rampa e segure E para entrar na nave.' };
  return { situacao: 'Motor ligado.', nota: 'Volte para a nave. O barulho atrai a máquina.' };
}

function lugarDoAlvo({ alvo }, mundo) {
  const itens = { coletar: mundo.itens, capsula: mundo.capsulas, municao: mundo.municoes }[alvo.tipo];
  const item = itens?.find(({ id }) => id === alvo.id);
  return item && { x: item.x, y: altura(item.z) + TOPO_DO_ITEM[item.tipo ?? alvo.tipo], z: item.z };
}

// Montagem

function el(tag, classe, ...filhos) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  e.append(...filhos);
  return e;
}

/** @param {{raiz: HTMLElement, aoAgir?: (tipo:string, dados?:object) => void}} opcoes */
export function criarHud({ raiz, aoAgir = () => {} }) {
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
  const camada = el('p', 'camada');
  const ar = el('section', 'ar',
    el('div', 'linha', el('i', 'icone'), arNumero, el('span', 'unidade', '% de ar'), arVezes),
    el('div', 'barra', el('i')), arNota, camada);

  const mareRelogio = el('strong', 'grande');
  const mareNota = el('p', 'nota');
  const missao = el('p', 'missao');
  const mare = el('section', 'mare',
    el('div', 'linha', el('span', 'unidade', 'Maré em'), mareRelogio), mareNota, missao);

  const marcas = el('div', 'marcas');
  const etiquetas = new Map(); // id de quem marcou -> { item, texto }

  const amigos = el('ul', 'amigos');
  const linhas = new Map();

  const espacos = el('div', 'espacos');
  const carga = el('span');
  const municao = el('strong');
  const reserva = el('span', 'reserva');
  const iscas = el('strong');
  const valor = el('strong');
  const nucleo = el('p', 'com-nucleo', 'Você leva o Núcleo. G larga.');
  const teclasDaMochila = el('p', 'nota');
  function botao(texto, aoClicar) {
    const b = el('button', '', texto);
    b.type = 'button';
    b.onmousedown = (e) => e.preventDefault(); // o foco no botão tiraria as teclas do jogo
    b.onclick = aoClicar;
    return b;
  }
  const linhasDoInventario = new Map(Object.entries(ITENS_DA_MOCHILA).map(([tipo, nome]) => {
    const quantos = el('strong');
    const rende = el('span', 'nota');
    const largar = botao('Largar', () => aoAgir('largarItem', { item: tipo }));
    const botoes = tipo === 'capsula' ? [botao('Usar', () => aoAgir('usarCapsula')), largar] : [largar];
    const linha = el('li', '', el('i', `espaco ${tipo}`), el('span', 'nome', `${nome} `, quantos, rende), ...botoes);
    return [tipo, { linha, quantos, rende }];
  }));
  const vazia = el('p', 'nota', 'Nada na mochila ainda.');
  const inventarioTitulo = el('h2');
  const inventario = el('div', 'inventario', inventarioTitulo, vazia,
    el('ul', '', ...[...linhasDoInventario.values()].map(({ linha }) => linha)),
    el('p', 'nota', 'O jogo não para. I fecha.'));
  const mochila = el('section', 'mochila', inventario, nucleo,
    el('div', 'linha', carga, espacos),
    el('div', 'linha',
      el('span', '', el('i', 'icone tiro'), municao, reserva),
      el('span', '', el('i', 'icone isca'), iscas, ' iscas'),
      el('span', '', el('i', 'icone valor'), valor, ' pontos')), teclasDaMochila);

  const acaoTexto = el('span');
  const acao = el('div', 'acao', el('div', 'anel', el('kbd', '', 'E')), acaoTexto, el('i', 'seta'));
  const mira = el('div', 'mira', el('i'), el('i'), el('i'), el('i'));
  const marca = el('div', 'marca', el('i'), el('i'), el('i'), el('i')); // o tiro acertou
  const recarga = el('div', 'recarga', el('span', '', 'Recarregando'), el('i'));
  const semBala = el('div', 'recarga sem', 'Sem balas');
  const luneta = el('div', 'luneta', el('i'), el('i'));
  const centro = el('div', 'centro', recarga, semBala, mira, marca, el('i', 'ponto'), acao);

  const motorConta = el('strong');
  const motorSituacao = el('span');
  const motorNota = el('span', 'como');
  const motor = el('p', 'motor', motorSituacao, ' Decola em ', motorConta, motorNota);
  const golpe = el('div', 'golpe');
  const avisoTexto = el('p', 'aviso');
  avisoTexto.setAttribute('role', 'status');
  const rede = el('p', 'rede');
  const cabine = el('p', 'cabine');
  const surpresa = el('p', 'cabine');
  const topo = el('div', 'topo', rede, motor, surpresa, cabine, avisoTexto);

  const telaTitulo = el('h2');
  const telaMotivo = el('p');
  const telaConta = el('strong', 'conta');
  const telaAjuda = el('p', 'nota');
  const tela = el('div', 'propria', telaTitulo, telaMotivo, telaConta, telaAjuda);

  const debug = el('pre', 'debug');
  const comDebug = new URLSearchParams(globalThis.location?.search ?? '').get('debug') === '1';

  const hud = el('div', 'hud', luneta, bordas, marcas, golpe, ar, mare, amigos, mochila, centro, tela, topo, debug);
  raiz.append(hud);

  // Avisos: um por vez
  const fila = [];
  let atual = null;
  let pausa = 0;
  const jaAvisou = new Set();
  let motivoDaQueda = '';
  let quedaHaSeg = Infinity;
  let marcaSeg = 0;
  let lunetaSeg = 0;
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
    for (const evento of eventos) {
      const { nome, autor, dados } = evento;
      if (nome === 'maquinaOuviu') {
        const texto = lerOuviu(evento, meuId, eu, estado.jogadores);
        // Os passos de um amigo ficam para ele: avisar todos encheria a tela.
        if (texto && !(dados.som === 'passo' && autor !== meuId)) aviso(texto, 3);
      }
      if (autor === meuId && (nome === 'acerto' || nome === 'monstroMorreu')) {
        marcaSeg = nome === 'acerto' ? 0.18 : 0.5;
        por(marca, 'tipo', nome === 'acerto' ? 'acerto' : 'morte');
      }
      if (nome === 'monstroMorreu') {
        aviso(dados.tipo === 'maquina' ? 'A máquina caiu e não levanta mais. Outra vem de longe.'
          : dados.tipo === 'batedor' ? 'O batedor caiu.' : 'Um sifão a menos.', 3);
      }
      if (nome === 'nucleoSolto') {
        const quem = estado.jogadores.find((j) => j.id === autor)?.nome;
        aviso(`${autor === meuId || !quem ? 'Você tirou' : `${quem} tirou`} o Núcleo. O tempo acelerou: a Maré chega mais cedo.`, 6);
      }
      if (nome === 'atingido' && autor === meuId) aviso('Um destroço acertou você e levou parte do seu ar.', 3);
      if (nome === 'surpresaComecou' && dados.tipo === 'ninho') aviso('O ninho se formou. Há cristais e ar no meio dos sifões.', 4);
      if (nome === 'surpresaAcabou' && dados.tipo === 'ninho') aviso(dados.recolhido ? 'Vocês levaram tudo o que havia no ninho.' : 'O ninho acabou. O prêmio é de quem pegar.', 3);
      if (nome === 'missaoPronta') avisarUmaVez('missaoPronta', 'Missão feita. O prêmio é de quem decolar.');
      if (nome === 'missaoFalhou') avisarUmaVez('missaoFalhou', 'A missão se perdeu. O resto ainda vale.');
      if (nome === 'batedorViu' && autor === meuId) aviso('Um batedor viu você e chama os outros. Vá para baixo de um teto ou derrube-o.', 3);
      if (nome === 'batedorPerdeu' && autor === meuId) aviso('O batedor perdeu você de vista.', 2);
      if (nome === 'sifaoSuga' && autor === meuId) avisarUmaVez('sifao', 'Um sifão suga o seu ar. Atire nele ou corra.');
      if (nome === 'mudouCamada' && autor !== meuId && eu.estado === 'ativo') {
        avisarUmaVez('camada', 'O tempo dele não é o seu.');
      } else if (nome === 'mareProxima') {
        aviso(dados.faltamMin <= MARE_URGENTE
          ? `Maré em ${dados.faltamMin} minutos do planeta. Volte para a nave.`
          : `Maré em ${dados.faltamMin} minutos do planeta.`);
      } else if (nome === 'caiu' && autor === meuId) {
        motivoDaQueda = lerQueda(dados, meuId, estado.jogadores);
        quedaHaSeg = 0;
        por(tela, 'queda', dados?.motivo ?? 'maquina');
        por(golpe, 'visivel', dados?.motivo === 'maquina');
      }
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

  const etiquetaDoNinho = { texto: el('span') };
  etiquetaDoNinho.item = el('div', 'etiqueta do-ninho', etiquetaDoNinho.texto, el('i', 'simbolo losango'));
  marcas.append(etiquetaDoNinho.item);

  /** Na tela, no ponto do mundo dela, ou na borda se está fora da vista. */
  function prender(item, ponto, camera) {
    const { x, y, fora } = ondeNaTela(camera, ponto, (globalThis.innerWidth || 16) / (globalThis.innerHeight || 9), FAIXA_DAS_MARCAS);
    por(item, 'fora', fora ? 'sim' : 'nao');
    por(item, '--x', `${(50 + x * 50).toFixed(2)}vw`);
    por(item, '--y', `${(50 - y * 50).toFixed(2)}vh`);
  }

  function mostrarSurpresa({ estado, eu, camera }) {
    const texto = lerSurpresa(estado.surpresa);
    por(surpresa, 'visivel', texto !== '');
    por(surpresa, 'texto', texto);
    const ninho = estado.surpresa?.tipo === 'ninho' ? estado.surpresa : null;
    por(etiquetaDoNinho.item, 'visivel', ninho !== null);
    if (!ninho) return;
    por(etiquetaDoNinho.texto, 'texto', `Ninho ${Math.round(Math.hypot(ninho.x - eu.x, ninho.z - eu.z))} m`);
    prender(etiquetaDoNinho.item, { x: ninho.x, y: altura(ninho.z) + 2.5, z: ninho.z }, camera);
  }

  function mostrarMarcas({ estado, eu, camera }) {
    const vistas = new Set();
    for (const m of estado.marcas ?? []) {
      const dono = estado.jogadores.find(({ id }) => id === m.quem);
      if (!dono) continue;
      vistas.add(m.quem);
      if (!etiquetas.has(m.quem)) {
        const texto = el('span');
        const item = el('div', `etiqueta cor-${dono.cor}`, texto, el('i', `simbolo ${SIMBOLOS[dono.cor]}`));
        etiquetas.set(m.quem, { item, texto });
        marcas.append(item);
      }
      const { item, texto } = etiquetas.get(m.quem);
      por(texto, 'texto', lerMarca(m, eu));
      por(item, 'acaba', m.restaSeg < 1 ? 'sim' : 'nao');
      prender(item, m, camera);
    }
    for (const [id, { item }] of etiquetas) {
      if (vistas.has(id)) continue;
      item.remove();
      etiquetas.delete(id);
    }
  }

  function mostrarInventario(eu, aberto) {
    por(inventario, 'visivel', aberto);
    if (!aberto) return;
    por(inventarioTitulo, 'texto', `Mochila, ${eu.mochila.length} de ${eu.espacos}`);
    por(vazia, 'visivel', eu.mochila.length === 0);
    for (const { tipo, quantos, rende } of lerItens(eu)) {
      const partes = linhasDoInventario.get(tipo);
      por(partes.linha, 'visivel', quantos > 0);
      por(partes.quantos, 'texto', `×${quantos}`);
      por(partes.rende, 'texto', rende);
    }
  }

  function mostrarMochila(eu, iscaNaMao) {
    por(teclasDaMochila, 'texto', lerTeclas(eu, iscaNaMao));
    // Os espaços só são refeitos quando a mochila muda.
    const chave = `${eu.mochila.join()}/${eu.espacos}`;
    if (mostrado.get(espacos)?.chave !== chave) {
      por(espacos, 'chave', chave);
      espacos.replaceChildren(...Array.from({ length: eu.espacos }, (_, i) => el('i', `espaco ${eu.mochila[i] ?? 'vazio'}`)));
    }
    por(carga, 'texto', `Mochila ${eu.mochila.length} de ${eu.espacos}`);
    por(municao, 'texto', String(eu.municao));
    por(municao, 'acabou', eu.municao === 0 ? 'sim' : 'nao');
    por(reserva, 'texto', `/ ${eu.reserva}`);
    por(iscas, 'texto', String(eu.iscas));
    por(iscas, 'acabou', eu.iscas === 0 ? 'sim' : 'nao');
    por(valor, 'texto', String(valorCarregado(eu)));
    por(nucleo, 'visivel', eu.nucleo);
  }

  function mostrarTela(eu, reconectando) {
    // Com todos no chão, a expedição acaba na hora: a tela ainda diz o que houve.
    const acabou = eu.estado === 'perdido' && motivoDaQueda !== '';
    const caido = eu.estado === 'caido' || acabou;
    const morto = eu.estado === 'morto';
    por(tela, 'visivel', caido || morto || reconectando);
    por(hud, 'eu', reconectando ? 'reconectando' : caido ? 'caido' : eu.estado);
    if (reconectando) {
      por(telaTitulo, 'texto', 'Reconectando');
      por(telaMotivo, 'texto', 'A conexão caiu. Tentando de novo a cada 2 segundos.');
      por(telaAjuda, 'texto', `Seu lugar fica guardado por ${CONFIG.ausenteSeg / 60} minutos.`);
      por(telaConta, 'visivel', false);
    } else if (caido) {
      por(telaTitulo, 'texto', 'Você caiu');
      por(telaMotivo, 'texto', motivoDaQueda);
      por(telaConta, 'texto', `${Math.ceil(eu.restaSeg)} s para o socorro`);
      por(telaConta, 'visivel', !acabou);
      por(telaAjuda, 'texto', acabou
        ? 'Não sobrou ninguém de pé. A expedição acabou.'
        : `Depois disso você morre. Um amigo ao seu lado leva ${CONFIG.caido.socorroSeg} s para levantar você.`);
    } else if (morto) {
      por(telaTitulo, 'texto', 'Você morreu');
      por(telaMotivo, 'texto', 'O que você levava ficou no chão. Alguém ainda pode buscar.');
      por(telaConta, 'visivel', false);
      por(telaAjuda, 'texto', 'Espere o grupo decolar para voltar à base.');
    }
  }

  /** O aviso fica logo acima do que se vai pegar, para nunca cobri-lo. O resto continua no centro. */
  function mostrarAcao({ eu, mundo, camera, inventario: aberto }) {
    por(acao, 'visivel', Boolean(eu.alvo) && eu.estado === 'ativo');
    por(acao, '--progresso', (Math.round(eu.progresso * 100) / 100).toFixed(2));
    if (!eu.alvo) return;
    por(acaoTexto, 'texto', eu.alvo.texto);
    const lugar = !aberto && lugarDoAlvo(eu, mundo); // com a mochila aberta, longe do painel
    if (!lugar) {
      por(acao, 'preso', 'nao');
      return;
    }
    const { x, y, fora } = ondeNaTela(camera, lugar, (globalThis.innerWidth || 16) / (globalThis.innerHeight || 9));
    por(acao, 'preso', fora ? 'fora' : 'sim');
    por(acao, '--x', `${(x * 50).toFixed(1)}vw`);
    por(acao, '--y', `${(-y * 50).toFixed(1)}vh`);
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
      quedaHaSeg += dt;
      if (quedaHaSeg > 2) {
        por(golpe, 'visivel', false);
        if (eu.estado === 'ativo') motivoDaQueda = '';
      }
      lerEventos(visao);

      const lidoAr = lerAr(eu, estaoSugando(eu, estado.sifoes));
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
      por(camada, 'texto', `Você está: ${eu.camada}`);
      por(mareNota, 'texto', lidaMare.ritmo);

      const lidaMissao = lerMissao(estado.missao, estado.jogadores.length);
      por(missao, 'visivel', lidaMissao !== null);
      if (lidaMissao) {
        por(missao, 'texto', lidaMissao.texto);
        por(missao, 'situacao', lidaMissao.situacao);
      }

      mostrarAmigos(visao);
      mostrarMarcas(visao);
      mostrarSurpresa(visao);
      mostrarMochila(eu, visao.iscaNaMao);
      marcaSeg = Math.max(0, marcaSeg - dt);
      por(marca, 'visivel', marcaSeg > 0);
      const { luneta: temLuneta = false, recarregarSeg } = CONFIG.armas[validarArma(eu.arma)];
      const comArma = eu.estado === 'ativo' && !eu.nucleo && !eu.naNave && !eu.armaGuardada && !visao.iscaNaMao;
      lunetaSeg = comArma && temLuneta && visao.mirando ? lunetaSeg + dt : 0;
      const naLuneta = lunetaSeg > LUNETA_APARECE_SEG;
      por(luneta, 'visivel', naLuneta);
      por(mira, 'visivel', comArma && !naLuneta);
      por(recarga, 'visivel', comArma && eu.recarregaSeg != null);
      if (eu.recarregaSeg != null) por(recarga, '--parte', (1 - eu.recarregaSeg / recarregarSeg).toFixed(2));
      por(semBala, 'visivel', comArma && eu.municao + eu.reserva === 0);
      por(mira, 'mirando', visao.mirando ? 'sim' : 'nao');
      mostrarInventario(eu, visao.inventario === true);

      mostrarAcao(visao);

      const ligado = estado.motorRestaSeg !== null && !(visao.naveSubiu > 0);
      por(motor, 'visivel', ligado);
      if (ligado) {
        const lido = lerMotor(eu, estado);
        por(motorSituacao, 'texto', lido.situacao);
        por(motorConta, 'texto', `${Math.ceil(estado.motorRestaSeg)} s`);
        por(motorNota, 'texto', lido.nota);
        por(motor, 'bordo', eu.naNave ? 'sim' : 'nao');
      }
      por(cabine, 'visivel', eu.noGuincho && eu.estado === 'ativo');
      if (eu.noGuincho) por(cabine, 'texto', lerCabine(estado.guincho));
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
      quedaHaSeg = Infinity;
      jaAvisou.clear();
    },
  };
}
