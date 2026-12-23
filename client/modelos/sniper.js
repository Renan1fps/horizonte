// A agulha: um cano só, longo e grosso, tirado de um trilho, com uma luneta de latão por cima.
// Boca, cabo, mostrador e apoio da mão esquerda ficam onde ficam nas outras armas.
import { COURO as COUROS, PANO, anel, caixa, cilindro, esfera, peca } from './pecas.js';

const FERRO = '#34373a';
const CHAPA = '#565b4c';
const PARAFUSO = '#6b6963';
const COBRE = '#8a4f2c';
const LATAO = '#8c6a35';
const FITA = '#8d8064';
const PANO_VELHO = '#5c5a44';
const MADEIRA = '#54351f';
const AMBAR = '#ffab4a';
const VIDRO = '#0c1a20';

/** @param {(por: Function) => void} caboEMostrador  as peças que todas as armas têm */
export function pecasDaAgulha(osso, caboEMostrador) {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { osso, em, ...resto }));
  const deitado = [Math.PI / 2, 0, 0];
  const deLado = [0, 0, Math.PI / 2];
  const CANO = 0.062;

  // Corpo comprido e baixo, de uma chapa só dobrada, com reforços soldados.
  por(caixa(0.052, 0.07, 0.36, 0.008), FERRO, [0, 0.058, -0.1]);
  por(caixa(0.062, 0.04, 0.24, 0.01), CHAPA, [0, 0.058, -0.08]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) por(cilindro(0.0048, 0.0058, 0.005, 6), PARAFUSO, [s * 0.0325, 0.062, 0.02 - i * 0.048], { gira: deLado });
    por(caixa(0.003, 0.007, 0.2, 0.001), '#0b0b0c', [s * 0.0318, 0.045, -0.08]);
  }
  // Ferrolho: a haste sai para a direita e termina numa bola gasta.
  por(cilindro(0.011, 0.011, 0.11, 14), PARAFUSO, [0.012, 0.086, 0.0], { gira: deitado });
  por(cilindro(0.005, 0.006, 0.062, 10), PARAFUSO, [0.058, 0.073, 0.018], { gira: [0, 0, 1.15] });
  por(esfera(0.0125, 12), COBRE, [0.088, 0.06, 0.018]);
  // Pente curto, de duas balas
  por(caixa(0.036, 0.07, 0.085, 0.006), CHAPA, [0, 0.0, -0.135], { gira: [0.1, 0, 0] });
  for (let i = 0; i < 3; i++) por(caixa(0.04, 0.005, 0.088, 0.002), FERRO, [0, -0.02 + i * 0.017, -0.135 + i * 0.0017], { gira: [0.1, 0, 0] });

  // Cano pesado, com sulcos e uma boca que joga o sopro para os lados
  por(cilindro(0.0165, 0.0205, 0.38, 18), FERRO, [0, CANO, -0.43], { gira: deitado });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    por(caixa(0.0035, 0.004, 0.15, 0.001), '#101113', [Math.sin(a) * 0.0178, CANO + Math.cos(a) * 0.0178, -0.485], { gira: [0, 0, -a] });
  }
  por(caixa(0.052, 0.034, 0.07, 0.006), FERRO, [0, CANO, -0.6]);
  for (const s of [-1, 1]) for (const z of [-0.582, -0.606]) por(caixa(0.004, 0.02, 0.012, 0.002), '#050505', [s * 0.0258, CANO, z]);
  por(cilindro(0.0095, 0.0095, 0.004, 14), '#050505', [0, CANO, -0.6355], { gira: deitado });
  por(anel(0.0215, 0.0035, 18), COBRE, [0, CANO, -0.555]);

  // Apoio de madeira, com pano amarrado para não escorregar
  por(caixa(0.05, 0.034, 0.24, 0.012), MADEIRA, [0, 0.036, -0.35], { tipo: COUROS });
  for (let i = 0; i < 4; i++) por(cilindro(0.0305 + (i % 2) * 0.001, 0.03, 0.024, 16), PANO_VELHO, [0, 0.05, -0.41 - i * 0.02], { gira: [Math.PI / 2 + 0.14, 0, 0.1], tipo: PANO });
  por(caixa(0.012, 0.055, 0.003, 0.001), PANO_VELHO, [-0.03, 0.02, -0.468], { gira: [0.2, 0.3, 0.25], tipo: PANO });
  // Pés dobrados para a frente, por baixo do cano
  for (const s of [-1, 1]) {
    por(cilindro(0.0048, 0.0048, 0.17, 8), PARAFUSO, [s * 0.017, 0.028, -0.52], { gira: [Math.PI / 2, 0, s * 0.05] });
    por(cilindro(0.0075, 0.0065, 0.02, 8), '#17130f', [s * 0.017, 0.028, -0.61], { gira: deitado, tipo: COUROS });
  }

  // Luneta: dois sinos de latão num tubo escuro, presos por argolas
  const ALTO = 0.138;
  por(cilindro(0.0155, 0.0155, 0.2, 18), FERRO, [0, ALTO, -0.115], { gira: deitado });
  por(cilindro(0.0155, 0.025, 0.05, 20), LATAO, [0, ALTO, -0.235], { gira: deitado });
  por(cilindro(0.025, 0.025, 0.03, 20), LATAO, [0, ALTO, -0.274], { gira: deitado });
  por(cilindro(0.0215, 0.0155, 0.045, 20), LATAO, [0, ALTO, 0.005], { gira: deitado });
  por(anel(0.0245, 0.003, 22), FERRO, [0, ALTO, -0.289]);
  por(cilindro(0.0225, 0.0225, 0.003, 20), VIDRO, [0, ALTO, -0.287], { gira: deitado });
  por(cilindro(0.019, 0.019, 0.003, 20), VIDRO, [0, ALTO, 0.0275], { gira: deitado });
  por(cilindro(0.011, 0.011, 0.018, 14), LATAO, [0, ALTO + 0.021, -0.115]);
  por(cilindro(0.011, 0.011, 0.018, 14), LATAO, [0.021, ALTO, -0.115], { gira: deLado });
  por(caixa(0.003, 0.004, 0.012, 0.0005), AMBAR, [0, ALTO + 0.031, -0.115], { luz: 0.6 });
  for (const z of [-0.17, -0.05]) {
    por(anel(0.0165, 0.0045, 18), PARAFUSO, [0, ALTO, z]);
    por(caixa(0.018, 0.03, 0.014, 0.003), FERRO, [0, 0.108, z]);
  }
  por(caixa(0.028, 0.008, 0.2, 0.002), FERRO, [0, 0.094, -0.11]);
  for (let i = 0; i < 2; i++) por(cilindro(0.0168, 0.0168, 0.012, 16), FITA, [0, ALTO, -0.088 + i * 0.011], { gira: [Math.PI / 2 + 0.12, 0, 0], tipo: PANO });

  caboEMostrador(por);
  return p;
}
