// ESQUELETO: a caçadora é da T06. Aqui só o formato de retorno.
import { CONFIG } from '../shared/config.js';

/** @param {{aleatorio: () => number}} opcoes */
export function criarMaquina({ aleatorio }) {
  return {
    /** @param {import('../shared/contratos.js').Ruido} ruido */
    ouvir(ruido) {},
    acertar() {},
    /** @returns {{derrubados: string[]}} */
    passo(dt, { jogadores, planetaMin }) {
      return { derrubados: [] };
    },
    /** @returns {import('../shared/contratos.js').Estado['maquina']} */
    estado() {
      return { x: 0, z: CONFIG.maquina.inicio.zMin, rotY: 0, estado: 'vagar' };
    },
  };
}
