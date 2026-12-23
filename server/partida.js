// As regras da expedição, sem rede, sem relógio do sistema e sem sorteio fora da semente.
//
// Direção do olhar, igual à câmera do Three.js: com rotY 0 olha para -Z (a nave), e com rotY π
// olha para +Z (o Fundo). rotX positivo olha para cima.
import { CONFIG } from '../shared/config.js';
import { noAr, noChao, passoDoSalto, podePular, saltar } from '../shared/pulo.js';
import { AVISOS_DA_MARE_MIN, calcularTempo, camadaEm, gastoDeAr, multiplicadorDaFome } from '../shared/tempo.js';
import {
  TRONCOS, altura, centroDaTrilha, espalhar, gerador, resolverColisao,
} from '../shared/terreno.js';
import { arremessar } from '../shared/arremesso.js';
import { velocidadeDaPuxada } from '../shared/puxada.js';
import { validarArma } from '../shared/economia.js';
import { criarMaquina as criarMaquinaPadrao } from './maquina.js';
import { criarSifao } from './sifao.js';

/** @typedef {import('../shared/contratos.js').Estado} Estado */
/** @typedef {import('../shared/contratos.js').Resultado} Resultado */

const {
  ar: AR, arma: ARMA, caido: CAIDO, guincho: GUINCHO, isca: ISCA, itens: ITENS, nave: NAVE,
  nucleo: NUCLEO, perfil: PERFIL, ruido: RUIDO, sifao: SIFAO, velocidade: VELOCIDADE,
} = CONFIG;

const RAIO_DO_JOGADOR = 0.4;
const FOLGA_DA_POSICAO = 0.01; // diferença aceita entre a posição enviada e a colisão do servidor
const SALDO_DE_MOVIMENTO_SEG = 1; // quanto movimento atrasado pode chegar de uma vez
const FOLGA_DO_FOLEGO = 1.2;
const FOLEGO_PARA_VOLTAR_A_CORRER_SEG = 1; // depois de esgotar
const PEDIDO_DE_PULO_SEG = 0.2; // quem aperta um instante antes de tocar o chão pula ao tocar
const LUGAR_NA_CABINE = 0.65; // m do centro, com mais de uma pessoa
const PULSO_SEG = 1; // guincho e motor
const OLHOS = { pe: 1.65, correndo: 1.65, agachado: 1.05 };
const CENTRO_DA_MAQUINA = 1.5; // altura do meio do corpo, para a mira
const NASCE = { tentativas: 80, longeDaNave: 60, longeDaVista: 130, visao: 1 }; // metros, e rad para cada lado do olhar
const CORPO_SOME_A = 60; // m de todos, só se os corpos passarem do limite
const CAPSULAS_POR_CAMADA = { Crista: 1, Fundo: 2 }; // o resto fica na Mata
const AVISO_DE_SOM_SEG = 5; // sem ouvir esse barulho por este tempo, o próximo avisa de novo

/** Até onde se ouve um passo. `quantos` é o tamanho do grupo na partida, que não muda até o fim. */
const ruidoDaPostura = (quantos) => ({
  agachado: RUIDO.agachado, pe: RUIDO.andando[quantos - 1], correndo: RUIDO.correndo,
});

const armaDe = (nome) => CONFIG.armas[validarArma(nome)];
const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const dentroDaNave = (p) => distancia(p, NAVE) <= NAVE.raio;
const FOLGA_DA_RAMPA = 2.5; // a rampa sai do raio da nave: dá para entrar já no pé dela
const arredondar = (n) => Math.round(n * 1000) / 1000;
const direcao = (rotY) => ({ x: -Math.sin(rotY), z: -Math.cos(rotY) });
const estacao = (pos) => ({ x: GUINCHO.x, z: pos === 0 ? GUINCHO.zCima : GUINCHO.zBaixo });

/** Quanto do segmento já passou quando ele entra no círculo, de 0 a 1, ou null se não entra. */
function entradaNoCirculo(origem, passo, centro, raio) {
  const ox = origem.x - centro.x;
  const oz = origem.z - centro.z;
  const a = passo.x ** 2 + passo.z ** 2;
  const b = ox * passo.x + oz * passo.z;
  const c = ox ** 2 + oz ** 2 - raio ** 2;
  const delta = b * b - a * c;
  if (a === 0 || delta < 0) return null;
  const t = (-b - Math.sqrt(delta)) / a;
  return t >= 0 && t <= 1 ? t : null;
}

function sortearMundo(semente) {
  const sorteio = gerador(semente);
  const novaSemente = () => Math.floor(sorteio() * 2 ** 32);
  const [crista, mata, fundo] = CONFIG.camadas;

  const itens = Object.entries(CONFIG.itens)
    .filter(([, dados]) => dados.quantidade > 0)
    .flatMap(([tipo, { quantidade, zMin, zMax }]) =>
      espalhar(novaSemente(), quantidade, zMin, zMax).map((p) => ({ tipo, ...p })));

  const { Crista, Fundo } = CAPSULAS_POR_CAMADA;
  const longeDaNave = NAVE.z + 5 * NAVE.raio;
  const capsulas = [
    [Crista, Math.max(crista.zMin, longeDaNave), mata.zMin],
    [AR.quantasCapsulas - Crista - Fundo, mata.zMin, fundo.zMin],
    [Fundo, fundo.zMin, ITENS.cristal.zMax],
  ].flatMap(([quantas, zMin, zMax]) => espalhar(novaSemente(), quantas, zMin, zMax));

  return {
    itens: itens.map((item, i) => ({ id: `i${i}`, ...item })),
    capsulas: capsulas.map((p, i) => ({ id: `c${i}`, ...p })),
    aleatorioDaMaquina: gerador(novaSemente()),
    aleatorioDosMonstros: gerador(novaSemente()),
    aleatorioDaMira: gerador(novaSemente()),
  };
}

/**
 * @param {{partidaId:string, semente:number,
 *   jogadores:{id:string,nome:string,cor:number,equipamento:import('../shared/contratos.js').Equipamento}[]}} opcoes
 * @param {{criarMaquina?: typeof criarMaquinaPadrao, sifoes?: number}} [trocas] só em teste
 */
export function criarPartida(
  { partidaId, semente, jogadores: inscritos },
  { criarMaquina = criarMaquinaPadrao, sifoes: quantosSifoes = SIFAO.vivos[inscritos.length - 1] } = {},
) {
  const sorteado = sortearMundo(semente);
  let { itens, capsulas } = sorteado;
  let maquina = criarMaquina({ aleatorio: sorteado.aleatorioDaMaquina });
  const RUIDO_DA_POSTURA = ruidoDaPostura(inscritos.length);

  let seq = 0;
  let tSeg = 0;
  let planetaMin = 0;
  let ritmo = 1;
  let versao = 1;
  let recargasDaNave = AR.recargasDaNave;
  let motorRestaSeg = null;
  let colapsoRestaSeg = null; // a Maré chegou: nada mais muda, só falta o buraco negro engolir tudo
  let pulsoDoMotor = 0;
  let proximoId = 0;
  let estadoDaMaquina = maquina.estado().estado;
  let ultimoSom = null; // o último som que a máquina podia ouvir
  /** @type {Resultado|null} */
  let resultado = null;
  let eventos = [];
  let sons = [];
  let iscas = [];

  const sorteio = sorteado.aleatorioDosMonstros;
  const VIDA_DA_MAQUINA = CONFIG.maquina.vida[inscritos.length - 1];
  let vidaDaMaquina = VIDA_DA_MAQUINA;
  let pancada = 0; // dano que ainda não somou um acerto inteiro, para o atordoamento
  let maquinaVoltaEm = null; // tSeg em que chega outra, enquanto a última está morta
  let sifoes = []; // { id, bicho, vida }
  let nascimentos = Array(quantosSifoes).fill(0); // tSeg em que cada sifão que falta chega
  let sifoesNascidos = 0;
  let corpos = []; // { id, tipo, x, z, rotY, em }

  const nucleo = { x: NUCLEO.x, z: NUCLEO.z, ativo: false, portador: null, tiradoEm: null };
  // ponta: a última em que parou. passageiros: só durante a viagem.
  // destinoDeDentro: para onde a cabine vai sozinha, a pedido de alguém nela ou chamando. autor: quem pediu.
  const guincho = {
    pos: 0, ponta: 0, operador: null, passageiros: [], andando: false, pulso: 0, destino: null,
    destinoDeDentro: null, autor: null,
  };
  const ouvidos = new Map(); // tipo de som e autor -> quando se avisou que a máquina ouviu
  const contagem = {
    juntoSeg: 0, separadoSeg: 0, viagensDoGuincho: 0, guinchoSeg: 0,
    recargas: 0, capsulas: 0, divisoes: 0, socorros: 0, quedasPorMaquina: 0, quedasPorAr: 0, mortes: 0,
    maquinasMortas: 0, sifoesMortos: 0, arSugado: 0,
  };

  const jogadores = inscritos.map(({ id, nome, cor, equipamento: { niveis, extras, arma } }, i) => ({
    id,
    nome,
    cor,
    niveis,
    extras,
    x: NAVE.x + (i - (inscritos.length - 1) / 2) * 1.2,
    z: NAVE.z + 2,
    rotY: Math.PI,
    rotX: 0,
    postura: 'pe',
    camada: 'Crista',
    ritmo: 1,
    fator: 1,
    ar: 100,
    estado: 'ativo',
    restaSeg: 0,
    antesDeSair: null, // { estado, restaSeg } de quem está ausente
    mochila: [], // { tipo, coletadoSeg }
    espacos: PERFIL.mochila + PERFIL.mochilaPorNivel * niveis.mochila,
    arma: validarArma(arma),
    municao: armaDe(arma).municao + armaDe(arma).carga * (PERFIL.coldrePorNivel * niveis.coldre + extras.municao),
    iscas: PERFIL.iscas + extras.iscas,
    salto: noChao(),
    pediuPuloEm: -Infinity,
    armaGuardada: false,
    mirando: false,
    puxadoM: 0, // quanto o buraco negro arrastou desde a última posição recebida
    noGuincho: false,
    naCabine: { x: 0, z: 0 }, // lugar na cabine, a partir do centro dela
    naNave: false,
    segurando: false,
    alvo: null,
    progresso: 0,
    saldoSeg: SALDO_DE_MOVIMENTO_SEG,
    folegoSeg: CONFIG.folegoSeg * FOLGA_DO_FOLEGO,
    correuSeg: 0,
    cansado: false,
    passoSeg: 0,
    passadaM: 0,
    atirouEm: -Infinity,
    rajada: { faltam: 0, proximoEm: 0 }, // balas que ainda saem do último disparo
    segPorCamada: { Crista: 0, Mata: 0, Fundo: 0 },
    arGasto: 0,
  }));
  const porId = new Map(jogadores.map((j) => [j.id, j]));

  const conta = (j) => j.estado === 'ativo' || j.estado === 'caido';
  const leva = (j) => nucleo.portador === j.id;
  const jogando = (id) => {
    const j = porId.get(id);
    return !resultado && colapsoRestaSeg === null && j?.estado === 'ativo' ? j : null;
  };

  function avisar(nome, lugar, autor, dados) {
    const evento = { nome };
    if (lugar) Object.assign(evento, { x: arredondar(lugar.x), z: arredondar(lugar.z) });
    if (autor) evento.autor = autor;
    if (dados) evento.dados = dados;
    eventos.push(evento);
  }

  function fazerSom(tipo, { x, z }, alcance, autor = null) {
    sons.push({ x, z, alcance, tipo, autor });
  }

  // Movimento

  function posturaEfetiva(j, postura) {
    const podeCorrer = j.ar > 0 && !leva(j) && !j.cansado && !j.mirando;
    return postura === 'correndo' && !podeCorrer ? 'pe' : postura;
  }

  function velocidadeDe(j) {
    if (j.ar <= 0) return VELOCIDADE.semAr;
    const leve = j.armaGuardada ? ARMA.guardadaMult : 1;
    const daPostura = {
      pe: VELOCIDADE.andar * leve, correndo: VELOCIDADE.correr * leve, agachado: VELOCIDADE.agachar,
    }[j.postura];
    if (j.mirando) return Math.min(daPostura, VELOCIDADE.andar * ARMA.mirandoMult);
    return leva(j) ? Math.min(daPostura, VELOCIDADE.nucleo) : daPostura;
  }

  function seguirPortador(j) {
    if (leva(j)) Object.assign(nucleo, { x: j.x, z: j.z });
  }

  function mover(id, { x, z, rotY, rotX, postura }) {
    const j = porId.get(id);
    if (resultado || colapsoRestaSeg !== null || !j || !conta(j)) return null;
    if (![x, z, rotY, rotX].every(Number.isFinite)) return { x: j.x, z: j.z };
    j.rotY = rotY;
    j.rotX = rotX;
    if (j.noGuincho || j.naNave) return null; // a cabine leva
    // O que o buraco negro arrastou não é passo: não cansa, não faz barulho e não gasta o limite.
    const arrastado = Math.min(j.puxadoM, Math.max(0, z - j.z));
    const andou = Math.hypot(x - j.x, z - j.z - arrastado);
    if (j.estado === 'caido') return andou > FOLGA_DA_POSICAO ? { x: j.x, z: j.z } : null;

    j.postura = posturaEfetiva(j, postura);
    const velocidade = velocidadeDe(j);
    const custoSeg = andou / (velocidade * CONFIG.toleranciaVelocidade);
    if (custoSeg > j.saldoSeg) return { x: j.x, z: j.z };
    const livre = resolverColisao(x, z, RAIO_DO_JOGADOR);

    j.saldoSeg -= custoSeg;
    j.puxadoM = 0;
    // Medir pela distância não depende de quantas mensagens chegam em cada passo do servidor.
    if (!noAr(j.salto)) {
      j.passoSeg += andou / velocidade;
      j.passadaM += andou;
    }
    if (j.postura === 'correndo') j.correuSeg += andou / velocidade;
    j.x = livre.x;
    j.z = livre.z;
    seguirPortador(j);
    return Math.hypot(x - livre.x, z - livre.z) > FOLGA_DA_POSICAO ? livre : null;
  }

  // Núcleo, queda e morte

  function largarNucleo(j, lugar) {
    Object.assign(nucleo, { x: lugar.x, z: lugar.z, portador: null });
    avisar('nucleoLargado', nucleo, j.id);
  }

  function pararDeAgir(j) {
    if (leva(j)) largarNucleo(j, j);
    guincho.passageiros = guincho.passageiros.filter((id) => id !== j.id);
    if (j.noGuincho) sairDaCabine(j);
    if (j.naNave) descerDaNave(j);
    Object.assign(j, { segurando: false, alvo: null, progresso: 0, mirando: false });
  }

  function cair(j, motivo) {
    pararDeAgir(j);
    j.estado = 'caido';
    j.restaSeg = CAIDO.limiteSeg;
    if (motivo === 'maquina') contagem.quedasPorMaquina++;
    else contagem.quedasPorAr++;
    const dados = { motivo };
    if (motivo === 'maquina' && ultimoSom) {
      dados.som = ultimoSom.tipo;
      dados.autorDoSom = ultimoSom.autor;
    }
    avisar('caiu', j, j.id, dados);
  }

  function porNoChao(tipo, lugar, de) {
    const coisa = { id: `s${proximoId++}`, ...lugar, ...(de && { de }) };
    if (tipo === 'capsula') capsulas.push(coisa);
    else itens.push({ ...coisa, tipo });
    versao++;
  }

  function morrer(j) {
    j.estado = 'morto';
    j.restaSeg = 0;
    contagem.mortes++;
    if (j.mochila.length > 0) {
      j.mochila.forEach(({ tipo }, i) => {
        const angulo = (i / j.mochila.length) * Math.PI * 2;
        porNoChao(tipo, resolverColisao(j.x + Math.cos(angulo), j.z + Math.sin(angulo), RAIO_DO_JOGADOR));
      });
      j.mochila = [];
    }
    avisar('morreu', j, j.id);
  }

  // Interações. A ordem é a prioridade.

  const temEspaco = (j) => j.mochila.length < j.espacos;
  // O que a própria pessoa largou vem por último, para não atrapalhar as outras ações.
  const coletar = (deVolta) => ({
    tipo: 'coletar',
    duracao: ITENS.coletarSeg,
    alvos: (j) => (temEspaco(j) ? itens.filter((i) => (i.de === j.id) === deVolta) : []),
    texto: (item) => `Coletar ${item.tipo}`,
    concluir(j, item) {
      itens = itens.filter((i) => i !== item);
      versao++;
      j.mochila.push({ tipo: item.tipo, coletadoSeg: arredondar(tSeg) });
      fazerSom('coletar', item, RUIDO.coletar, j.id);
      avisar('coleta', item, j.id, { tipo: item.tipo });
    },
  });
  const pegarCapsula = (deVolta) => ({
    tipo: 'capsula',
    duracao: 0,
    alvos: (j) => (temEspaco(j) || j.ar < 100 ? capsulas.filter((c) => (c.de === j.id) === deVolta) : []),
    texto: (_, j) => (temEspaco(j) ? 'Guardar cápsula de ar' : 'Mochila cheia: usar a cápsula agora'),
    concluir(j, capsula) {
      const guarda = temEspaco(j);
      capsulas = capsulas.filter((c) => c !== capsula);
      versao++;
      if (guarda) {
        j.mochila.push({ tipo: 'capsula', coletadoSeg: arredondar(tSeg) });
        avisar('coleta', capsula, j.id, { tipo: 'capsula' });
      } else respirarCapsula(j);
    },
  });

  function respirarCapsula(j) {
    j.ar = Math.min(100, j.ar + AR.capsula);
    contagem.capsulas++;
    avisar('capsula', j, j.id);
  }

  const ACOES = [
    {
      tipo: 'socorrer',
      duracao: CAIDO.socorroSeg,
      alvos: (j) => jogadores.filter((o) => o !== j && o.estado === 'caido'),
      texto: (o) => `Socorrer ${o.nome}`,
      concluir(j, o) {
        o.estado = 'ativo';
        o.restaSeg = 0;
        o.ar = Math.max(o.ar, CAIDO.arMinimoAoLevantar);
        o.saldoSeg = SALDO_DE_MOVIMENTO_SEG;
        contagem.socorros++;
        avisar('socorrido', o, j.id, { quem: o.id });
      },
    },
    {
      tipo: 'dividir',
      duracao: AR.dividirSeg,
      alvos: (j) => (j.ar > AR.dividirMinimoProprio
        ? jogadores.filter((o) => o !== j && o.estado === 'ativo' && !o.noGuincho && !o.naNave
          && o.ar < AR.dividirAmigoAbaixoDe)
        : []),
      texto: (o) => `Dividir ar com ${o.nome}`,
      concluir(j, o) {
        j.ar -= AR.dividir;
        o.ar = Math.min(100, o.ar + AR.dividir);
        contagem.divisoes++;
        avisar('arDividido', o, j.id, { quem: o.id });
      },
    },
    {
      tipo: 'tirarNucleo',
      duracao: NUCLEO.retirarSeg,
      alvos: () => (nucleo.ativo ? [] : [{ id: 'nucleo', x: nucleo.x, z: nucleo.z }]),
      texto: () => 'Tirar o Núcleo',
      concluir(j) {
        nucleo.ativo = true;
        nucleo.tiradoEm = tSeg;
        nucleo.portador = j.id;
        avisar('nucleoSolto', nucleo, j.id);
        seguirPortador(j);
      },
    },
    {
      tipo: 'pegarNucleo',
      duracao: 0,
      alvos: () => (nucleo.ativo && nucleo.portador === null
        ? [{ id: 'nucleo', x: nucleo.x, z: nucleo.z }] : []),
      texto: () => 'Pegar o Núcleo',
      concluir(j) {
        nucleo.portador = j.id;
        seguirPortador(j);
      },
    },
    coletar(false),
    pegarCapsula(false),
    {
      // Um toque: leva quem está na cabine, ou chama a cabine que está na outra ponta.
      tipo: 'cabine',
      duracao: 0,
      alvos: (j) => (guincho.destinoDeDentro !== null || guincho.passageiros.length > 0 || guincho.operador !== null ? [] : [0, 1]
        .filter((ponta) => distancia(j, estacao(ponta)) <= (estaSozinho(j) ? CONFIG.alcanceInteracao : GUINCHO.raioDaCabine))
        .map((ponta) => ({ id: 'cabine', ponta, ...estacao(ponta) }))),
      texto: ({ ponta }) => (guincho.pos !== ponta ? 'Chamar o guincho' : ponta === 0 ? 'Descer de guincho' : 'Subir de guincho'),
      concluir(j, { ponta }) {
        guincho.autor = j.id;
        guincho.destinoDeDentro = guincho.pos === ponta ? 1 - ponta : ponta;
        if (guincho.pos !== ponta) return;
        embarcarNaCabine(jogadores.filter((o) => o === j
          || (o.estado === 'ativo' && !o.noGuincho && distancia(o, estacao(ponta)) <= GUINCHO.raioDaCabine)));
      },
    },
    {
      tipo: 'guincho',
      duracao: Infinity, // vale enquanto segurar; quem move a cabine é passoDoGuincho
      alvos: (j) => (!estaSozinho(j) && (guincho.operador === null || guincho.operador === j.id)
        ? [{ id: 'guincho', ...estacao(0) }] : []),
      texto: () => 'Segurar a alavanca para quem vai na cabine',
    },
    {
      tipo: 'embarcar',
      duracao: NAVE.embarcarSeg,
      alvos: (j) => (motorRestaSeg !== null && distancia(j, NAVE) <= NAVE.raio + FOLGA_DA_RAMPA
        ? [{ id: 'nave', x: j.x, z: j.z }] : []),
      texto: () => 'Entrar na nave',
      concluir(j) {
        Object.assign(j, { naNave: true, x: NAVE.x, z: NAVE.z, postura: 'pe' });
        seguirPortador(j);
        avisar('embarcou', NAVE, j.id);
      },
    },
    {
      tipo: 'recarregar',
      duracao: AR.recargaSeg,
      alvos: (j) => (recargasDaNave > 0 && j.ar < AR.recargaAbaixoDe
        ? [{ id: 'nave', x: NAVE.x, z: NAVE.z }] : []),
      texto: () => 'Recarregar o ar',
      concluir(j) {
        recargasDaNave--;
        versao++;
        j.ar = 100;
        contagem.recargas++;
        avisar('recarga', NAVE, j.id);
      },
    },
    {
      tipo: 'alavanca',
      duracao: NAVE.alavancaSeg,
      alvos: () => (motorRestaSeg === null ? [{ id: 'nave', x: NAVE.x, z: NAVE.z }] : []),
      texto: () => 'Ligar o motor',
      concluir: (j) => ligarMotor(j.id),
    },
    coletar(true),
    pegarCapsula(true),
  ];

  function ligarMotor(autor) {
    if (motorRestaSeg !== null) return;
    motorRestaSeg = NAVE.motorSeg;
    pulsoDoMotor = 0;
    avisar('motorLigou', NAVE, autor);
  }

  function descerDaNave(j) {
    Object.assign(j, { naNave: false, saldoSeg: SALDO_DE_MOVIMENTO_SEG },
      resolverColisao(NAVE.x, NAVE.z + NAVE.raio - 0.5, RAIO_DO_JOGADOR));
    seguirPortador(j);
  }

  function escolherAlvo(j) {
    for (const acao of ACOES) {
      let melhor = null;
      let menor = CONFIG.alcanceInteracao;
      for (const alvo of acao.alvos(j)) {
        const d = distancia(j, alvo);
        if (d > CONFIG.alcanceInteracao) continue;
        // Quem já está no meio de uma ação não troca de alvo por alguns centímetros.
        if (j.progresso > 0 && j.alvo?.tipo === acao.tipo && j.alvo.id === alvo.id) {
          return { acao, alvo };
        }
        if (d <= menor) {
          melhor = alvo;
          menor = d;
        }
      }
      if (melhor) return { acao, alvo: melhor };
    }
    return null;
  }

  function passoDasInteracoes(dt) {
    guincho.operador = porId.get(guincho.operador)?.segurando ? guincho.operador : null;
    let operador = null;
    for (const j of jogadores) {
      const escolha = j.estado === 'ativo' && !j.noGuincho && !j.naNave ? escolherAlvo(j) : null;
      if (!escolha) {
        j.alvo = null;
        j.progresso = 0;
        continue;
      }
      const { acao, alvo } = escolha;
      if (j.alvo?.tipo !== acao.tipo || j.alvo.id !== alvo.id) {
        j.alvo = { tipo: acao.tipo, id: alvo.id, texto: '' };
        j.progresso = 0;
      }
      j.alvo.texto = acao.texto(alvo, j);
      if (!j.segurando) {
        j.progresso = 0;
      } else if (acao.tipo === 'guincho') {
        operador = j.id;
        guincho.operador = j.id;
      } else {
        j.progresso = acao.duracao === 0 ? 1 : j.progresso + dt / acao.duracao;
        if (j.progresso >= 1 - 1e-9) {
          acao.concluir(j, alvo);
          // Precisa soltar e apertar de novo, para não emendar noutra ação sem querer.
          Object.assign(j, { segurando: false, alvo: null, progresso: 0 });
        }
      }
    }
    guincho.operador = operador;
  }

  function passoDosSaltos(dt) {
    for (const j of jogadores) {
      if (j.estado !== 'ativo' || j.noGuincho || j.naNave) {
        j.salto = noChao();
        continue;
      }
      const noArAntes = noAr(j.salto);
      if (!noArAntes) {
        if (tSeg - j.pediuPuloEm > PEDIDO_DE_PULO_SEG || !podePular({ ...j, nucleo: leva(j) })) continue;
        j.pediuPuloEm = -Infinity;
        j.salto = saltar();
      }
      j.salto = passoDoSalto(j.salto, planetaMin, dt);
      if (noAr(j.salto)) continue;
      // A batida no chão soa como um passo de corrida: pular não é um jeito de andar calado.
      fazerSom('passo', j, RUIDO.correndo, j.id);
      avisar('passo', j, j.id, { postura: 'correndo', pulo: true });
    }
  }

  // Guincho

  function sairDaCabine(j) {
    j.noGuincho = false;
    j.saldoSeg = SALDO_DE_MOVIMENTO_SEG;
    Object.assign(j, resolverColisao(j.x, j.z, RAIO_DO_JOGADOR));
    seguirPortador(j);
  }

  /** Não há mais ninguém de pé na partida para ficar na alavanca. */
  function estaSozinho(j) {
    return !jogadores.some((o) => o !== j && o.estado === 'ativo');
  }

  function embarcarNaCabine(quem) {
    guincho.passageiros = quem.map((j) => j.id);
    quem.forEach((j, i) => {
      // Em roda, para ninguém viajar dentro do corpo do outro. Sozinho, vai no meio.
      const giro = (i / quem.length) * Math.PI * 2;
      const raio = quem.length > 1 ? LUGAR_NA_CABINE : 0;
      const naCabine = { x: Math.cos(giro) * raio, z: Math.sin(giro) * raio };
      Object.assign(j, { noGuincho: true, naCabine, alvo: null, progresso: 0, segurando: false });
    });
  }

  function esperandoEm(pos) {
    return jogadores.filter((j) => j.estado === 'ativo' && !j.noGuincho && j.id !== guincho.operador
      && distancia(j, estacao(pos)) <= GUINCHO.raio);
  }

  function destinoDoGuincho() {
    if (guincho.destinoDeDentro !== null) return guincho.destinoDeDentro;
    if (guincho.operador === null) return null;
    const oposta = 1 - guincho.ponta;
    if (guincho.passageiros.length > 0) return oposta;
    const parada = guincho.pos === guincho.ponta;
    if (parada) {
      const embarcam = esperandoEm(guincho.ponta);
      if (embarcam.length > 0) {
        embarcarNaCabine(embarcam);
        return oposta;
      }
    }
    if (esperandoEm(oposta).length > 0) return oposta;
    if (!parada && esperandoEm(guincho.ponta).length > 0) return guincho.ponta;
    return null;
  }

  function passoDoGuincho(dt) {
    const destino = destinoDoGuincho();
    guincho.destino = destino;
    if (destino === null) {
      if (guincho.andando) {
        guincho.andando = false;
        avisar('guinchoParou', estacao(0));
      }
      return;
    }
    if (!guincho.andando) {
      guincho.andando = true;
      guincho.pulso = 0;
      if (guincho.pos === guincho.ponta) contagem.viagensDoGuincho++;
      avisar('guinchoAndou', estacao(0), guincho.operador ?? guincho.autor);
    }

    contagem.guinchoSeg += dt;
    const comAlavanca = guincho.operador !== null;
    const passo = dt / (comAlavanca ? GUINCHO.viagemSeg : GUINCHO.viagemDeDentroSeg);
    const falta = destino - guincho.pos;
    const chegou = Math.abs(falta) <= passo + 1e-9;
    guincho.pos = chegou ? destino : guincho.pos + Math.sign(falta) * passo;
    for (const id of guincho.passageiros) {
      const j = porId.get(id);
      j.x = GUINCHO.x + j.naCabine.x;
      j.z = GUINCHO.zCima + (GUINCHO.zBaixo - GUINCHO.zCima) * guincho.pos + j.naCabine.z;
      seguirPortador(j);
    }

    if (guincho.pulso <= 1e-9) {
      guincho.pulso += PULSO_SEG;
      fazerSom('guincho', estacao(0), comAlavanca ? RUIDO.guincho : RUIDO.guinchoDeDentro, guincho.operador ?? guincho.autor);
    }
    guincho.pulso -= dt;
    if (chegou) {
      guincho.ponta = destino;
      guincho.andando = false;
      guincho.destino = guincho.destinoDeDentro = null;
      for (const id of guincho.passageiros) sairDaCabine(porId.get(id));
      guincho.passageiros = [];
      // Sem isto, a cabine levaria de volta quem acabou de chegar.
      if (comAlavanca) porId.get(guincho.operador).segurando = false;
      avisar('guinchoParou', estacao(destino));
    }
  }

  // Tempo, sons, máquina e fim

  function recalcularTempo() {
    const tempo = calcularTempo(jogadores, nucleo);
    ritmo = tempo.ritmo;
    for (const j of jogadores) Object.assign(j, tempo.porId[j.id]);
  }

  function passoDoTempo(dt) {
    recalcularTempo();
    const antes = planetaMin;
    planetaMin += (ritmo * dt) / 60;
    for (const faltam of AVISOS_DA_MARE_MIN) {
      const limite = CONFIG.mareMin - faltam;
      if (antes < limite && planetaMin >= limite) avisar('mareProxima', null, null, { faltamMin: faltam });
    }

    const presentes = jogadores.filter(conta);
    for (const j of presentes) {
      const camada = camadaEm(j.z);
      if (camada !== j.camada) {
        avisar('mudouCamada', j, j.id, { de: j.camada, para: camada });
        j.camada = camada;
      }
      j.segPorCamada[camada] += dt;
      if (j.estado !== 'ativo' || j.ar <= 0) continue;
      const gasto = Math.min(j.ar, gastoDeAr(j.fator, j.niveis.tanque, dt));
      j.ar = j.ar - gasto < 1e-9 ? 0 : j.ar - gasto;
      j.arGasto += gasto;
    }
    if (presentes.length > 1) {
      const juntos = presentes.every((j) => j.camada === presentes[0].camada);
      contagem[juntos ? 'juntoSeg' : 'separadoSeg'] += dt;
    }
  }

  function passoDosSons(dt) {
    for (const j of jogadores) {
      j.saldoSeg = Math.min(SALDO_DE_MOVIMENTO_SEG, j.saldoSeg + dt);
      const puxada = j.estado === 'ativo' && !j.noGuincho && !j.naNave ? velocidadeDaPuxada(planetaMin, j) : 0;
      j.puxadoM = Math.min(puxada * SALDO_DE_MOVIMENTO_SEG, j.puxadoM + puxada * dt);
      if (j.correuSeg > 0) {
        j.folegoSeg = Math.max(0, j.folegoSeg - j.correuSeg);
        j.correuSeg = 0;
      } else {
        const recupera = (CONFIG.folegoSeg / CONFIG.folegoRecuperaSeg) * FOLGA_DO_FOLEGO * dt;
        j.folegoSeg = Math.min(CONFIG.folegoSeg * FOLGA_DO_FOLEGO, j.folegoSeg + recupera);
      }
      if (j.folegoSeg <= 0) j.cansado = true;
      else if (j.folegoSeg >= FOLEGO_PARA_VOLTAR_A_CORRER_SEG) j.cansado = false;
      while (j.passoSeg >= RUIDO.intervaloPassoSeg) {
        j.passoSeg -= RUIDO.intervaloPassoSeg;
        fazerSom('passo', j, RUIDO_DA_POSTURA[j.postura], j.id);
      }
      while (j.passadaM >= CONFIG.passadaM[j.postura]) {
        j.passadaM -= CONFIG.passadaM[j.postura];
        avisar('passo', j, j.id, { postura: j.postura });
      }
    }

    for (const isca of iscas) {
      if (isca.voaSeg > 1e-9) {
        isca.voaSeg -= dt;
        if (isca.voaSeg <= 1e-9) avisar('isca', isca, isca.autor);
        continue;
      }
      if (isca.pulso <= 1e-9) {
        isca.pulso += ISCA.pulsoSeg;
        fazerSom('isca', isca, RUIDO.isca, isca.autor);
      }
      isca.pulso -= dt;
      isca.restaSeg -= dt;
    }
    iscas = iscas.filter((i) => i.restaSeg > 1e-9);

    if (motorRestaSeg !== null) {
      if (pulsoDoMotor <= 1e-9) {
        pulsoDoMotor += PULSO_SEG;
        fazerSom('motor', NAVE, RUIDO.motor);
      }
      pulsoDoMotor -= dt;
    }

    const fome = multiplicadorDaFome(planetaMin);
    const ouvinte = maquina.estado();
    let maior = 0;
    for (const som of maquinaVoltaEm === null ? sons : []) {
      maquina.ouvir(som);
      const sobra = som.alcance * fome - distancia(som, ouvinte);
      if (sobra >= maior) {
        maior = sobra;
        ultimoSom = som;
      }
    }
    sons = [];
  }

  /** Um aviso por barulho, e não um por passo dado. */
  function avisarQueOuviu({ tipo, autor }) {
    const chave = `${tipo}/${autor}`;
    if (tSeg - (ouvidos.get(chave) ?? -Infinity) >= AVISO_DE_SOM_SEG) {
      avisar('maquinaOuviu', maquina.estado(), autor, { som: tipo });
    }
    ouvidos.set(chave, tSeg);
  }

  // Morte e chegada dos monstros

  /** Um ponto longe de todos, fora da vista e da nave. Se nenhum serve, o mais longe que apareceu. */
  function sortearNascimento(longe, zMin, zMax, raio) {
    const presentes = jogadores.filter((j) => conta(j) || j.estado === 'ausente');
    let melhor = null;
    let maior = -Infinity;
    for (let i = 0; i < NASCE.tentativas; i++) {
      const ponto = resolverColisao(
        (sorteio() * 2 - 1) * (CONFIG.vale.meiaLargura - raio), zMin + sorteio() * (zMax - zMin), raio,
      );
      if (distancia(ponto, NAVE) < NASCE.longeDaNave) continue;
      const perto = Math.min(...presentes.map((j) => distancia(j, ponto)));
      const aVista = presentes.some((j) => {
        if (distancia(j, ponto) > NASCE.longeDaVista) return false;
        const { x, z } = direcao(j.rotY);
        const d = distancia(j, ponto) || 1;
        return ((ponto.x - j.x) * x + (ponto.z - j.z) * z) / d > Math.cos(NASCE.visao);
      });
      if (perto >= longe && !aVista) return ponto;
      if (perto > maior) {
        maior = perto;
        melhor = ponto;
      }
    }
    return melhor;
  }

  function deixarCorpo(tipo, id, { x, z, rotY }, autor) {
    corpos.push({ id, tipo, x: arredondar(x), z: arredondar(z), rotY: arredondar(rotY), em: arredondar(tSeg) });
    if (corpos.length > CONFIG.corposMax) {
      const longe = corpos.findIndex((c) => jogadores.every((j) => distancia(j, c) > CORPO_SOME_A));
      corpos.splice(Math.max(0, longe), 1);
    }
    versao++;
    avisar('monstroMorreu', { x, z }, autor, { tipo, id });
  }

  function ferirMaquina(autor, dano) {
    vidaDaMaquina -= dano;
    // Só o peso de um acerto inteiro a abala: uma bala leve sozinha não.
    pancada += dano;
    if (pancada >= 1 - 1e-9) {
      pancada = 0;
      maquina.acertar();
    }
    if (vidaDaMaquina > 1e-9) return;
    contagem.maquinasMortas++;
    maquinaVoltaEm = tSeg + CONFIG.maquina.renasceSeg;
    deixarCorpo('maquina', `m${proximoId++}`, maquina.estado(), autor);
  }

  function ferirSifao(alvo, autor, dano) {
    alvo.vida -= dano;
    alvo.bicho.acertar();
    if (alvo.vida > 1e-9) return;
    contagem.sifoesMortos++;
    sifoes = sifoes.filter((s) => s !== alvo);
    nascimentos.push(tSeg + SIFAO.renasceSeg);
    deixarCorpo('sifao', alvo.id, alvo.bicho.estado(), autor);
  }

  // Tiros

  const podeAtirar = (j) => j.estado === 'ativo' && !leva(j) && !j.naNave && !j.armaGuardada && j.municao > 0;

  function soltarBala(j, rotY, rotX) {
    j.municao--;
    const { dispersao, dano } = armaDe(j.arma);
    const maior = dispersao[j.mirando ? 'mirando' : 'cintura'];
    if (maior > 0) {
      const foge = Math.sqrt(sorteado.aleatorioDaMira()) * maior;
      const giro = sorteado.aleatorioDaMira() * Math.PI * 2;
      rotY += Math.cos(giro) * foge;
      rotX += Math.sin(giro) * foge;
    }
    avisar('tiro', j, j.id, { rotY, rotX, arma: j.arma });

    const plano = direcao(rotY);
    const reto = Math.cos(rotX);
    const dir = { x: plano.x * reto, y: Math.sin(rotX), z: plano.z * reto };
    /** Metros até o ponto mais perto do alvo, ou null se o tiro não o toca. */
    const ateOnde = (alvo, centro, raio) => {
      const ate = {
        x: alvo.x - j.x,
        y: altura(alvo.z) + centro - altura(j.z) - j.salto.y - OLHOS[j.postura],
        z: alvo.z - j.z,
      };
      const ao = ate.x * dir.x + ate.y * dir.y + ate.z * dir.z;
      const erro = Math.hypot(ate.x - dir.x * ao, ate.y - dir.y * ao, ate.z - dir.z * ao);
      return ao < 0 || ao > ARMA.alcance || erro > raio ? null : ao;
    };
    const naMira = sifoes.map((sifao) => ({ sifao, lugar: sifao.bicho.estado(), raio: SIFAO.raioCorpo, centro: SIFAO.centro }));
    if (maquinaVoltaEm === null) {
      naMira.push({ sifao: null, lugar: maquina.estado(), raio: CONFIG.maquina.raioCorpo, centro: CENTRO_DA_MAQUINA });
    }
    const tocado = naMira
      .map((a) => ({ ...a, ao: ateOnde(a.lugar, a.centro, a.raio) }))
      .filter(({ ao }) => ao !== null)
      .sort((a, b) => a.ao - b.ao)[0];
    if (!tocado) return;
    const caminho = { x: dir.x * tocado.ao, z: dir.z * tocado.ao };
    if (TRONCOS.some((t) => entradaNoCirculo(j, caminho, t, t.raio) !== null)) return;
    avisar('acerto', tocado.lugar, j.id, { tipo: tocado.sifao ? 'sifao' : 'maquina', id: tocado.sifao?.id, arma: j.arma });
    if (tocado.sifao) ferirSifao(tocado.sifao, j.id, dano.sifao);
    else ferirMaquina(j.id, dano.maquina);
  }

  function passoDasRajadas() {
    for (const j of jogadores) {
      if (j.rajada.faltam <= 0 || tSeg < j.rajada.proximoEm - 1e-9) continue;
      if (!podeAtirar(j)) {
        j.rajada.faltam = 0;
        continue;
      }
      j.rajada.faltam--;
      j.rajada.proximoEm += armaDe(j.arma).intervaloSeg;
      soltarBala(j, j.rotY, j.rotX);
    }
  }

  function passoDosNascimentos() {
    if (maquinaVoltaEm !== null && tSeg >= maquinaVoltaEm) {
      const { maquina: M } = CONFIG;
      const ponto = sortearNascimento(M.nasceLonge, M.ronda.zMin, CONFIG.vale.zMax, M.raioCorpo);
      maquina = criarMaquina({ aleatorio: sorteado.aleatorioDaMaquina });
      maquina.posicionar?.(ponto.x, ponto.z);
      vidaDaMaquina = VIDA_DA_MAQUINA;
      pancada = 0;
      maquinaVoltaEm = null;
      avisar('maquinaChegou', maquina.estado());
    }
    const chegam = nascimentos.filter((em) => em <= tSeg);
    if (chegam.length === 0) return;
    nascimentos = nascimentos.filter((em) => em > tSeg);
    for (const _ of chegam) {
      if (sifoesNascidos >= SIFAO.total[inscritos.length - 1]) break;
      sifoesNascidos++;
      const ponto = sortearNascimento(SIFAO.nasceLonge, SIFAO.zMin, SIFAO.zMax, SIFAO.raioCorpo);
      sifoes.push({ id: `s${proximoId++}`, bicho: criarSifao({ ...ponto, aleatorio: sorteio }), vida: SIFAO.vida });
    }
  }

  function passoDosSifoes(dt) {
    const aoAlcance = jogadores.filter((j) => j.estado === 'ativo' && !j.noGuincho && !j.naNave);
    for (const { id, bicho } of sifoes) {
      const { sugando, ar, comecou } = bicho.passo(dt, aoAlcance);
      if (sugando === null) continue;
      const j = porId.get(sugando);
      j.ar = Math.max(0, j.ar - ar);
      contagem.arSugado += ar;
      if (comecou) avisar('sifaoSuga', bicho.estado(), sugando, { id });
    }
  }

  function passoDaMaquina(dt) {
    if (maquinaVoltaEm !== null) return [];
    const visiveis = jogadores
      .filter((j) => !j.noGuincho && !j.naNave) // na cabine, ninguém é atacado
      .map(({ id, x, z, estado }) => ({ id, x, z, estado }));
    const { derrubados, ouviu } = maquina.passo(dt, { jogadores: visiveis, planetaMin });
    if (ouviu) avisarQueOuviu(ouviu);
    const agora = maquina.estado();
    if (agora.estado !== estadoDaMaquina) {
      estadoDaMaquina = agora.estado;
      avisar('maquinaEstado', agora, null, { estado: agora.estado });
      if (agora.estado === 'atordoada') avisar('atordoada', agora);
    }
    return derrubados;
  }

  function passoDasQuedas(dt, derrubados) {
    const jaCaidos = new Set(jogadores.filter((j) => j.estado === 'caido'));
    for (const id of derrubados) {
      const j = porId.get(id);
      if (j?.estado === 'ativo' && !j.noGuincho) cair(j, 'maquina');
    }
    for (const j of jogadores) {
      if (j.estado === 'ativo') {
        if (j.ar > 0) {
          j.restaSeg = 0;
        } else if (j.restaSeg === 0) {
          j.restaSeg = AR.semArSeg;
        } else {
          j.restaSeg = Math.max(0, j.restaSeg - dt);
          if (j.restaSeg <= 1e-9) cair(j, 'ar');
        }
      } else if (jaCaidos.has(j) || j.estado === 'ausente') {
        j.restaSeg -= dt;
        if (j.restaSeg <= 1e-9) morrer(j);
      }
    }
  }

  function terminar(motivo) {
    const saiu = motivo === 'decolagem';
    const nucleoExtraido = saiu && nucleo.ativo && dentroDaNave(nucleo);
    for (const j of jogadores) {
      j.estado = saiu && conta(j) && dentroDaNave(j) ? 'extraido' : 'perdido';
      Object.assign(j, { alvo: null, progresso: 0, segurando: false, restaSeg: 0 });
    }
    if (saiu) avisar('decolou', NAVE);

    const valorDaMochila = (j) => j.mochila.reduce((soma, { tipo }) => soma + ITENS[tipo].valor, 0);
    // Os tiros e iscas de sempre são gastos primeiro; o que sobrar até o comprado é extra.
    const extrasQueSobraram = (j) =>
      Math.min(Math.floor(j.municao / armaDe(j.arma).carga), j.extras.municao) + Math.min(j.iscas, j.extras.iscas);

    resultado = {
      partidaId,
      motivo,
      duracaoSeg: arredondar(tSeg),
      planetaMin: arredondar(planetaMin),
      nucleoExtraido,
      jogadores: jogadores.map((j) => {
        const extraido = j.estado === 'extraido';
        return {
          id: j.id,
          nome: j.nome,
          extraido,
          ganho: extraido ? valorDaMochila(j) + (nucleoExtraido ? NUCLEO.valor : 0) : 0,
          extrasDevolvidos: extraido ? extrasQueSobraram(j) * PERFIL.compraExtra : 0,
          segPorCamada: Object.fromEntries(
            Object.entries(j.segPorCamada).map(([camada, seg]) => [camada, arredondar(seg)]),
          ),
          arGasto: arredondar(j.arGasto),
        };
      }),
    };
  }

  /** Quem não decolou está perdido, mas ainda vê o fim. As mãos soltam tudo, e a caçada para. */
  function comecarColapso() {
    colapsoRestaSeg = CONFIG.colapsoSeg;
    planetaMin = CONFIG.mareMin;
    for (const j of jogadores) Object.assign(j, { segurando: false, alvo: null, progresso: 0, mirando: false, postura: 'pe' });
    avisar('mareChegou');
  }

  function passoDoColapso(dt) {
    colapsoRestaSeg = Math.max(0, colapsoRestaSeg - dt);
    if (colapsoRestaSeg <= 1e-9) terminar('mare');
  }

  function passoDoFim(dt) {
    if (motorRestaSeg !== null) {
      // Com todos os vivos a bordo, não há por que esperar o motor inteiro.
      const vivos = jogadores.filter((j) => conta(j) || j.estado === 'ausente');
      if (vivos.some((j) => j.naNave) && vivos.every((j) => j.naNave || (j.estado === 'caido' && dentroDaNave(j)))) {
        motorRestaSeg = Math.min(motorRestaSeg, NAVE.todosABordoSeg);
      }
      motorRestaSeg = Math.max(0, motorRestaSeg - dt);
      if (motorRestaSeg <= 1e-9) return terminar('decolagem');
    }
    if (planetaMin >= CONFIG.mareMin - 1e-9) return comecarColapso();
    const alguem = jogadores.some((j) => j.estado === 'ativo' || j.estado === 'ausente');
    if (!alguem) terminar('todos-perdidos');
  }

  recalcularTempo();

  return {
    mover,

    interagir(id, segurando) {
      const j = jogando(id);
      if (!j || j.naNave) return;
      if (j.noGuincho) {
        // Parou no meio do caminho: quem está na cabine faz ela seguir.
        if (segurando && guincho.destino === null) Object.assign(guincho, { destinoDeDentro: 1 - guincho.ponta, autor: id });
        return;
      }
      j.segurando = segurando;
      if (!segurando) j.progresso = 0;
    },

    /** G: desce da nave, sai da cabine ou larga o Núcleo 1 m à frente. */
    largar(id) {
      const j = jogando(id);
      if (!j) return;
      if (j.naNave) {
        descerDaNave(j);
      } else if (j.noGuincho) {
        guincho.passageiros = guincho.passageiros.filter((outro) => outro !== id);
        sairDaCabine(j);
      } else if (leva(j)) {
        const frente = direcao(j.rotY);
        largarNucleo(j, resolverColisao(j.x + frente.x, j.z + frente.z, RAIO_DO_JOGADOR));
      }
    },

    /** Põe no chão, 1 m à frente, um item desse tipo; quem passar pode pegar. */
    largarItem(id, tipo) {
      const j = jogando(id);
      if (!j || j.noGuincho || j.naNave) return;
      const i = j.mochila.findLastIndex((item) => item.tipo === tipo);
      if (i < 0) return;
      j.mochila.splice(i, 1);
      // Um leque à frente, para as coisas não caírem umas dentro das outras.
      const { x, z } = direcao(j.rotY + ((proximoId % 5) - 2) * 0.3);
      const lugar = resolverColisao(j.x + x, j.z + z, RAIO_DO_JOGADOR);
      porNoChao(tipo, lugar, id);
      avisar('largouItem', lugar, id, { tipo });
    },

    /** R: respira uma cápsula guardada na mochila. */
    usarCapsula(id) {
      const j = jogando(id);
      const i = j ? j.mochila.findIndex(({ tipo }) => tipo === 'capsula') : -1;
      if (i < 0 || j.ar >= 100) return;
      j.mochila.splice(i, 1);
      respirarCapsula(j);
    },

    /** F: guardar é na hora; para atirar depois de sacar, espera um instante. */
    guardarArma(id, guardada) {
      const j = jogando(id);
      if (!j || j.armaGuardada === guardada) return;
      j.armaGuardada = guardada;
      if (guardada) j.mirando = false;
      if (!guardada) j.atirouEm = Math.max(j.atirouEm, tSeg + ARMA.sacarSeg - armaDe(j.arma).cadenciaSeg);
    },

    pular(id) {
      const j = jogando(id);
      if (j) j.pediuPuloEm = tSeg;
    },

    /** Um disparo: um tiro, ou uma rajada que continua sozinha para onde a pessoa estiver olhando. */
    atirar(id, { rotY, rotX }) {
      const j = jogando(id);
      if (!j) return;
      const { cadenciaSeg, rajada, intervaloSeg, ruido } = armaDe(j.arma);
      // Um passo de folga, porque a mensagem pode chegar adiantada em relação à anterior.
      if (tSeg - j.atirouEm < cadenciaSeg - 1 / CONFIG.tickHz - 1e-9 || !podeAtirar(j)) return;
      j.atirouEm = tSeg;
      j.rajada = { faltam: rajada - 1, proximoEm: tSeg + intervaloSeg };
      fazerSom('tiro', j, ruido, id); // a rajada inteira é um barulho só, e mais longo
      soltarBala(j, rotY, rotX);
    },

    /** Botão direito: anda devagar e atira reto. */
    mirar(id, mirando) {
      const j = jogando(id);
      if (j) j.mirando = mirando && !leva(j) && !j.naNave && !j.armaGuardada;
    },

    /** Voa em arco a partir da mão e só faz barulho depois de cair. */
    lancarIsca(id, { rotY, rotX }) {
      const j = jogando(id);
      if (!j || leva(j) || j.naNave || j.iscas <= 0) return;
      j.iscas--;
      const mao = { x: j.x, y: altura(j.z) + j.salto.y + OLHOS[j.postura], z: j.z };
      const { pontos, seg } = arremessar(mao, rotY, rotX);
      const { x, z } = pontos.at(-1);
      iscas.push({ id: `l${proximoId++}`, x, z, voaSeg: seg, restaSeg: ISCA.duracaoSeg, pulso: 0, autor: id });
      avisar('iscaLancada', j, id, { rotY, rotX, y: arredondar(mao.y) });
    },

    acenar(id) {
      const j = jogando(id);
      if (j) avisar('aceno', j, id);
    },

    ausentar(id) {
      const j = porId.get(id);
      if (resultado || !j || !conta(j)) return;
      pararDeAgir(j);
      j.antesDeSair = { estado: j.estado, restaSeg: j.restaSeg };
      j.estado = 'ausente';
      j.restaSeg = CONFIG.ausenteSeg;
    },

    /** Só traz de volta quem está ausente: quem morreu continua morto. */
    voltar(id) {
      const j = porId.get(id);
      if (resultado || j?.estado !== 'ausente') return;
      Object.assign(j, j.antesDeSair, { antesDeSair: null, saldoSeg: SALDO_DE_MOVIMENTO_SEG });
    },

    passo(dt) {
      if (resultado) return;
      seq++;
      tSeg += dt;
      if (colapsoRestaSeg !== null) return passoDoColapso(dt);
      passoDoTempo(dt);
      passoDasInteracoes(dt);
      passoDosSaltos(dt);
      passoDasRajadas();
      passoDoGuincho(dt);
      passoDosSons(dt);
      passoDosNascimentos();
      passoDosSifoes(dt);
      const derrubados = passoDaMaquina(dt);
      passoDasQuedas(dt, derrubados);
      passoDoFim(dt);
    },

    /** @returns {Estado} */
    estado() {
      return {
        seq,
        tSeg: arredondar(tSeg),
        planetaMin: arredondar(planetaMin),
        ritmo,
        motorRestaSeg: motorRestaSeg === null ? null : arredondar(motorRestaSeg),
        colapsoRestaSeg: colapsoRestaSeg === null ? null : arredondar(colapsoRestaSeg),
        jogadores: jogadores.map((j) => ({
          id: j.id,
          nome: j.nome,
          cor: j.cor,
          x: arredondar(j.x),
          z: arredondar(j.z),
          rotY: arredondar(j.rotY),
          rotX: arredondar(j.rotX),
          postura: j.postura,
          salto: arredondar(j.salto.y),
          camada: j.camada,
          ritmo: j.ritmo,
          fator: j.fator,
          ar: arredondar(j.ar),
          estado: j.estado,
          restaSeg: arredondar(j.restaSeg),
          mochila: j.mochila.map(({ tipo }) => tipo),
          espacos: j.espacos,
          municao: j.municao,
          iscas: j.iscas,
          arma: j.arma,
          armaGuardada: j.armaGuardada,
          mirando: j.mirando,
          nucleo: leva(j),
          noGuincho: j.noGuincho,
          naNave: j.naNave,
          alvo: j.alvo && { ...j.alvo },
          progresso: arredondar(j.progresso),
        })),
        maquina: maquinaVoltaEm === null
          ? { ...maquina.estado(), ...(colapsoRestaSeg !== null && { estado: 'vagar' }), vida: arredondar(Math.max(0, vidaDaMaquina) / VIDA_DA_MAQUINA) }
          : { ...maquina.estado(), estado: 'morta', vida: 0 },
        sifoes: sifoes.map(({ id, bicho }) => ({ id, ...bicho.estado(), ...(colapsoRestaSeg !== null && { estado: 'vagar' }) })),
        guincho: {
          pos: arredondar(guincho.pos), operador: guincho.operador, passageiros: [...guincho.passageiros],
          destino: guincho.destino,
        },
        nucleo: {
          x: arredondar(nucleo.x), z: arredondar(nucleo.z), ativo: nucleo.ativo, portador: nucleo.portador,
        },
        iscas: iscas.filter(({ voaSeg }) => voaSeg <= 1e-9).map(({ id, x, z, restaSeg }) => ({
          id, x: arredondar(x), z: arredondar(z), restaSeg: arredondar(restaSeg),
        })),
      };
    },

    /** @returns {import('../shared/contratos.js').Mundo} */
    mundo() {
      return { versao, itens: [...itens], capsulas: [...capsulas], corpos: [...corpos], recargasDaNave };
    },

    /** @returns {import('../shared/contratos.js').Evento[]} */
    drenarEventos() {
      const novos = eventos;
      eventos = [];
      return novos;
    },

    resultado: () => resultado,

    /** Dados do registro, sem nomes nem ids: cada pessoa é a sua cor, de 0 a 3. */
    resumo() {
      const { juntoSeg, separadoSeg, viagensDoGuincho, guinchoSeg, arSugado, ...resto } = contagem;
      return {
        semente,
        cores: jogadores.map((j) => j.cor), // na ordem de Resultado.jogadores
        grupo: { juntoSeg: arredondar(juntoSeg), separadoSeg: arredondar(separadoSeg) },
        guincho: { viagens: viagensDoGuincho, seg: arredondar(guinchoSeg) },
        ...resto,
        arSugado: arredondar(arSugado),
        nucleoTiradoSeg: nucleo.tiradoEm === null ? null : arredondar(nucleo.tiradoEm),
        itensExtraidos: jogadores
          .filter((j) => j.estado === 'extraido')
          .flatMap((j) => j.mochila.map((item) => ({ ...item, jogador: j.cor }))),
      };
    },

    /**
     * Atalhos de teste. `arg.id` escolhe a pessoa:
     * 'camada' `{ id, camada }`, 'ar' `{ id }`, 'maquina' `{ x, z }` ou `{ id }` (a 30 m),
     * 'sifao' igual (a 14 m), 'motor', 'mare' `{ faltaSeg }` (com o planeta em ×1).
     */
    depurar(cmd, arg) {
      if (resultado || colapsoRestaSeg !== null) return;
      const j = porId.get(arg?.id);
      if (cmd === 'camada' && j) {
        const camada = CONFIG.camadas.find(({ nome }) => nome === arg.camada);
        if (!camada) return;
        if (j.noGuincho || j.naNave) this.largar(j.id);
        const z = Math.max(camada.zMin, NAVE.z) + 10;
        Object.assign(j, { x: centroDaTrilha(z), z });
        seguirPortador(j);
      } else if (cmd === 'ar' && j) {
        j.ar = 100;
      } else if (cmd === 'maquina') {
        const lugar = j ? { x: 0, z: j.z + (j.z + 30 <= CONFIG.vale.zMax ? 30 : -30) } : arg;
        if (!Number.isFinite(lugar?.x) || !Number.isFinite(lugar?.z)) return;
        const livre = resolverColisao(lugar.x, lugar.z, CONFIG.maquina.raioCorpo);
        maquina.posicionar?.(livre.x, livre.z);
      } else if (cmd === 'sifao') {
        const lugar = j ? { x: j.x, z: j.z + (j.z + 14 <= CONFIG.vale.zMax ? 14 : -14) } : arg;
        if (Number.isFinite(lugar?.x) && Number.isFinite(lugar?.z)) sifoes[0]?.bicho.posicionar(lugar.x, lugar.z);
      } else if (cmd === 'motor') {
        ligarMotor(null);
      } else if (cmd === 'mare' && Number.isFinite(arg?.faltaSeg)) {
        planetaMin = Math.max(planetaMin, CONFIG.mareMin - arg.faltaSeg / 60);
      }
    },
  };
}
