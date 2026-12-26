// O que se compra para cada arma, à vista de quem a segura e dos amigos: pente maior, silenciador e mira.
// Mesma oficina das armas: lata, cobre, fita e pano. As medidas são as de arma.js e sniper.js, com o cano para -Z.
import { COURO as COUROS, PANO, anel, caixa, cilindro, peca } from './pecas.js';

/** @typedef {import('../../shared/contratos.js').Peca} Peca */
/** @typedef {import('../../shared/contratos.js').Arma} Arma */

const FERRO = '#3a3d40';
const CHAPA = '#77694f';
const CHAPA_VELHA = '#5d5747';
const PARAFUSO = '#6b6963';
const COBRE = '#8a4f2c';
const FITA = '#8d8064';
const PANO_VELHO = '#5c5a44';
const LATAO = '#8c6a35';
const TINTA = '#4c5648'; // o verde gasto da lata do silenciador
const AMBAR = '#ffab4a';
const PRETO = '#050505';

const DEITADO = [Math.PI / 2, 0, 0];
const DE_LADO = [0, 0, Math.PI / 2];

// Onde a lata encaixa: eixo do cano, onde ela começa e a grossura.
const BOCA = {
  lancadora: { y: 0.062, z: -0.6, raio: 0.037 }, matraca: { y: 0.058, z: -0.585, raio: 0.043 }, agulha: { y: 0.062, z: -0.625, raio: 0.033 },
};
const LATA = 0.185;
/** Quanto a boca da arma avança com o silenciador. @param {Arma} arma @param {Peca[]} pecas */
export const bocaAvanca = (arma, pecas) => (pecas.includes('silenciador') ? LATA + BOCA[arma].z * -1 - 0.62 : 0);

function silenciador(por, arma) {
  const { y, z, raio } = BOCA[arma];
  const em = (d) => [0, y, z - d];
  por(cilindro(raio * 0.82, raio, 0.022, 22), FERRO, em(0.002), { gira: DEITADO });
  por(cilindro(raio, raio, LATA - 0.03, 24), TINTA, em(LATA / 2), { gira: DEITADO });
  por(cilindro(raio * 0.72, raio, 0.018, 24), TINTA, em(LATA - 0.008), { gira: [-Math.PI / 2, 0, 0] });
  por(anel(raio * 0.7, 0.004, 22), PARAFUSO, em(LATA));
  por(cilindro(0.0125, 0.0125, 0.004, 14), PRETO, em(LATA + 0.0005), { gira: DEITADO });
  for (const d of [0.02, LATA - 0.026]) por(anel(raio * 1.01, 0.0042, 24), PARAFUSO, em(d)); // as soldas das pontas
  // Pano enrolado no meio, para não queimar a mão, e a abraçadeira que o segura
  for (let i = 0; i < 4; i++) por(cilindro(raio + 0.0032 + (i % 2) * 0.001, raio + 0.0024, 0.024, 20), PANO_VELHO, em(0.058 + i * 0.019), { gira: [Math.PI / 2 + 0.13, 0, 0.1], tipo: PANO });
  por(anel(raio + 0.0045, 0.0028, 22), COBRE, em(0.05));
  por(caixa(0.012, 0.012, 0.012, 0.002), COBRE, [0, y + raio + 0.006, z - 0.05]);
  por(caixa(0.011, 0.034, 0.003, 0.001), PANO_VELHO, [-raio * 0.75, y - raio * 0.95, z - 0.125], { gira: [0.15, 0.3, 0.25], tipo: PANO });
}

/** Tambor deitado ao lado da caixa, com cintas. */
function pente(por, arma) {
  if (arma === 'lancadora') {
    const [x, y] = [-0.075, 0.012];
    por(cilindro(0.034, 0.034, 0.128, 20), COBRE, [x, y, -0.1], { gira: DEITADO });
    for (const s of [-1, 1]) por(cilindro(0.026, 0.034, 0.012, 20), CHAPA_VELHA, [x, y, -0.1 + s * 0.069], { gira: [s * Math.PI / 2, 0, 0] });
    for (const z of [-0.055, -0.145]) {
      por(anel(0.0345, 0.0042, 20), PARAFUSO, [x, y, z]);
      por(caixa(0.05, 0.014, 0.014, 0.003), FERRO, [x + 0.045, y - 0.004, z]);
    }
    por(caixa(0.006, 0.007, 0.07, 0.002), AMBAR, [x - 0.012, y + 0.0325, -0.1], { luz: 0.3 });
  } else if (arma === 'matraca') {
    // Outro tambor chato, colado no primeiro
    const [x, y, z] = [-0.058, -0.022, -0.155];
    por(cilindro(0.064, 0.064, 0.042, 26), CHAPA, [x, y, z], { gira: DE_LADO });
    for (const s of [-1, 1]) por(anel(0.0615, 0.005, 26), FERRO, [x + s * 0.021, y, z], { gira: [0, Math.PI / 2, 0] });
    por(cilindro(0.016, 0.02, 0.012, 14), COBRE, [x - 0.025, y, z], { gira: DE_LADO });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.9;
      por(caixa(0.005, 0.03, 0.01, 0.002), FERRO, [x - 0.022, y + Math.cos(a) * 0.038, z + Math.sin(a) * 0.038], { gira: [a, 0, 0] });
    }
    por(cilindro(0.0665, 0.0665, 0.014, 26), FITA, [x, y, z], { gira: DE_LADO, tipo: PANO });
  } else {
    // Um segundo pente, preso ao primeiro com fita, virado para baixo
    por(caixa(0.034, 0.078, 0.082, 0.006), CHAPA_VELHA, [-0.038, -0.014, -0.137], { gira: [0.1, 0, 0] });
    por(caixa(0.036, 0.05, 0.085, 0.006), CHAPA_VELHA, [0, -0.055, -0.141], { gira: [0.1, 0, 0] });
    for (const y of [0.0, -0.034]) por(caixa(0.0795, 0.014, 0.09, 0.004), FITA, [-0.0185, y, -0.137 + y * -0.1], { gira: [0.1, 0, 0.03], tipo: PANO });
    por(caixa(0.012, 0.005, 0.05, 0.002), AMBAR, [-0.038, 0.027, -0.133], { gira: [0.1, 0, 0], luz: 0.3 });
  }
}

/** Uma argola com três fios e uma brasa no pé: enquadra sem tapar. Na agulha, que já tem luneta, vai de lado. */
function mira(por, arma) {
  const naAgulha = arma === 'agulha';
  const [x, y, z, raio] = naAgulha ? [-0.05, 0.125, -0.08, 0.018] : [0, 0.138, -0.09, 0.0225];
  if (naAgulha) {
    por(caixa(0.034, 0.008, 0.02, 0.002), FERRO, [-0.032, 0.097, z]);
    // Aba de lata que faz sombra no vidro da luneta
    por(cilindro(0.027, 0.0265, 0.05, 20), CHAPA_VELHA, [0, 0.138, -0.312], { gira: DEITADO });
    por(cilindro(0.0235, 0.0235, 0.003, 20), PRETO, [0, 0.138, -0.3375], { gira: DEITADO });
    por(anel(0.027, 0.0028, 22), LATAO, [0, 0.138, -0.337]);
  } else {
    por(caixa(0.044, 0.012, 0.05, 0.004), FERRO, [0, 0.114, z]);
    for (const s of [-1, 1]) por(cilindro(0.0055, 0.0065, 0.008, 6), PARAFUSO, [s * 0.024, 0.114, z], { gira: DE_LADO });
  }
  for (const d of [-0.009, 0.009]) por(anel(raio, 0.0032, 26), d < 0 ? LATAO : FERRO, [x, y, z + d]);
  por(caixa(0.012, 0.008, 0.024, 0.002), FERRO, [x, y - raio - 0.003, z]);
  for (const a of [Math.PI / 2, -Math.PI / 2, 0]) {
    por(caixa(0.0011, raio * 0.6, 0.0011, 0.0003), PRETO, [x + Math.sin(a) * raio * 0.68, y + Math.cos(a) * raio * 0.68, z], { gira: [0, 0, -a] });
  }
  por(caixa(0.0024, raio * 0.62, 0.0024, 0.0005), AMBAR, [x, y - raio * 0.66, z], { luz: 1.1 });
  // A pilha, com um fio
  por(cilindro(0.0065, 0.0065, 0.026, 10), COBRE, [x + (naAgulha ? -0.022 : -0.03), y - raio * 0.75, z], { gira: DEITADO, tipo: COUROS });
}

const FAZER = { pente, silenciador, mira };

/** @param {Arma} arma @param {Peca[]} pecas @param {number} [osso] @returns {import('three').BufferGeometry[]} */
export function pecasCompradas(arma, pecas, osso = 0) {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { osso, em, ...resto }));
  for (const nome of pecas) FAZER[nome]?.(por, arma);
  return p;
}
