// O corpo de cada pessoa: quatro trajes, cinco capacetes e cinco detalhes, na cor de pano escolhida.
// A cor viva da vaga na sala fica sempre nos mesmos lugares: ombros, mochila, crista do capacete e símbolo.
import { CircleGeometry } from 'three';
import { PANOS, validarAparencia } from '../aparencia.js';
import { PECAS_DA_ARMA } from './arma.js';
import {
  COURO as DE_COURO, PANO as DE_PANO, anel, caixa, cilindro, esfera, haste, juntar, peca, reta,
} from './pecas.js';

/** Uma cor e uma forma por jogador. As cores são as de base.css. */
export const CORES = ['#f2a33a', '#7cc4d8', '#a9cf7a', '#e79ab0'];
export const LADOS = [24, 3, 4, 4]; // círculo, triângulo, quadrado, losango
export const GIRO = [0, Math.PI / 2, Math.PI / 4, 0];

export const [TRONCO, CABECA, BRACO_E, ANTE_E, BRACO_D, ANTE_D, COXA_E, CANELA_E, COXA_D, CANELA_D, ARMA] = Array(11).keys();
export const COXA = 0.45;
export const CANELA = 0.45;
export const BRACO = 0.31;

const COURO = '#4a3322';
const BORRACHA = '#26282a';
const BOTA = '#2b241d';
const METAL = '#55585a';
const CHAPA = '#6d6a60';
const LATAO = '#8a6a35';
const VISOR = '#0b0f12';
const LA = '#7d2f24';
const CORDA = '#9a8157';
const deitado = [Math.PI / 2, 0, 0];

const simbolo = (cor, raio) => {
  const g = new CircleGeometry(raio, LADOS[cor]);
  g.rotateZ(GIRO[cor]);
  return g;
};

const TRAJES = [
  function remendado({ por, couro }) {
    couro(TRONCO, caixa(0.36, 0.2, 0.08, 0.03), COURO, [0, 0.4, -0.18]);
    for (const s of [-1, 1]) {
      couro(TRONCO, caixa(0.13, 0.13, 0.1, 0.03), COURO, [s * 0.2, 0.1, -0.17]);
      couro(TRONCO, caixa(0.055, 0.5, 0.03, 0.01), COURO, [s * 0.15, 0.36, -0.175], { gira: [0, 0, s * 0.12] });
    }
    for (const coxa of [COXA_E, COXA_D]) couro(coxa, caixa(0.05, 0.16, 0.14, 0.02), COURO, [0, -0.2, 0.09]);
    por(TRONCO, anel(0.17, 0.055, 18), METAL, [0, 0.6, 0], { gira: deitado });
  },

  function blindado({ por, tinta }) {
    // Peito em duas chapas, com um vão entre elas, e a barriga em três gomos.
    for (const s of [-1, 1]) {
      por(TRONCO, caixa(0.215, 0.27, 0.1, 0.035), CHAPA, [s * 0.112, 0.43, -0.165], { gira: [0.08, s * -0.16, 0] });
      por(TRONCO, cilindro(0.012, 0.012, 0.02, 8), METAL, [s * 0.185, 0.53, -0.215], { gira: deitado });
      por(TRONCO, caixa(0.14, 0.2, 0.07, 0.03), CHAPA, [s * 0.16, 0.0, -0.145], { gira: [-0.12, 0, s * 0.1] });
    }
    for (let i = 0; i < 3; i++) por(TRONCO, caixa(0.34 - i * 0.02, 0.055, 0.06, 0.02), METAL, [0, 0.265 - i * 0.062, -0.175]);
    por(TRONCO, cilindro(0.17, 0.23, 0.1, 18), CHAPA, [0, 0.61, 0]);
    for (const [braco, ante, s] of [[BRACO_E, ANTE_E, -1], [BRACO_D, ANTE_D, 1]]) {
      por(braco, caixa(0.19, 0.2, 0.23, 0.06), CHAPA, [s * 0.05, -0.02, 0], { gira: [0, 0, s * 0.3] });
      por(braco, caixa(0.2, 0.045, 0.24, 0.018), tinta, [s * 0.065, 0.045, 0], { gira: [0, 0, s * 0.3] });
      por(braco, caixa(0.17, 0.07, 0.2, 0.03), METAL, [s * 0.04, -0.15, 0], { gira: [0, 0, s * 0.2] });
      por(ante, caixa(0.06, 0.2, 0.13, 0.025), CHAPA, [s * 0.065, -0.12, 0]);
    }
    for (const [coxa, canela, s] of [[COXA_E, CANELA_E, -1], [COXA_D, CANELA_D, 1]]) {
      por(coxa, caixa(0.17, 0.25, 0.06, 0.028), CHAPA, [s * 0.02, -0.19, 0.095]);
      por(canela, caixa(0.14, 0.12, 0.06, 0.028), METAL, [0, 0.0, 0.085]);
      por(canela, caixa(0.13, 0.25, 0.05, 0.022), CHAPA, [0, -0.2, 0.09]);
    }
  },

  function andarilho({ por, pano, couro, tinta, claro, escuro }) {
    // Capa curta de ombro a ombro, aberta embaixo, e o saiote que balança com o quadril.
    pano(TRONCO, cilindro(0.2, 0.43, 0.42, 22), claro, [0, 0.42, 0.01], { escala: [1, 1, 0.8] });
    pano(TRONCO, cilindro(0.435, 0.445, 0.035, 22), tinta, [0, 0.2, 0.01], { escala: [1, 1, 0.8] });
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.6;
      pano(TRONCO, haste([Math.sin(a) * 0.21, 0.6, -Math.cos(a) * 0.17], [Math.sin(a) * 0.43, 0.23, -Math.cos(a) * 0.345], 0.012, 0.022, 6), escuro, [0, 0, 0]);
    }
    pano(TRONCO, anel(0.19, 0.075, 20), escuro, [0, 0.6, 0.01], { gira: [Math.PI / 2 + 0.1, 0, 0], escala: [1.05, 1, 1] });
    for (const s of [-1, 1]) {
      pano(TRONCO, caixa(0.2, 0.36, 0.035, 0.015), escuro, [s * 0.13, -0.12, -0.17], { gira: [0.12, 0, s * 0.06] });
      pano(TRONCO, caixa(0.2, 0.4, 0.035, 0.015), claro, [s * 0.13, -0.14, 0.18], { gira: [-0.14, 0, s * 0.06] });
    }
    couro(TRONCO, caixa(0.06, 0.05, 0.04, 0.012), COURO, [0.14, 0.52, -0.21], { gira: [0.4, 0, 0] });
    for (const ante of [ANTE_E, ANTE_D]) for (let i = 0; i < 4; i++) pano(ante, anel(0.073, 0.012, 14), CORDA, [0, -0.06 - i * 0.034, 0], { gira: [Math.PI / 2 + 0.15, 0, 0] });
    for (const canela of [CANELA_E, CANELA_D]) for (let i = 0; i < 5; i++) pano(canela, anel(0.09, 0.012, 14), CORDA, [0, -0.1 - i * 0.045, 0], { gira: [Math.PI / 2 + 0.12, 0, 0] });
  },

  function mergulhador({ por, couro }) {
    // Gola de latão, mangueiras do tanque ao peito, e borracha em gomos nas juntas.
    por(TRONCO, cilindro(0.2, 0.3, 0.13, 22), LATAO, [0, 0.58, 0], { escala: [1, 1, 0.85] });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      por(TRONCO, esfera(0.018, 8), LATAO, [Math.sin(a) * 0.255, 0.6, Math.cos(a) * 0.215]);
    }
    por(TRONCO, caixa(0.24, 0.15, 0.09, 0.03), LATAO, [0, 0.38, -0.185]);
    por(TRONCO, cilindro(0.04, 0.04, 0.02, 14), VISOR, [-0.065, 0.31, -0.225], { gira: deitado });
    por(TRONCO, cilindro(0.028, 0.028, 0.02, 14), '#d8c79a', [0.07, 0.31, -0.225], { gira: deitado });
    for (const s of [-1, 1]) {
      const pontos = [[s * 0.1, 0.38, -0.2], [s * 0.24, 0.45, -0.2], [s * 0.31, 0.55, -0.06], [s * 0.29, 0.62, 0.12], [s * 0.27, 0.56, 0.24]];
      pontos.slice(1).forEach((para, i) => couro(TRONCO, haste(pontos[i], para, 0.026, 0.026, 8), BORRACHA, [0, 0, 0]));
      for (const p of pontos.slice(1, -1)) couro(TRONCO, esfera(0.027, 8), BORRACHA, p);
      por(TRONCO, caixa(0.09, 0.1, 0.07, 0.015), METAL, [s * 0.14, 0.12, -0.19]);
    }
    por(TRONCO, caixa(0.09, 0.1, 0.07, 0.015), METAL, [0, 0.12, -0.195]);
    for (const [osso, raio, de] of [[ANTE_E, 0.078, 0.02], [ANTE_D, 0.078, 0.02], [CANELA_E, 0.098, 0.04], [CANELA_D, 0.098, 0.04]]) {
      for (let i = 0; i < 4; i++) couro(osso, anel(raio, 0.016, 16), BORRACHA, [0, de - i * 0.032, 0], { gira: deitado });
      por(osso, cilindro(raio * 1.02, raio * 1.02, 0.035, 14), LATAO, [0, -0.2, 0]);
    }
  },
];

const CAPACETES = [
  function redondo({ por, pano, couro, tinta, claro }) {
    pano(CABECA, esfera(0.2, 20), claro, [0, 0.17, 0.01], { escala: [1, 1.04, 1.08] });
    por(CABECA, esfera(0.165, 18), VISOR, [0, 0.17, -0.075], { escala: [1, 0.72, 0.95] });
    por(CABECA, anel(0.15, 0.022, 22), METAL, [0, 0.17, -0.135], { escala: [1.05, 0.8, 1] });
    por(CABECA, caixa(0.09, 0.05, 0.36, 0.02), tinta, [0, 0.375, 0.02]);
    for (const s of [-1, 1]) por(CABECA, cilindro(0.06, 0.07, 0.06, 12), METAL, [s * 0.205, 0.16, 0.02], { gira: [0, 0, Math.PI / 2] });
    por(CABECA, caixa(0.07, 0.03, 0.03, 0.01), '#ffc873', [0.12, 0.33, -0.14], { luz: 2 });
    couro(CABECA, cilindro(0.045, 0.055, 0.1, 10), COURO, [0, 0.03, -0.2], { gira: [1.2, 0, 0] });
  },

  function escafandro({ por, tinta }) {
    por(CABECA, esfera(0.215, 24), LATAO, [0, 0.18, 0], { escala: [1, 1.03, 1] });
    por(CABECA, anel(0.185, 0.03, 24), LATAO, [0, 0.0, 0], { gira: deitado });
    // Vigias: a da frente, com grade, e uma de cada lado.
    for (const [a, raio] of [[0, 0.1], [1.35, 0.065], [-1.35, 0.065]]) {
      const [s, c] = [Math.sin(a), Math.cos(a)];
      por(CABECA, cilindro(raio * 1.12, raio * 1.12, 0.07, 20), LATAO, [-s * 0.19, 0.19, -c * 0.19], { gira: [Math.PI / 2, 0, -a] });
      por(CABECA, cilindro(raio, raio, 0.075, 20), VISOR, [-s * 0.192, 0.19, -c * 0.192], { gira: [Math.PI / 2, 0, -a] });
      por(CABECA, anel(raio * 1.08, 0.013, 20), METAL, [-s * 0.227, 0.19, -c * 0.227], { gira: [0, a, 0] });
    }
    for (const i of [-1, 0, 1]) {
      por(CABECA, cilindro(0.007, 0.007, 0.2, 6), METAL, [i * 0.05, 0.19, -0.238]);
      por(CABECA, cilindro(0.007, 0.007, 0.2, 6), METAL, [0, 0.19 + i * 0.05, -0.24], { gira: [0, 0, Math.PI / 2] });
    }
    por(CABECA, caixa(0.09, 0.05, 0.3, 0.02), tinta, [0, 0.4, 0.02]);
    por(CABECA, cilindro(0.03, 0.04, 0.08, 10), METAL, [0.13, 0.36, 0.06], { gira: [0.2, 0, -0.6] });
  },

  function soldador({ por, pano, couro, tinta, escuro }) {
    pano(CABECA, esfera(0.19, 20), escuro, [0, 0.17, 0.02], { escala: [1, 1.06, 1.06] });
    // A máscara: três chapas dobradas e uma fresta acesa.
    por(CABECA, caixa(0.22, 0.33, 0.05, 0.02), CHAPA, [0, 0.15, -0.19], { gira: [0.06, 0, 0] });
    for (const s of [-1, 1]) {
      por(CABECA, caixa(0.17, 0.31, 0.04, 0.018), CHAPA, [s * 0.165, 0.155, -0.125], { gira: [0.03, s * -0.95, 0] });
      por(CABECA, cilindro(0.045, 0.045, 0.05, 12), METAL, [s * 0.2, 0.2, 0.0], { gira: [0, 0, Math.PI / 2] });
      por(CABECA, caixa(0.018, 0.11, 0.012, 0.004), METAL, [s * 0.05, 0.06, -0.222], { gira: [0.06, 0, 0] });
    }
    por(CABECA, caixa(0.2, 0.075, 0.03, 0.012), METAL, [0, 0.21, -0.208], { gira: [0.06, 0, 0] });
    por(CABECA, caixa(0.17, 0.026, 0.03, 0.006), '#ffd9a0', [0, 0.21, -0.213], { gira: [0.06, 0, 0], luz: 1.2 });
    couro(CABECA, caixa(0.4, 0.045, 0.4, 0.02), COURO, [0, 0.29, -0.0]);
    por(CABECA, caixa(0.1, 0.05, 0.34, 0.02), tinta, [0, 0.375, 0.02]);
  },

  function filtro({ por, pano, couro, tinta, claro, escuro }) {
    // Capuz de pano sobre a máscara de borracha: dois olhos redondos e o filtro no queixo.
    pano(CABECA, esfera(0.205, 20), claro, [0, 0.18, 0.035], { escala: [1, 1.05, 1.05] });
    pano(CABECA, anel(0.165, 0.035, 22), escuro, [0, 0.175, -0.09], { escala: [1, 1.15, 1] });
    couro(CABECA, esfera(0.155, 18), BORRACHA, [0, 0.16, -0.08], { escala: [1, 1.12, 0.85] });
    for (const s of [-1, 1]) {
      por(CABECA, cilindro(0.056, 0.062, 0.05, 16), METAL, [s * 0.07, 0.2, -0.195], { gira: [Math.PI / 2, 0, s * -0.25] });
      por(CABECA, cilindro(0.045, 0.045, 0.054, 16), '#1c3a3c', [s * 0.07, 0.2, -0.197], { gira: [Math.PI / 2, 0, s * -0.25] });
      couro(CABECA, caixa(0.02, 0.03, 0.2, 0.006), BORRACHA, [s * 0.165, 0.2, -0.02], { gira: [0, s * 0.15, 0] });
    }
    por(CABECA, cilindro(0.06, 0.05, 0.11, 16), METAL, [0, 0.055, -0.235], { gira: [1.15, 0, 0] });
    por(CABECA, cilindro(0.063, 0.063, 0.02, 16), LATAO, [0, 0.076, -0.283], { gira: [1.15, 0, 0] });
    por(CABECA, caixa(0.09, 0.05, 0.32, 0.02), tinta, [0, 0.385, 0.05]);
  },

  function panoramico({ por, tinta, claro }) {
    por(CABECA, esfera(0.215, 24), claro, [0, 0.18, 0.03], { escala: [1, 1.02, 1] });
    por(CABECA, esfera(0.21, 26), '#4a3110', [0, 0.18, -0.03], { escala: [0.97, 0.86, 0.98] });
    por(CABECA, anel(0.2, 0.018, 28), METAL, [0, 0.18, -0.035], { escala: [1.03, 0.98, 1], gira: [0.1, 0, 0] });
    for (const s of [-1, 1]) {
      por(CABECA, cilindro(0.065, 0.075, 0.05, 14), METAL, [s * 0.215, 0.17, 0.02], { gira: [0, 0, Math.PI / 2] });
      por(CABECA, cilindro(0.022, 0.022, 0.05, 10), '#ffc873', [s * 0.2, 0.29, -0.09], { gira: deitado, luz: 2 });
    }
    por(CABECA, caixa(0.1, 0.05, 0.3, 0.02), tinta, [0, 0.39, 0.05]);
  },
];

const DETALHES = [
  function antena({ por, tinta }) {
    por(TRONCO, cilindro(0.008, 0.012, 0.5, 5), METAL, [-0.2, 0.98, 0.32]);
    por(TRONCO, esfera(0.028, 8), tinta, [-0.2, 1.24, 0.32], { luz: 3 });
  },

  function cachecol({ pano }) {
    pano(TRONCO, anel(0.2, 0.06, 20), LA, [0, 0.625, -0.01], { gira: [Math.PI / 2 + 0.12, 0, 0] });
    pano(TRONCO, anel(0.19, 0.05, 20), LA, [0, 0.675, 0], { gira: [Math.PI / 2 - 0.1, 0.12, 0] });
    pano(TRONCO, caixa(0.11, 0.1, 0.09, 0.03), LA, [-0.11, 0.59, -0.235], { gira: [0.2, 0, 0.3] });
    pano(TRONCO, caixa(0.1, 0.36, 0.03, 0.012), LA, [-0.15, 0.4, -0.255], { gira: [0.1, 0, -0.1] });
    pano(TRONCO, caixa(0.09, 0.27, 0.03, 0.012), LA, [-0.06, 0.44, -0.265], { gira: [0.06, 0.2, 0.14] });
    for (let i = 0; i < 4; i++) pano(TRONCO, reta(0.012, 0.05, 0.02), LA, [-0.2 + i * 0.027, 0.2, -0.273], { gira: [0.1, 0, -0.1] });
  },

  function flamula({ por, pano, tinta }) {
    por(TRONCO, cilindro(0.01, 0.014, 0.95, 6), METAL, [-0.2, 1.12, 0.32], { gira: [0.06, 0, 0.05] });
    por(TRONCO, esfera(0.02, 8), LATAO, [-0.225, 1.6, 0.35]);
    // Três panos em curva: parece vento mesmo parada.
    for (const [x, y, z, l, a, g] of [[0.065, 1.44, 0.345, 0.2, 0.26, 0.2], [0.14, 1.43, 0.4, 0.15, 0.2, -0.75], [0.15, 1.42, 0.5, 0.13, 0.13, -1.5]]) {
      pano(TRONCO, reta(l, a, 0.012), tinta, [-0.18 + x, y, z], { gira: [0, g, -0.04] });
    }
  },

  function corda({ por, pano }) {
    for (let i = 0; i < 4; i++) pano(TRONCO, anel(0.13 - (i % 2) * 0.012, 0.018, 20), CORDA, [0.33 + i * 0.016 - 0.02, 0.2 + (i % 2) * 0.01, 0.22], { gira: [0.05 * i, Math.PI / 2 + 0.08 * (i - 1.5), 0] });
    pano(TRONCO, caixa(0.09, 0.05, 0.05, 0.015), CORDA, [0.335, 0.32, 0.22]);
    por(TRONCO, haste([0.35, 0.09, 0.22], [0.35, -0.1, 0.24], 0.012, 0.012, 8), METAL, [0, 0, 0]);
    for (const s of [-1, 1]) por(TRONCO, haste([0.35, -0.1, 0.24], [0.35, -0.04, 0.24 + s * 0.075], 0.011, 0.004, 8), METAL, [0, 0, 0]);
  },

  function lanterna({ por }) {
    por(TRONCO, caixa(0.06, 0.07, 0.06, 0.015), METAL, [-0.2, 0.55, -0.17]);
    por(TRONCO, cilindro(0.045, 0.035, 0.11, 14), METAL, [-0.2, 0.575, -0.22], { gira: [-Math.PI / 2, 0, 0] });
    por(TRONCO, cilindro(0.037, 0.037, 0.02, 14), '#fff0d0', [-0.2, 0.575, -0.272], { gira: deitado, luz: 4 });
    por(TRONCO, anel(0.045, 0.008, 14), LATAO, [-0.2, 0.575, -0.275]);
  },
];

/** @param {number} cor  a vaga na sala, de 0 a 3 @param {string} arma @param {import('../aparencia.js').Aparencia} [aparencia] */
export function geometriaDoTraje(cor, arma, aparencia) {
  const { corpo, capacete, cor: doPano, detalhe } = validarAparencia(aparencia);
  const tinta = CORES[cor];
  const [claro, escuro] = PANOS[doPano];
  const p = [];
  const por = (osso, g, c, em, resto) => p.push(peca(g, c, { osso, em, ...resto }));
  const pano = (osso, g, c, em, resto) => por(osso, g, c, em, { tipo: DE_PANO, ...resto });
  const couro = (osso, g, c, em, resto) => por(osso, g, c, em, { tipo: DE_COURO, ...resto });
  const feito = { por, pano, couro, tinta, claro, escuro };

  // Tronco: origem no quadril, frente em -Z.
  pano(TRONCO, caixa(0.42, 0.3, 0.3, 0.1), escuro, [0, 0.04, 0]);
  pano(TRONCO, caixa(0.5, 0.44, 0.34, 0.13), claro, [0, 0.36, 0]);
  couro(TRONCO, caixa(0.52, 0.07, 0.36, 0.03), COURO, [0, 0.13, 0]);
  por(TRONCO, simbolo(cor, 0.065), tinta, [0, 0.42, [-0.226, -0.24, -0.345, -0.236][corpo]], { gira: [corpo === 2 ? 0.55 : 0, Math.PI, 0] });
  // Mochila: a cor da pessoa ocupa a parte de trás, que é a que mais se vê.
  couro(TRONCO, caixa(0.44, 0.56, 0.2, 0.07), COURO, [0, 0.36, 0.27]);
  pano(TRONCO, caixa(0.46, 0.28, 0.16, 0.06), tinta, [0, 0.53, 0.33]);
  pano(TRONCO, caixa(0.36, 0.16, 0.12, 0.04), claro, [0, 0.2, 0.39]);
  por(TRONCO, simbolo(cor, 0.1), '#efe6d2', [0, 0.53, 0.413]);
  pano(TRONCO, cilindro(0.085, 0.085, 0.56, 12), tinta, [0, 0.74, 0.25], { gira: [0, 0, Math.PI / 2] });
  for (const s of [-1, 1]) {
    por(TRONCO, cilindro(0.055, 0.055, 0.42, 10), METAL, [s * 0.27, 0.34, 0.26]);
    por(TRONCO, esfera(0.055, 8), METAL, [s * 0.27, 0.55, 0.26]);
  }
  por(TRONCO, cilindro(0.045, 0.045, 0.1, 10), '#ffab4a', [0.25, 0.08, 0.36], { luz: 2.5 });
  por(TRONCO, cilindro(0.055, 0.055, 0.03, 10), METAL, [0.25, 0.145, 0.36]);

  // Membros: origem na junta de cima, descendo em -Y.
  for (const [braco, ante, s] of [[BRACO_E, ANTE_E, -1], [BRACO_D, ANTE_D, 1]]) {
    pano(braco, esfera(0.115, 12), tinta, [s * 0.01, 0, 0], { escala: [1, 0.85, 1] });
    pano(braco, cilindro(0.085, 0.075, BRACO, 10), claro, [0, -BRACO / 2, 0]);
    couro(ante, esfera(0.075, 10), COURO, [0, 0, 0]);
    pano(ante, cilindro(0.075, 0.06, 0.24, 10), escuro, [0, -0.13, 0]);
    por(ante, cilindro(0.082, 0.082, 0.05, 10), METAL, [0, -0.2, 0]);
    couro(ante, caixa(0.09, 0.13, 0.09, 0.035), COURO, [0, -0.3, 0]);
  }
  for (const [coxa, canela] of [[COXA_E, CANELA_E], [COXA_D, CANELA_D]]) {
    pano(coxa, cilindro(0.115, 0.095, COXA, 10), claro, [0, -COXA / 2, 0]);
    couro(canela, esfera(0.09, 10), COURO, [0, 0, 0.02]);
    pano(canela, cilindro(0.09, 0.085, CANELA - 0.06, 10), escuro, [0, -0.2, 0]);
    couro(canela, caixa(0.15, 0.14, 0.19, 0.05), BOTA, [0, -CANELA + 0.04, 0]);
    couro(canela, caixa(0.14, 0.09, 0.16, 0.04), BOTA, [0, -CANELA + 0.02, 0.12]);
    pano(canela, reta(0.155, 0.02, 0.2), tinta, [0, -CANELA + 0.12, 0]);
  }
  TRAJES[corpo](feito);
  CAPACETES[capacete](feito); // origem no pescoço
  DETALHES[detalhe](feito);
  // O osso da arma tem a frente em +Z; o cano nasce virado para -Z. Um pouco maior, para se ler de longe.
  for (const g of PECAS_DA_ARMA[arma](ARMA)) p.push(g.rotateY(Math.PI).scale(1.25, 1.25, 1.25));
  return juntar(p, { articulada: true });
}
