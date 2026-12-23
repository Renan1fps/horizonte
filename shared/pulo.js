// O pulo, igual no cliente e no servidor: perto do fim, o buraco negro tira o peso de quem pula.
import { forcaDaAtracao } from './atracao.js';
import { CONFIG } from './config.js';
import { DEGRAU, altura, pisoEm } from './terreno.js';

const { gravidade, impulso, alivioNoFim } = CONFIG.pulo;

/** @typedef {{y:number, vy:number, piso:number}} Salto  y é a altura dos pés acima do terreno, em metros;
 *  piso, a do que há debaixo deles: 0 no terreno, mais em cima de uma pedra */

/** @returns {Salto} */
export const noChao = (piso = 0) => ({ y: piso, vy: 0, piso });

/** @returns {Salto} */
export const saltar = (piso = 0) => ({ y: piso, vy: impulso, piso });

export const noAr = ({ y, vy, piso }) => y > piso || vy > 0;

/** @param {Salto} salto @returns {Salto} */
export function passoDoSalto({ y, vy, piso }, planetaMin, dt) {
  if (y <= piso && vy <= 0) return noChao(piso);
  const g = gravidade * (1 - alivioNoFim * forcaDaAtracao(planetaMin));
  const novo = { y: y + vy * dt - (g * dt * dt) / 2, vy: vy - g * dt, piso };
  return novo.y <= piso ? noChao(piso) : novo;
}

/**
 * Quem andou de um lugar a outro sobe na pedra baixa, desce o degrau pequeno e, da beira alta, cai.
 * @param {Salto} salto @param {{z:number}} de @param {{x:number, z:number}} para @returns {Salto}
 */
export function pisar(salto, de, para) {
  const pes = altura(de.z) + salto.y;
  const piso = pisoEm(para.x, para.z, pes);
  if (piso === 0 && salto.piso === 0) return salto; // quase sempre: no terreno, o pulo acompanha a ladeira
  const y = Math.max(piso, pes - altura(para.z));
  const assenta = salto.vy <= 0 && !noAr(salto) && y - piso <= DEGRAU;
  return assenta || (y <= piso && salto.vy <= 0) ? noChao(piso) : { y, vy: salto.vy, piso };
}

/** Com o Núcleo nos braços, sem ar ou a bordo de algo, ninguém pula. */
export const podePular = ({ estado, ar, nucleo, noGuincho, naNave }) =>
  estado === 'ativo' && ar > 0 && !nucleo && !noGuincho && !naNave;
