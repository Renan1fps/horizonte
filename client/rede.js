// Conexão com o servidor: envio, token, atraso, reconexão e interpolação dos estados.

import { CONFIG } from '../shared/config.js';

/** @typedef {import('../shared/contratos.js').Estado} Estado */
/** @typedef {'conectando'|'conectado'|'ruim'|'reconectando'|'recusado'} Status */

const CHAVE_DO_TOKEN = 'horizonte.token';
const CHAVE_DA_SALA = 'horizonte.sala';
const ATRASO_DA_INTERPOLACAO_MS = 100;
const ESTADOS_GUARDADOS = 40;
const PING_MS = 500;
const SEM_RESPOSTA_MS = 3000;
const NOVA_TENTATIVA_MS = 2000;
const SALTO_DA_MAQUINA = 25; // m entre dois estados
const PAGINA_TRAVADA_MS = 1500; // entre duas rondas do vigia, que são a cada PING_MS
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

/** O quanto um bicho já perdeu o chão no fim. */
const misturarSolto = (a, b, t) => ({
  solto: misturar(a.solto ?? 0, b.solto ?? 0, t), ergue: misturar(a.ergue ?? 0, b.ergue ?? 0, t),
});

/** O que é contínuo é misturado; o resto vem do estado mais novo. */
function misturarEstados(a, b, t) {
  const antes = new Map(a.jogadores.map((j) => [j.id, j]));
  const iscasAntes = new Map(a.iscas.map((i) => [i.id, i]));
  const sifoesAntes = new Map((a.sifoes ?? []).map((s) => [s.id, s]));
  const batedoresAntes = new Map((a.batedores ?? []).map((v) => [v.id, v]));
  // Outra máquina chegou longe da que morreu: não desliza de um lugar ao outro.
  const outraMaquina = Math.hypot(a.maquina.x - b.maquina.x, a.maquina.z - b.maquina.z) > SALTO_DA_MAQUINA;
  return {
    ...b,
    tSeg: misturar(a.tSeg, b.tSeg, t),
    planetaMin: misturar(a.planetaMin, b.planetaMin, t),
    colapsoRestaSeg: b.colapsoRestaSeg == null ? null : misturar(a.colapsoRestaSeg ?? CONFIG.colapsoSeg, b.colapsoRestaSeg, t),
    jogadores: b.jogadores.map((j) => {
      const anterior = antes.get(j.id);
      if (!anterior) return j;
      return {
        ...j,
        ...misturarPosicao(anterior, j, t),
        rotY: misturarAngulo(anterior.rotY, j.rotY, t),
        rotX: misturarAngulo(anterior.rotX, j.rotX, t),
        salto: misturar(anterior.salto ?? 0, j.salto ?? 0, t),
      };
    }),
    maquina: outraMaquina ? b.maquina : {
      ...b.maquina,
      ...misturarPosicao(a.maquina, b.maquina, t),
      rotY: misturarAngulo(a.maquina.rotY, b.maquina.rotY, t),
      ...misturarSolto(a.maquina, b.maquina, t),
    },
    sifoes: (b.sifoes ?? []).map((s) => {
      const anterior = sifoesAntes.get(s.id);
      return anterior ? {
        ...s, ...misturarPosicao(anterior, s, t), rotY: misturarAngulo(anterior.rotY, s.rotY, t), ...misturarSolto(anterior, s, t),
      } : s;
    }),
    batedores: (b.batedores ?? []).map((v) => {
      const anterior = batedoresAntes.get(v.id);
      return anterior ? { ...v, ...misturarPosicao(anterior, v, t), y: misturar(anterior.y, v.y, t), rotY: misturarAngulo(anterior.rotY, v.rotY, t) } : v;
    }),
    guincho: { ...b.guincho, pos: misturar(a.guincho.pos, b.guincho.pos, t) },
    nucleo: { ...b.nucleo, ...misturarPosicao(a.nucleo, b.nucleo, t) },
    iscas: b.iscas.map((i) => {
      const anterior = iscasAntes.get(i.id);
      return anterior ? { ...i, ...misturarPosicao(anterior, i, t) } : i;
    }),
    marcas: (b.marcas ?? []).map((m) => {
      const anterior = (a.marcas ?? []).find((o) => o.quem === m.quem && o.tipo === m.tipo && o.alvo === m.alvo);
      // Sem alvo, outra marca no chão não desliza da anterior.
      return anterior && m.alvo ? { ...m, ...misturarPosicao(anterior, m, t), y: misturar(anterior.y, m.y, t) } : m;
    }),
  };
}

/**
 * @param {Object} opcoes
 * @param {(msg: object) => void} opcoes.aoMensagem  tudo o que o servidor manda, menos `pong`
 * @param {(status: Status, motivo?: string) => void} opcoes.aoStatus  só quando muda; o motivo
 *   vem com 'recusado': 'codigo' (a sala não existe), 'cheia', 'em-andamento', 'sem-salas' (o servidor
 *   está no limite), 'espera' (tentativas demais) ou 'substituida' (outra aba assumiu o lugar)
 */
export function criarRede({ aoMensagem, aoStatus }) {
  let ws = null;
  let fechada = false;
  let status = null;
  let entrada = null; // { tipo, dados } do último `criar` ou `entrar`, repetido ao reconectar
  let jaConectou = false;
  let nasceuEm = 0;
  let ultimaRonda = performance.now(); // do vigia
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

  /** O código da sala em que esta aba tem lugar, ou ''. */
  function lerLugar() {
    return sessionStorage.getItem(CHAVE_DA_SALA) ?? '';
  }

  function guardarLugar(sala, token) {
    sessionStorage.setItem(CHAVE_DA_SALA, sala);
    sessionStorage.setItem(CHAVE_DO_TOKEN, token);
  }

  function mandarEntrada() {
    const { tipo, dados } = entrada;
    const guardado = tipo === 'entrar' && dados.codigo === lerLugar();
    mandar(tipo, guardado ? { ...dados, token: sessionStorage.getItem(CHAVE_DO_TOKEN) } : dados);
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
        guardarLugar(msg.codigo, msg.token);
        // Se a conexão cair, quem criou volta para a mesma sala, em vez de criar outra.
        entrada = { tipo: 'entrar', dados: { ...entrada?.dados, codigo: msg.codigo } };
        mudarStatus('conectado');
        break;
      case 'recusado':
        entrada = null;
        guardarLugar('', '');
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
    const agora = performance.now();
    const travou = agora - ultimaRonda > PAGINA_TRAVADA_MS;
    ultimaRonda = agora;
    if (!ws) return;
    if (travou) {
      // A página parou, por exemplo ao preparar a cena num PC lento. O silêncio foi nosso, e as
      // mensagens do servidor ainda estão na fila: conta de novo a partir de agora.
      nasceuEm = agora;
      ultimoEstadoEm = agora;
      if (pingEm !== null) pingEm = agora;
      return;
    }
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
    /** `criar` e `entrar` levam o token sozinhos e são repetidos ao reconectar.
     *  `sair` esquece o lugar. Sem conexão, o resto se perde. */
    enviar(tipo, dados) {
      if (tipo === 'criar' || tipo === 'entrar') {
        entrada = { tipo, dados: { ...dados } };
        mandarEntrada();
      } else {
        // Se a sala tiver esquecido a pessoa, ela volta com a aparência de agora.
        if (tipo === 'aparencia' && entrada) entrada.dados = { ...entrada.dados, ...dados };
        if (tipo === 'sair') {
          entrada = null;
          guardarLugar('', '');
        }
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

    /** Extra: a sala em que esta aba já entrou, e onde o servidor pode ter guardado o lugar. */
    lugar: lerLugar,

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
