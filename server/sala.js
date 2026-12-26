// Uma sala: entrada, prontos, reconexão por token e repasse para a partida. Não conhece ws.
import { randomInt, randomUUID } from 'node:crypto';
import { CONFIG } from '../shared/config.js';
import { embaralharMissoes, oferecerMissoes } from '../shared/missoes.js';
import { validarAparencia, validarEquipamento } from '../shared/economia.js';

const LIMITE_DO_NOME = 16;
const POSTURAS = new Set(['pe', 'agachado', 'correndo']);

const finitos = (...valores) => valores.every(Number.isFinite);

function limparNome(nome) {
  if (typeof nome !== 'string') return '';
  const limpo = nome.replace(/\p{C}/gu, '').trim();
  return Array.from(limpo).slice(0, LIMITE_DO_NOME).join('');
}

/**
 * @param {{criarPartida: Function, aoTerminar: (resultado:object, resumo:object) => void,
 *   codigo: string, aleatorio?: () => number}} opcoes  `codigo` vai no `bemvindo`; quem o confere é server/salas.js
 */
export function criarSala({ criarPartida, aoTerminar, codigo, aleatorio = () => randomInt(2 ** 31) / 2 ** 31 }) {
  // Cada pessoa: { id, token, nome, cor, aparencia, pronto, equipamento, conexao, foraSeg, fimPendente }.
  // conexao é null enquanto ela está desconectada.
  const pessoas = new Map();
  let partida = null;
  let inicio = null; // { partidaId, semente }
  let versaoDoMundo = null;
  let ordemDasMissoes = embaralharMissoes(aleatorio);
  let missao = null; // { id, quem }, a escolhida para a próxima descida

  const comToken = (token) =>
    typeof token === 'string' && [...pessoas.values()].find((p) => p.token === token);
  const conectadas = () => [...pessoas.values()].filter((p) => p.conexao);

  function transmitir(msg) {
    for (const p of conectadas()) p.conexao.enviar(msg);
  }

  /** A oferta segue o tamanho do grupo; se a escolhida deixou de servir, ninguém escolheu nenhuma. */
  function missoes() {
    const oferta = oferecerMissoes(ordemDasMissoes, Math.max(1, conectadas().length));
    if (missao && !oferta.some(({ id }) => id === missao.id)) missao = null;
    return { oferta, escolhida: missao?.id ?? null, quem: missao?.quem ?? null };
  }

  function avisarSala() {
    transmitir({
      tipo: 'sala',
      jogadores: [...pessoas.values()].map(({ id, nome, cor, aparencia, pronto, conexao }) => ({
        id, nome, cor, aparencia, pronto, conectado: conexao !== null,
      })),
      fase: partida ? 'expedicao' : 'base',
      ...(!partida && { missoes: missoes() }),
    });
  }

  function darBoasVindas({ id, token, conexao }) {
    conexao.enviar({ tipo: 'bemvindo', id, token, codigo });
  }

  function enviarExpedicao(conexao) {
    conexao.enviar({ tipo: 'comecou', ...inicio });
    conexao.enviar({ tipo: 'mundo', ...partida.mundo() });
    conexao.enviar({ tipo: 'estado', ...partida.estado() });
  }

  function comecarSeProntos() {
    const grupo = conectadas();
    if (partida || grupo.length === 0 || !grupo.every((p) => p.pronto)) return;

    // Quem caiu antes do começo não vai junto.
    for (const p of pessoas.values()) if (!p.conexao) pessoas.delete(p.id);

    inicio = { partidaId: randomUUID(), semente: randomInt(2 ** 31) };
    partida = criarPartida({
      ...inicio,
      missao: missoes().escolhida,
      jogadores: grupo.map(({ id, nome, cor, aparencia, equipamento }) => ({ id, nome, cor, aparencia, equipamento })),
    });
    versaoDoMundo = partida.mundo().versao;
    avisarSala();
    for (const p of grupo) enviarExpedicao(p.conexao);
  }

  function terminar(resultado) {
    const resumo = partida.resumo();
    partida = null;
    inicio = null;
    ordemDasMissoes = embaralharMissoes(aleatorio);
    missao = null;
    for (const p of pessoas.values()) {
      p.pronto = false;
      if (p.conexao) p.conexao.enviar({ tipo: 'fim', ...resultado });
      else p.fimPendente = resultado;
    }
    avisarSala();
    aoTerminar(resultado, resumo);
  }

  function reconectar(pessoa, conexao) {
    const anterior = pessoa.conexao;
    if (anterior) {
      anterior.pessoa = null;
      anterior.encerrar();
    }
    pessoa.conexao = conexao;
    pessoa.foraSeg = 0;
    conexao.pessoa = pessoa;
    if (partida && !anterior) partida.voltar(pessoa.id);

    darBoasVindas(pessoa);
    // O resultado vai antes da sala, como em terminar(): o perfil precisa dele antes de ver a base.
    if (pessoa.fimPendente) {
      conexao.enviar({ tipo: 'fim', ...pessoa.fimPendente });
      pessoa.fimPendente = null;
    }
    avisarSala();
    if (partida) enviarExpedicao(conexao);
  }

  function entrar(conexao, { nome, token, aparencia }) {
    if (conexao.pessoa) return;
    const conhecida = comToken(token);
    if (conhecida) {
      reconectar(conhecida, conexao);
      return;
    }
    if (partida) {
      conexao.enviar({ tipo: 'recusado', motivo: 'em-andamento' });
      return;
    }
    if (pessoas.size >= CONFIG.maxJogadores) {
      // Na base, quem está desconectado cede a vaga.
      const vaga = [...pessoas.values()].find((p) => !p.conexao);
      if (!vaga) {
        conexao.enviar({ tipo: 'recusado', motivo: 'cheia' });
        return;
      }
      pessoas.delete(vaga.id);
    }

    const cores = new Set([...pessoas.values()].map((p) => p.cor));
    let cor = 0;
    while (cores.has(cor)) cor++;
    const pessoa = {
      id: randomUUID(),
      token: randomUUID(),
      nome: limparNome(nome) || `Jogador ${cor + 1}`,
      cor,
      aparencia: validarAparencia(aparencia),
      pronto: false,
      equipamento: null,
      conexao,
      foraSeg: 0,
      fimPendente: null,
    };
    pessoas.set(pessoa.id, pessoa);
    conexao.pessoa = pessoa;
    darBoasVindas(pessoa);
    avisarSala();
  }

  function naExpedicao({ id, conexao }, msg) {
    switch (msg.tipo) {
      case 'mover': {
        const { x, z, rotY, rotX, postura } = msg;
        if (!finitos(x, z, rotY, rotX) || !POSTURAS.has(postura)) return;
        const correcao = partida.mover(id, { x, z, rotY, rotX, postura });
        if (correcao) conexao.enviar({ tipo: 'corrigir', x: correcao.x, z: correcao.z });
        return;
      }
      case 'interagir':
        if (typeof msg.segurando === 'boolean') partida.interagir(id, msg.segurando);
        return;
      case 'atirar':
      case 'marcar':
      case 'lancarIsca': {
        const { rotY, rotX } = msg;
        if (finitos(rotY, rotX)) partida[msg.tipo](id, { rotY, rotX });
        return;
      }
      case 'mirar':
        if (typeof msg.mirando === 'boolean') partida.mirar(id, msg.mirando);
        return;
      case 'gatilho':
        if (typeof msg.apertado === 'boolean') partida.gatilho(id, msg.apertado);
        return;
      case 'largarItem':
        if (typeof msg.item === 'string') partida.largarItem(id, msg.item);
        return;
      case 'guardarArma':
        if (typeof msg.guardada === 'boolean') partida.guardarArma(id, msg.guardada);
        return;
      case 'largar':
      case 'pular':
      case 'usarCapsula':
      case 'recarregar':
      case 'acenar':
        partida[msg.tipo](id);
        return;
      case 'depurar':
        if (process.env.DEBUG_JOGO === '1' && typeof msg.cmd === 'string') {
          partida.depurar(msg.cmd, msg.arg);
        }
    }
  }

  return {
    /**
     * @param {(msg: object) => void} enviar
     * @param {() => void} [encerrar] chamado quando outra conexão assume o mesmo token
     */
    conectar(enviar, encerrar = () => {}) {
      const conexao = { enviar, encerrar, pessoa: null };
      return {
        /** @param {unknown} msg já lida do JSON, mas ainda não confiável */
        receber(msg) {
          if (msg === null || typeof msg !== 'object') return;
          if (msg.tipo === 'entrar') {
            entrar(conexao, msg);
          } else if (!conexao.pessoa) {
            // Só quem entrou pode mandar o resto.
          } else if (partida) {
            naExpedicao(conexao.pessoa, msg);
          } else if (msg.tipo === 'pronto') {
            conexao.pessoa.equipamento = validarEquipamento(msg.equipamento);
            conexao.pessoa.pronto = true;
            avisarSala();
            comecarSeProntos();
          } else if (msg.tipo === 'missao') {
            if (msg.id !== null && !missoes().oferta.some(({ id }) => id === msg.id)) return;
            missao = msg.id === null ? null : { id: msg.id, quem: conexao.pessoa.id };
            avisarSala();
          } else if (msg.tipo === 'aparencia') {
            conexao.pessoa.aparencia = validarAparencia(msg.aparencia);
            avisarSala();
          } else if (msg.tipo === 'sair') {
            pessoas.delete(conexao.pessoa.id);
            conexao.pessoa = null;
            avisarSala();
            comecarSeProntos();
          }
        },
        dentro: () => conexao.pessoa !== null,
        fechar() {
          const { pessoa } = conexao;
          if (!pessoa) return;
          conexao.pessoa = null;
          pessoa.conexao = null;
          pessoa.pronto = false;
          if (partida) partida.ausentar(pessoa.id);
          avisarSala();
          comecarSeProntos();
        },
      };
    },

    conhece: (token) => Boolean(comToken(token)),
    vazia: () => conectadas().length === 0,

    /** A sala deixou de existir: avisa quem está nela. */
    desfazer() {
      for (const { conexao } of conectadas()) {
        conexao.pessoa = null;
        conexao.enviar({ tipo: 'recusado', motivo: 'codigo' });
      }
      pessoas.clear();
      partida = null;
    },

    passo(dt) {
      let alguemSaiu = false;
      for (const p of pessoas.values()) {
        if (p.conexao) continue;
        p.foraSeg += dt;
        if (p.foraSeg > CONFIG.ausenteSeg) {
          pessoas.delete(p.id); // o token deixa de valer; a morte é da partida
          alguemSaiu = true;
        }
      }
      if (alguemSaiu) avisarSala();
      if (!partida) return;

      partida.passo(dt);
      for (const evento of partida.drenarEventos()) transmitir({ tipo: 'evento', ...evento });
      const mundo = partida.mundo();
      if (mundo.versao !== versaoDoMundo) {
        versaoDoMundo = mundo.versao;
        transmitir({ tipo: 'mundo', ...mundo });
      }
      transmitir({ tipo: 'estado', ...partida.estado() });
      const resultado = partida.resultado();
      if (resultado) terminar(resultado);
    },
  };
}
