// O pulo, igual no cliente e no servidor: perto do fim, o buraco negro tira o peso de quem pula.
import { forcaDaAtracao } from './atracao.js';
import { CONFIG } from './config.js';

const { gravidade, impulso, alivioNoFim } = CONFIG.pulo;

/** @typedef {{y:number, vy:number}} Salto  y é a altura dos pés acima do chão, em metros */

/** @returns {Salto} */
export const noChao = () => ({ y: 0, vy: 0 });

/** @returns {Salto} */
export const saltar = () => ({ y: 0, vy: impulso });

export const noAr = ({ y, vy }) => y > 0 || vy > 0;

/** @param {Salto} salto @returns {Salto} */
export function passoDoSalto({ y, vy }, planetaMin, dt) {
  if (y <= 0 && vy <= 0) return noChao();
  const g = gravidade * (1 - alivioNoFim * forcaDaAtracao(planetaMin));
  const novo = { y: y + vy * dt - (g * dt * dt) / 2, vy: vy - g * dt };
  return novo.y <= 0 ? noChao() : novo;
}

/** Com o Núcleo nos braços, sem ar ou a bordo de algo, ninguém pula. */
export const podePular = ({ estado, ar, nucleo, noGuincho, naNave }) =>
  estado === 'ativo' && ar > 0 && !nucleo && !noGuincho && !naNave;
