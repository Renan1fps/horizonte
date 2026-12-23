// O fim de quem fica: da Maré ao resumo, a câmera sai do chão e cai no buraco negro. Só aparência.
import { CONFIG } from '../shared/config.js';

const suave = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Pura. Quanto quem ficou já se debate no ar, de 0 a 1. */
export const quantoSolta = (engoliu) => suave(0, 0.07, engoliu);
const curto = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Pura. Quanto do fim já passou, de 0 (antes da Maré, ou nela) a 1. @param {{colapsoRestaSeg?:number|null}} estado */
export function quantoEngoliu({ colapsoRestaSeg }) {
  if (colapsoRestaSeg == null) return 0;
  return Math.min(1, Math.max(0, 1 - colapsoRestaSeg / CONFIG.colapsoSeg));
}

/** Pura. Quanto a tela já escureceu: inteira faltando 0,35 s, junto com o silêncio (VOO.calaSeg em som.js). */
export const quantoEscureceu = (engoliu) => suave(0.82, 0.965, engoliu);

/**
 * Pura. Onde a câmera está depois de uma parte do voo.
 * @param {{x:number, y:number, z:number, rotX:number, rotY:number, fov:number}} de  no instante da Maré
 * @param {{x:number, y:number, z:number}} rumo  unitário, da câmera ao buraco negro
 * @param {number} engoliu  de 0 a 1
 * @param {boolean} calmo  tecla B: devagar, sem tremer nem girar
 */
export function voar(de, rumo, engoliu, calmo) {
  const t = engoliu * CONFIG.colapsoSeg;
  const s = Math.max(0, t - 0.5);
  // Primeiro o peso some; depois a queda acelera.
  const sobe = (0.5 * (1 - Math.exp(-t * 1.6)) + 0.42 * s * s) * (calmo ? 0.6 : 1);
  const longe = 0.5 * s ** 3 * (calmo ? 0.4 : 1);
  const vira = calmo ? suave(0.4, 5.5, t) : suave(0.3, 3, t);
  const treme = calmo ? 0 : 0.012 * suave(0, 1.5, t) + 0.016 * suave(4, 8, t);
  const paraY = Math.atan2(-rumo.x, -rumo.z);
  const paraX = Math.asin(rumo.y);
  return {
    x: de.x + rumo.x * longe, y: de.y + sobe + rumo.y * longe, z: de.z + rumo.z * longe,
    rotX: de.rotX + (paraX - de.rotX) * vira + treme * (Math.sin(t * 37) * 0.6 + Math.sin(t * 23 + 1) * 0.4),
    rotY: de.rotY + curto(paraY - de.rotY) * vira + treme * (Math.sin(t * 31 + 2) * 0.6 + Math.sin(t * 19) * 0.4),
    rotZ: calmo ? 0 : 0.42 * suave(1, 8, t) * Math.sin(t * 0.55) + treme * Math.sin(t * 29),
    fov: de.fov + ((calmo ? 74 : 94) - de.fov) * suave(1, 8, t),
  };
}
