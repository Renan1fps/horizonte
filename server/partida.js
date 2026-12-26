// As regras da expedição, sem rede, sem relógio do sistema e sem sorteio fora da semente.
//
// Direção do olhar, igual à câmera do Three.js: com rotY 0 olha para -Z (a nave), e com rotY π
// olha para +Z (o Fundo). rotX positivo olha para cima.
import { CABANAS, MEDIDAS, cobertoPor } from '../shared/cabanas.js';
import { CONFIG } from '../shared/config.js';
import { noAr, noChao, passoDoSalto, pisar, podePular, saltar } from '../shared/pulo.js';
import { AVISOS_DA_MARE_MIN, calcularTempo, camadaEm, gastoDeAr, multiplicadorDaFome } from '../shared/tempo.js';
import {
  OBSTACULOS, altura, centroDaTrilha, espalhar, gerador, resolverColisao,
} from '../shared/terreno.js';
import { arremessar } from '../shared/arremesso.js';
import { velocidadeDaPuxada } from '../shared/puxada.js';
import { armaCom, validarAparencia, validarArma, validarPecas } from '../shared/economia.js';
import { descreverMissao, medirMissao } from '../shared/missoes.js';
import { criarMaquina as criarMaquinaPadrao } from './maquina.js';
import { criarBatedor } from './batedor.js';
import { apontar } from './marcas.js';
import { SURPRESAS as SURPRESAS_QUE_HA, criarSurpresa } from './surpresa.js';
import { criarSifao } from './sifao.js';

/** @typedef {import('../shared/contratos.js').Estado} Estado */
/** @typedef {import('../shared/contratos.js').Resultado} Resultado */

const {
  ar: AR, arma: ARMA, marca: MARCA, batedor: BATEDOR, caido: CAIDO, guincho: GUINCHO, isca: ISCA, itens: ITENS, municoes: MUNICOES, respiro: RESPIRO, nave: NAVE,
  nucleo: NUCLEO, surpresas: SURPRESAS, perfil: PERFIL, ruido: RUIDO, sifao: SIFAO, soltos: SOLTOS, velocidade: VELOCIDADE,
} = CONFIG;

const RAIO_DO_JOGADOR = 0.4;
const FOLGA_DA_POSICAO = 0.01; // diferença aceita entre a posição enviada e a colisão do servidor
const SALDO_DE_MOVIMENTO_SEG = 1; // quanto movimento atrasado pode chegar de uma vez
const PEDIDO_DE_PULO_SEG = 0.2; // quem aperta um instante antes de tocar o chão pula ao tocar
const LUGAR_NA_CABINE = 0.65; // m do centro, com mais de uma pessoa
const PULSO_SEG = 1; // guincho e motor
const OLHOS = { pe: 1.65, correndo: 1.65, agachado: 1.05 };
const CENTRO_DA_MAQUINA = 1.5; // altura do meio do corpo, para a mira
const NASCE = { tentativas: 80, longeDaNave: 60, longeDaVista: 130, visao: 1 }; // metros, e rad para cada lado do olhar
const TRECHOS = 6; // do vale, para os sifões
const CORPO_SOME_A = 60; // m de todos, só se os corpos passarem do limite
const CAPSULAS_POR_CAMADA = { Crista: 1, Fundo: 2 }; // o resto fica na Mata
const AVISO_DE_SOM_SEG = 5; // sem ouvir esse barulho por este tempo, o próximo avisa de novo

/** Até onde se ouve um passo. `quantos` é o tamanho do grupo na partida, que não muda até o fim. */
const ruidoDaPostura = (quantos) => ({
  agachado: RUIDO.agachado, pe: RUIDO.andando[quantos - 1], correndo: RUIDO.correndo,
});

const distancia = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const dentroDaNave = (p) => distancia(p, NAVE) <= NAVE.raio;
const FOLGA_DA_RAMPA = 2.5; // a rampa sai do raio da nave: dá para entrar já no pé dela
const arredondar = (n) => Math.round(n * 1000) / 1000;
/** Metros da marca acima do meio de cada coisa. */
const ACIMA = { maquina: 2, sifao: 1.1, batedor: 1.6, cristal: 1, cabana: 0.8, chao: 0.3 };
const ACIMA_DO_RESTO = 0.6;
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

/** Um ponto em cada pedaço do vale, para nunca faltarem num trecho nem se juntarem noutro. */
function espalharPorFaixas(novaSemente, quantos, zMin, zMax) {
  const faixa = (zMax - zMin) / quantos;
  return Array.from({ length: quantos }, (_, i) => espalhar(novaSemente(), 1, zMin + i * faixa, zMin + (i + 1) * faixa)[0]);
}

function sortearMundo(semente, quantos, agulhas) {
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
    municoes: espalharPorFaixas(novaSemente, MUNICOES.pontos[quantos - 1] - MUNICOES.menosPorAgulha[quantos - 1] * agulhas, MUNICOES.zMin, MUNICOES.zMax).map((p, i) => ({ id: `b${i}`, ...p })),
  };
}

/**
 * @param {{partidaId:string, semente:number, missao?:string|null,
 *   jogadores:{id:string,nome:string,cor:number,aparencia?:import('../shared/contratos.js').Aparencia,equipamento:import('../shared/contratos.js').Equipamento}[]}} opcoes
 * @param {{criarMaquina?: typeof criarMaquinaPadrao, sifoes?: number, batedores?: number, surpresa?: {tipo:string|null, emSeg?:number}}} [trocas] só em teste
 */
export function criarPartida(
  { partidaId, semente, jogadores: inscritos, missao: missaoId = null },
  { criarMaquina = criarMaquinaPadrao, sifoes: quantosSifoes, batedores: quantosBatedores, surpresa: trocaDeSurpresa } = {},
) {
  const sorteado = sortearMundo(semente, inscritos.length, inscritos.filter(({ equipamento }) => equipamento.arma === 'agulha').length);
  let { itens, capsulas, municoes } = sorteado;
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
  const missao = descreverMissao(missaoId, inscritos.length);
  let missaoEstado = null;
  const missaoAvisou = new Set();
  let marcas = []; // { quem, tipo, alvo, x, y, z, restaSeg }, uma por pessoa
  let sons = [];
  let iscas = [];

  const sorteio = sorteado.aleatorioDosMonstros;
  const VIDA_DA_MAQUINA = CONFIG.maquina.vida[inscritos.length - 1];
  let vidaDaMaquina = VIDA_DA_MAQUINA;
  let pancada = 0; // dano que ainda não somou um acerto inteiro, para o atordoamento
  let maquinaVoltaEm = null; // tSeg em que chega outra, enquanto a última está morta
  let sifoes = []; // { id, bicho, vida }
  const deTantoATanto = ([min, max]) => min + Math.floor(sorteio() * (max - min + 1));
  const totalDeSifoes = deTantoATanto(SIFAO.total[inscritos.length - 1]);
  let nascimentos = Array(quantosSifoes ?? deTantoATanto(SIFAO.vivos[inscritos.length - 1])).fill(0); // tSeg em que cada sifão que falta chega
  let sifoesNascidos = 0;
  let batedores = []; // { id, bicho, vida }
  let batedoresNascidos = 0;
  let batedoresEm = Array(quantosBatedores ?? BATEDOR.vivos[inscritos.length - 1]).fill(0); // tSeg em que cada um que falta chega
  let corpos = []; // { id, tipo, x, z, rotY, em }

  let surpresa = criarSurpresa({ aleatorio: gerador((semente ^ 0x5bd1e995) >>> 0), ...trocaDeSurpresa });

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
    maquinasMortas: 0, sifoesMortos: 0, batedoresMortos: 0, denuncias: 0, arSugado: 0, municoes: 0,
  };

  const jogadores = inscritos.map(({ id, nome, cor, aparencia, equipamento: { niveis, extras, arma: escolhida, pecas } }, i) => {
    const arma = validarArma(escolhida);
    const pecasNaArma = armaCom(arma, pecas);
    return {
    id,
    nome,
    cor,
    aparencia: validarAparencia(aparencia),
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
    arma,
    pecas: validarPecas(pecas),
    pecasNaArma, // os números da arma dela
    municao: pecasNaArma.pente, // o que está no pente
    reserva: pecasNaArma.municao - pecasNaArma.pente + pecasNaArma.porColdre * niveis.coldre + pecasNaArma.porExtra * extras.municao,
    recarregaSeg: null, // quanto falta para o pente novo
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
    passoSeg: 0,
    passadaM: 0,
    atirouEm: -Infinity,
    marcouEm: -Infinity,
    gatilho: false, // a arma automática continua atirando
    fezBarulhoEm: -Infinity, // o do tiro
    segPorCamada: { Crista: 0, Mata: 0, Fundo: 0 },
    arGasto: 0,
    };
  });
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
    sons.push({ x, z, alcance: alcance * (surpresa.agora('tempestade') ? SURPRESAS.tempestade.somMult : 1), tipo, autor });
  }

  // Movimento

  function posturaEfetiva(j, postura) {
    const podeCorrer = j.ar > 0 && !leva(j) && !j.mirando;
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
    const livre = resolverColisao(x, z, RAIO_DO_JOGADOR, altura(j.z) + j.salto.y);

    j.saldoSeg -= custoSeg;
    j.puxadoM = 0;
    // Medir pela distância não depende de quantas mensagens chegam em cada passo do servidor.
    if (!noAr(j.salto)) {
      j.passoSeg += andou / velocidade;
      j.passadaM += andou;
    }
    j.salto = pisar(j.salto, j, livre);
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
    Object.assign(j, { segurando: false, alvo: null, progresso: 0, mirando: false, gatilho: false, recarregaSeg: null });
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
    return coisa.id;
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
      tipo: 'municao',
      duracao: 0,
      alvos: () => municoes,
      texto: (_, j) => `Pegar munição (+${j.pecasNaArma.porPonto})`,
      concluir(j, ponto) {
        municoes = municoes.filter((b) => b !== ponto);
        versao++;
        j.reserva += j.pecasNaArma.porPonto;
        contagem.municoes++;
        fazerSom('coletar', ponto, RUIDO.coletar, j.id);
        avisar('municao', ponto, j.id, { quantas: j.pecasNaArma.porPonto });
        if (j.municao === 0) comecarRecarga(j);
      },
    },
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
        j.salto = noChao(j.noGuincho || j.naNave ? 0 : j.salto.piso);
        continue;
      }
      const noArAntes = noAr(j.salto);
      if (!noArAntes) {
        if (tSeg - j.pediuPuloEm > PEDIDO_DE_PULO_SEG || !podePular({ ...j, nucleo: leva(j) })) continue;
        j.pediuPuloEm = -Infinity;
        j.salto = saltar(j.salto.piso);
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

  /** Na tempestade, sem teto: nem cabana, nem cabine, nem nave. */
  const aoRelento = (j) => surpresa.agora('tempestade') && !j.noGuincho && !dentroDaNave(j) && cobertoPor(j.x, j.z) === null;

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
      const gasto = Math.min(j.ar, gastoDeAr(j.fator, j.niveis.tanque, dt) * (aoRelento(j) ? SURPRESAS.tempestade.arMult : 1));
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
  function sortearNascimento(longe, zMin, zMax, raio, exige = false) {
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
        // No começo ninguém viu nada ainda, e a neblina cobre quem está a `longe`.
        if (tSeg < 1 || distancia(j, ponto) > NASCE.longeDaVista) return false;
        const { x, z } = direcao(j.rotY);
        const d = distancia(j, ponto) || 1;
        return ((ponto.x - j.x) * x + (ponto.z - j.z) * z) / d > Math.cos(NASCE.visao);
      });
      if (perto >= longe && !aVista) return ponto;
      if (!exige && perto > maior) {
        maior = perto;
        melhor = ponto;
      }
    }
    return melhor;
  }

  /** Onde os bichos podem estar agora: no começo, só mais para baixo. */
  const daqui = (zMin) => (tSeg < RESPIRO.seg ? Math.max(RESPIRO.zMin, zMin) : zMin);

  /** No pedaço do vale com menos sifões, se ele estiver longe de todos: assim há encontros na descida toda, e na volta também. */
  function nascerEspalhado() {
    const zMin = daqui(SIFAO.zMin);
    const tamanho = (SIFAO.zMax - zMin) / TRECHOS;
    const quantos = Array(TRECHOS).fill(0);
    for (const { bicho } of sifoes) quantos[Math.min(TRECHOS - 1, Math.max(0, Math.floor((bicho.estado().z - zMin) / tamanho)))]++;
    const ordem = quantos.map((n, i) => ({ i, peso: n + sorteio() * 0.9 })).sort((a, b) => a.peso - b.peso);
    for (const { i } of ordem) {
      const ponto = sortearNascimento(SIFAO.nasceLonge, zMin + i * tamanho, zMin + (i + 1) * tamanho, SIFAO.folga, true);
      if (ponto) return ponto;
    }
    return sortearNascimento(SIFAO.nasceLonge, zMin, SIFAO.zMax, SIFAO.folga);
  }

  /** Às vezes ele chega em bando: ao lado de outro que esteja longe de todos. */
  function pertoDeOutro() {
    if (sifoes.length === 0 || sorteio() >= SIFAO.emBando) return null;
    const { x, z } = sifoes[Math.floor(sorteio() * sifoes.length)].bicho.estado();
    const giro = sorteio() * Math.PI * 2;
    const ponto = resolverColisao(x + Math.sin(giro) * SIFAO.bandoA, z + Math.cos(giro) * SIFAO.bandoA, SIFAO.folga);
    return jogadores.every((j) => distancia(j, ponto) >= SIFAO.nasceLonge) ? ponto : null;
  }

  function deixarCorpo(tipo, id, { x, z, rotY }, autor, mais) {
    corpos.push({ id, tipo, x: arredondar(x), z: arredondar(z), rotY: arredondar(rotY), em: arredondar(tSeg), ...mais });
    if (corpos.length > CONFIG.corposMax) {
      const longe = corpos.findIndex((c) => jogadores.every((j) => distancia(j, c) > CORPO_SOME_A));
      corpos.splice(Math.max(0, longe), 1);
    }
    versao++;
    avisar('monstroMorreu', { x, z }, autor, { tipo, id });
  }

  /** Quanto os bichos já perderam o chão, de 0 a 1. */
  const solto = () => Math.min(1, Math.max(0, 1 - (CONFIG.mareMin - planetaMin) / SOLTOS.minutos));

  /** Metros deste passo. Seguem o relógio do planeta: o total é o mesmo em qualquer camada. */
  const arrasto = (dt) => (SOLTOS.leva * 2 * solto() * (dt / 60) * ritmo) / SOLTOS.minutos;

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
    nascimentos.push(tSeg + deTantoATanto(SIFAO.renasceSeg));
    deixarCorpo('sifao', alvo.id, alvo.bicho.estado(), autor);
  }

  function ferirBatedor(alvo, autor, dano) {
    alvo.vida -= dano;
    if (alvo.vida > 1e-9) return;
    contagem.batedoresMortos++;
    batedores = batedores.filter((b) => b !== alvo);
    batedoresEm.push(tSeg + deTantoATanto(BATEDOR.renasceSeg[inscritos.length - 1]));
    const { x, y, z, rotY } = alvo.bicho.estado();
    deixarCorpo('batedor', alvo.id, { ...resolverColisao(x, z, 0.8), rotY }, autor, { caiDe: arredondar(y - altura(z)) });
  }

  // Tiros

  /** Metros acima do chão de um bicho solto. Cada sifão sobe um tanto. */
  const alturaSolta = (id, ate) => arredondar(ate * solto() ** 2 * (1 - 0.35 * ((Number(id.slice(1)) * 0.618) % 1)));

  const comArma = (j) => j.estado === 'ativo' && !leva(j) && !j.naNave && !j.armaGuardada;
  const podeAtirar = (j) => comArma(j) && j.recarregaSeg === null && j.municao > 0;

  /** O que o estado diz de um bicho solto. Antes do fim, nada: poupa a rede. */
  const soltoEm = (id, ate) => (solto() > 0 ? { solto: arredondar(solto()), ergue: alturaSolta(id, ate) } : null);

  function comecarRecarga(j) {
    if (!comArma(j) || j.recarregaSeg !== null || j.reserva <= 0 || j.municao >= j.pecasNaArma.pente) return;
    j.recarregaSeg = j.pecasNaArma.recarregarSeg;
    j.gatilho = false;
    avisar('recarregou', j, j.id, { arma: j.arma });
  }

  /** As balas que sobraram no pente voltam para a reserva. Largar a arma no meio perde só o tempo. */
  function passoDasRecargas(dt) {
    for (const j of jogadores) {
      if (j.recarregaSeg === null) continue;
      if (!comArma(j)) {
        j.recarregaSeg = null;
        continue;
      }
      j.recarregaSeg -= dt;
      if (j.recarregaSeg > 1e-9) continue;
      const entram = Math.min(j.pecasNaArma.pente - j.municao, j.reserva);
      j.municao += entram;
      j.reserva -= entram;
      j.recarregaSeg = null;
    }
  }

  function soltarBala(j, rotY, rotX) {
    j.municao--;
    const { dispersao, dano, tirosNaMaquina, alcance } = j.pecasNaArma;
    const maior = dispersao[j.mirando ? 'mirando' : 'cintura'];
    if (maior > 0) {
      const foge = Math.sqrt(sorteado.aleatorioDaMira()) * maior;
      const giro = sorteado.aleatorioDaMira() * Math.PI * 2;
      rotY += Math.cos(giro) * foge;
      rotX += Math.sin(giro) * foge;
    }
    avisar('tiro', j, j.id, { rotY, rotX, arma: j.arma, ...(j.pecas.includes('silenciador') && { silenciado: true }) });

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
      return ao < 0 || ao > alcance || erro > raio ? null : ao;
    };
    const naMira = sifoes.map((sifao) => ({ sifao, lugar: sifao.bicho.estado(), raio: SIFAO.raioCorpo, centro: SIFAO.centro + alturaSolta(sifao.id, SOLTOS.sifaoErgue) }));
    if (maquinaVoltaEm === null) {
      naMira.push({ sifao: null, lugar: maquina.estado(), raio: CONFIG.maquina.raioCorpo, centro: CENTRO_DA_MAQUINA + alturaSolta('m0', SOLTOS.maquinaErgue) });
    }
    for (const batedor of batedores) {
      const lugar = batedor.bicho.estado();
      naMira.push({ batedor, lugar, raio: BATEDOR.raioCorpo, centro: lugar.y - altura(lugar.z) });
    }
    const tocado = naMira
      .map((a) => ({ ...a, ao: ateOnde(a.lugar, a.centro, a.raio) }))
      .filter(({ ao }) => ao !== null)
      .sort((a, b) => a.ao - b.ao)[0];
    if (!tocado) return;
    const caminho = { x: dir.x * tocado.ao, z: dir.z * tocado.ao };
    const olho = altura(j.z) + j.salto.y + OLHOS[j.postura];
    const barra = (t) => {
      const quando = entradaNoCirculo(j, caminho, t, t.raio);
      return quando !== null && olho + dir.y * tocado.ao * quando < (t.topo ?? Infinity);
    };
    if (OBSTACULOS.some(barra)) return;
    const noTeto = (c) => {
      const ao = (altura(c.z) + MEDIDAS.altura - olho) / dir.y;
      return ao > 0 && ao < tocado.ao && cobertoPor(j.x + dir.x * ao, j.z + dir.z * ao) === c;
    };
    if (dir.y !== 0 && CABANAS.some(noTeto)) return;
    if (tocado.batedor) {
      avisar('acerto', tocado.lugar, j.id, { tipo: 'batedor', id: tocado.batedor.id, arma: j.arma });
      ferirBatedor(tocado.batedor, j.id, dano.sifao);
      return;
    }
    avisar('acerto', tocado.lugar, j.id, { tipo: tocado.sifao ? 'sifao' : 'maquina', id: tocado.sifao?.id, arma: j.arma, ...(solto() > 0 && { ergue: alturaSolta(tocado.sifao?.id ?? 'm0', tocado.sifao ? SOLTOS.sifaoErgue : SOLTOS.maquinaErgue) }) });
    if (tocado.sifao) ferirSifao(tocado.sifao, j.id, dano.sifao);
    else ferirMaquina(j.id, tirosNaMaquina ? VIDA_DA_MAQUINA / tirosNaMaquina : dano.maquina);
  }

  /** Um tiro, com o barulho dele: em fogo contínuo, a máquina ouve um a cada `ruidoCadaSeg`. */
  function disparar(j, rotY, rotX) {
    const { ruido, ruidoCadaSeg = 0 } = j.pecasNaArma;
    j.atirouEm = tSeg;
    if (tSeg - j.fezBarulhoEm >= ruidoCadaSeg - 1e-9) {
      j.fezBarulhoEm = tSeg;
      fazerSom('tiro', j, ruido, j.id);
    }
    soltarBala(j, rotY, rotX);
    if (j.municao === 0) comecarRecarga(j); // vazio, troca sozinho
  }

  function passoDosGatilhos() {
    for (const j of jogadores) {
      if (!j.gatilho) continue;
      if (!podeAtirar(j)) j.gatilho = false;
      else if (tSeg - j.atirouEm >= j.pecasNaArma.cadenciaSeg - 1e-9) disparar(j, j.rotY, j.rotX);
    }
  }

  function passoDosNascimentos() {
    if (solto() > 0) return; // ninguém mais chega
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
      if (sifoesNascidos >= totalDeSifoes) break;
      sifoesNascidos++;
      const ponto = pertoDeOutro() ?? nascerEspalhado();
      sifoes.push({ id: `s${proximoId++}`, bicho: criarSifao({ ...ponto, aleatorio: sorteio }), vida: SIFAO.vida });
    }
  }

  function passoDosBatedores(dt) {
    if (solto() > 0) {
      for (const { bicho } of batedores) bicho.arrastar(dt, solto(), arrasto(dt));
      return;
    }
    const chegam = batedoresEm.filter((em) => em <= tSeg);
    batedoresEm = batedoresEm.filter((em) => em > tSeg);
    for (const _ of chegam) {
      if (batedoresNascidos >= BATEDOR.total[inscritos.length - 1]) break;
      batedoresNascidos++;
      const ponto = sortearNascimento(BATEDOR.nasceLonge, daqui(BATEDOR.zMin), BATEDOR.zMax, BATEDOR.folga);
      batedores.push({ id: `v${proximoId++}`, bicho: criarBatedor({ ...ponto, aleatorio: sorteio, pertoDoGrupo: BATEDOR.pertoDoGrupo[inscritos.length - 1] }), vida: BATEDOR.vida });
    }
    const aVista = jogadores.filter((j) => !j.noGuincho && !j.naNave);
    const cego = surpresa.agora('tempestade');
    for (const { id, bicho } of batedores) {
      const perto = cego ? aVista.filter((j) => distancia(j, bicho.estado()) < SURPRESAS.tempestade.batedorVe) : aVista;
      const { viu, perdeu, chama } = bicho.passo(dt, perto, daqui(BATEDOR.zMin));
      if (viu) {
        contagem.denuncias++;
        avisar('batedorViu', bicho.estado(), viu, { id });
      }
      if (perdeu) avisar('batedorPerdeu', bicho.estado(), perdeu, { id });
      if (!chama) continue;
      fazerSom('sirene', chama, BATEDOR.ouvidaPelaMaquina[inscritos.length - 1], bicho.estado().quem);
      for (const s of sifoes) if (distancia(s.bicho.estado(), chama) <= BATEDOR.ouvidaPeloSifao) s.bicho.chamar(chama);
    }
  }

  // Evento surpresa

  const longeDeTodos = (p, metros) => jogadores.every((j) => !conta(j) || distancia(j, p) >= metros);

  /** Os sifões e o prêmio. Se o vale já está cheio, vêm os que estão longe de todos. */
  function abrirNinho({ x, z }) {
    const { sifoes: quantos, cristais, raio, vivosMax, longe } = SURPRESAS.ninho;
    const n = quantos[inscritos.length - 1];
    const emVolta = (i, de, metros) => {
      const giro = (i / de) * Math.PI * 2;
      return resolverColisao(x + Math.sin(giro) * metros, z + Math.cos(giro) * metros, SIFAO.folga);
    };
    const deLonge = sifoes.filter(({ bicho }) => longeDeTodos(bicho.estado(), longe) && bicho.estado().estado === 'vagar');
    const donos = [];
    for (let i = 0; i < n; i++) {
      const ponto = emVolta(i, n, raio);
      if (sifoes.length < vivosMax) {
        const novo = { id: `s${proximoId++}`, bicho: criarSifao({ ...ponto, aleatorio: sorteio }), vida: SIFAO.vida };
        sifoes.push(novo);
        donos.push(novo.id);
      } else if (deLonge.length > 0) {
        const vem = deLonge.pop();
        vem.bicho.posicionar(ponto.x, ponto.z);
        donos.push(vem.id);
      }
    }
    const c = cristais[inscritos.length - 1];
    const premio = Array.from({ length: c }, (_, i) => porNoChao('cristal', emVolta(i + 0.5, c, 1.6)));
    premio.push(porNoChao('capsula', resolverColisao(x, z, RAIO_DO_JOGADOR)));
    for (const { id, bicho } of sifoes) if (donos.includes(id)) bicho.morar({ x, z, raio });
    surpresa.habitar(donos, premio);
  }

  function baterDestroco({ id, x, z, ultimos }) {
    const D = SURPRESAS.destrocos;
    avisar('destrocoCaiu', { x, z }, null, { id });
    fazerSom('destroco', { x, z }, D.ruido);
    for (const j of jogadores) {
      if (j.estado !== 'ativo' || j.noGuincho || j.naNave || cobertoPor(j.x, j.z) || distancia(j, { x, z }) > D.raio) continue;
      j.ar = Math.max(0, j.ar - D.tiraAr);
      avisar('atingido', j, j.id);
    }
    porNoChao(ultimos < D.cristais ? 'cristal' : 'sucata', resolverColisao(x, z, RAIO_DO_JOGADOR));
  }

  function passoDaSurpresa(dt) {
    const N = SURPRESAS.ninho;
    const { avisou, comecou, acabou, recolhido, bateu, lugar } = surpresa.passo(dt, {
      tSeg,
      pode: motorRestaSeg === null && solto() === 0,
      grupo: jogadores.filter((j) => j.estado === 'ativo' && !j.noGuincho && !dentroDaNave(j)),
      vivos: new Set(sifoes.map(({ id }) => id)),
      noChao: new Set([...itens, ...capsulas].map(({ id }) => id)),
      acharNinho: () => sortearNascimento(N.longe, N.zMin, N.zMax, 2),
      porNoChao: (p) => resolverColisao(p.x, p.z, RAIO_DO_JOGADOR),
    });
    if (comecou && surpresa.tipo === 'ninho') abrirNinho(lugar);
    if (acabou) for (const { bicho } of sifoes) bicho.morar(null);
    for (const [nome, sim] of [['surpresaAviso', avisou], ['surpresaComecou', comecou], ['surpresaAcabou', acabou]]) {
      if (sim) avisar(nome, lugar, null, { tipo: surpresa.tipo, ...(nome === 'surpresaAcabou' && recolhido && { recolhido }) });
    }
    bateu.forEach(baterDestroco);
  }

  function passoDosSifoes(dt) {
    if (solto() > 0) {
      for (const { bicho } of sifoes) bicho.arrastar(dt, solto(), arrasto(dt));
      return;
    }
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
    if (solto() > 0) {
      maquina.arrastar?.(dt, solto(), arrasto(dt));
      return [];
    }
    const visiveis = jogadores
      .filter((j) => !j.noGuincho && !j.naNave) // na cabine, ninguém é atacado
      .map(({ id, x, z, estado, salto }) => ({ id, x, z, estado, noAlto: salto.piso > 0 }));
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
      Math.min(Math.floor((j.municao + j.reserva) / j.pecasNaArma.porExtra), j.extras.municao) + Math.min(j.iscas, j.extras.iscas);

    const extraidos = jogadores.filter((j) => j.estado === 'extraido');
    const medida = missao && medirMissao(missao.id, contasDaMissao(extraidos, nucleoExtraido, inscritos.length - extraidos.length));
    const cumprida = extraidos.length > 0 && medida?.pronta === true;
    const premio = cumprida ? missao.premio : 0;

    resultado = {
      partidaId,
      motivo,
      duracaoSeg: arredondar(tSeg),
      planetaMin: arredondar(planetaMin),
      nucleoExtraido,
      missao: missao && { ...missao, feito: medida.feito, cumprida },
      jogadores: jogadores.map((j) => {
        const extraido = j.estado === 'extraido';
        return {
          id: j.id,
          nome: j.nome,
          extraido,
          ganho: extraido ? valorDaMochila(j) + (nucleoExtraido ? NUCLEO.valor : 0) + premio : 0,
          premio: extraido ? premio : 0,
          extrasDevolvidos: extraido ? extrasQueSobraram(j) * PERFIL.compraExtra : 0,
          segPorCamada: Object.fromEntries(
            Object.entries(j.segPorCamada).map(([camada, seg]) => [camada, arredondar(seg)]),
          ),
          arGasto: arredondar(j.arGasto),
        };
      }),
    };
  }

  // Missão e marcas

  /** @param {object[]} quem  de quem vale o que está na mochila */
  function contasDaMissao(quem, comNucleo, mortes = contagem.mortes) {
    const tipos = quem.flatMap((j) => j.mochila.map(({ tipo }) => tipo));
    const deTipo = (tipo) => tipos.filter((t) => t === tipo).length;
    return {
      carga: { sucata: deTipo('sucata'), cristal: deTipo('cristal') },
      valor: tipos.reduce((soma, tipo) => soma + ITENS[tipo].valor, 0),
      nucleo: comNucleo,
      mortos: { maquina: contagem.maquinasMortas, sifao: contagem.sifoesMortos, batedor: contagem.batedoresMortos },
      quantos: inscritos.length,
      noFundo: jogadores.filter((j) => j.segPorCamada.Fundo > 0).length,
      quedas: contagem.quedasPorMaquina + contagem.quedasPorAr,
      mortes,
    };
  }

  function passoDaMissao() {
    if (!missao || resultado || colapsoRestaSeg !== null) return;
    missaoEstado = medirMissao(missao.id, contasDaMissao(jogadores.filter((j) => conta(j) || j.estado === 'ausente'), nucleo.ativo));
    for (const [nome, sim] of [['missaoPronta', missaoEstado.pronta], ['missaoFalhou', missaoEstado.falhou]]) {
      if (!sim || missaoAvisou.has(nome)) continue;
      missaoAvisou.add(nome);
      avisar(nome, undefined, undefined, { id: missao.id });
    }
  }

  /** Tudo o que se pode apontar, com o meio de cada coisa na altura do mundo. */
  function coisasDoVale() {
    const deitado = (tipo, raio, meio) => ({ id, x, z }) => ({ tipo, alvo: id, x, y: altura(z) + meio, z, raio });
    const coisas = [
      ...itens.map((i) => (i.tipo === 'cristal' ? deitado('cristal', 0.5, 0.6) : deitado('sucata', 0.35, 0.2))(i)),
      ...capsulas.map(deitado('capsula', 0.3, 0.35)),
      ...municoes.map(deitado('municao', 0.35, 0.2)),
      ...sifoes.map(({ id, bicho }) => {
        const { x, z } = bicho.estado();
        return { tipo: 'sifao', alvo: id, x, y: altura(z) + SIFAO.centro + alturaSolta(id, SOLTOS.sifaoErgue), z, raio: SIFAO.raioCorpo };
      }),
      ...batedores.map(({ id, bicho }) => {
        const { x, y, z } = bicho.estado();
        return { tipo: 'batedor', alvo: id, x, y, z, raio: BATEDOR.raioCorpo };
      }),
    ];
    if (nucleo.portador === null) coisas.push({ tipo: 'nucleo', x: nucleo.x, y: altura(nucleo.z) + 0.8, z: nucleo.z, raio: 0.8 });
    if (maquinaVoltaEm === null) {
      const { x, z } = maquina.estado();
      coisas.push({ tipo: 'maquina', alvo: 'maquina', x, y: altura(z) + CENTRO_DA_MAQUINA + alturaSolta('m0', SOLTOS.maquinaErgue), z, raio: CONFIG.maquina.raioCorpo });
    }
    return coisas;
  }

  const ondeMarcar = ({ x, y, z, tipo }) => ({ x, y: y + (ACIMA[tipo] ?? ACIMA_DO_RESTO), z });

  function passoDasMarcas(dt) {
    if (marcas.length === 0) return;
    const coisas = marcas.some(({ tipo }) => tipo !== 'chao' && tipo !== 'cabana') ? coisasDoVale() : [];
    marcas = marcas.flatMap((m) => {
      const restaSeg = m.restaSeg - dt;
      if (restaSeg <= 1e-9) return [];
      if (m.tipo === 'chao' || m.tipo === 'cabana') return [{ ...m, restaSeg }];
      const agora = coisas.find((c) => c.tipo === m.tipo && c.alvo === m.alvo);
      return agora ? [{ ...m, ...ondeMarcar(agora), restaSeg }] : []; // morreu, ou alguém pegou
    });
  }

  /** Quem não decolou está perdido, mas ainda vê o fim. As mãos soltam tudo, e a caçada para. */
  function comecarColapso() {
    colapsoRestaSeg = CONFIG.colapsoSeg;
    planetaMin = CONFIG.mareMin;
    for (const j of jogadores) Object.assign(j, { segurando: false, alvo: null, progresso: 0, mirando: false, gatilho: false, postura: 'pe' });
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

    /** R: troca o pente. */
    recarregar(id) {
      const j = jogando(id);
      if (j) comecarRecarga(j);
    },

    /** V: respira uma cápsula guardada na mochila. */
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
      if (guardada) Object.assign(j, { mirando: false, gatilho: false, recarregaSeg: null });
      if (!guardada) j.atirouEm = Math.max(j.atirouEm, tSeg + ARMA.sacarSeg - j.pecasNaArma.cadenciaSeg);
    },

    pular(id) {
      const j = jogando(id);
      if (j) j.pediuPuloEm = tSeg;
    },

    /** Um tiro. */
    atirar(id, { rotY, rotX }) {
      const j = jogando(id);
      // Um passo de folga, porque a mensagem pode chegar adiantada em relação à anterior.
      if (!j || !podeAtirar(j) || tSeg - j.atirouEm < j.pecasNaArma.cadenciaSeg - 1 / CONFIG.tickHz - 1e-9) return;
      disparar(j, rotY, rotX);
    },

    /** O botão continua apertado: a arma automática atira sozinha para onde a pessoa olha, até soltar. */
    gatilho(id, apertado) {
      const j = jogando(id);
      if (j) j.gatilho = apertado && j.pecasNaArma.automatica === true && podeAtirar(j);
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

    /** Aponta o que está na mira para os amigos. Caído também pode. Os bichos não percebem. */
    marcar(id, olhar) {
      const j = porId.get(id);
      if (resultado || colapsoRestaSeg !== null || !j || !conta(j) || tSeg - j.marcouEm < MARCA.cadaSeg - 1e-9) return;
      const olho = { x: j.x, y: altura(j.z) + j.salto.y + (j.estado === 'caido' ? OLHOS.agachado : OLHOS[j.postura]), z: j.z };
      const alvo = apontar(olho, olhar, coisasDoVale());
      if (!alvo) return;
      j.marcouEm = tSeg;
      const marca = { quem: id, tipo: alvo.tipo, alvo: alvo.alvo, ...ondeMarcar(alvo), restaSeg: MARCA.duraSeg };
      marcas = [...marcas.filter(({ quem }) => quem !== id), marca];
      avisar('marcou', marca, id, { tipo: marca.tipo, alvo: marca.alvo });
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
      passoDasRecargas(dt);
      passoDosGatilhos();
      passoDoGuincho(dt);
      passoDosSons(dt);
      passoDosNascimentos();
      passoDaSurpresa(dt);
      passoDosBatedores(dt);
      passoDosSifoes(dt);
      const derrubados = passoDaMaquina(dt);
      passoDasQuedas(dt, derrubados);
      passoDaMissao();
      passoDasMarcas(dt);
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
          aparencia: j.aparencia,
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
          reserva: j.reserva,
          recarregaSeg: j.recarregaSeg === null ? null : arredondar(j.recarregaSeg),
          iscas: j.iscas,
          arma: j.arma,
          pecas: j.pecas,
          armaGuardada: j.armaGuardada,
          mirando: j.mirando,
          nucleo: leva(j),
          noGuincho: j.noGuincho,
          naNave: j.naNave,
          alvo: j.alvo && { ...j.alvo },
          progresso: arredondar(j.progresso),
        })),
        maquina: maquinaVoltaEm === null
          ? {
            ...maquina.estado(), vida: arredondar(Math.max(0, vidaDaMaquina) / VIDA_DA_MAQUINA),
            ...soltoEm('m0', SOLTOS.maquinaErgue),
          }
          : { ...maquina.estado(), estado: 'morta', vida: 0 },
        sifoes: sifoes.map(({ id, bicho }) => ({
          id, ...bicho.estado(), ...soltoEm(id, SOLTOS.sifaoErgue),
        })),
        batedores: batedores.map(({ id, bicho }) => ({ id, ...bicho.estado() })),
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
        missao: missaoEstado,
        surpresa: surpresa.estado(),
        marcas: marcas.map(({ quem, tipo, alvo, x, y, z, restaSeg }) => ({
          quem, tipo, ...(alvo && { alvo }), x: arredondar(x), y: arredondar(y), z: arredondar(z), restaSeg: arredondar(restaSeg),
        })),
      };
    },

    /** @returns {import('../shared/contratos.js').Mundo} */
    mundo() {
      return { versao, itens: [...itens], capsulas: [...capsulas], municoes: [...municoes], corpos: [...corpos], recargasDaNave };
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
      } else if (cmd === 'batedor') {
        const lugar = j ? { x: j.x, z: j.z + 12, rotY: 0 } : arg;
        if (Number.isFinite(lugar?.x) && Number.isFinite(lugar?.z)) batedores[0]?.bicho.posicionar(lugar.x, lugar.z, lugar.rotY);
      } else if (cmd === 'surpresa' && SURPRESAS_QUE_HA.includes(arg?.tipo)) {
        surpresa = criarSurpresa({ aleatorio: sorteio, tipo: arg.tipo, emSeg: tSeg });
      } else if (cmd === 'motor') {
        ligarMotor(null);
      } else if (cmd === 'mare' && Number.isFinite(arg?.faltaSeg)) {
        planetaMin = Math.max(planetaMin, CONFIG.mareMin - arg.faltaSeg / 60);
      }
    },
  };
}
