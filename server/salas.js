// Várias salas ao mesmo tempo, cada uma com o seu código e a sua partida. Não conhece ws.
import { randomInt } from 'node:crypto';
import { DIGITOS_DO_CODIGO, lerCodigo } from '../shared/convite.js';
import { criarSala } from './sala.js';

const MAX_SALAS = 20;
const SALAS_POR_ENDERECO = 8; // ao mesmo tempo: uma pessoa só não ocupa o servidor inteiro
const VAZIA_SEG = 300; // maior que CONFIG.ausenteSeg: quem caiu ainda encontra a sala
const CODIGOS_ERRADOS = { vezes: 20, seg: 60 };
const SALAS_CRIADAS = { vezes: 10, seg: 600 };

/** Conta usos por endereço, só na memória, e esquece cada endereço quando o prazo dele passa. */
function criarLimite({ vezes, seg }) {
  const usos = new Map();
  return {
    passou: (endereco) => (usos.get(endereco)?.vezes ?? 0) >= vezes,
    contar(endereco) {
      const uso = usos.get(endereco);
      if (uso) uso.vezes++;
      else usos.set(endereco, { vezes: 1, restaSeg: seg });
    },
    passo(dt) {
      for (const [endereco, uso] of usos) {
        uso.restaSeg -= dt;
        if (uso.restaSeg <= 0) usos.delete(endereco);
      }
    },
  };
}

/**
 * @param {{criarPartida: Function, aoTerminar: (resultado:object, resumo:object) => void,
 *   maxSalas?: number}} opcoes
 */
export function criarSalas({ criarPartida, aoTerminar, maxSalas = MAX_SALAS }) {
  const salas = new Map(); // código -> { sala, endereco, vaziaSeg }
  const erros = criarLimite(CODIGOS_ERRADOS);
  const criacoes = criarLimite(SALAS_CRIADAS);

  function sortearCodigo() {
    for (;;) {
      const codigo = String(randomInt(10 ** DIGITOS_DO_CODIGO)).padStart(DIGITOS_DO_CODIGO, '0');
      if (!salas.has(codigo)) return codigo;
    }
  }

  /** Um erro numa partida fecha só a sala dela. */
  function proteger(codigo, fazer) {
    try {
      fazer();
    } catch (erro) {
      console.error('Uma sala foi fechada por um erro:', erro);
      const aberta = salas.get(codigo);
      salas.delete(codigo);
      aberta?.sala.desfazer();
    }
  }

  function abrir(endereco) {
    if (salas.size >= maxSalas) return { motivo: 'sem-salas' };
    const minhas = [...salas.values()].filter((s) => s.endereco === endereco).length;
    if (criacoes.passou(endereco) || minhas >= SALAS_POR_ENDERECO) return { motivo: 'espera' };
    criacoes.contar(endereco);
    const codigo = sortearCodigo();
    salas.set(codigo, { sala: criarSala({ criarPartida, aoTerminar, codigo }), endereco, vaziaSeg: 0 });
    return { codigo };
  }

  function procurar(endereco, { codigo: recebido, token }) {
    const codigo = lerCodigo(recebido);
    const aberta = salas.get(codigo);
    // Quem já tem lugar volta sempre. Para os outros, nem o código certo passa durante a espera.
    if (aberta?.sala.conhece(token)) return { codigo };
    if (erros.passou(endereco)) return { motivo: 'espera' };
    if (aberta) return { codigo };
    erros.contar(endereco);
    return { motivo: 'codigo' };
  }

  return {
    /**
     * @param {(msg: object) => void} enviar
     * @param {() => void} [encerrar] chamado quando outra conexão assume o mesmo token
     * @param {string} [endereco] de quem conectou, só para os limites; nunca é gravado
     */
    conectar(enviar, encerrar = () => {}, endereco = '') {
      let codigo = null;
      let lugar = null; // a conexão dentro da sala

      return {
        /** @param {unknown} msg já lida do JSON, mas ainda não confiável */
        receber(msg) {
          if (msg === null || typeof msg !== 'object') return;
          if (msg.tipo === 'ping') {
            if (Number.isFinite(msg.t)) enviar({ tipo: 'pong', t: msg.t });
            return;
          }
          if (lugar?.dentro()) {
            proteger(codigo, () => lugar.receber(msg));
            return;
          }
          if (msg.tipo !== 'criar' && msg.tipo !== 'entrar') return;
          const criar = msg.tipo === 'criar';
          const achada = criar ? abrir(endereco) : procurar(endereco, msg);
          if (achada.motivo) {
            enviar({ tipo: 'recusado', motivo: achada.motivo });
            return;
          }
          codigo = achada.codigo;
          lugar = salas.get(codigo).sala.conectar(enviar, encerrar);
          const { nome, token, aparencia } = msg;
          proteger(codigo, () => lugar.receber({ tipo: 'entrar', nome, aparencia, token: criar ? undefined : token }));
        },
        fechar() {
          if (lugar) proteger(codigo, () => lugar.fechar());
        },
      };
    },

    passo(dt) {
      erros.passo(dt);
      criacoes.passo(dt);
      for (const [codigo, aberta] of salas) {
        proteger(codigo, () => aberta.sala.passo(dt));
        aberta.vaziaSeg = aberta.sala.vazia() ? aberta.vaziaSeg + dt : 0;
        if (aberta.vaziaSeg > VAZIA_SEG) salas.delete(codigo);
      }
    },

    quantas: () => salas.size,
  };
}
