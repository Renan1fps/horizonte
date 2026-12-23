// Quanto o vale já se desfez. Perto da Maré o buraco negro arranca o cenário e entorta a imagem. Só aparência:
// quem joga continua pisando no mesmo chão.
import { CONFIG } from '../shared/config.js';

const COMECA_MIN = 16; // minutos do planeta antes da Maré
const COM_MENOS_BALANCO = 0.2; // da distorção da imagem, para quem enjoa (tecla B)

/**
 * Pura. Fraco aos 45 min, pela metade perto dos 54 e inteiro na Maré.
 * @param {number} planetaMin
 * @returns {number} de 0 a 1, sempre crescente
 */
export function quantoDesfez(planetaMin) {
  return Math.min(1, Math.max(0, 1 - (CONFIG.mareMin - planetaMin) / COMECA_MIN)) ** 1.5;
}

/** Pura. Quanto a imagem entorta. @param {boolean} balanco  a escolha da tecla B */
export function quantoEntorta(desfez, balanco) {
  return desfez * (balanco ? 1 : COM_MENOS_BALANCO);
}
