// Nos últimos minutos o buraco negro arrasta quem está a céu aberto na direção dele, que é o Fundo (+Z).
// É sempre mais fraco que o passo mais lento: atrapalha a volta, mas nunca impede de chegar à nave.
import { forcaDaAtracao } from './atracao.js';
import { CONFIG } from './config.js';

const { puxada: PUXADA, nave: NAVE } = CONFIG;
const NO_COMECO = forcaDaAtracao(PUXADA.comeca * CONFIG.mareMin);
const ABRIGO = NAVE.raio + 2.5; // até o pé da rampa, o casco protege

/** @returns {number} m/s em +Z, de 0 a PUXADA.velocidade */
export function velocidadeDaPuxada(planetaMin, { x, z }) {
  if (Math.hypot(x - NAVE.x, z - NAVE.z) <= ABRIGO) return 0;
  const parte = (forcaDaAtracao(planetaMin) - NO_COMECO) / (1 - NO_COMECO);
  return PUXADA.velocidade * Math.min(1, Math.max(0, parte));
}
