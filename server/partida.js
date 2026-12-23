// ESQUELETO: as regras da expedição são da T05. Aqui só o formato de retorno.
import { CONFIG } from '../shared/config.js';
import { criarMaquina as criarMaquinaPadrao } from './maquina.js';

/**
 * @param {{partidaId:string, semente:number,
 *   jogadores:{id:string,nome:string,cor:number,equipamento:import('../shared/contratos.js').Equipamento}[]}} opcoes
 * @param {{criarMaquina?: typeof criarMaquinaPadrao}} [trocas] só em teste
 */
export function criarPartida(
  { partidaId, semente, jogadores },
  { criarMaquina = criarMaquinaPadrao } = {},
) {
  const maquina = criarMaquina({ aleatorio: () => 0 });

  return {
    /** @returns {{x:number, z:number}|null} */
    mover(id, m) {
      return null;
    },
    interagir(id, segurando) {},
    largar(id) {},
    atirar(id, { rotY, rotX }) {},
    lancarIsca(id, { rotY, rotX }) {},
    acenar(id) {},
    ausentar(id) {},
    voltar(id) {},
    passo(dt) {},
    /** @returns {import('../shared/contratos.js').Estado} */
    estado() {
      return {
        seq: 0,
        tSeg: 0,
        planetaMin: 0,
        ritmo: 1,
        motorRestaSeg: null,
        jogadores: jogadores.map(({ id, nome, cor }) => ({
          id,
          nome,
          cor,
          x: CONFIG.nave.x,
          z: CONFIG.nave.z,
          rotY: 0,
          rotX: 0,
          postura: 'pe',
          camada: 'Crista',
          ritmo: 1,
          fator: 1,
          ar: 100,
          estado: 'ativo',
          restaSeg: 0,
          mochila: [],
          espacos: CONFIG.perfil.mochila,
          municao: CONFIG.perfil.municao,
          iscas: CONFIG.perfil.iscas,
          nucleo: false,
          noGuincho: false,
          alvo: null,
          progresso: 0,
        })),
        maquina: maquina.estado(),
        guincho: { pos: 0, operador: null, passageiros: [] },
        nucleo: { x: CONFIG.nucleo.x, z: CONFIG.nucleo.z, ativo: false, portador: null },
        iscas: [],
      };
    },
    /** @returns {import('../shared/contratos.js').Mundo} */
    mundo() {
      return { versao: 0, itens: [], capsulas: [], recargasDaNave: CONFIG.ar.recargasDaNave };
    },
    /** @returns {import('../shared/contratos.js').Evento[]} */
    drenarEventos() {
      return [];
    },
    /** @returns {import('../shared/contratos.js').Resultado|null} */
    resultado() {
      return null;
    },
    /** @returns {object} dados do registro, sem nomes */
    resumo() {
      return {};
    },
    depurar(cmd) {},
  };
}
