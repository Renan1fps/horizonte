// Conexão com o servidor: envio, token, atraso, reconexão e interpolação dos estados.

/** @typedef {import('../shared/contratos.js').Estado} Estado */
/** @typedef {'conectando'|'conectado'|'ruim'|'reconectando'|'recusado'} Status */

const CHAVE_DO_TOKEN = 'horizonte.token';
const ATRASO_DA_INTERPOLACAO_MS = 100;
const ESTADOS_GUARDADOS = 40;
const PING_MS = 500;
const SEM_RESPOSTA_MS = 3000;
const NOVA_TENTATIVA_MS = 2000;
const ATRASO_RUIM_MS = 250;
const ATRASO_BOM_MS = 200; // menor que o ruim, para o aviso não piscar
const CODIGO_SUBSTITUIDA = 4001; // o mesmo de server/index.js

const misturar = (a, b, t) => a + (b - a) * t;

function misturarAngulo(a, b, t) {
  const volta = Math.PI * 2;
  const diferenca = ((((b - a + Math.PI) % volta) + volta) % volta) - Math.PI;
  return a + diferenca * t;
}

const misturarPosicao = (a, b, t) => ({ x: misturar(a.x, b.x, t), z: misturar(a.z, b.z, t) });

/** O que é contínuo é misturado; o resto vem do estado mais novo. */
function misturarEstados(a, b, t) {
  const antes = new Map(a.jogadores.map((j) => [j.id, j]));
  const iscasAntes = new Map(a.iscas.map((i) => [i.id, i]));
  return {
    ...b,
    tSeg: misturar(a.tSeg, b.tSeg, t),
    planetaMin: misturar(a.planetaMin, b.planetaMin, t),
    jogadores: b.jogadores.map((j) => {
      const anterior = antes.get(j.id);
      if (!anterior) return j;
      return {
        ...j,
        ...misturarPosicao(anterior, j, t),
        rotY: misturarAngulo(anterior.rotY, j.rotY, t),
        rotX: misturarAngulo(anterior.rotX, j.rotX, t),
      };
    }),
    maquina: {
      ...b.maquina,
      ...misturarPosicao(a.maquina, b.maquina, t),
      rotY: misturarAngulo(a.maquina.rotY, b.maquina.rotY, t),
    },
    guincho: { ...b.guincho, pos: misturar(a.guincho.pos, b.guincho.pos, t) },
    nucleo: { ...b.nucleo, ...misturarPosicao(a.nucleo, b.nucleo, t) },
    iscas: b.iscas.map((i) => {
      const anterior = iscasAntes.get(i.id);
      return anterior ? { ...i, ...misturarPosicao(anterior, i, t) } : i;
    }),
  };
}

/**
 * @param {Object} opcoes
 * @param {(msg: object) => void} opcoes.aoMensagem  tudo o que o servidor manda, menos `pong`
 * @param {(status: Status, motivo?: string) => void} opcoes.aoStatus  só quando muda; o motivo
 *   vem com 'recusado': 'cheia', 'em-andamento', 'codigo' ou 'substituida' (outra aba assumiu o lugar)
 */
export function criarRede({ aoMensagem, aoStatus }) {
  let ws = null;
  let fechada = false;
  let status = null;
  let entrada = null; // último `entrar`, repetido ao reconectar
  let jaConectou = false;
  let nasceuEm = 0;
  let pingEm = null; // ping ainda sem resposta
  let atraso = 0;
  let timerDeNovo = null;

  let emExpedicao = false;
  let ultimoEstadoEm = 0;
  let desvio = null; // relógio local menos tSeg, em ms
  /** @type {Estado[]} */
  let estados = [];

  function mudarStatus(novo, motivo) {
    if (novo === status) return;
    status = novo;
    aoStatus(novo, motivo);
  }

  function mandar(tipo, dados) {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ tipo, ...dados }));
  }

  function mandarEntrada() {
    const token = sessionStorage.getItem(CHAVE_DO_TOKEN);
    mandar('entrar', token ? { ...entrada, token } : entrada);
  }

  function medirAtraso(amostra) {
    atraso = atraso === 0 ? amostra : misturar(atraso, amostra, 0.3);
    if (status === 'conectado' && atraso > ATRASO_RUIM_MS) mudarStatus('ruim');
    else if (status === 'ruim' && atraso < ATRASO_BOM_MS) mudarStatus('conectado');
  }

  function guardarEstado(estado) {
    const agora = performance.now();
    ultimoEstadoEm = agora;
    // Segue o estado que chegou mais rápido, para rajadas da rede não virarem solavancos.
    const amostra = agora - estado.tSeg * 1000;
    if (desvio === null || amostra < desvio || amostra - desvio > 250) desvio = amostra;
    else desvio = misturar(desvio, amostra, 0.05);
    estados.push(estado);
    if (estados.length > ESTADOS_GUARDADOS) estados.shift();
  }

  function receber(dados) {
    let msg;
    try {
      msg = JSON.parse(dados);
    } catch {
      return;
    }
    switch (msg.tipo) {
      case 'pong':
        pingEm = null;
        medirAtraso(performance.now() - msg.t);
        return;
      case 'bemvindo':
        sessionStorage.setItem(CHAVE_DO_TOKEN, msg.token);
        mudarStatus('conectado');
        break;
      case 'recusado':
        entrada = null;
        emExpedicao = false;
        mudarStatus('recusado', msg.motivo);
        break;
      case 'comecou':
        emExpedicao = true;
        ultimoEstadoEm = performance.now();
        estados = [];
        desvio = null;
        break;
      case 'estado': {
        const { tipo, ...estado } = msg;
        guardarEstado(estado);
        break;
      }
      case 'fim':
        emExpedicao = false;
        break;
    }
    aoMensagem(msg);
  }

  function conectar() {
    const protocolo = location.protocol === 'https:' ? 'wss' : 'ws';
    const atual = new WebSocket(`${protocolo}://${location.host}/ws`);
    ws = atual;
    nasceuEm = performance.now();
    pingEm = null;
    atual.onopen = () => {
      if (ws !== atual) return;
      jaConectou = true;
      ultimoEstadoEm = performance.now();
      if (entrada) mandarEntrada();
      else mudarStatus('conectado');
    };
    atual.onmessage = ({ data }) => {
      if (ws === atual) receber(data);
    };
    atual.onclose = ({ code }) => {
      if (ws === atual) perder(code);
    };
  }

  function perder(codigo) {
    const antiga = ws;
    ws = null;
    antiga?.close();
    if (fechada) return;
    if (codigo === CODIGO_SUBSTITUIDA) {
      emExpedicao = false;
      mudarStatus('recusado', 'substituida');
      return;
    }
    mudarStatus(jaConectou ? 'reconectando' : 'conectando');
    timerDeNovo = setTimeout(conectar, NOVA_TENTATIVA_MS);
  }

  const vigia = setInterval(() => {
    if (!ws) return;
    const agora = performance.now();
    if (ws.readyState !== WebSocket.OPEN) {
      if (agora - nasceuEm > SEM_RESPOSTA_MS) perder();
      return;
    }
    const semPong = pingEm !== null && agora - pingEm > SEM_RESPOSTA_MS;
    const semEstado = emExpedicao && agora - ultimoEstadoEm > SEM_RESPOSTA_MS;
    if (semPong || semEstado) {
      perder();
    } else if (pingEm === null) {
      pingEm = agora;
      mandar('ping', { t: agora });
    }
  }, PING_MS);

  // Depois do retorno, para quem chamou já ter a rede em mãos no primeiro aviso.
  queueMicrotask(() => {
    if (fechada) return;
    mudarStatus('conectando');
    conectar();
  });

  return {
    /** `entrar` leva o token sozinho e é repetido ao reconectar. Sem conexão, o resto se perde. */
    enviar(tipo, dados) {
      if (tipo === 'entrar') {
        entrada = { ...dados };
        mandarEntrada();
      } else {
        mandar(tipo, dados);
      }
    },

    /**
     * O mundo como estava 100 ms antes de `agoraMs`, do relógio de performance.now().
     * Sem estado novo, repete o último. Antes do primeiro, devolve null.
     * @returns {Estado|null}
     */
    estadoEm(agoraMs) {
      if (estados.length === 0) return null;
      const alvo = (agoraMs - ATRASO_DA_INTERPOLACAO_MS - desvio) / 1000;
      const i = estados.findIndex((e) => e.tSeg > alvo);
      if (i === -1) return estados.at(-1);
      if (i === 0) return estados[0];
      const [a, b] = [estados[i - 1], estados[i]];
      return misturarEstados(a, b, (alvo - a.tSeg) / (b.tSeg - a.tSeg));
    },

    /** Extra: esta aba já entrou antes, e o servidor pode ter guardado o lugar. */
    temLugar() {
      return sessionStorage.getItem(CHAVE_DO_TOKEN) !== null;
    },

    /** Ida e volta, em ms. */
    atrasoMs() {
      return atraso;
    },

    fechar() {
      fechada = true;
      clearInterval(vigia);
      clearTimeout(timerDeNovo);
      perder();
    },
  };
}
