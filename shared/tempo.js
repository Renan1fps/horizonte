// ESQUELETO: a regra do tempo é da T02. Aqui só o formato de retorno.

/** @returns {import('./contratos.js').Camada} */
export function camadaEm(z) {
  return 'Crista';
}

/** @returns {number} */
export function ritmoDaCamada(camada) {
  return 1;
}

/**
 * @param {{id:string,x:number,z:number,estado:import('./contratos.js').EstadoJogador}[]} jogadores
 * @param {{x:number,z:number,ativo:boolean}} nucleo
 * @returns {{ritmo:number, porId:Record<string,{ritmo:number,fator:number}>}}
 */
export function calcularTempo(jogadores, nucleo) {
  return {
    ritmo: 1,
    porId: Object.fromEntries(jogadores.map(({ id }) => [id, { ritmo: 1, fator: 1 }])),
  };
}

/** @returns {number} em pontos de % */
export function gastoDeAr(fator, nivelTanque, dt) {
  return 0;
}

/** @returns {number} */
export function multiplicadorDaFome(planetaMin) {
  return 1;
}
