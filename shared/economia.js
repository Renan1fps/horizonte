// ESQUELETO: perfil e economia são da T04. Aqui só o formato de retorno.

/** @typedef {import('./contratos.js').Perfil} Perfil */
/** @typedef {import('./contratos.js').Equipamento} Equipamento */

/** @returns {Perfil} */
export function perfilNovo() {
  return {
    versao: 1,
    pontos: 0,
    niveis: { tanque: 0, mochila: 0, coldre: 0 },
    partidasAplicadas: [],
    emExpedicao: null,
  };
}

/** @returns {Perfil} */
export function validarPerfil(obj) {
  return perfilNovo();
}

/** @returns {Equipamento} */
export function validarEquipamento(obj) {
  return {
    niveis: { tanque: 0, mochila: 0, coldre: 0 },
    extras: { municao: 0, iscas: 0 },
  };
}

/** @returns {Perfil|null} */
export function comprarMelhoria(perfil, nome) {
  return null;
}

/** @returns {number} */
export function custoExtras(extras) {
  return 0;
}

/** @returns {{perfil:Perfil, equipamento:Equipamento}|null} */
export function iniciarExpedicao(perfil, extras) {
  return null;
}

/** @returns {Perfil} */
export function aplicarResultado(perfil, resultado, meuId) {
  return structuredClone(perfil);
}

/** @returns {Perfil} */
export function cancelarExpedicao(perfil) {
  return { ...structuredClone(perfil), emExpedicao: null };
}
