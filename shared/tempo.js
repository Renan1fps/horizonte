// A regra do tempo: quanto mais fundo no vale, mais devagar o tempo passa para quem está lá.
import { CONFIG } from './config.js';

/** @typedef {import('./contratos.js').Camada} Camada */
/** @typedef {import('./contratos.js').EstadoJogador} EstadoJogador */

const CONTAM = new Set(['ativo', 'caido']);

function dadosDaCamadaEm(z) {
  return CONFIG.camadas.findLast((camada) => z >= camada.zMin) ?? CONFIG.camadas[0];
}

/** @returns {Camada} */
export function camadaEm(z) {
  return dadosDaCamadaEm(z).nome;
}

/** @param {Camada} camada @returns {number} */
export function ritmoDaCamada(camada) {
  return CONFIG.camadas.find(({ nome }) => nome === camada).ritmo;
}

/**
 * @param {{id:string,x:number,z:number,estado:EstadoJogador}[]} jogadores
 * @param {{x:number,z:number,ativo:boolean}} nucleo
 * @returns {{ritmo:number, porId:Record<string,{ritmo:number,fator:number}>}}
 */
export function calcularTempo(jogadores, nucleo) {
  const { raio, ritmoMinimo } = CONFIG.nucleo;
  const ritmos = new Map();
  let ritmo = 0;

  for (const j of jogadores) {
    let proprio = dadosDaCamadaEm(j.z).ritmo;
    if (CONTAM.has(j.estado)) {
      const naBolha = nucleo.ativo && Math.hypot(j.x - nucleo.x, j.z - nucleo.z) <= raio;
      if (naBolha) proprio = Math.max(proprio, ritmoMinimo);
      ritmo = Math.max(ritmo, proprio);
    }
    ritmos.set(j.id, proprio);
  }

  if (ritmo === 0) {
    ritmo = 1; // ninguém conta
  } else if (nucleo.ativo) {
    ritmo = Math.max(ritmo, dadosDaCamadaEm(nucleo.z).ritmo, ritmoMinimo);
  }

  const porId = {};
  for (const j of jogadores) {
    const proprio = ritmos.get(j.id);
    porId[j.id] = { ritmo: proprio, fator: CONTAM.has(j.estado) ? ritmo / proprio : 1 };
  }
  return { ritmo, porId };
}

/** @returns {number} em pontos de % */
export function gastoDeAr(fator, nivelTanque, dt) {
  const economia = CONFIG.perfil.tanquePorNivel * nivelTanque;
  return (CONFIG.ar.gastoPorMin * (1 - economia) * fator * dt) / 60;
}

/** Cada faixa vale até o seu limite, inclusive. Depois da última, vale a última. */
export function multiplicadorDaFome(planetaMin) {
  const { fome } = CONFIG.maquina;
  return (fome.find(({ ate }) => planetaMin <= ate * CONFIG.mareMin) ?? fome.at(-1)).mult;
}

/** Minutos do planeta que faltam em cada aviso da Maré: o primeiro e o urgente. */
export const AVISOS_DA_MARE_MIN = CONFIG.avisosDaMare.map((parte) => Math.round(parte * CONFIG.mareMin));
