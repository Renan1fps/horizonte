// ESQUELETO: câmera e movimento são da T07.

/** @param {{camera: import('three').PerspectiveCamera, elemento: HTMLElement, enviar: Function}} opcoes */
export function criarJogador({ camera, elemento, enviar }) {
  let x = 0;
  let z = 0;
  return {
    /** @param {import('../shared/contratos.js').Visao} visao */
    atualizar(dt, visao) {},
    corrigir(novoX, novoZ) {
      x = novoX;
      z = novoZ;
    },
    /** @returns {{x:number, z:number}} */
    posicao() {
      return { x, z };
    },
    destruir() {},
  };
}
