// Como um bicho contorna as árvores: olha à frente e escolhe o desvio mais curto em que o corpo passa.
import { CONFIG } from '../shared/config.js';
import { obstaculosPerto } from '../shared/terreno.js';

const PASSO_RAD = 0.13;
const TEIMA = 4;
const TENTATIVAS = 16; // de cada lado: até uns 120 graus

/** Metros livres a partir de (x, z) nesse rumo, até `longe`. */
function livreAte(x, z, rumo, longe, folga, perto) {
  const dx = -Math.sin(rumo);
  const dz = -Math.cos(rumo);
  let livre = longe;
  const parede = CONFIG.vale.meiaLargura - folga;
  if (Math.abs(x + dx * longe) > parede && Math.sign(dx) === Math.sign(x)) livre = Math.max(0, (parede - Math.abs(x)) / Math.abs(dx));
  for (const t of perto) {
    const [tx, tz, r] = [t.x - x, t.z - z, t.raio + folga];
    const ao = tx * dx + tz * dz;
    if (ao <= 0) continue; // já ficou para trás
    const lado2 = tx * tx + tz * tz - ao * ao;
    if (lado2 >= r * r) continue;
    livre = Math.min(livre, Math.max(0, ao - Math.sqrt(r * r - lado2)));
  }
  return livre;
}

/**
 * Pura. O rumo a tomar para ir de (x, z) na direção `rumo` sem dar numa árvore.
 * @param {number} longe  até onde olhar, em metros; perto do destino, só até ele
 * @param {number} folga  raio do corpo
 * @param {number} lado  1 ou -1: o lado por onde vinha contornando, para não ficar em dúvida
 * @returns {{rumo:number, lado:number}}
 */
export function desviar({ x, z, rumo, longe, folga, lado }) {
  const perto = obstaculosPerto(z).filter((t) => Math.abs(t.x - x) < longe + t.raio + folga && Math.abs(t.z - z) < longe + t.raio + folga);
  if (perto.length === 0) return { rumo, lado };
  let melhor = { rumo, lado };
  let maior = -1;
  for (let i = 0; i <= TENTATIVAS + TEIMA; i++) {
    for (const s of [lado, -lado]) {
      const quanto = s === lado ? i : i - TEIMA; // trocar de lado só vale se for bem mais curto
      if (quanto < (s === lado ? 0 : 1)) continue;
      const tenta = rumo + s * quanto * PASSO_RAD;
      const livre = livreAte(x, z, tenta, longe, folga, perto);
      if (livre >= longe - 1e-6) return { rumo: tenta, lado: s };
      if (livre > maior + 0.3) {
        maior = livre;
        melhor = { rumo: tenta, lado: s };
      }
    }
  }
  return melhor;
}
