// ESQUELETO: os sons são da T11.

export function criarSom() {
  return {
    iniciar() {},
    /** @param {import('../shared/contratos.js').Visao} visao */
    atualizar(dt, visao) {},
    volume(v) {},
  };
}
