// As pedras da beira do mirante: a mesma conta desenha cada uma no cliente e a torna sólida nos dois lados.
import { CONFIG } from './config.js';

const ESTICA = [1.2, 0.75, 1]; // a bola de rocha é mais larga que alta
const PASSAGENS = [-14.5, 17.5]; // x, além da trilha
const PASSO = 0.15; // m, da grade em que se mede cada pedra
const TORNOZELO = 0.35; // m: até aqui a pessoa passa por cima
const CORPO = [TORNOZELO, 0.6, 0.9, 1.25, 1.6]; // m acima do chão

/** @returns {(x:number, y:number, z:number) => number} raio da pedra nesse rumo, dado por um vetor de tamanho 1 */
export function criarForma(gerador) {
  const sorteio = gerador(131);
  const cortes = Array.from({ length: 13 }, () => {
    const y = sorteio() * 2 - 1;
    const a = sorteio() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, d: 0.62 + sorteio() * 0.3 };
  });
  return (x, y, z) => {
    // Mínimo suave das distâncias até os planos que cortam a bola.
    let soma = Math.exp(-16);
    for (const n of cortes) {
      const frente = n.x * x + n.y * y + n.z * z;
      if (frente > 0.05) soma += Math.exp((-16 * n.d) / frente);
    }
    return 1.12 * (-Math.log(soma) / 16) + 0.05 * Math.sin(x * 3.1 + y * 2.3) + 0.025 * Math.sin(x * 9 + z * 7 + y * 5);
  };
}

/** O ponto da superfície nesse rumo, antes de crescer, girar e ir para o lugar. */
export const naSuperficie = (forma, x, y, z) => {
  const r = forma(x, y, z);
  return [x * r * ESTICA[0], y * r * ESTICA[1], z * r * ESTICA[2]];
};

/**
 * Lajes que saem do barranco e param pouco acima do chão da Crista, e pedrinhas entre elas.
 * `y` é o do centro; `giro` em volta da vertical e, antes dele, `inclina` em volta do x da pedra.
 * @returns {{x:number, y:number, z:number, sx:number, sy:number, sz:number, giro:number, inclina:number}[]}
 */
export function sortearPedras({ gerador, altura, livre }) {
  const { perfil } = CONFIG.vale;
  const [borda, topo] = perfil[1];
  const beira = gerador(83);
  const jeito = gerador(89);
  const pedras = [];
  const por = (x, y, z, sx, sy, sz, inclina) =>
    pedras.push({ x, y, z, sx, sy, sz, giro: jeito() * Math.PI * 2, inclina: (jeito() - 0.5) * inclina });
  for (let n = 0; n < 100; n++) {
    const x = -33 + beira() * 66;
    const s = 0.4 + beira() ** 1.7 * 1.5;
    const z = borda + 0.3 + s * 0.8 + beira() ** 2 * 4;
    if (!livre(x, z, 0.5 + s * 0.9)) continue;
    const alto = s * (0.55 + beira() * 0.4);
    const sobra = beira() ** 2 * 0.6 - 0.45;
    por(x, Math.min(topo + sobra, altura(z) + alto * 0.85) - alto * 0.8, z, s * 1.35, alto, s, 0.16);
  }
  for (let n = 0; n < 60; n++) {
    const x = -30 + beira() * 60;
    const z = borda - 2.5 + beira() * 2.8;
    if (!livre(x, z, 0.4)) continue;
    const s = 0.08 + beira() ** 2 * 0.3;
    por(x, altura(z) - s * 0.45, z, s * 1.3, s, s, 0.3);
  }
  // Subidas: no resto, de baixo, elas são um muro.
  return pedras.filter((p) => PASSAGENS.every((x) => Math.abs(p.x - x) > 1.6 + Math.max(p.sx, p.sz) * 1.1));
}

/**
 * Os círculos que cobrem o que cada pedra ocupa entre o tornozelo e a cabeça de quem anda ali.
 * @returns {{x:number, z:number, raio:number, topo:number}[]}  topo: altura absoluta; acima dela, tiro e isca passam
 */
export function medirPedras(pedras, { gerador, altura }) {
  const forma = criarForma(gerador);
  return pedras.flatMap((p) => {
    const [cg, sg, ci, si] = [Math.cos(p.giro), Math.sin(p.giro), Math.cos(p.inclina), Math.sin(p.inclina)];
    const dentro = (dx, dy, dz) => {
      const x = cg * dx - sg * dz;
      const w = sg * dx + cg * dz;
      const q = [x / p.sx / ESTICA[0], (ci * dy + si * w) / p.sy / ESTICA[1], (ci * w - si * dy) / p.sz / ESTICA[2]];
      const longe = Math.hypot(...q);
      return longe < 1e-6 || longe < forma(q[0] / longe, q[1] / longe, q[2] / longe);
    };
    const ocupados = [];
    const ate = Math.max(p.sx, p.sz) * 1.3;
    for (let dx = -ate; dx <= ate; dx += PASSO) {
      for (let dz = -ate; dz <= ate; dz += PASSO) {
        const chao = altura(p.z + dz);
        const altos = CORPO.filter((h) => dentro(dx, chao + h - p.y, dz));
        if (altos.length > 0) ocupados.push({ dx, dz, topo: chao + altos.at(-1) });
      }
    }
    if (ocupados.length < 8) return []; // uma ponta: ninguém tropeça no que mal se vê
    // O eixo comprido do que sobrou, e quantos círculos cabem ao longo dele.
    const media = (de) => ocupados.reduce((s, o) => s + de(o), 0) / ocupados.length;
    const [mx, mz] = [media((o) => o.dx), media((o) => o.dz)];
    const eixo = 0.5 * Math.atan2(2 * media((o) => (o.dx - mx) * (o.dz - mz)), media((o) => (o.dx - mx) ** 2 - (o.dz - mz) ** 2));
    const [ux, uz] = [Math.cos(eixo), Math.sin(eixo)];
    const faixa = (de) => {
      const v = ocupados.map(de);
      const [min, max] = [Math.min(...v) - PASSO / 2, Math.max(...v) + PASSO / 2];
      return { meio: (min + max) / 2, metade: (max - min) / 2 };
    };
    const u = faixa((o) => o.dx * ux + o.dz * uz);
    const v = faixa((o) => o.dz * ux - o.dx * uz);
    const raio = Math.min(u.metade, v.metade);
    const sobra = u.metade - raio;
    const quantos = 1 + Math.ceil(sobra / (raio * 0.7));
    const topo = Math.max(...ocupados.map((o) => o.topo));
    return Array.from({ length: quantos }, (_, i) => {
      const ao = u.meio + (quantos === 1 ? 0 : -sobra + (2 * sobra * i) / (quantos - 1));
      return { x: p.x + ao * ux - v.meio * uz, z: p.z + ao * uz + v.meio * ux, raio, topo };
    });
  });
}
