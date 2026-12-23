// O esticamento de GLSL_PUXAR (shaders/atmosfera.js) para um ponto só: o que é preso a um corpo, mas é outra malha.
import { Vector3 } from 'three';
import { AR } from '../shaders/atmosfera.js';

const suave = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const olhar = new Vector3();
const lado = new Vector3();

/** Quanto um ponto da arma, no espaço dela, anda no mundo. @param {Vector3} p @param {import('three').Quaternion} olho */
export function cederNaMao(p, olho, relogio, saida) {
  const [engole, firme] = [AR.uEngole.value, AR.uFirme.value];
  const t = engole * 10;
  const cai = suave(0, 0.15, engole);
  const limitar = (v) => Math.min(1, Math.max(0, v));
  const s = suave(-0.4, -0.02, p.y) * ((0.06 + 0.94 * limitar((0.1 - p.z) / 0.75)) * (1 - cai) + (0.35 + 0.65 * limitar((0.42 - p.z) / 1.07)) * cai);
  const quanto = 0.5 * suave(0.15, 1, AR.uDesfaz.value) * (1 - 0.65 * firme);
  const paraOBuraco = 0.45 * (1 - firme) + (1 - 0.45 * (1 - firme)) * cai;
  olhar.set(0, 0, -1).applyQuaternion(olho).lerp(AR.uBuraco.value, paraOBuraco).normalize();
  lado.set(1, 0, 0).applyQuaternion(olho);
  return saida.copy(olhar).multiplyScalar(s * (quanto + 0.13 * t * t))
    .addScaledVector(lado, Math.sin(s * 7 - AR.uVento.value * 5) * s * s * (0.12 * quanto + 0.09 * t) * (1 - firme));
}

/** Leva `ponto`, no mundo, para onde o corpo esticado o põe antes da Maré. @param {import('three').Vector4} corpo  uCorpo dele */
export function esticarCorpo(ponto, corpo, camera) {
  const alto = Math.min(4, Math.max(0, ponto.y - corpo.y));
  const longe = camera ? suave(1.2, 3.5, Math.hypot(corpo.x - camera.x, corpo.y + 1 - camera.y, corpo.z - camera.z)) : 1;
  const quanto = (0.75 * suave(0.15, 1, AR.uDesfaz.value) + 0.8 * corpo.w) * longe;
  const fino = 1 - 0.4 * suave(0.3, 2, alto) * Math.min(quanto, 1);
  ponto.x = corpo.x + (ponto.x - corpo.x) * fino + Math.sin(alto * 2.2 - AR.uVento.value * 3) * 0.13 * alto * Math.min(quanto, 1.5);
  ponto.z = corpo.z + (ponto.z - corpo.z) * fino;
  olhar.copy(AR.uBuraco.value).multiplyScalar(0.6);
  olhar.y += 1;
  return ponto.addScaledVector(olhar.normalize(), alto * (0.3 + 0.3 * alto) * quanto);
}
