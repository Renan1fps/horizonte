// A nave que caiu antes: da mesma família da nossa, de barriga aberta para o Núcleo, que era o motor dela.
// Medidas a partir do Núcleo. Nada sólido fica a menos de 6 m dele, nem na trilha: só cabos no chão.
import { Euler, LatheGeometry, Matrix4, Quaternion, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { gerador } from '../../shared/terreno.js';
import { COURO, anel, caixa, cilindro, haste, juntar, peca, reta } from './pecas.js';

const CASCO = '#a89a80';
const CASCO_ESCURO = '#6d6353';
const REMENDO = '#8c4f30';
const FERRO = '#33363a';
const COBRE = '#7a4a2c';
const QUEIMADO = '#1d1916';
const AZUL = '#8cccff'; // a mesma luz do halo do Núcleo

const GOMOS = 28;
const BOCA = 1.6; // raio do vão de onde o motor saiu
// Do alto do casco, por fora, até o fundo do vão do motor. [raio, altura]
const PERFIL = [[1.2, 4.1], [1.7, 3.6], [3.1, 2.3], [3.4, 0.65], [2.9, 0], [1.85, 0], [BOCA, 0.25], [BOCA, 1.9], [0, 1.9]];

/** Casca de revolução, sem os gomos rasgados. `rasgo(gomo, faixa)` diz quais faltam. `avesso` mostra o lado de dentro. */
function casca(perfil, rasgo, avesso = false) {
  const inteira = new LatheGeometry(perfil.map(([r, y]) => new Vector2(r, y)).reverse(), GOMOS);
  const { index } = inteira;
  const faixas = perfil.length - 1;
  const ficam = [];
  for (let i = 0; i < index.count; i += 6) {
    const quadro = i / 6;
    if (rasgo(Math.floor(quadro / faixas), faixas - 1 - (quadro % faixas))) continue;
    for (let k = 0; k < 6; k += 3) ficam.push(index.getX(i + k), index.getX(i + k + (avesso ? 2 : 1)), index.getX(i + k + (avesso ? 1 : 2)));
  }
  inteira.setIndex(ficam);
  return inteira;
}

function geometriaDoCasco() {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  // Um rasgo grande do lado que bateu, e chapas soltas pelo resto.
  const rasgo = (g, f) => (g >= 16 && g <= 19 && f >= 1 && f <= 3) || (g === 20 && f === 2) || (g >= 17 && g <= 18 && f === 4) || (g === 6 && f === 2) || (g === 11 && f === 3);
  por(casca(PERFIL.slice(0, 4), rasgo), CASCO, [0, 0, 0]);
  por(casca(PERFIL.slice(3, 6), (g, f) => rasgo(g, f + 3)), CASCO_ESCURO, [0, 0, 0]);
  por(casca(PERFIL.slice(5), () => false), QUEIMADO, [0, 0, 0], { tipo: COURO }); // fuligem não enferruja
  // O forro: o que se vê pelo rasgo.
  por(casca([[1.4, 3.7], [2.85, 2.2], [3.1, 0.75], [2.2, 0.35]], () => false, true), QUEIMADO, [0, 0, 0], { tipo: COURO });
  por(casca([[0, 3.2], [1.9, 2.6], [2.1, 0.3]], () => false), '#2c2622', [0, 0, 0], { tipo: COURO });
  for (let i = 0; i < GOMOS; i += 2) {
    const a = (i / GOMOS) * Math.PI * 2;
    const em = (r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
    p.push(peca(haste(em(3.28, 0.6), em(2.98, 2.28), 0.05, 0.05, 6), FERRO), peca(haste(em(2.98, 2.28), em(1.62, 3.5), 0.05, 0.04, 6), FERRO));
  }
  por(anel(3.42, 0.09, 40), FERRO, [0, 0.72, 0], { gira: [Math.PI / 2, 0, 0] });
  por(anel(2.75, 0.06, 40), COBRE, [0, 0, 0], { gira: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    if (a > 3.4 && a < 4.7) continue; // no rasgo
    por(reta(1.2 + (i % 2) * 0.5, 0.7 + (i % 3) * 0.28, 0.12), i % 3 === 0 ? REMENDO : i % 3 === 1 ? CASCO_ESCURO : CASCO,
      [Math.sin(a) * 3.24, 1.45 + (i % 2) * 0.25, Math.cos(a) * 3.24], { gira: [-0.17, a, 0] });
  }

  // O vão do motor: a gola e os quatro braços são iguais aos do suporte em que o Núcleo está.
  por(anel(BOCA + 0.12, 0.13, 32), CASCO, [0, -0.02, 0], { gira: [Math.PI / 2, 0, 0] });
  por(anel(BOCA - 0.12, 0.045, 32), AZUL, [0, 0.55, 0], { gira: [Math.PI / 2, 0, 0], luz: 0.9 });
  por(anel(BOCA - 0.12, 0.045, 32), AZUL, [0, 1.3, 0], { gira: [Math.PI / 2, 0, 0], luz: 0.5 });
  por(cilindro(0.9, 0.9, 0.2, 8), FERRO, [0, 1.8, 0]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const s = Math.sin(a);
    const c = Math.cos(a);
    por(caixa(0.2, 1.7, 0.32, 0.04), i % 2 ? CASCO : REMENDO, [s * 1.32, 0.35, c * 1.32], { gira: [-c * 0.35, a, s * 0.35] }); // abertos à força
    // Bocais: um caiu
    const b = Math.PI / 4 + (i * Math.PI) / 2;
    if (i === 2) continue;
    por(cilindro(0.3, 0.48, 0.7, 14), FERRO, [Math.sin(b) * 2.35, -0.25, Math.cos(b) * 2.35]);
    por(cilindro(0.4, 0.4, 0.03, 14), QUEIMADO, [Math.sin(b) * 2.35, -0.6, Math.cos(b) * 2.35]);
    // Pernas de pouso, recolhidas ou tortas
    const torta = i === 0 ? 0.5 : -0.2;
    p.push(peca(haste([Math.sin(b) * 2.9, 0.2, Math.cos(b) * 2.9], [Math.sin(b + torta) * 4.3, -1.5, Math.cos(b + torta) * 4.3], 0.15, 0.11, 8), FERRO));
    por(cilindro(0.3, 0.52, 0.18, 12), CASCO_ESCURO, [Math.sin(b + torta) * 4.3, -1.55, Math.cos(b + torta) * 4.3], { gira: [0.4, 0, torta] });
  }
  // A porta, arrombada
  por(reta(1.7, 1.6, 0.3), FERRO, [0, 1.35, -3.2], { gira: [0.17, 0, 0] });
  por(reta(1.2, 1.15, 0.2), QUEIMADO, [0, 1.33, -3.32], { gira: [0.17, 0, 0] });
  return juntar(p);
}

const TAMANHO = 1.75;
const TOMBO = new Euler(1.1, 0.22, 0.3, 'YXZ');
/** Onde a nave parou. A lâmpada azul do vão aponta para o Núcleo. */
const LUGAR = new Vector3(1.2, 3.9, 11.4);

export function geometriaDosDestrocos() {
  const postura = new Matrix4().compose(LUGAR, new Quaternion().setFromEuler(TOMBO), new Vector3().setScalar(TAMANHO));
  const nave = geometriaDoCasco().applyMatrix4(postura);
  const daNave = (x, y, z) => new Vector3(x, y, z).applyMatrix4(postura).toArray();

  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  // Cabos arrancados, do vão até o suporte: é por eles que se liga uma coisa à outra.
  [[-0.9, 0.9], [-0.35, 1.25], [0.3, 1.05], [0.95, 0.7]].forEach(([x, lado], i) => {
    const raiz = daNave(x, 0.9, 0.5 - i * 0.25);
    const beira = daNave(x * 1.25, -0.35, 0.9);
    const fim = [lado * 0.8 - 0.75, 0.16, 0.95 - Math.abs(lado - 0.95) * 0.3];
    const pontos = [raiz, beira, [beira[0] + x * 0.5, 0.5, 8.2 - i * 0.3], [x * 2 - 0.4, 0.07, 6.2], [x * 1.5 + Math.sin(i * 2.4) * 0.8, 0.07, 3.6], [x * 1.1, 0.07, 1.8], fim];
    const raio = i % 2 ? 0.075 : 0.1;
    pontos.slice(1).forEach((ate, k) => p.push(peca(haste(pontos[k], ate, raio, raio, 7), i % 2 ? COBRE : QUEIMADO)));
    por(cilindro(raio * 1.7, raio * 1.7, 0.16, 10), AZUL, [x * 1.5 + Math.sin(i * 2.4) * 0.8, 0.09, 3.6], { gira: [Math.PI / 2, 0, 0], luz: 0.8 });
  });

  // O que se soltou na queda. A trilha chega por x de -7 a 0, com z negativo: fica livre.
  por(cilindro(0.3 * TAMANHO, 0.48 * TAMANHO, 0.7 * TAMANHO, 14), FERRO, [7.4, 0.55, 3.2], { gira: [1.35, 0, 0.5] });
  p.push(peca(haste([-8.2, 0.1, 4.6], [-6.4, 2.6, 6.9], 0.24, 0.18, 9), FERRO)); // a perna que faltou
  por(cilindro(0.5, 0.9, 0.3, 12), CASCO_ESCURO, [-6.35, 2.7, 7], { gira: [0.9, 0, -0.6] });
  p.push(peca(haste([8.6, 0.1, 9.5], [15.8, 0.9, 4.5], 0.14, 0.06, 8), FERRO)); // o mastro
  const acaso = gerador(31);
  const chapas = [[-7.5, -2.2], [-9.8, 1.6], [8.3, -3.4], [10.6, 0.8], [6.9, -6.2], [9.4, -10.5], [-13.5, 5.8], [12.5, -16], [8.2, -21], [-10.8, 8.9]];
  chapas.forEach(([x, z], i) => {
    const largo = 1.1 + acaso() * 1.4;
    const alto = 1.3 + acaso() * 1.7;
    const deitada = i % 3 === 2;
    // Pedaços do próprio casco: curvos, de gomos e alturas desiguais, com o avesso queimado e as costelas à mostra.
    const gomos = 3 + (i % 3);
    const falta = Math.floor(acaso() * gomos);
    const fica = (g, f) => g >= gomos || (g === falta && f === 0) || (g === gomos - 1 && f === 1 && i % 2 === 0);
    const perfil = [[3.02, 2.3 + alto * 0.12], [3.2, 1.5], [3.4, 0.65 - largo * 0.12]];
    const pedaco = [peca(casca(perfil, fica), [CASCO, CASCO, REMENDO, CASCO_ESCURO][i % 4]), peca(casca(perfil.map(([r, y]) => [r - 0.05, y]), fica, true), QUEIMADO, { tipo: COURO })];
    for (let g = 0; g <= gomos; g++) {
      const a = (g / GOMOS) * Math.PI * 2;
      pedaco.push(peca(haste([Math.sin(a) * 3.33, 0.6, Math.cos(a) * 3.33], [Math.sin(a) * 2.98, 1.9 + acaso() * 0.8, Math.cos(a) * 2.98], 0.035, 0.03, 5), FERRO));
    }
    const meio = (gomos / GOMOS) * Math.PI;
    for (const g of pedaco) {
      g.translate(-Math.sin(meio) * 3.2, -1.3, -Math.cos(meio) * 3.2);
      g.applyMatrix4(new Matrix4().compose(new Vector3(x, deitada ? 0.35 : 0.75, z),
        new Quaternion().setFromEuler(new Euler(deitada ? 1.5 : (acaso() - 0.5) * 0.4 - 0.35, acaso() * 6, (acaso() - 0.5) * 0.3 + (i % 2 ? 0.5 : -0.4))), new Vector3().setScalar(TAMANHO * (0.75 + acaso() * 0.4))));
      p.push(g);
    }
  });
  return mergeGeometries([nave, juntar(p)]);
}
