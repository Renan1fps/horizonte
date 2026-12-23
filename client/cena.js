// O vale: terreno, floresta, neblina, raios de luz e pólen. O céu e a luz ficam em ceu.js.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide,
  IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh,
  NoToneMapping, PCFShadowMap, PerspectiveCamera, Points, Quaternion, Scene, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../shared/config.js';
import { camadaEm } from '../shared/tempo.js';
import { PLANTIO, TRONCOS, altura, centroDaTrilha, gerador } from '../shared/terreno.js';
import { criarAmbiente } from './ambiente.js';
import { criarCeu, raioDoBuraco } from './ceu.js';
import { NIVEIS } from './graficos.js';
import { LEVE_A } from './modelos/pecas.js';
import { criarPos } from './pos.js';
import { quantoDesfez, quantoEntorta } from './desfazer.js';
import { criarPuxao, tremor } from './puxao.js';
import { AR, GLSL_RECORTE, criarMaterial, criarSombra } from './shaders/atmosfera.js';
import { BURACOS, CASCA, CASCA_DO_GALHO, CHAO, PEDRA } from './shaders/chao.js';
import { POLEN, RAIOS } from './shaders/luzes.js';
import {
  texturaDeCapim, texturaDeRuido,
  texturaDeSamambaia, texturasDoRamo, texturasDeRocha,
} from './shaders/texturas.js';
import { quantoEngoliu, quantoEscureceu } from './voo.js';

/** @typedef {import('../shared/contratos.js').Visao} Visao */

const { vale } = CONFIG;

// `vista` é a distância em que a neblina cobre 95%.
const AMBIENTES = {
  Crista: { vista: 200, fechado: 0.12, raios: 0.35, polen: 0.6, claro: 1, serra: 1 },
  Mata: { vista: 90, fechado: 0.72, raios: 1, polen: 1, claro: 1, serra: 0 },
  Fundo: { vista: 100, fechado: 0.34, raios: 0.3, polen: 0.2, claro: 0.42, serra: 0 },
};
// Na queda o ar vai embora primeiro: vê-se longe, de qualquer camada.
const SEM_AR = { vista: 330, fechado: 0.06, raios: 0, polen: 0, claro: 0.7, serra: 0 };
const densidadePara = (vista) => Math.sqrt(3) / vista;
const TRANSICAO_SEG = 1;
const PASTILHA = 60; // m de vale por grupo de instâncias, para só desenhar o que se vê
const POLENS = 1400;
const Z_DO_CHAO = [-90, 700];
const X_DO_CHAO = 170;

const limitar = (v, min, max) => Math.min(Math.max(v, min), max);
const suave = (a, b, v) => {
  const t = limitar((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Ondas somadas: um relevo que não se repete à vista e dispensa tabela. De -1 a 1. */
function ondula(x, z) {
  return (
    Math.sin(x * 0.11 + z * 0.047) * 0.4 +
    Math.sin(z * 0.083 - x * 0.061 + 1.7) * 0.35 +
    Math.sin(x * 0.27 + z * 0.21 + 4.1) * 0.15 +
    Math.sin(z * 0.39 - x * 0.31 + 2.3) * 0.1
  );
}

/** Dentro do corredor é a altura das regras. Fora dele o vale sobe em paredes. */
function alturaVisual(x, z) {
  const base = altura(z);
  const lado = Math.max(0, Math.abs(x) - vale.meiaLargura - 0.6);
  const irregular = 1 + 0.45 * ondula(x * 1.3, z);
  let sobe = (30 * (1 - Math.exp(-lado / 34)) + suave(3, 16, lado) * 4 * (1 + ondula(z, x))) * irregular;
  sobe += suave(6, 40, lado) * 3.2 * ondula(x * 2.4, z * 2.4);
  const fim = Math.max(0, z - vale.zMax - 3);
  const atras = Math.max(0, -z - 3);
  // No fim do vale a parede é baixa no meio, para o buraco negro aparecer.
  const dentes = 0.5 + 0.75 * ondula(x * 0.62 + 9, z * 0.35); // poucos picos largos, com gargantas entre eles
  sobe += fim ** 1.1 * (0.045 + 0.23 * suave(5, 85, Math.abs(x)) * (0.55 + 0.75 * dentes) + 0.018 * suave(10, 30, Math.abs(x)) * ondula(x * 3, z * 2)) + atras ** 1.15 * 0.3;
  return base + Math.max(0, sobe) - (lado > 0 ? 0 : 0.02);
}

function geometriaDoChao() {
  const xs = [];
  for (let x = 0; x < X_DO_CHAO; x += x < 40 ? 1.25 : 1.25 + (x - 40) * 0.07) xs.push(x);
  const colunas = [...xs.slice(1).reverse().map((x) => -x), ...xs];
  const linhas = (Z_DO_CHAO[1] - Z_DO_CHAO[0]) / 2 + 1;
  const posicoes = new Float32Array(colunas.length * linhas * 3);
  const cores = new Float32Array(colunas.length * linhas * 3); // R: quanto é trilha
  const indices = [];
  for (let j = 0; j < linhas; j++) {
    const z = Z_DO_CHAO[0] + j * 2;
    const centro = centroDaTrilha(limitar(z, 0, 560));
    colunas.forEach((x, i) => {
      const n = j * colunas.length + i;
      posicoes.set([x, alturaVisual(x, z), z], n * 3);
      cores[n * 3] = (1 - suave(0.6, 3.4, Math.abs(x - centro))) * suave(0, 14, z) * (1 - suave(548, 560, z));
      if (i + 1 === colunas.length || j + 1 === linhas) return;
      indices.push(n, n + colunas.length, n + 1, n + 1, n + colunas.length, n + colunas.length + 1);
    });
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(posicoes, 3));
  g.setAttribute('color', new BufferAttribute(cores, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Junta triângulos soltos numa geometria. */
function criarMalha() {
  const p = [];
  const n = [];
  const uv = [];
  const indices = [];
  return {
    ponto(pos, normal, u = 0, v = 0) {
      p.push(pos.x, pos.y, pos.z);
      n.push(normal.x, normal.y, normal.z);
      uv.push(u, v);
      return p.length / 3 - 1;
    },
    quadro(a, b, c, d) {
      indices.push(a, b, c, c, b, d);
    },
    /** Tubo por uma lista de centros e raios. */
    tubo(centros, raios, lados) {
      const eixo = new Vector3();
      const t = new Vector3();
      const b = new Vector3();
      let antes = null;
      let longe = 0; // ao longo do tubo, para a casca
      centros.forEach((c, i) => {
        if (i > 0) longe += c.distanceTo(centros[i - 1]);
        eixo.subVectors(centros[Math.min(i + 1, centros.length - 1)], centros[Math.max(i - 1, 0)]).normalize();
        t.set(0, 0, 1).cross(eixo);
        if (t.lengthSq() < 0.01) t.set(1, 0, 0);
        t.normalize();
        b.crossVectors(eixo, t);
        const anel = [];
        for (let k = 0; k <= lados; k++) {
          const a = (k / lados) * Math.PI * 2;
          const normal = new Vector3().addScaledVector(t, Math.cos(a)).addScaledVector(b, Math.sin(a));
          anel.push(this.ponto(c.clone().addScaledVector(normal, raios[i]), normal, k / lados, longe));
        }
        if (antes) for (let k = 0; k < lados; k++) this.quadro(antes[k], antes[k + 1], anel[k], anel[k + 1]);
        antes = anel;
      });
    },
    pronta() {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
      g.setIndex(indices);
      return g;
    },
  };
}

/** Tronco de raio 1 na base e altura 1, com raízes que se abrem no chão. */
function geometriaDoTronco(lados = 14) {
  const alturas = [-0.05, 0, 0.012, 0.03, 0.06, 0.12, 0.25, 0.45, 0.7, 1];
  const g = new BufferGeometry();
  const p = [];
  const uv = [];
  const indices = [];
  for (const h of alturas) {
    const acima = Math.max(h, 0);
    for (let k = 0; k <= lados; k++) {
      const a = (k / lados) * Math.PI * 2;
      const raiz = Math.exp(-acima * 34) * (0.3 + 0.24 * Math.cos(a * 5 + 1));
      const r = (1 - 0.78 * acima ** 0.8) * (1 + 0.05 * Math.cos(a * 3 + h * 9)) + raiz;
      const torto = 0.35 * Math.sin(acima * 4) * acima;
      p.push(Math.cos(a) * r + torto, h, Math.sin(a) * r);
      uv.push(k / lados, h);
    }
  }
  for (let i = 0; i + 1 < alturas.length; i++) {
    for (let k = 0; k < lados; k++) {
      const n = i * (lados + 1) + k;
      indices.push(n, n + lados + 1, n + 1, n + 1, n + lados + 1, n + lados + 2);
    }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  // A primeira e a última coluna são o mesmo lugar: a normal tem de ser a mesma, ou a emenda aparece.
  const n = g.attributes.normal;
  for (let i = 0; i < alturas.length; i++) {
    const [a, b] = [i * (lados + 1), i * (lados + 1) + lados];
    const soma = new Vector3().fromBufferAttribute(n, a).add(new Vector3().fromBufferAttribute(n, b)).normalize();
    for (const k of [a, b]) n.setXYZ(k, soma.x, soma.y, soma.z);
  }
  return g;
}

/** Tronco de árvore morta, no mesmo tamanho: raízes à mostra, corpo irregular e ponta partida em lascas. */
function geometriaDoTroncoMorto() {
  const sorteio = gerador(211);
  const malha = criarMalha();
  const LADOS = 18;
  const alturas = [-0.05, 0, 0.01, 0.024, 0.045, 0.08, 0.14, 0.22, 0.32, 0.43, 0.55, 0.67, 0.78, 0.86];
  const lasca = Array.from({ length: LADOS }, (_, k) => (k % 3 === 0 ? 0.05 + sorteio() * 0.13 : sorteio() * 0.035));
  const aneis = alturas.map((h, i) => {
    const acima = Math.max(h, 0);
    const ultimo = i === alturas.length - 1;
    const anel = [];
    for (let k = 0; k <= LADOS; k++) {
      const a = (k / LADOS) * Math.PI * 2;
      const raiz = Math.exp(-acima * 26) * (0.3 + 0.42 * Math.max(0, Math.cos(a * 5 + 1)) ** 2);
      const gomo = 1 + 0.07 * Math.cos(a * 3 + h * 9) + 0.06 * Math.cos(a * 7 - h * 23) + 0.05 * Math.sin(h * 41);
      const r = (1 - 0.72 * acima ** 0.75) * gomo + raiz;
      const y = h + (ultimo ? lasca[k % LADOS] : 0);
      const fino = ultimo && lasca[k % LADOS] > 0.045 ? 0.8 : 1;
      anel.push(malha.ponto(
        new Vector3(Math.cos(a) * r * fino + 0.3 * Math.sin(acima * 5) * acima, y, Math.sin(a) * r * fino + 0.2 * Math.sin(acima * 7) * acima),
        new Vector3(Math.cos(a), 0, Math.sin(a)), k / LADOS, y,
      ));
    }
    return anel;
  });
  for (let i = 0; i + 1 < aneis.length; i++) {
    for (let k = 0; k < LADOS; k++) malha.quadro(aneis[i][k], aneis[i][k + 1], aneis[i + 1][k], aneis[i + 1][k + 1]);
  }
  // O miolo oco: desce por dentro das lascas.
  const h = 0.8;
  const fundo = malha.ponto(new Vector3(0.3 * Math.sin(h * 5) * h, h, 0.2 * Math.sin(h * 7) * h), new Vector3(0, 1, 0), 0.5, h);
  const beira = aneis.at(-1);
  for (let k = 0; k < LADOS; k++) malha.quadro(beira[k], beira[k + 1], fundo, fundo);
  const g = malha.pronta();
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (const anel of aneis) {
    const soma = new Vector3().fromBufferAttribute(n, anel[0]).add(new Vector3().fromBufferAttribute(n, anel[LADOS])).normalize();
    for (const k of [anel[0], anel[LADOS]]) n.setXYZ(k, soma.x, soma.y, soma.z);
  }
  return g;
}

/** Galhos secos, tortos e partidos, que se dividem em dois até ficarem finos. */
function geometriaDosGalhosMortos(semente) {
  const sorteio = gerador(semente);
  const malha = criarMalha();
  const crescer = (inicio, rumo, comprimento, grosso, nivel) => {
    const passos = nivel === 0 ? 5 : 3;
    const pontos = [inicio];
    const raios = [grosso];
    const pos = inicio.clone();
    const dir = rumo.clone();
    for (let i = 1; i <= passos; i++) {
      dir.x += (sorteio() - 0.5) * 0.75;
      dir.y += (sorteio() - 0.42) * 0.6;
      dir.z += (sorteio() - 0.5) * 0.75;
      dir.normalize();
      pos.addScaledVector(dir, comprimento / passos);
      pontos.push(pos.clone());
      raios.push(grosso * (1 - 0.72 * (i / passos)));
      if (nivel < 2 && i > 1 && sorteio() < 0.7) {
        const lado = new Vector3(sorteio() - 0.5, sorteio() * 0.5, sorteio() - 0.5).normalize();
        crescer(pos.clone(), dir.clone().lerp(lado, 0.6).normalize(), comprimento * (0.35 + sorteio() * 0.25), raios[i] * 0.75, nivel + 1);
      }
    }
    malha.tubo(pontos, raios, [5, 3, 3][nivel]);
  };
  for (let i = 0; i < 9; i++) {
    const h = 0.33 + (i / 9) * 0.5;
    const a = i * 2.4 + sorteio() * 0.9;
    const quebrado = sorteio() < 0.35 ? 0.4 : 1; // alguns só sobraram o toco
    crescer(
      new Vector3(0, h, 0), new Vector3(Math.cos(a), 0.12 + sorteio() * 0.5, Math.sin(a)).normalize(),
      (0.27 - 0.15 * (i / 9)) * (0.75 + sorteio() * 0.5) * quebrado, 0.0135 * (1.2 - i / 12), 0,
    );
  }
  return malha.pronta();
}

/** Galhos e folhas de uma árvore de altura 1. `simples` é a mesma árvore com menos folhas, maiores. */
function geometriasDaCopa(semente, simples = false) {
  const sorteio = gerador(semente);
  const galhos = criarMalha();
  const folhas = criarMalha();
  const centro = new Vector3(0, 0.78, 0);
  const pontas = [];
  const quantos = 13;
  for (let i = 0; i < quantos; i++) {
    const h = 0.4 + (i / quantos) * 0.56;
    const a = i * 2.4 + sorteio() * 0.8;
    const alcance = (0.3 - 0.2 * (i / quantos)) * (0.75 + sorteio() * 0.5);
    const inicio = new Vector3(0, h, 0);
    const meio = new Vector3(Math.cos(a) * alcance * 0.5, h + 0.035 + sorteio() * 0.03, Math.sin(a) * alcance * 0.5);
    const fim = new Vector3(
      Math.cos(a + 0.25) * alcance, h + 0.06 + sorteio() * 0.09, Math.sin(a + 0.25) * alcance,
    );
    const grosso = 0.011 * (1.25 - i / quantos);
    galhos.tubo([inicio, meio, fim], [grosso, grosso * 0.65, grosso * 0.15], simples ? 3 : 6);
    pontas.push(fim, meio.clone().lerp(fim, 0.45));
  }
  pontas.push(new Vector3(0, 1, 0), new Vector3(0, 0.93, 0));

  const lado = new Vector3();
  const cima = new Vector3();
  const giro = new Quaternion();
  const normal = new Vector3();
  for (const ponta of pontas) {
    for (let c = 0; c < 5; c++) {
      const pos = ponta.clone().add(
        new Vector3(sorteio() - 0.5, (sorteio() - 0.5) * 0.55, sorteio() - 0.5).multiplyScalar(0.13),
      );
      const tamanho = (0.05 + sorteio() * 0.032) * (simples ? 1.29 : 1);
      giro.set(sorteio() - 0.5, sorteio() - 0.5, sorteio() - 0.5, sorteio() - 0.5).normalize();
      if (simples && c > 2) continue;
      lado.set(tamanho, 0, 0).applyQuaternion(giro);
      cima.set(0, tamanho, 0).applyQuaternion(giro);
      // A normal aponta para fora da copa: ela recebe luz como um volume.
      normal.subVectors(pos, centro).setY((pos.y - centro.y) * 1.4 + 0.05).normalize();
      const cantos = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) =>
        folhas.ponto(
          pos.clone().addScaledVector(lado, u).addScaledVector(cima, v), normal, u * 0.5 + 0.5, v * 0.5 + 0.5,
        ));
      folhas.quadro(...cantos);
    }
  }
  return { galhos: galhos.pronta(), folhas: folhas.pronta() };
}

/** Moita de frondes que sobem e caem, com 1 m de raio. */
function geometriaDaSamambaia() {
  const sorteio = gerador(5);
  const malha = criarMalha();
  const FRONDES = 9;
  for (let i = 0; i < FRONDES; i++) {
    const a = (i / FRONDES) * Math.PI * 2 + sorteio() * 0.5;
    const fora = new Vector3(Math.cos(a), 0, Math.sin(a));
    const lado = new Vector3(-fora.z, 0, fora.x);
    const alcance = 0.75 + sorteio() * 0.35;
    const sobe = 0.55 + sorteio() * 0.35;
    let antes = null;
    for (let s = 0; s <= 3; s++) {
      const t = s / 3;
      const pos = fora.clone().multiplyScalar(alcance * t ** 0.85);
      pos.y = sobe * Math.sin(t * 2.35) * 0.95;
      const normal = fora.clone().multiplyScalar(t * 0.7).setY(1).normalize();
      const largura = 0.2;
      const par = [-1, 1].map((u) =>
        malha.ponto(pos.clone().addScaledVector(lado, largura * u), normal, u * 0.5 + 0.5, t));
      if (antes) malha.quadro(...antes, ...par);
      antes = par;
    }
  }
  return malha.pronta();
}

/** Três planos cruzados, com 1 m de altura. */
function geometriaDoTufo() {
  const malha = criarMalha();
  const cima = new Vector3(0, 1, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const lado = new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.6);
    const cantos = [[-1, 0], [1, 0], [-1, 1], [1, 1]].map(([u, v]) =>
      malha.ponto(lado.clone().multiplyScalar(u).setY(v), cima, u * 0.5 + 0.5, v));
    malha.quadro(...cantos);
  }
  return malha.pronta();
}

/** Um bloco de rocha: uma bola cortada por planos, com as quinas gastas. */
function geometriaDaPedra(detalhe) {
  const sorteio = gerador(131);
  const cortes = Array.from({ length: 13 }, () => {
    const y = sorteio() * 2 - 1;
    const a = sorteio() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    return { n: new Vector3(Math.cos(a) * r, y, Math.sin(a) * r), d: 0.62 + sorteio() * 0.3 };
  });
  const solta = new IcosahedronGeometry(1, detalhe);
  solta.deleteAttribute('uv');
  solta.deleteAttribute('normal');
  const g = mergeVertices(solta); // sem emendas, a luz corre lisa pela pedra
  const p = g.attributes.position;
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    // Mínimo suave das distâncias até os planos.
    let soma = Math.exp(-16);
    for (const { n, d } of cortes) if (n.dot(v) > 0.05) soma += Math.exp((-16 * d) / n.dot(v));
    const r = 1.12 * (-Math.log(soma) / 16) + 0.05 * Math.sin(v.x * 3.1 + v.y * 2.3) + 0.025 * Math.sin(v.x * 9 + v.z * 7 + v.y * 5);
    p.setXYZ(i, v.x * r * 1.2, v.y * r * 0.75, v.z * r);
  }
  g.computeVertexNormals();
  return g;
}

/** Onde fica cada coisa. A semente é fixa: todos veem o mesmo vale. */
function plantar() {
  const sorteio = gerador(97);
  const lista = { troncos: [], troncosMortos: [], copas: [[], [], []], mortas: [], samambaias: [], capim: [], pedras: [] };
  const cor = new Color();
  const matriz = new Matrix4();
  const giro = new Quaternion();
  const Y = new Vector3(0, 1, 0);

  const pecas = (x, y, z, sx, sy, sz, cores, inclina = 0) => {
    giro.setFromAxisAngle(Y, sorteio() * Math.PI * 2);
    if (inclina) {
      giro.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (sorteio() - 0.5) * inclina));
    }
    matriz.compose(new Vector3(x, y, z), giro, new Vector3(sx, sy, sz));
    return { z, matriz: matriz.clone(), cor: cores && cor.setHSL(...cores).clone() };
  };

  function arvore(x, z, raio, alto) {
    const y = alturaVisual(x, z);
    const camada = camadaEm(z);
    lista[camada === 'Fundo' ? 'troncosMortos' : 'troncos'].push(pecas(x, y, z, raio, alto, raio));
    const largo = alto * (0.85 + sorteio() * 0.4) * (camada === 'Crista' ? 0.8 : 1);
    if (camada === 'Fundo') {
      lista.mortas.push(pecas(x, y, z, largo, alto, largo));
      return;
    }
    const outono = sorteio();
    const cores = camada === 'Crista' || outono > 0.86
      ? [0.095 + sorteio() * 0.06, 0.42, 0.25 + sorteio() * 0.1]
      : [0.2 + sorteio() * 0.07, 0.3, 0.2 + sorteio() * 0.09];
    lista.copas[Math.floor(sorteio() * 3)].push(pecas(x, y, z, largo, alto, largo, cores));
  }

  // Os que saíram do caminho do guincho ainda gastam o sorteio deles: o resto da floresta fica onde estava.
  const existem = new Set(TRONCOS);
  for (const t of PLANTIO) {
    const antes = [lista.troncos, lista.troncosMortos, lista.mortas, ...lista.copas].map((l) => [l, l.length]);
    arvore(t.x, t.z, t.raio, t.altura);
    if (!existem.has(t)) for (const [l, quantos] of antes) l.length = quantos;
  }

  // Fora do corredor ninguém anda: a floresta continua pelas paredes, sem entrar nas regras.
  const deFora = [];
  for (let n = 0; n < 9000 && deFora.length < 620; n++) {
    const lado = sorteio() < 0.5 ? -1 : 1;
    const x = lado * (vale.meiaLargura + 1.5 + sorteio() ** 1.4 * 62);
    const z = -60 + sorteio() * 690;
    const chance = { Crista: 0.32, Mata: 1, Fundo: 0.3 }[camadaEm(z)];
    if (sorteio() > chance || deFora.some((o) => Math.hypot(o.x - x, o.z - z) < 4.2)) continue;
    deFora.push({ x, z });
    arvore(x, z, 0.32 + sorteio() ** 2 * 0.8, 13 + sorteio() * 13);
  }

  const livre = (x, z, folga) =>
    Math.abs(x - centroDaTrilha(limitar(z, 0, 560))) > folga + 1.3 &&
    [CONFIG.nave, CONFIG.nucleo].every((l) => Math.hypot(x - l.x, z - l.z) > 6) &&
    [CONFIG.guincho.zCima, CONFIG.guincho.zBaixo].every((gz) => Math.hypot(x - CONFIG.guincho.x, z - gz) > 3.5) &&
    !PLANTIO.some((t) => Math.abs(z - t.z) < 3 && Math.hypot(x - t.x, z - t.z) < t.raio + folga * 0.6);
  const mancha = (x, z) => 0.5 + 0.5 * ondula(x * 2.2 + 40, z * 2.2);

  for (let n = 0; n < 11000; n++) {
    const x = (sorteio() * 2 - 1) * 44;
    const z = 92 + sorteio() * 280;
    if (sorteio() > mancha(x, z) ** 1.6 * 1.25 * suave(92, 125, z) * (1 - suave(335, 372, z))) continue;
    if (!livre(x, z, 0.8)) continue;
    const s = 0.45 + sorteio() * 0.6;
    lista.samambaias.push(pecas(x, alturaVisual(x, z) - 0.04, z, s, s, s,
      [0.19 + sorteio() * 0.06, 0.3, 0.19 + sorteio() * 0.12], 0.3));
  }

  for (let n = 0; n < 64000; n++) {
    const x = (sorteio() * 2 - 1) * 46;
    const z = -30 + sorteio() ** 1.15 * 420;
    const crista = 1 - suave(98, 135, z);
    if (sorteio() > crista * (0.35 + mancha(z, x)) + 0.16 * (1 - suave(330, 370, z))) continue;
    if (!livre(x, z, crista > 0.5 ? 0.15 : 0.5)) continue;
    const s = 0.2 + sorteio() ** 1.6 * 0.5;
    const cores = crista > sorteio()
      ? [0.115 + sorteio() * 0.095, 0.32, 0.2 + sorteio() * 0.2]
      : [0.17 + sorteio() * 0.05, 0.38, 0.26 + sorteio() * 0.12];
    lista.capim.push(pecas(x, alturaVisual(x, z) - 0.03, z, s * 1.25, s, s * 1.25, cores, 0.25));
  }

  for (let n = 0; n < 420; n++) {
    const lado = sorteio() < 0.5 ? -1 : 1;
    const x = lado * (vale.meiaLargura + 0.9 + sorteio() ** 2 * 45);
    const z = -40 + sorteio() * 690;
    const s = 0.5 + sorteio() ** 3 * 3.6;
    const px = lado * Math.max(Math.abs(x), vale.meiaLargura + 0.4 + s * 1.2);
    lista.pedras.push(pecas(px, alturaVisual(px, z) + s * 0.1, z, s, s * (0.7 + sorteio() * 0.5), s, null, 0.8));
  }

  // A borda do mirante: lajes que saem do barranco e param pouco acima do chão da Crista.
  const beira = gerador(83);
  const BORDA = vale.perfil[1][0];
  const topo = vale.perfil[1][1];
  const naBeira = ({ matriz: { elements: e } }) => e[14] > BORDA - 3 && e[14] < BORDA + 5 && Math.abs(e[12]) < 31;
  lista.capim = lista.capim.filter((p) => !naBeira(p) || p.matriz.elements[5] < 0.32);
  for (let n = 0; n < 100; n++) {
    const x = -33 + beira() * 66;
    const s = 0.4 + beira() ** 1.7 * 1.5;
    const z = BORDA + 0.3 + s * 0.8 + beira() ** 2 * 4;
    if (!livre(x, z, 0.5 + s * 0.9)) continue;
    const alto = s * (0.55 + beira() * 0.4);
    const sobra = beira() ** 2 * 0.6 - 0.45;
    lista.pedras.push(pecas(x, Math.min(topo + sobra, altura(z) + alto * 0.85) - alto * 0.8, z, s * 1.35, alto, s, null, 0.16));
  }
  for (let n = 0; n < 60; n++) {
    const x = -30 + beira() * 60;
    const z = BORDA - 2.5 + beira() * 2.8;
    if (!livre(x, z, 0.4)) continue;
    const s = 0.08 + beira() ** 2 * 0.3;
    lista.pedras.push(pecas(x, altura(z) - s * 0.45, z, s * 1.3, s, s, null, 0.3));
  }
  return lista;
}

/** Um InstancedMesh por trecho do vale. */
function espalharPecas(scene, pecas, geometria, material, { sombra = null, projeta = true, alcance = 1.4, voa = false, simples = geometria } = {}) {
  const malhas = [];
  const trechos = Map.groupBy(pecas, ({ z }) => Math.floor(z / PASTILHA));
  for (const [trecho, grupo] of trechos) {
    const malha = new InstancedMesh(geometria, material, grupo.length);
    grupo.forEach(({ matriz, cor }, i) => {
      malha.setMatrixAt(i, matriz);
      if (cor) malha.setColorAt(i, cor);
    });
    malha.computeBoundingSphere();
    malha.castShadow = projeta;
    malha.receiveShadow = true;
    if (sombra) malha.customDepthMaterial = sombra;
    scene.add(malha);
    malhas.push({ malha, alcance, voa, meio: (trecho + 0.5) * PASTILHA, inteira: geometria, simples, todas: grupo.length, raio: malha.boundingSphere.radius });
  }
  return malhas;
}

// Por dentro e por baixo, a copa recebe pouco céu; e cada ramo tem a inclinação dele.
const DENTRO_DA_COPA = 'gFresta = mix(.34, 1., smoothstep(.05, .27, length((vLocal - vec3(0., .74, 0.)) * vec3(1., 1.15, 1.))));';
const CADA_RAMO = `
  vec3 ramo = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  vec3 virada = texture2D(uJeito, vMapUv).rgb * 2. - 1.; // cada folha pega a luz do seu jeito
  normal = normalize(normal + ramo * .4 + (viewMatrix * vec4(virada, 0.)).xyz * .75);`;

function folhagem(nome, map, { alphaTest, vento, inclina, solta, atravessa, lado, volume, soNaBorda, jeito }) {
  return criarMaterial(
    { map, alphaTest, side: DoubleSide },
    { nome, vento, inclina, solta, folhagem: atravessa, soNaBorda,
      ...(jeito && { funcoes: 'uniform sampler2D uJeito;', uniforms: { uJeito: { value: jeito } } }),
      cor: `gRugoso = .6; ${soNaBorda ? DENTRO_DA_COPA : ''}
        ${GLSL_RECORTE.replace('RECORTE_LADO', lado.toFixed(1)).replace('RECORTE_VOLUME', volume.toFixed(2))}`,
      normal: soNaBorda ? CADA_RAMO : '' },
  );
}

/** @returns {{malhas:{malha:InstancedMesh, alcance:number}[], capim:object[]}} alcance em vezes a vista da neblina */
function montarFloresta(scene, texturas, imagens) {
  const lista = plantar();
  const malhas = [];
  const por = (...dados) => malhas.push(...espalharPecas(scene, ...dados));
  const uCasca = { value: imagens.casca.cor };
  const uCascaRelevo = { value: imagens.casca.relevo };
  // Tronco, galhos e folhas têm a mesma altura e a mesma curva: entortam juntos.
  const arvoreInclina = { forca: 0.11, altura: 'max(position.y, 0.) * max(position.y, 0.)' };
  const baixoInclina = { forca: 0.75, altura: 'position.y * position.y' };
  const casca = criarMaterial({}, { ...CASCA, inclina: arvoreInclina, solta: true, uniforms: { uCasca, uCascaRelevo } });
  const cascaDoGalho = criarMaterial({}, { ...CASCA_DO_GALHO, inclina: arvoreInclina, solta: true, uniforms: { uCasca, uCascaRelevo } });
  const pedra = criarMaterial({}, { ...PEDRA, solta: true, uniforms: texturas });
  const ventoDaCopa = { forca: 0.0035, altura: 'max(position.y - .3, 0.) * 2.' };
  const ventoBaixo = { forca: 0.045, altura: 'position.y * position.y' };
  const { cor: ramo, jeito } = texturasDoRamo(imagens.ramo);
  const samambaia = texturaDeSamambaia();

  const sombraSolta = { sombra: criarSombra({ solta: true }), voa: true };
  por(lista.troncos, geometriaDoTronco(), casca, { ...sombraSolta, simples: geometriaDoTronco(7) });
  por(lista.troncosMortos, geometriaDoTroncoMorto(), casca, { ...sombraSolta, alcance: 1.1 }); // da Crista, só neblina
  const verdes = folhagem('copa', ramo, { alphaTest: 0.4, vento: ventoDaCopa, inclina: arvoreInclina, solta: true, atravessa: 3.6, lado: 1024, volume: 0.12, soNaBorda: true, jeito });
  const sombraDaCopa = criarSombra({ map: ramo, vento: ventoDaCopa, alphaTest: 0.55, solta: true });
  lista.copas.forEach((pecas, i) => {
    const { galhos, folhas } = geometriasDaCopa(100 + i);
    const longe = geometriasDaCopa(100 + i, true);
    por(pecas.map(({ z, matriz }) => ({ z, matriz })), galhos, cascaDoGalho, { ...sombraSolta, simples: longe.galhos });
    por(pecas, folhas, verdes, { sombra: sombraDaCopa, voa: true, simples: longe.folhas });
  });
  por(lista.mortas, geometriaDosGalhosMortos(200), cascaDoGalho, { ...sombraSolta, alcance: 1.1 });
  por(
    lista.samambaias, geometriaDaSamambaia(),
    folhagem('samambaia', samambaia, { alphaTest: 0.35, vento: ventoBaixo, inclina: baixoInclina, atravessa: 1.3, lado: 256, volume: 0.12 }),
    { sombra: criarSombra({ map: samambaia, vento: ventoBaixo, alphaTest: 0.35 }), alcance: 0.8 },
  );
  const antesDoCapim = malhas.length;
  por(
    lista.capim, geometriaDoTufo(),
    folhagem('capim', texturaDeCapim(), { alphaTest: 0.35, vento: ventoBaixo, inclina: baixoInclina, atravessa: 1.1, lado: 256, volume: 0.2 }),
    { projeta: false, alcance: 0.55 },
  );
  const capim = malhas.slice(antesDoCapim);
  por(lista.pedras, geometriaDaPedra(3), pedra, { alcance: 1.05, voa: true, simples: geometriaDaPedra(1) });
  return { malhas, capim };
}

function montarRaios(scene) {
  const sorteio = gerador(61);
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const raios = [];
  for (let z = 100; z < 390; z += 2.1) {
    const x = centroDaTrilha(z) + (sorteio() * 2 - 1) * 20;
    raios.push(x, z, 0.7 + sorteio() ** 2 * 2.6, sorteio());
  }
  g.setAttribute('raio', new InstancedBufferAttribute(new Float32Array(raios), 4));
  const uQuanto = { value: 1 };
  const malha = new Mesh(g, new ShaderMaterial({
    ...RAIOS, uniforms: { ...AR, uQuanto }, transparent: true, depthWrite: false,
    blending: AdditiveBlending, side: DoubleSide,
  }));
  malha.frustumCulled = false;
  malha.renderOrder = 20;
  scene.add(malha);
  return uQuanto;
}

function montarPolen(scene) {
  const sorteio = gerador(67);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from({ length: POLENS * 3 }, sorteio), 3));
  g.setAttribute('sorte', new BufferAttribute(Float32Array.from({ length: POLENS }, sorteio), 1));
  const uniforms = { ...AR, uAndou: { value: 0 }, uEscala: { value: 1000 }, uFolga: { value: 1 } };
  const pontos = new Points(g, new ShaderMaterial({ ...POLEN, uniforms, transparent: true, depthWrite: false }));
  pontos.frustumCulled = false;
  pontos.renderOrder = 21;
  scene.add(pontos);
  return { pontos, uniforms };
}

function balancoLigado() {
  try {
    return localStorage.getItem('horizonte.balanco') !== '0';
  } catch {
    return true;
  }
}

/** @param {{renderer: import('three').WebGLRenderer, imagens: object}} opcoes  imagens: de carregarImagens() */
export function criarCena({ renderer, imagens }) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(70, 16 / 9, 0.1, 4500);
  camera.position.set(centroDaTrilha(50), altura(50) + 1.65, 50);
  camera.rotation.set(0, Math.PI, 0);

  renderer.toneMapping = NoToneMapping; // a curva é a última passada de pos.js
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  AR.uRuido.value = texturaDeRuido();
  const rocha = texturasDeRocha();
  const texturas = {
    uRocha: { value: rocha.cor }, uRochaRelevo: { value: rocha.relevo }, uFolhas: { value: imagens.folhas.cor },
    uFolhasRelevo: { value: imagens.folhas.relevo }, uTerra: { value: imagens.terra.cor }, uTerraRelevo: { value: imagens.terra.relevo },
  };
  const ceu = criarCeu({ scene, texturas });

  const uBuracos = Array.from({ length: BURACOS }, () => new Vector4(0, 0, 1, 0));
  const chao = new Mesh(
    geometriaDoChao(),
    criarMaterial({ vertexColors: true }, { ...CHAO, uniforms: { ...texturas, uBuracos: { value: uBuracos } } }),
  );
  chao.receiveShadow = true;
  scene.add(chao);
  const { malhas, capim } = montarFloresta(scene, texturas, imagens);
  let simplesA = Infinity;
  const uRaios = montarRaios(scene);
  const polen = montarPolen(scene);
  const puxao = criarPuxao({ scene, geometria: geometriaDaPedra(2), geometriaDoPedaco: geometriaDaPedra(1), texturas, uBuracos, alturaEm: alturaVisual });
  const ambiente = criarAmbiente({ renderer, scene, uniformes: ceu.uniformes });
  const pos = criarPos({ renderer, scene, camera, luz: ceu.luz });

  // O tremor obedece à tecla B, a mesma do balanço da câmera, guardada por jogador.js.
  const menosMovimento = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const tremeu = { x: 0, z: 0, ficouX: NaN, ficouZ: NaN, tempo: 0, conferirEm: 0, ligado: true };
  function tremer(dt) {
    tremeu.tempo += dt;
    if (tremeu.tempo >= tremeu.conferirEm) {
      tremeu.conferirEm = tremeu.tempo + 0.5;
      tremeu.ligado = !menosMovimento?.matches && balancoLigado();
    }
    const { rotation } = camera;
    // Se ninguém girou a câmera desde o último quadro, tira o tremor antigo antes de pôr o novo.
    if (rotation.x === tremeu.ficouX && rotation.z === tremeu.ficouZ) {
      rotation.x -= tremeu.x;
      rotation.z -= tremeu.z;
    }
    const { x, z } = tremeu.ligado ? tremor(tremeu.tempo, AR.uAtracao.value) : { x: 0, z: 0 };
    rotation.x += x;
    rotation.z += z;
    Object.assign(tremeu, { x, z, ficouX: rotation.x, ficouZ: rotation.z });
  }

  const agora = { ...AMBIENTES.Crista, densidade: densidadePara(AMBIENTES.Crista.vista) };
  /** O que a neblina já cobriu não é desenhado. */
  function esconderLonge() {
    const vista = Math.sqrt(3) / agora.densidade;
    for (const { malha, alcance, raio, voa, meio, inteira, simples } of malhas) {
      const simplesHoje = AR.uEngole.value > 0 ? -Infinity : simplesA; // em fios, ninguém conta folhas
      malha.geometry = Math.abs(meio - camera.position.z) - PASTILHA / 2 > simplesHoje ? simples : inteira;
      const { center } = malha.boundingSphere;
      if (voa) malha.boundingSphere.radius = raio + 45 * AR.uDesfaz.value + 60 * AR.uEngole.value; // o que se soltou voa para longe do lugar
      malha.visible = center.distanceTo(camera.position) - raio < vista * alcance;
    }
  }

  let primeiro = true;
  const tamanho = new Vector2();

  function respirar(dt, fator) {
    const alvo = AR.uEngole.value > 0 ? SEM_AR : AMBIENTES[camadaEm(camera.position.z)];
    // Em 1 s chega a 98% do caminho. No primeiro quadro, vai direto.
    const t = primeiro ? 1 : 1 - Math.exp((-4 * dt) / TRANSICAO_SEG);
    primeiro = false;
    agora.densidade += (densidadePara(alvo.vista) - agora.densidade) * t;
    for (const chave of ['fechado', 'raios', 'polen', 'claro', 'serra']) agora[chave] += (alvo[chave] - agora[chave]) * t;

    // Com o céu vermelho e escuro, os olhos se acostumam: a sombra não vira um borrão preto.
    scene.environmentIntensity = 1.7 + 0.9 * AR.uAtracao.value;
    AR.uDensidade.value = agora.densidade;
    AR.uFechado.value = agora.fechado;
    AR.uNeblina.value.multiplyScalar(agora.claro); // no Fundo o ar é escuro
    AR.uVento.value += dt * (0.7 + 0.3 * fator);
    uRaios.value = agora.raios;
    AR.uMirante.value = agora.serra;
    ceu.mostrarSerra(agora.serra);
    polen.uniforms.uAndou.value += dt * fator * agora.polen * 0.6;
    renderer.getDrawingBufferSize(tamanho);
    polen.uniforms.uEscala.value = tamanho.y * pos.ligado.escala;

    esconderLonge();
  }

  // Antes da primeira Visao, o vale já aparece atrás da tela de entrada.
  respirar(0, 1);
  ceu.seguir(camera);
  ambiente.atualizar(0, 0, ceu.luzDoChao);

  function ligarSombra(lado) {
    ceu.sombra(lado);
    renderer.shadowMap.needsUpdate = true;
  }

  // Isca, clarão, amigos e bichos nascem escondidos, e a placa só prepara o material de uma coisa na
  // primeira vez que a desenha: travava até um terço de segundo no meio do jogo. Tudo aparece uma vez,
  // num quadro que ninguém vê, logo antes do primeiro.
  let estreia = false;
  function aquecer(dt) {
    estreia = false;
    const mudou = [];
    scene.traverse((o) => {
      const corta = Object.getOwnPropertyDescriptor(o, 'frustumCulled')?.writable === true;
      mudou.push([o, o.visible, corta && o.frustumCulled]);
      o.visible = true;
      if (corta) o.frustumCulled = false;
    });
    pos.desenhar(dt);
    for (const [o, visivel, cortava] of mudou) {
      o.visible = visivel;
      if (cortava) o.frustumCulled = true;
    }
    pos.cortar();
  }

  return {
    scene,
    camera,
    /** O chão que se vê, com os altos e baixos que o do servidor não tem. */
    alturaVisual,
    /** Desenha o quadro, com todas as passadas. @param {number} dt */
    desenhar(dt) {
      uRaios.value = agora.raios * (pos.ligado.volume ? 0.7 : 1); // a luz no ar de verdade faz parte do trabalho
      pos.luzNoAr.value = 0.24 * agora.raios;
      if (estreia) aquecer(dt);
      pos.desenhar(dt);
    },
    /** Avisa que a câmera pulou: o quadro anterior não serve de base. */
    cortar() {
      estreia = true;
      pos.cortar();
    },
    /** Compila os materiais como serão usados, sem travar a página. */
    compilar() {
      renderer.setRenderTarget(pos.alvo);
      const pronto = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      return pronto;
    },
    /** @param {number} dt @param {Visao} visao  chame depois de mover a câmera */
    atualizar(dt, visao) {
      const desfez = quantoDesfez(visao.estado.planetaMin);
      const engoliu = quantoEngoliu(visao.estado);
      AR.uDesfaz.value = desfez;
      AR.uEngole.value = engoliu;
      renderer.shadowMap.autoUpdate = engoliu < 0.12; // na queda, a sombra de antes basta e poupa meio milhão de triângulos
      AR.uAgito.value = (desfez ** 2 + engoliu) * (tremeu.ligado ? 1 : 0.15);
      ceu.atualizar(dt, visao);
      ambiente.atualizar(dt, visao.estado.planetaMin, ceu.luzDoChao);
      tremer(dt);
      puxao.atualizar(dt, camera, AR.uAtracao.value, desfez, engoliu);
      pos.entortar(dt, quantoEntorta(desfez, tremeu.ligado) * (1 + engoliu) * (1 - 0.92 * suave(0.3, 0.55, engoliu))); // no fim, o anel é liso
      pos.escurecer(quantoEscureceu(engoliu));
      polen.uniforms.uFolga.value = Math.cos(raioDoBuraco(visao.estado.planetaMin) * 1.3);
      respirar(dt, visao.eu.fator);
      ceu.seguir(camera);
    },
    /** @param {'baixa'|'media'|'alta'} nivel @param {{desfoque?:boolean}} opcoes  ver graficos.js */
    qualidade(nivel, { desfoque = true } = {}) {
      this.tecnicas({ ...NIVEIS[nivel], desfoque: desfoque && nivel !== 'baixa' });
    },
    /** Liga e desliga uma a uma, para medir. @param {Partial<import('./graficos.js').Tecnicas>} quais */
    tecnicas({ sombra, capim: quanto, particulas, simples, bichoLeve, ...dasPassadas }) {
      if (simples !== undefined) simplesA = simples;
      if (bichoLeve !== undefined) LEVE_A.metros = bichoLeve;
      Object.assign(pos.ligado, dasPassadas);
      if (sombra !== undefined) ligarSombra(sombra);
      if (quanto !== undefined) for (const { malha, todas } of capim) malha.count = Math.ceil(todas * quanto);
      if (particulas !== undefined) {
        puxao.qualidade(particulas);
        polen.pontos.geometry.setDrawRange(0, POLENS * particulas);
      }
      pos.cortar();
    },
  };
}
