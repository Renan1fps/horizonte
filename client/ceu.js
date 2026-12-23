// ESQUELETO: o céu é da T08.
import { Vector3 } from 'three';

/** @param {{scene: import('three').Scene}} opcoes */
export function criarCeu({ scene }) {
  return {
    /** @param {import('../shared/contratos.js').Visao} visao */
    atualizar(dt, visao) {},
    /** @returns {Vector3} */
    direcaoDaLuz() {
      return new Vector3(0, -1, 0);
    },
  };
}
