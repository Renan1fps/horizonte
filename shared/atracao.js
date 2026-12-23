// A atração do buraco negro: quase nada na maior parte da expedição e muito forte perto da Maré.
import { CONFIG } from './config.js';

const CURVA = 4; // aos 30 min é 0,06; aos 50, 0,48; aos 58, 0,87

/**
 * Pura. Quanto o buraco negro puxa o planeta.
 * @param {number} planetaMin minutos do planeta, de 0 a 60
 * @returns {number} de 0 a 1, sempre crescente
 */
export function forcaDaAtracao(planetaMin) {
  return Math.min(1, Math.max(0, planetaMin / CONFIG.mareMin)) ** CURVA;
}
