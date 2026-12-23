// A forma do vale: altura, trilha, troncos e colisão. Igual no servidor e no cliente.
import { cobertoPor, paredes } from './cabanas.js';
import { CONFIG } from './config.js';
import { medirPedras, sortearPedras } from './pedras.js';

/** @typedef {import('./contratos.js').Tronco} Tronco */

const { vale, nave, nucleo, guincho } = CONFIG;

const RAIO_LIVRE = 6; // em volta da nave, do Núcleo e das estações do guincho
const FOLGA = 2.6; // entre troncos, e até a borda: a máquina (raio 1,2 m) passa sem tocar em dois
const DISTANCIA_ENTRE_PONTOS = 3;
const FOLGA_DO_PONTO = 1; // do tronco ou da borda até um item espalhado
const PARTE_DOS_TRONCOS = { Crista: 0.18, Fundo: 0.07 }; // o resto fica na Mata

const LIVRES = [
  nave,
  nucleo,
  { x: guincho.x, z: guincho.zCima },
  { x: guincho.x, z: guincho.zBaixo },
];

const limitar = (valor, min, max) => Math.min(Math.max(valor, min), max);

// O mirante: do alto da Crista se vê o vale inteiro. Os troncos que caem na abertura vão para os lados.
const MIRANTE = { x: 7, zMin: 40, zMax: 112, meiaLargura: 13, abrePorMetro: 0.12, semente: 19 };
const COPAS_BAIXAS = { zMax: 185, olho: 106.65, zDoOlho: 50, desce: 0.26, alturaMin: 14 };

function noMirante(x, z) {
  const { x: centro, zMin, zMax, meiaLargura, abrePorMetro } = MIRANTE;
  return z > zMin && z < zMax && Math.abs(x - centro) < meiaLargura + (z - zMin) * abrePorMetro;
}

/** @returns {number} */
export function altura(z) {
  const { perfil } = vale;
  const zNoVale = limitar(z, perfil[0][0], perfil.at(-1)[0]);
  const i = Math.max(1, perfil.findIndex(([zPonto]) => zNoVale <= zPonto));
  const [z0, y0] = perfil[i - 1];
  const [z1, y1] = perfil[i];
  return y0 + ((y1 - y0) * (zNoVale - z0)) / (z1 - z0);
}

/** Duas ondas somadas, de até 8 m, que se anulam na nave e no Núcleo. @returns {number} x */
export function centroDaTrilha(z) {
  const t = (Math.PI * (z - nave.z)) / (nucleo.z - nave.z);
  return 5.5 * Math.sin(6 * t) + 2.5 * Math.sin(10 * t);
}

/** Mulberry32. @returns {() => number} números em [0,1) */
export function gerador(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function distanciaDaTrilha(x, z) {
  const alcance = vale.trilhaLivre + vale.troncos.raioMax;
  let menor = Infinity;
  for (let dz = -alcance; dz <= alcance; dz += 0.1) {
    menor = Math.min(menor, Math.hypot(x - centroDaTrilha(z + dz), dz));
  }
  return menor;
}

function cabeTronco(x, z, raio, outros) {
  return (
    z >= raio + FOLGA &&
    z <= vale.zMax - raio - FOLGA &&
    LIVRES.every((l) => Math.hypot(x - l.x, z - l.z) >= RAIO_LIVRE + raio) &&
    outros.every((t) => Math.hypot(x - t.x, z - t.z) >= t.raio + raio + FOLGA) &&
    distanciaDaTrilha(x, z) >= vale.trilhaLivre + raio
  );
}

/** Muda só os troncos da abertura: o resto do vale continua igual. */
function abrirMirante(troncos, zMax) {
  const aleatorio = gerador(MIRANTE.semente);
  troncos.forEach((tronco, i) => {
    // Logo abaixo da abertura, as copas ficam sob a linha do olhar.
    const { x: centro, zMax: fim, meiaLargura, abrePorMetro } = MIRANTE;
    const { olho, zDoOlho, desce, alturaMin } = COPAS_BAIXAS;
    if (
      tronco.z >= fim && tronco.z < COPAS_BAIXAS.zMax &&
      Math.abs(tronco.x - centro) < meiaLargura + (tronco.z - MIRANTE.zMin) * abrePorMetro
    ) {
      const teto = olho - desce * (tronco.z - zDoOlho) - altura(tronco.z);
      troncos[i] = { ...tronco, altura: Math.max(alturaMin, Math.min(tronco.altura, teto)) };
      return;
    }
    if (!noMirante(tronco.x, tronco.z)) return;
    const outros = troncos.filter((t) => t !== tronco);
    for (let tentativas = 0; ; tentativas++) {
      if (tentativas > 5000) throw new Error('Os troncos do mirante não cabem na Crista');
      const x = (aleatorio() * 2 - 1) * (vale.meiaLargura - tronco.raio - FOLGA);
      const z = zMax * aleatorio();
      if (noMirante(x, z) || !cabeTronco(x, z, tronco.raio, outros)) continue;
      troncos[i] = { ...tronco, x, z };
      return;
    }
  });
}

function gerarTroncos() {
  const { quantidade, raioMin, raioMax, semente } = vale.troncos;
  const aleatorio = gerador(semente);
  const [, mata, fundo] = CONFIG.camadas;
  const naCrista = Math.round(quantidade * PARTE_DOS_TRONCOS.Crista);
  const noFundo = Math.round(quantidade * PARTE_DOS_TRONCOS.Fundo);
  const faixas = [
    [naCrista, 0, mata.zMin],
    [quantidade - naCrista - noFundo, mata.zMin, fundo.zMin],
    [noFundo, fundo.zMin, vale.zMax],
  ];

  const troncos = [];
  for (const [quantos, zMin, zMax] of faixas) {
    const alvo = troncos.length + quantos;
    for (let tentativas = 0; troncos.length < alvo; tentativas++) {
      if (tentativas > quantos * 1000) throw new Error('Os troncos não cabem no vale');
      const raio = raioMin + (raioMax - raioMin) * aleatorio();
      const x = (aleatorio() * 2 - 1) * (vale.meiaLargura - raio - FOLGA);
      const z = zMin + (zMax - zMin) * aleatorio();
      const altura = 14 + 12 * aleatorio();
      if (cabeTronco(x, z, raio, troncos)) troncos.push({ x, z, raio, altura });
    }
  }
  abrirMirante(troncos, mata.zMin);
  return Object.freeze(troncos.map(Object.freeze));
}

/** Tudo o que foi sorteado, até o que saiu do caminho do guincho: quem espalha coisas usa esta lista,
 * e assim o resto do mapa não muda de lugar. @type {readonly Tronco[]} */
export const PLANTIO = gerarTroncos();

const LARGO_DA_CABINE = 1.5; // m do cabo à aba do telhado
const noTrajetoDoGuincho = ({ x, z, raio }) =>
  z > guincho.zCima - raio && z < guincho.zBaixo + raio && Math.abs(x - guincho.x) < raio + LARGO_DA_CABINE;

/** Os que existem: ninguém fica no caminho da cabine. @type {readonly Tronco[]} */
export const TRONCOS = Object.freeze(PLANTIO.filter((t) => !noTrajetoDoGuincho(t)));

/** Longe da trilha, da nave, do Núcleo, do guincho e dos troncos: onde se pode pôr o que enfeita. */
export const livreDeTudo = (x, z, folga) =>
  Math.abs(x - centroDaTrilha(limitar(z, 0, vale.zMax))) > folga + 1.3 &&
  [nave, nucleo].every((l) => Math.hypot(x - l.x, z - l.z) > 6) &&
  [guincho.zCima, guincho.zBaixo].every((gz) => Math.hypot(x - guincho.x, z - gz) > 3.5) &&
  !cobertoPor(x, z, folga) &&
  !PLANTIO.some((t) => Math.abs(z - t.z) < 3 && Math.hypot(x - t.x, z - t.z) < t.raio + folga * 0.6);

/** As pedras da descida da Crista, para desenhar. */
export const PEDRAS = Object.freeze(sortearPedras({ gerador, altura, livre: livreDeTudo }));

/** O casco da nave caída, atrás do Núcleo. Não é tronco: quem desenha árvores não o vê. */
export const CASCO = Object.freeze([-2.8, 0.7, 4.2].map((x) => Object.freeze({ x, z: 554, raio: 2.8 })));

const ROCHAS = medirPedras(PEDRAS, { gerador, altura }).map((p) => Object.freeze({ ...p, sobe: true }));

/** Tudo o que barra gente, bicho, tiro e isca. Com `topo`, tiro e isca passam por cima dessa altura.
 * Com `sobe`, quem já está quase nessa altura anda por cima.
 * @type {readonly {x:number, z:number, raio:number, topo?:number, sobe?:boolean}[]} */
export const OBSTACULOS = Object.freeze([...TRONCOS, ...CASCO, ...ROCHAS, ...paredes(altura)]);

const FAIXA = 6; // m
const ALCANCE = 12; // maior raio daqui, mais o do maior bicho, mais até onde ele olha
const POR_FAIXA = Array.from({ length: Math.floor(vale.zMax / FAIXA) + 1 }, (_, i) =>
  OBSTACULOS.filter((t) => t.z > i * FAIXA - ALCANCE && t.z < (i + 1) * FAIXA + ALCANCE));

/** Os que podem importar a quem está nesse z. Olhar todos a cada passo de cada bicho pesa no servidor. */
export const obstaculosPerto = (z) => POR_FAIXA[limitar(Math.floor(z / FAIXA), 0, POR_FAIXA.length - 1)] ?? OBSTACULOS;

export const DEGRAU = 0.55; // m que se sobe ou desce num passo

/** Quantos metros acima do terreno fica o que se pisa ali, para quem tem os pés em `pes`, na altura do mundo. */
export function pisoEm(x, z, pes) {
  if (z < PEDRAS_ENTRE[0] || z > PEDRAS_ENTRE[1]) return 0;
  let topo = altura(z);
  const chao = topo;
  for (const t of ROCHAS) if (t.topo > topo && t.topo <= pes + DEGRAU && Math.hypot(x - t.x, z - t.z) < t.raio) topo = t.topo;
  return topo - chao;
}
const PEDRAS_ENTRE = [Math.min(...ROCHAS.map((t) => t.z - t.raio)), Math.max(...ROCHAS.map((t) => t.z + t.raio))];

const VOLTAS = 24;

/** Entre pedras coladas, um empurrão devolve para a outra: procura em volta o primeiro lugar em que cabe. */
function maisPertoLivre(x, z, raio, barra) {
  const xMax = vale.meiaLargura - raio;
  for (let longe = 0.05; longe < vale.zMax; longe += 0.05 + longe * 0.05) {
    for (let i = 0; i < 24; i++) {
      const px = x + Math.sin((i / 24) * Math.PI * 2) * longe;
      const pz = z + Math.cos((i / 24) * Math.PI * 2) * longe;
      if (Math.abs(px) > xMax || pz < 0 || pz > vale.zMax) continue;
      if (obstaculosPerto(pz).every((t) => !barra(t) || Math.hypot(px - t.x, pz - t.z) >= t.raio + raio)) return { x: px, z: pz };
    }
  }
  return { x, z };
}

/**
 * Tira um círculo de dentro dos troncos e do casco e o mantém no vale. O centro pode ir de z 0 a z 560.
 * Até 1,3 m de raio, a folga entre troncos garante que só um empurra por vez; entre as partes do casco, as voltas resolvem, ou maisPertoLivre.
 * @param {number} [pes]  altura dos pés no mundo: as pedras até um degrau acima deles não barram
 * @returns {{x:number, z:number}}
 */
export function resolverColisao(x, z, raio, pes = -Infinity) {
  const barra = (t) => !t.sobe || t.topo > pes + DEGRAU;
  const xMax = vale.meiaLargura - raio;
  let px = limitar(x, -xMax, xMax);
  let pz = limitar(z, 0, vale.zMax);

  for (let volta = 0; ; volta++) {
    if (volta === VOLTAS) return maisPertoLivre(px, pz, raio, barra);
    let empurrou = false;
    for (const t of obstaculosPerto(pz)) {
      const minimo = t.raio + raio;
      const dx = px - t.x;
      const dz = pz - t.z;
      if (Math.abs(dx) >= minimo || Math.abs(dz) >= minimo) continue;
      const distancia = Math.hypot(dx, dz);
      if (distancia >= minimo || !barra(t)) continue;
      const fora = minimo + 1e-6; // sobra para o arredondamento não deixar dentro
      px = distancia === 0 ? t.x + fora : t.x + (dx / distancia) * fora;
      pz = distancia === 0 ? t.z : t.z + (dz / distancia) * fora;
      empurrou = true;
    }
    if (!empurrou) break;
    px = limitar(px, -xMax, xMax);
    pz = limitar(pz, 0, vale.zMax);
  }
  return { x: px, z: pz };
}

/** @returns {{x:number, z:number}[]} fora dos troncos e a pelo menos 3 m entre si */
export function espalhar(semente, quantidade, zMin, zMax) {
  const aleatorio = gerador(semente);
  const pontos = [];
  for (let tentativas = 0; pontos.length < quantidade; tentativas++) {
    if (tentativas > quantidade * 1000) {
      throw new Error(`Não cabem ${quantidade} pontos entre z ${zMin} e ${zMax}`);
    }
    const x = (aleatorio() * 2 - 1) * (vale.meiaLargura - FOLGA_DO_PONTO);
    const z = zMin + (zMax - zMin) * aleatorio();
    const cabe =
      [PLANTIO, OBSTACULOS].every((lista) => lista.every((t) => Math.hypot(x - t.x, z - t.z) >= t.raio + FOLGA_DO_PONTO)) &&
      pontos.every((p) => Math.hypot(x - p.x, z - p.z) >= DISTANCIA_ENTRE_PONTOS);
    if (cabe) pontos.push({ x, z });
  }
  return pontos;
}
