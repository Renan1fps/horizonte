// As armas: a lançadora curta de ferro e a matraca de cinco canos, com a munição escrita na traseira. Servem à mão da própria pessoa,
// desenhada bem junto da câmera, e à dos amigos.
import {
  AdditiveBlending, CanvasTexture, CapsuleGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SRGBColorSpace,
  ShaderMaterial, Vector3, Euler,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { validarArma, validarPecas } from '../../shared/economia.js';
import { PANOS, aparenciaPossivel } from '../aparencia.js';
import {
  COURO as COUROS, PANO, anel, aproximar, caixa, cilindro, criarTinta, deitar, esfera, giroCurto, haste, juntar, peca,
} from './pecas.js';
import { bocaAvanca, pecasCompradas } from './acessorios.js';
import { cederNaMao } from './estica.js';
import { AR, NA_MAO } from '../shaders/atmosfera.js';
import { pecasDaAgulha } from './sniper.js';

const FERRO = '#3a3d40';
const CHAPA = '#77694f';
const CHAPA_VELHA = '#5d5747';
const PARAFUSO = '#6b6963';
const COBRE = '#8a4f2c';
const COURO = '#573a24';
const REMENDO = '#7d5a40';
const FITA = '#8d8064';
const LINHA = '#c9b68c';
const AMBAR = '#ffab4a';
const OXIDO = '#6e3f2b';
const MADEIRA = '#5a3b22';
const BORRACHA = '#222426';
const LATAO = '#8a6a35';

/** O que as duas armas têm igual, porque a mão e o contador ficam no mesmo lugar. */
function pecasDoCaboEMostrador(por) {
  const deitado = [Math.PI / 2, 0, 0];
  // Cabo enfaixado e guarda-mato
  por(caixa(0.036, 0.15, 0.05, 0.012), COURO, [0, -0.055, 0.025], { gira: [0.25, 0, 0], tipo: COUROS });
  for (let i = 0; i < 5; i++) por(caixa(0.0395, 0.009, 0.0535, 0.004), '#2c1e14', [0, -0.02 - i * 0.022, 0.034 - i * 0.0056], { gira: [0.25 + (i % 2) * 0.1, 0, 0.07], tipo: COUROS });
  por(anel(0.028, 0.004, 14), FERRO, [0, -0.012, -0.045], { gira: [0, Math.PI / 2, 0] });

  // Mostrador: uma caixinha aparafusada na traseira
  por(caixa(0.082, 0.058, 0.026, 0.005), FERRO, [0, 0.064, 0.082]);
  por(caixa(0.072, 0.006, 0.01, 0.002), CHAPA, [0, 0.09, 0.094]);
  por(caixa(0.072, 0.006, 0.01, 0.002), CHAPA, [0, 0.038, 0.094]);
  for (const s of [-1, 1]) {
    por(caixa(0.007, 0.056, 0.01, 0.002), CHAPA, [s * 0.0365, 0.064, 0.094]);
    for (const y of [0.09, 0.038]) por(cilindro(0.004, 0.004, 0.004, 6), PARAFUSO, [s * 0.036, y, 0.1], { gira: deitado });
  }
}

/** A empunhadura fica na origem e o cano aponta para -Z. */
function pecasDaLancadora(osso = 0) {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { osso, em, ...resto }));
  const solta = (g, c, resto) => por(g, c, [0, 0, 0], resto);
  const deitado = [Math.PI / 2, 0, 0];
  const deLado = [0, 0, Math.PI / 2];

  // Caixa: duas chapas parafusadas sobre um miolo escuro, com uma fresta entre elas.
  por(caixa(0.06, 0.092, 0.33, 0.006), FERRO, [0, 0.055, -0.1]);
  por(caixa(0.075, 0.072, 0.15, 0.009), CHAPA, [0, 0.062, 0.0]);
  por(caixa(0.075, 0.058, 0.135, 0.009), CHAPA_VELHA, [0, 0.069, -0.152]);
  por(caixa(0.07, 0.034, 0.16, 0.007), FERRO, [0, 0.022, -0.17]);
  for (const s of [-1, 1]) {
    for (const [y, z] of [[0.085, 0.055], [0.038, 0.055], [0.085, -0.055], [0.088, -0.1], [0.05, -0.205], [0.088, -0.205]]) {
      por(cilindro(0.0062, 0.0072, 0.006, 6), PARAFUSO, [s * 0.0385, y, z], { gira: deLado });
    }
    for (let i = 0; i < 4; i++) por(caixa(0.004, 0.026, 0.009, 0.001), '#0b0b0c', [s * 0.0372, 0.066, -0.125 - i * 0.017], { gira: [0.35, 0, 0] });
  }
  // Janela por onde se vê a carga
  por(caixa(0.004, 0.02, 0.07, 0.002), '#101012', [-0.0375, 0.055, 0.0]);
  por(caixa(0.004, 0.009, 0.056, 0.002), AMBAR, [-0.0385, 0.055, 0.0], { luz: 0.35 });

  // Trilho de cima, dentado
  por(caixa(0.03, 0.012, 0.4, 0.003), FERRO, [0, 0.107, -0.12]);
  for (let i = 0; i < 13; i++) por(caixa(0.036, 0.009, 0.015, 0.002), FERRO, [0, 0.116, 0.05 - i * 0.028]);

  // Tambor de cobre, preso por duas cintas
  por(cilindro(0.04, 0.04, 0.12, 18), COBRE, [0, 0.008, -0.1], { gira: deitado });
  for (const z of [-0.05, -0.15]) por(anel(0.0405, 0.0045, 20), PARAFUSO, [0, 0.008, z]);

  // Cano, com camisa furada e boca reforçada
  por(cilindro(0.017, 0.017, 0.36, 16), FERRO, [0, 0.062, -0.43], { gira: deitado });
  por(cilindro(0.03, 0.03, 0.15, 18), CHAPA_VELHA, [0, 0.062, -0.325], { gira: deitado });
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.5;
    for (const z of [-0.29, -0.325, -0.36]) por(cilindro(0.0065, 0.0065, 0.003, 8), '#08080a', [Math.sin(a) * 0.0295, 0.062 + Math.cos(a) * 0.0295, z], { gira: [0, 0, -a] });
  }
  por(anel(0.03, 0.004, 18), PARAFUSO, [0, 0.062, -0.4]);
  por(anel(0.03, 0.004, 18), PARAFUSO, [0, 0.062, -0.25]);
  por(cilindro(0.028, 0.024, 0.06, 16), FERRO, [0, 0.062, -0.59], { gira: deitado });
  por(anel(0.026, 0.0045, 18), COBRE, [0, 0.062, -0.617]);
  por(cilindro(0.019, 0.019, 0.004, 14), '#050505', [0, 0.062, -0.6205], { gira: deitado });
  // Fita enrolada no cano, uma volta por cima da outra
  for (let i = 0; i < 6; i++) por(cilindro(0.0222 + (i % 2) * 0.0009, 0.0212 + (i % 3) * 0.0008, 0.021, 16), FITA, [0, 0.062, -0.435 - i * 0.0165], { gira: [Math.PI / 2 + 0.16, 0, 0.1], tipo: PANO });
  por(caixa(0.012, 0.002, 0.05, 0.001), FITA, [-0.021, 0.05, -0.55], { gira: [0.5, 0.2, 0.9], tipo: PANO });

  // Fio que alimenta o mostrador, preso por presilhas
  const fio = [[0.043, 0.03, -0.24], [0.047, 0.045, -0.19], [0.0445, 0.036, -0.12], [0.046, 0.05, -0.04], [0.043, 0.045, 0.05]];
  fio.slice(1).forEach((ate, i) => solta(haste(fio[i], ate, 0.0042, 0.0042, 7), '#1a1512', { tipo: COUROS }));
  for (const [x, y, z] of fio.slice(1, 4)) por(caixa(0.008, 0.014, 0.009, 0.002), PARAFUSO, [x, y, z]);

  // Mira: um poste com brasa e duas abas
  por(caixa(0.012, 0.012, 0.018, 0.003), FERRO, [0, 0.095, -0.4]);
  por(caixa(0.005, 0.03, 0.005, 0.001), FERRO, [0, 0.112, -0.4]);
  por(caixa(0.006, 0.009, 0.006, 0.001), AMBAR, [0, 0.13, -0.4], { luz: 1.2 });
  for (const s of [-1, 1]) por(caixa(0.005, 0.02, 0.012, 0.0015), FERRO, [s * 0.0125, 0.129, 0.03]);

  pecasDoCaboEMostrador(por);
  return p;
}

/**
 * A matraca: cinco canos finos amarrados em feixe, um por bala da rajada, e um tambor chato de sucata embaixo.
 * Boca, cabo, mira e apoio da mão esquerda ficam onde ficam na lançadora.
 */
function pecasDaMatraca(osso = 0) {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { osso, em, ...resto }));
  const deitado = [Math.PI / 2, 0, 0];
  const deLado = [0, 0, Math.PI / 2];
  const EIXO = 0.058;

  // Corpo estreito e alto, de chapa dobrada, com uma tampa que se abre por cima.
  por(caixa(0.058, 0.098, 0.3, 0.008), FERRO, [0, 0.052, -0.075]);
  por(caixa(0.07, 0.05, 0.2, 0.012), OXIDO, [0, 0.076, -0.09]);
  por(caixa(0.066, 0.034, 0.09, 0.006), CHAPA_VELHA, [0, 0.03, 0.02]);
  por(caixa(0.074, 0.012, 0.05, 0.003), FITA, [0, 0.078, -0.03]); // duas listras de aviso
  por(caixa(0.074, 0.012, 0.012, 0.003), FITA, [0, 0.078, -0.075]);
  for (const s of [-1, 1]) {
    for (const [y, z] of [[0.09, 0.0], [0.062, 0.0], [0.09, -0.18], [0.062, -0.18], [0.03, 0.055]]) {
      por(cilindro(0.0055, 0.0065, 0.006, 6), PARAFUSO, [s * 0.0355, y, z], { gira: deLado });
    }
  }
  // Alavanca do ferrolho, do lado direito
  por(caixa(0.004, 0.012, 0.1, 0.002), '#0b0b0c', [0.0352, 0.05, -0.12]);
  por(cilindro(0.005, 0.005, 0.034, 8), PARAFUSO, [0.05, 0.05, -0.09], { gira: deLado });
  por(esfera(0.0095, 10), COBRE, [0.068, 0.05, -0.09]);

  // Tambor chato, de pé, com raios soldados e a janela que mostra as balas
  por(cilindro(0.07, 0.07, 0.05, 26), CHAPA_VELHA, [0, -0.022, -0.155], { gira: deLado });
  for (const s of [-1, 1]) {
    por(anel(0.067, 0.0055, 26), FERRO, [s * 0.026, -0.022, -0.155], { gira: [0, Math.PI / 2, 0] });
    por(cilindro(0.018, 0.022, 0.012, 14), COBRE, [s * 0.03, -0.022, -0.155], { gira: [0, 0, -s * Math.PI / 2] });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      por(caixa(0.005, 0.034, 0.01, 0.002), FERRO, [s * 0.027, -0.022 + Math.cos(a) * 0.041, -0.155 + Math.sin(a) * 0.041], { gira: [a, 0, 0] });
    }
  }
  for (let i = 0; i < 4; i++) por(caixa(0.02, 0.004, 0.009, 0.0015), AMBAR, [0, 0.0405 - i * 0.0006, -0.128 - i * 0.017 + 0.01], { luz: 0.3 });

  // O feixe de canos, amarrado por três cintas
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const [x, y] = [Math.sin(a) * 0.0185, EIXO + Math.cos(a) * 0.0185];
    por(cilindro(0.0088, 0.0088, 0.4, 10), k % 2 ? FERRO : '#46443f', [x, y, -0.415], { gira: deitado });
    por(anel(0.0088, 0.0024, 12), COBRE, [x, y, -0.612]);
    por(cilindro(0.0062, 0.0062, 0.004, 10), '#050505', [x, y, -0.6145], { gira: deitado });
  }
  for (const z of [-0.236, -0.43, -0.575]) por(cilindro(0.0305, 0.0305, 0.016, 20), PARAFUSO, [0, EIXO, z], { gira: deitado });
  // Apoio de madeira para a mão esquerda, com frisos
  por(cilindro(0.031, 0.029, 0.15, 14), MADEIRA, [0, EIXO, -0.33], { gira: deitado, tipo: COUROS });
  for (let i = 0; i < 6; i++) por(anel(0.0305, 0.0022, 18), '#24170e', [0, EIXO, -0.272 - i * 0.023]);
  // Quebra-chamas: três garras que passam da boca
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 3;
    por(caixa(0.012, 0.005, 0.07, 0.002), OXIDO, [Math.sin(a) * 0.032, EIXO + Math.cos(a) * 0.032, -0.6], { gira: [0, 0, -a] });
  }

  // Alça de vergalhão por cima, que também serve de trilho para a mira
  por(caixa(0.02, 0.01, 0.34, 0.003), FERRO, [0, 0.107, -0.13]);
  por(caixa(0.012, 0.03, 0.012, 0.003), FERRO, [0, 0.095, -0.43]);
  por(caixa(0.012, 0.012, 0.16, 0.003), FERRO, [0, 0.104, -0.36]);
  por(anel(0.013, 0.0026, 18), FERRO, [0, 0.125, -0.42]);
  por(caixa(0.0045, 0.0045, 0.006, 0.001), AMBAR, [0, 0.125, -0.42], { luz: 1.2 });
  for (const s of [-1, 1]) por(caixa(0.005, 0.02, 0.012, 0.0015), FERRO, [s * 0.0125, 0.122, 0.03]);

  pecasDoCaboEMostrador(por);
  return p;
}

/** Uma por chave de CONFIG.armas. */
export const PECAS_DA_ARMA = { lancadora: pecasDaLancadora, matraca: pecasDaMatraca, agulha: (osso = 0) => pecasDaAgulha(osso, pecasDoCaboEMostrador) };

/**
 * Manga em volta do eixo Y, do punho (y 0) ao cotovelo. O pano faz dobras, mais juntas perto do punho.
 * Um recorte de ângulo e altura, com `folga`, vira um remendo que segue as mesmas dobras.
 */
function manga(alto, raio, raioNoFim, { a0 = 0, a1 = Math.PI * 2, y0 = 0, y1 = alto, folga = 0 } = {}) {
  const inteira = a1 - a0 > 6.28;
  const lados = inteira ? 30 : 8;
  const g = new CylinderGeometry(1, 1, 1, lados, inteira ? 64 : 10, true, a0, a1 - a0);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = y0 + (p.getY(i) + 0.5) * (y1 - y0);
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const junto = Math.exp(-y * 9);
    const onda = Math.sin(y * 150 + 2.4 * Math.sin(a + 0.7) + 1.1 * Math.sin(a * 2 + 2));
    const larga = Math.sin(y * 52 + 1.9 * Math.sin(a - 1.1) + 0.9 * Math.sin(a * 3));
    const r = (raio + (raioNoFim - raio) * (y / alto)) * (1 + 0.13 * junto + (0.02 + 0.085 * junto) * onda + 0.06 * larga * Math.min(1, y * 9)) + folga;
    p.setXYZ(i, Math.sin(a) * r, y, Math.cos(a) * r);
  }
  const soldada = mergeVertices(g, 1e-5);
  soldada.computeVertexNormals();
  return soldada;
}

/**
 * Braço com a manga do traje escolhido e punho de couro, do pulso para trás. `vira` gira o remendo para a vista.
 * @param {import('../aparencia.js').Aparencia} veste
 */
function pecasDoBraco(pulso, cotovelo, veste, { vira, gordo = 1 }) {
  const p = [];
  const alto = Math.hypot(...pulso.map((v, i) => cotovelo[i] - v));
  const por = (g, c, resto) => p.push(peca(deitar(g, pulso, cotovelo), c, resto));
  const [r0, r1] = [0.036 * gordo, 0.06 * gordo];
  // Punho da luva: abre em boca, com debrum e fivela.
  por(cilindro(r0 * 1.24, r0 * 0.86, 0.075, 22).translate(0, 0.018, 0), COURO, { tipo: COUROS });
  por(anel(r0 * 1.24, 0.0035, 26).rotateX(Math.PI / 2).translate(0, 0.0555, 0), '#2c1e14', { tipo: COUROS });
  por(cilindro(r0 * 1.09, r0 * 1.03, 0.017, 22).translate(0, 0.02, 0), '#2a1d13', { tipo: COUROS });
  por(caixa(0.022, 0.022, 0.006, 0.002).translate(0, 0.02, r0 * 1.09).rotateY(vira - 0.5), PARAFUSO);
  por(caixa(0.013, 0.011, 0.008, 0.001).translate(0, 0.02, r0 * 1.09).rotateY(vira - 0.5), '#1a120c');
  const forma = (corte) => manga(alto, r0, r1, corte).translate(0, 0.03, 0);
  por(forma(), PANOS[veste.cor][0], { tipo: PANO });
  const raioEm = (y) => r0 + (r1 - r0) * (y / alto);
  if (veste.corpo === 1) {
    // Blindado: duas chapas que seguem o braço, presas por rebites.
    for (const [y, comprido] of [[0.125, 0.12], [0.262, 0.13]]) {
      const raio = raioEm(y) * 1.13 + 0.004;
      por(caixa(raio * 1.5, comprido, 0.012, 0.005).translate(0, y + 0.03, raio).rotateY(vira), CHAPA);
      for (const s of [-1, 1]) {
        por(caixa(raio * 0.75, comprido * 0.96, 0.01, 0.004).translate(0, y + 0.03, raio * 1.02).rotateY(vira + s * 0.92), CHAPA_VELHA);
        for (const c of [-1, 1]) por(cilindro(0.0042, 0.0042, 0.005, 8).rotateX(Math.PI / 2).translate(s * raio * 0.6, y + 0.03 + c * comprido * 0.4, raio + 0.007).rotateY(vira), PARAFUSO);
      }
    }
    return p;
  }
  if (veste.corpo === 2) {
    // Andarilho: corda enrolada no antebraço.
    for (let i = 0; i < 8; i++) {
      const y = 0.075 + i * 0.0125;
      por(anel(raioEm(y) * 1.12, 0.0062, 26).rotateX(Math.PI / 2 + 0.14 * Math.sin(i * 2.3)).translate(0, y + 0.03, 0), FITA, { tipo: PANO });
    }
    return p;
  }
  if (veste.corpo === 3) {
    // Mergulhador: gomos de borracha e uma braçadeira de latão.
    for (let i = 0; i < 9; i++) por(anel(raioEm(0.08 + i * 0.019) * 1.05, 0.0085, 26).rotateX(Math.PI / 2).translate(0, 0.11 + i * 0.019, 0), BORRACHA, { tipo: COUROS });
    por(cilindro(raioEm(0.055) * 1.2, raioEm(0.05) * 1.2, 0.022, 26).translate(0, 0.08, 0), LATAO);
    return p;
  }
  // Remendo costurado
  const r = { a0: vira - 0.52, a1: vira + 0.52, y0: 0.115, y1: 0.2 };
  por(forma({ ...r, folga: 0.0022 }), REMENDO, { tipo: PANO });
  const ponto = (a, y, deitada) => {
    const raio = raioEm(y) * 1.03 + 0.0045;
    por(caixa(deitada ? 0.0022 : 0.009, deitada ? 0.009 : 0.0022, 0.003, 0.0008).translate(0, y + 0.03, raio).rotateY(a), LINHA, { tipo: PANO });
  };
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6;
    for (const y of [r.y0, r.y1]) ponto(r.a0 + (r.a1 - r.a0) * t, y, true);
    for (const a of [r.a0, r.a1]) ponto(a, r.y0 + (r.y1 - r.y0) * t, false);
  }
  return p;
}

/** Um dedo de luva por uma lista de juntas, com costura em cada dobra. */
function pecasDoDedo(juntas, raio) {
  const p = [];
  juntas.slice(1).forEach((ate, i) => {
    const de = juntas[i];
    const r = raio * (1 - i * 0.05);
    const alto = Math.hypot(ate[0] - de[0], ate[1] - de[1], ate[2] - de[2]);
    p.push(peca(deitar(new CapsuleGeometry(r, alto, 4, 10).translate(0, alto / 2, 0), de, ate), COURO, { tipo: COUROS }));
    if (i > 0) p.push(peca(deitar(anel(r * 1.02, 0.0011, 14).rotateX(Math.PI / 2), de, ate), '#1d130c', { tipo: COUROS }));
  });
  return p;
}

function geometriaNaMao(arma, veste, compradas) {
  const p = [...PECAS_DA_ARMA[arma](), ...pecasCompradas(arma, compradas)];
  const couro = (g, em, resto) => p.push(peca(g, COURO, { em, tipo: COUROS, ...resto }));

  // Mão direita no cabo: as costas da mão atrás, os dedos dão a volta pela frente.
  couro(esfera(0.04, 20), [0.017, -0.045, 0.052], { escala: [0.88, 1.25, 0.8], gira: [0.25, 0, 0] });
  couro(esfera(0.033, 18), [0.028, -0.085, 0.066], { escala: [0.95, 1.1, 0.95] });
  p.push(...pecasDoDedo([[0.036, 0, 0.03], [0.041, 0, -0.022], [0.026, -0.008, -0.056], [0.004, -0.012, -0.058]], 0.0115));
  for (let i = 0; i < 3; i++) {
    const [y, z] = [-0.034 - i * 0.0245, i * 0.0065];
    p.push(...pecasDoDedo([[0.034, y, z + 0.022], [0.034, y - 0.002, z - 0.012], [0.006, y - 0.004, z - 0.03], [-0.026, y - 0.003, z - 0.012], [-0.027, y - 0.001, z + 0.012]], 0.0122 - i * 0.0006));
  }
  p.push(...pecasDoDedo([[0.018, -0.012, 0.072], [-0.02, 0.003, 0.058], [-0.034, 0.008, 0.02]], 0.0128));
  p.push(...pecasDoBraco([0.04, -0.105, 0.085], [0.15, -0.36, 0.42], veste, { vira: 2.6 }));

  // Mão esquerda por baixo da camisa do cano.
  couro(esfera(0.042, 20), [-0.008, 0.008, -0.325], { escala: [0.98, 0.62, 1.2] });
  couro(esfera(0.033, 18), [-0.026, -0.008, -0.295], { escala: [1, 0.85, 1] });
  for (let i = 0; i < 4; i++) {
    const z = -0.287 - i * 0.0255;
    p.push(...pecasDoDedo([[-0.004, 0.008, z], [0.034, 0.022, z - 0.003], [0.043, 0.056, z - 0.004], [0.03, 0.084, z - 0.002]], 0.0122));
  }
  p.push(...pecasDoDedo([[-0.034, 0.008, -0.292], [-0.044, 0.04, -0.318], [-0.037, 0.074, -0.345]], 0.0132));
  // Costura das costas da luva
  for (let i = 0; i < 7; i++) p.push(peca(caixa(0.006, 0.0016, 0.0022, 0.0006), LINHA, { em: [-0.0405 + Math.abs(i - 3) * 0.0006, -0.004 + i * 0.003, -0.30 - i * 0.009], gira: [0, 0, 1.2], tipo: PANO }));
  p.push(...pecasDoBraco([-0.043, -0.022, -0.27], [-0.3, -0.4, 0.13], veste, { vira: 2.5, gordo: 1.05 }));
  return juntar(p);
}

/** A mão direita por baixo da isca, com os dedos em volta. O centro dela fica na origem, e `raio` é o dela. */
export function geometriaDaMaoComIsca(raio, veste) {
  const couro = (g, em, resto) => peca(g, COURO, { em, tipo: COUROS, ...resto });
  const r = raio + 0.011;
  const p = [
    couro(esfera(0.042, 20), [0.012, -r * 0.9, 0.022], { escala: [1.05, 0.6, 1.15], gira: [0.2, 0, -0.2] }),
    couro(esfera(0.034, 18), [0.02, -r * 0.95, 0.052], { escala: [1, 0.9, 1] }),
  ];
  for (let i = 0; i < 4; i++) {
    // Cada dedo segue a curva da bola, mais curto nas pontas da mão.
    const z = -0.034 + i * 0.021;
    const q = Math.sqrt(r * r - z * z);
    const ponto = (a) => [Math.cos(a) * q, Math.sin(a) * q, z - Math.max(0, a) * 0.012];
    p.push(...pecasDoDedo([-1.15, -0.45, 0.2, 0.75 - Math.abs(i - 1.2) * 0.14].map(ponto), 0.0122));
  }
  p.push(...pecasDoDedo([[-0.022, -r * 0.86, 0.03], [-r * 0.86, -r * 0.42, 0.022], [-r * 0.98, r * 0.2, 0.006]], 0.0134));
  p.push(...pecasDoBraco([0.028, -r - 0.022, 0.078], [0.15, -0.36, 0.42], veste, { vira: 2.6 }));
  return juntar(p);
}

/** Um mostrador pequeno com quantos tiros restam. */
function criarContador() {
  if (typeof document === 'undefined' || !document.createElement('canvas').getContext) return null; // nos testes
  const tela = document.createElement('canvas');
  tela.width = 160;
  tela.height = 100;
  const textura = new CanvasTexture(tela);
  textura.colorSpace = SRGBColorSpace;
  const malha = new Mesh(new PlaneGeometry(0.066, 0.045), new MeshBasicMaterial({ map: textura, fog: false, color: new Color(2, 2, 2) }));
  malha.position.set(0, 0.064, 0.0957);
  let antes = null;
  return {
    malha,
    escrever(tiros) {
      if (tiros === antes) return;
      antes = tiros;
      const c = tela.getContext('2d');
      const fundo = c.createRadialGradient(80, 50, 10, 80, 50, 95);
      fundo.addColorStop(0, '#24150a');
      fundo.addColorStop(1, '#070403');
      c.fillStyle = fundo;
      c.fillRect(0, 0, 160, 100);
      c.fillStyle = tiros === 0 ? '#e0502f' : '#dd9a48';
      c.shadowColor = c.fillStyle;
      c.shadowBlur = 9;
      c.font = "600 74px Bahnschrift, 'Segoe UI', sans-serif";
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(tiros), 80, 55);
      c.shadowBlur = 0;
      c.fillStyle = 'rgba(0,0,0,.28)';
      for (let y = 0; y < 100; y += 4) c.fillRect(0, y, 160, 1.5); // linhas do vidro
      textura.needsUpdate = true;
    },
    dispose() {
      textura.dispose();
      malha.geometry.dispose();
      malha.material.dispose();
    },
  };
}

const CLARAO_Z = -0.64; // logo à frente da boca

function criarClarao() {
  const uniforms = { uForca: { value: 0 }, uGiro: { value: 0 } };
  const malha = new Mesh(new PlaneGeometry(0.5, 0.5), new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      varying vec2 vP; uniform float uForca, uGiro;
      void main() {
        float r = length(vP);
        float a = atan(vP.y, vP.x) + uGiro;
        float pontas = pow(abs(cos(a * 2.5)), 5.) * .75 + .25;
        float f = exp(-r * r * 26.) * 2.5 + exp(-r * 4.2) * pontas * 1.5;
        gl_FragColor = vec4(mix(vec3(1., .42, .1), vec3(1., .9, .65), exp(-r * 6.)) * f * 3. * uForca * (1. - smoothstep(.7, 1., r)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  malha.position.set(0, 0.062, CLARAO_Z);
  malha.renderOrder = 30;
  malha.visible = false;
  return { malha, uniforms };
}

// Tudo é encolhido em volta do olho: a imagem é a mesma, e o cano não atravessa os troncos.
const ESCALA = 0.4;
const DESCANSO = new Vector3(0.275, -0.285, -0.66);
const NA_MIRA = new Vector3(0, -0.131, -0.72); // o topo da arma logo abaixo do centro da tela
const CLARAO_SEG = 0.07;

/** A arma na mão da própria pessoa. */
export function criarArmaNaMao({ scene }) {
  const uClaraoDoTiro = { value: 0 };
  const geometrias = {}; // arma e manga -> geometria, feita quando a pessoa aparece com ela
  const vestir = (arma, aparencia, compradas = []) => {
    const veste = aparenciaPossivel(aparencia);
    return (geometrias[`${arma} ${compradas} ${veste.corpo} ${veste.cor}`] ??= geometriaNaMao(arma, veste, compradas));
  };
  const tinta = criarTinta('arma', {
    metal: 0.6, ferrugem: 0.85, claro: 0.22, detalhe: 5, relevo: 0.00038, neblina: 'gl_FragColor.rgb', puxa: NA_MAO,
    funcoes: 'uniform float uClaraoDoTiro;', uniforms: { uClaraoDoTiro },
    brilho: 'outgoingLight += diffuseColor.rgb * vec3(3.2, 1.7, .7) * uClaraoDoTiro * smoothstep(.1, -.6, vLocal.z);' + /* glsl */ `
      // A luz do buraco negro desenha o contorno de cima.
      float beira = pow(1. - saturate(-dot(olhar, n)), 2.6);
      outgoingLight += uLuzCor * (.05 + diffuseColor.rgb * .5) * beira * smoothstep(-.15, .75, dot(n, normalize(uParaLuz + vec3(0., .5, 0.)))) * .5;`,
  });
  const malha = new Mesh(vestir(validarArma()), tinta);
  malha.receiveShadow = true;
  malha.frustumCulled = false;
  malha.userData.anda = true;
  const contador = criarContador();
  const clarao = criarClarao();
  const grupo = new Group();
  grupo.add(malha, clarao.malha);
  if (contador) grupo.add(contador.malha);
  grupo.scale.setScalar(ESCALA);
  grupo.visible = false;
  grupo.name = 'arma';
  scene.add(grupo);

  let coice = 0;
  let velocidade = 0;
  let baixa = 1; // 0 em mira, 1 guardada
  let claraoSeg = 0;
  let abafado = false; // com silenciador, o clarão quase some
  let mira = 0; // 0 na cintura, 1 na altura do olho
  let passada = 0;
  let rapidez = 0;
  let atraso = { x: 0, y: 0 };
  let relogio = 0;
  let antes = null;
  const cedeu = new Vector3();
  // O mostrador e o clarão são malhas à parte: vão com o ponto da arma em que estão presos.
  const LUGAR_DO_CONTADOR = contador?.malha.position.clone().setZ(0.101); // com folga: a arma treme, e ele não pode entrar nela
  const LUGAR_DO_CLARAO = clarao.malha.position.clone();
  const prender = (malhaPresa, lugar) => {
    grupo.worldToLocal(grupo.localToWorld(malhaPresa.position.copy(lugar)).add(cederNaMao(lugar, olho, relogio, cedeu)));
  };
  const olho = new Quaternion();
  const giro = new Quaternion();
  const onde = new Vector3();
  const euler = new Euler(0, 0, 0, 'YXZ');

  return {
    grupo,
    /** @param {boolean} [leve] uma bala de rajada: empurra menos, e as cinco se somam @param {boolean} [silenciado] */
    atirar(leve = false, silenciado = false) {
      velocidade += leve ? 9 : 17;
      abafado = silenciado;
      claraoSeg = CLARAO_SEG;
      clarao.uniforms.uGiro.value = Math.random() * 6;
    },
    /** A boca do cano, no mundo. */
    boca: () => grupo.localToWorld(clarao.malha.position.clone()),
    /** @param {import('../../shared/contratos.js').Visao} visao */
    atualizar(dt, { eu, camera, mirando = false, iscaNaMao = false }) {
      const passo = Math.min(dt, 0.05);
      const arma = validarArma(eu.arma);
      const compradas = validarPecas(eu.pecas);
      malha.geometry = vestir(arma, eu.aparencia, compradas);
      LUGAR_DO_CLARAO.z = CLARAO_Z - bocaAvanca(arma, compradas);
      const caindo = AR.uEngole.value > 0; // aí as mãos aparecem sempre: é por elas que se vê o próprio corpo esticar
      const naMao = caindo || eu.estado === 'ativo' && !eu.nucleo && !eu.naNave && !eu.armaGuardada && !iscaNaMao;
      AR.uFirme.value = mira;
      mira = aproximar(mira, mirando && naMao ? 1 : 0, 14, passo);
      const solta = 1 - mira * 0.85; // mirando, quase não balança
      const ocupada = !caindo && eu.progresso > 0 && eu.alvo;
      baixa = aproximar(baixa, naMao ? (ocupada ? 0.6 : 0) : 1.2, naMao ? 9 : 14, passo);
      grupo.visible = baixa < 1.1;

      // O coice é uma mola: sobe num quadro e volta em uns 0,35 s.
      velocidade += (-coice * 260 - velocidade * 22) * passo;
      coice += velocidade * passo;
      claraoSeg = Math.max(0, claraoSeg - dt);
      const luz = (claraoSeg / CLARAO_SEG) * (abafado ? 0.16 : 1);
      clarao.malha.visible = luz > 0;
      clarao.uniforms.uForca.value = luz;
      uClaraoDoTiro.value = luz;

      if (antes) {
        const andou = Math.hypot(eu.x - antes.x, eu.z - antes.z);
        if (dt > 0 && andou < 2) rapidez = aproximar(rapidez, andou / dt, 8, passo);
        passada += (Math.min(andou, 1) / 1.6) * Math.PI;
        // Fica um pouco para trás do olhar.
        const puxa = (v) => Math.max(-0.06, Math.min(0.06, v));
        atraso.x = aproximar(puxa(atraso.x + giroCurto(camera.rotY - antes.rotY) * 0.3), 0, 9, passo);
        atraso.y = aproximar(puxa(atraso.y + (camera.rotX - antes.rotX) * 0.3), 0, 9, passo);
      }
      antes = { x: eu.x, z: eu.z, rotY: camera.rotY, rotX: camera.rotX };
      const anda = Math.min(1, rapidez / 3.2);
      const corre = Math.min(1, Math.max(0, (rapidez - 3.6) / 1.4));

      olho.setFromEuler(euler.set(camera.rotX, camera.rotY, AR.uEngole.value > 0 ? camera.rotZ ?? 0 : 0));
      onde.copy(DESCANSO).lerp(NA_MIRA, mira);
      onde.x += (Math.cos(passada) * 0.012 * anda + atraso.x) * solta - corre * 0.05;
      onde.y += (Math.abs(Math.sin(passada)) * 0.014 * anda - atraso.y) * solta - baixa * 0.42 - corre * 0.05 + coice * 0.03;
      onde.z += coice * 0.13;
      // Perto da Maré ela treme na mão; na queda, escapa dos dedos.
      relogio += dt;
      const agito = AR.uAgito.value * (1 - mira * 0.7);
      onde.x += agito * 0.006 * (Math.sin(relogio * 43) + Math.sin(relogio * 29 + 1));
      onde.y += agito * 0.006 * (Math.sin(relogio * 37 + 2) + Math.sin(relogio * 23)) ;
      if (contador) contador.malha.visible = AR.uEngole.value < 0.05;
      grupo.position.copy(onde).multiplyScalar(ESCALA).applyQuaternion(olho);
      grupo.position.x += camera.x;
      grupo.position.y += camera.y;
      grupo.position.z += camera.z;
      giro.setFromEuler(euler.set(0.02 * solta + coice * 0.3 * (1 - mira * 0.6) - baixa * 0.8 - corre * 0.28 - atraso.y * solta, 0.05 * (1 - mira) + corre * 0.4 + atraso.x * 1.5 * solta, coice * 0.05 + corre * 0.12));
      grupo.quaternion.copy(olho).multiply(giro);
      grupo.updateMatrixWorld();
      if (contador) prender(contador.malha, LUGAR_DO_CONTADOR);
      prender(clarao.malha, LUGAR_DO_CLARAO);
      grupo.updateMatrixWorld();
      contador?.escrever(eu.municao);
    },
    destruir() {
      scene.remove(grupo);
      for (const g of Object.values(geometrias)) g.dispose();
      tinta.dispose();
      contador?.dispose();
      clarao.malha.geometry.dispose();
      clarao.malha.material.dispose();
    },
  };
}
