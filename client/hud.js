// ESQUELETO: a interface da expedição é da T10.

/** @param {{raiz: HTMLElement}} opcoes */
export function criarHud({ raiz }) {
  return {
    /** @param {import('../shared/contratos.js').Visao} visao */
    atualizar(dt, visao) {},
    aviso(texto, seg) {},
  };
}
