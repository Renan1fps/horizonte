// ESQUELETO: o terreno é da T02. Aqui só o formato de retorno.

/** @returns {number} */
export function altura(z) {
  return 0;
}

/** @returns {number} x do centro da trilha */
export function centroDaTrilha(z) {
  return 0;
}

/** @type {import('./contratos.js').Tronco[]} */
export const TRONCOS = [];

/** @returns {{x:number, z:number}} */
export function resolverColisao(x, z, raio) {
  return { x, z };
}

/** @returns {() => number} números em [0,1) */
export function gerador(semente) {
  return () => 0;
}

/** @returns {{x:number, z:number}[]} */
export function espalhar(semente, quantidade, zMin, zMax) {
  return Array.from({ length: quantidade }, () => ({ x: 0, z: zMin }));
}
