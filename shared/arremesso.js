// O arremesso da isca, igual no cliente, que desenha o arco, e no servidor, que decide onde ela cai.
import { CONFIG } from './config.js';
import { OBSTACULOS, altura } from './terreno.js';

const { isca: ISCA, vale: VALE } = CONFIG;
const PASSO_SEG = 1 / 30;
const LIMITE_SEG = 4;
const QUICA = 0.12; // raio da isca

/**
 * @param {{x:number, y:number, z:number}} mao de onde ela sai, com a altura absoluta
 * @param {number} rotY @param {number} rotX
 * @returns {{pontos:{x:number,y:number,z:number}[], seg:number}} o último ponto é onde ela fica
 */
export function arremessar(mao, rotY, rotX) {
  const sobe = Math.min(1.35, rotX + ISCA.angulo);
  const plano = Math.cos(sobe) * ISCA.impulso;
  let vx = -Math.sin(rotY) * plano;
  let vz = -Math.cos(rotY) * plano;
  let vy = Math.sin(sobe) * ISCA.impulso;
  let { x, y, z } = mao;
  const pontos = [{ x, y, z }];
  for (let seg = PASSO_SEG; ; seg += PASSO_SEG) {
    vy -= CONFIG.pulo.gravidade * PASSO_SEG;
    let nx = x + vx * PASSO_SEG;
    let nz = z + vz * PASSO_SEG;
    const bate = Math.abs(nx) > VALE.meiaLargura || nz < 0 || nz > VALE.zMax
      || Math.hypot(nx - mao.x, nz - mao.z) > ISCA.alcance
      || OBSTACULOS.some((t) => y < (t.topo ?? Infinity) && Math.hypot(t.x - nx, t.z - nz) < t.raio + QUICA);
    if (bate) {
      // Bateu num tronco ou chegou ao limite: cai ali mesmo.
      vx = vz = 0;
      nx = x;
      nz = z;
    }
    x = nx;
    z = nz;
    y += vy * PASSO_SEG;
    const chao = altura(z) + QUICA;
    if (y <= chao || seg >= LIMITE_SEG) {
      pontos.push({ x, y: chao, z });
      return { pontos, seg };
    }
    pontos.push({ x, y, z });
  }
}
