// A máquina: um instrumento de escuta que anda. É cega: a cabeça é uma flor de chapas que se abre em volta
// de um tambor, e a luz dele diz o que ela está fazendo. Dois diapasões nas costas vibram com o chão.
import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, Vector3, Vector4, ZeroFactor,
} from 'three';
import { CONFIG } from '../../shared/config.js';
import { altura, resolverColisao } from '../../shared/terreno.js';
import { AR, VIVO } from '../shaders/atmosfera.js';
import { quantoSolta } from '../voo.js';
import { esticarCorpo } from './estica.js';
import {
  apontar, aproximar, criarCorpo, criarTinta, formas, giroCurto, joelho, juntar, peca, trocarPorDistancia,
} from './pecas.js';

const ESMALTE = '#6e634f';
const ESMALTE_VELHO = '#4b4234';
const GRAFITE = '#26282b';
const COBRE = '#8a4f2c';
const CABO = '#15161a';
const LUZ = '#ffffff'; // a cor de verdade vem do estado

const CORPO = 0;
const PESCOCO = 1;
const CABECA = 2;
const PETALAS = [3, 4, 5, 6, 7, 8];
const PERNAS = [
  { ossos: [9, 10, 11], lado: -1, frente: 1, grupo: 0 },
  { ossos: [12, 13, 14], lado: 1, frente: 1, grupo: 1 },
  { ossos: [15, 16, 17], lado: -1, frente: -1, grupo: 1 },
  { ossos: [18, 19, 20], lado: 1, frente: -1, grupo: 0 },
];
const COXA = 1.3;
const CANELA = 1.45;
const PE = 0.14; // do tornozelo ao chão
const PESCOCO_M = 0.95;

const POSES = {
  vagar: { alto: 1.85, avanca: 0, pescoco: 0.3, abre: 0.12, vira: 0.25 },
  escutar: { alto: 1.95, avanca: 0, pescoco: 0.95, abre: 1, vira: 0.7 },
  investigar: { alto: 1.72, avanca: 0.1, pescoco: 0.12, abre: 0.38, vira: 0.35 },
  cacar: { alto: 1.32, avanca: 0.35, pescoco: -0.16, abre: 0, vira: 0 },
  vigiar: { alto: 1.7, avanca: 0, pescoco: -0.35, abre: 0.6, vira: 0.12 },
  atordoada: { alto: 0.62, avanca: 0, pescoco: -0.3, abre: 0.75, vira: 0 },
  morta: { alto: 0.46, avanca: 0, pescoco: -0.42, abre: 0.5, vira: 0 },
};
const PARA_DE_SE_MEXER_SEG = 4; // depois de morta
const MORTA_BOIA = 0.6; // o corpo no chão estica como se estivesse nesta altura
const RAIO_DO_PE = 0.15;
const RAIO_DO_BOTE = 1; // o corpo, sem as pernas

/** Tira um pé de dentro da árvore. Na beira do vale ele pode pisar fora: só o corpo é barrado. */
function foraDaArvore(em) {
  if (Math.abs(em.x) < CONFIG.vale.meiaLargura - RAIO_DO_PE && em.z > 0 && em.z < CONFIG.vale.zMax) Object.assign(em, resolverColisao(em.x, em.z, RAIO_DO_PE));
  return em;
}

// A luz do tambor. A forma também muda, para não depender só da cor: `anel` 0 é um ponto cheio e 1 é um aro;
// `fenda` achata em risco; `pisca` é por segundo.
const OLHOS = {
  vagar: { cor: [1, 0.62, 0.3], forca: 1.05, raio: 0.34, anel: 0, fenda: 0.75, pisca: 0.25 },
  escutar: { cor: [1, 0.86, 0.66], forca: 0.7, raio: 0.34, anel: 1, fenda: 0, pisca: 0.6 },
  investigar: { cor: [1, 0.74, 0.1], forca: 1.7, raio: 0.5, anel: 0.5, fenda: 0, pisca: 1.2 },
  cacar: { cor: [1, 0.07, 0.025], forca: 1.9, raio: 0.72, anel: 0, fenda: 0, pisca: 0 },
  vigiar: { cor: [1, 0.07, 0.025], forca: 1.5, raio: 0.5, anel: 0, fenda: 0.75, pisca: 0.5 },
  atordoada: { cor: [0.55, 0.7, 1], forca: 0.7, raio: 0.4, anel: 0.5, fenda: 0, pisca: 7 },
  morta: { cor: [0.012, 0.01, 0.008], forca: 0, raio: 0.2, anel: 0, fenda: 0, pisca: 0 },
};

/** Chapa curva e pontuda, da base (origem) à ponta em -Y, com a face de fora em +Z. */
function chapaDe(comprimento, largura, curva, N, M) {
  const p = [];
  const indices = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const meia = (largura / 2) * Math.sin(Math.PI * (0.18 + 0.82 * t)) ** 0.75 * (1 - t * 0.15);
    for (let k = 0; k <= M; k++) {
      const u = (k / M) * 2 - 1;
      const barriga = Math.sin(t * Math.PI * 0.9) * curva - u * u * largura * 0.16;
      p.push(u * meia, -t * comprimento, barriga);
    }
  }
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < M; k++) {
      const n = i * (M + 1) + k;
      indices.push(n, n + M + 1, n + 1, n + 1, n + M + 1, n + M + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** @param {number} [parte] de 0 a 1: quantos lados cada peça mantém */
export function geometriaDaMaquina(parte = 1) {
  const { anel, caixa, cilindro, esfera } = formas(parte);
  const chapa = (c, l, curva) => chapaDe(c, l, curva, parte < 1 ? 5 : 9, parte < 1 ? 2 : 6);
  const p = [];
  const por = (osso, g, c, em, resto) => p.push(peca(g, c, { osso, em, ...resto }));

  // Corpo: origem no meio dos quadris, frente em -Z.
  por(CORPO, cilindro(0.3, 0.36, 2, 12), GRAFITE, [0, 0, 0], { gira: [Math.PI / 2, 0, 0] });
  por(CORPO, esfera(0.37, 14), GRAFITE, [0, 0, 1], { escala: [1, 1, 0.9] });
  por(CORPO, esfera(0.34, 14), GRAFITE, [0, 0.02, -1]);
  [[-0.86, 0.5], [-0.42, 0.58], [0.04, 0.6], [0.5, 0.55], [0.92, 0.45]].forEach(([z, r], i) => {
    const g = cilindro(r, r * 1.06, 0.4, 16);
    por(CORPO, g, i % 2 ? ESMALTE_VELHO : ESMALTE, [0, 0.04, z], { gira: [Math.PI / 2 - 0.12, 0, 0], escala: [1.02, 1, 0.82] });
    por(CORPO, anel(r * 1.04, 0.022, 24), COBRE, [0, 0.04, z - 0.2], { escala: [1.02, 0.84, 1] });
  });
  por(CORPO, caixa(0.13, 0.13, 1.9, 0.04), GRAFITE, [0, 0.5, 0.02]);
  for (const s of [-1, 1]) {
    // Diapasões
    por(CORPO, cilindro(0.028, 0.045, 0.95, 8), COBRE, [s * 0.15, 0.98, 0.42], { gira: [0.22, 0, -s * 0.1] });
    por(CORPO, caixa(0.07, 0.16, 0.05, 0.02), ESMALTE, [s * 0.195, 1.46, 0.53], { gira: [0.22, 0, 0] });
    // Cabos da barriga
    for (let i = 0; i < 3; i++) {
      por(CORPO, anel(0.3 + i * 0.05, 0.024, 18), CABO, [s * (0.12 + i * 0.05), -0.24, -0.5 + i * 0.5], { gira: [0, Math.PI / 2, 0], escala: [1.2, 0.75, 1] });
    }
  }
  por(CORPO, caixa(0.34, 0.2, 0.5, 0.05), COBRE, [0, -0.4, 0.45]);
  por(CORPO, cilindro(0.05, 0.05, 0.34, 8), LUZ, [0, 0.43, 1.12], { gira: [0, 0, Math.PI / 2], luz: 1.6 });

  // Pescoço: da base à cabeça em -Y.
  por(PESCOCO, cilindro(0.17, 0.13, PESCOCO_M, 10), GRAFITE, [0, -PESCOCO_M / 2, 0]);
  for (let i = 0; i < 5; i++) por(PESCOCO, anel(0.17 - i * 0.008, 0.035, 14), i % 2 ? COBRE : ESMALTE_VELHO, [0, -0.12 - i * 0.18, 0], { gira: [Math.PI / 2, 0, 0] });
  for (const s of [-1, 1]) por(PESCOCO, cilindro(0.025, 0.025, 0.9, 6), CABO, [s * 0.17, -0.45, 0.05]);

  // Cabeça: o tambor olha para -Y.
  por(CABECA, cilindro(0.2, 0.27, 0.26, 16), ESMALTE_VELHO, [0, 0.02, 0], { gira: [Math.PI, 0, 0] });
  por(CABECA, anel(0.25, 0.04, 22), COBRE, [0, -0.12, 0], { gira: [Math.PI / 2, 0, 0] });
  por(CABECA, cilindro(0.22, 0.22, 0.02, 22), '#3a2c22', [0, -0.14, 0]);
  por(CABECA, anel(0.15, 0.012, 22), LUZ, [0, -0.155, 0], { gira: [Math.PI / 2, 0, 0], luz: 1.5 });
  por(CABECA, anel(0.08, 0.012, 18), LUZ, [0, -0.158, 0], { gira: [Math.PI / 2, 0, 0], luz: 1.5 });
  por(CABECA, cilindro(0.004, 0.035, 0.3, 8), COBRE, [0, -0.3, 0], { gira: [Math.PI, 0, 0] });
  PETALAS.forEach((osso, i) => {
    por(osso, chapa(0.98, 0.44, 0.2), i % 2 ? ESMALTE : ESMALTE_VELHO, [0, 0, 0]);
    por(osso, chapa(0.9, 0.34, 0.17), '#4b2d1e', [0, -0.02, -0.022]);
    por(osso, cilindro(0.028, 0.012, 0.8, 6), GRAFITE, [0, -0.38, 0.13]);
    por(osso, cilindro(0.045, 0.045, 0.2, 8), COBRE, [0, 0, 0], { gira: [0, 0, Math.PI / 2] });
  });

  // Pernas: cada osso desce em -Y, com a frente em +Z.
  for (const { ossos: [coxa, canela, pe] } of PERNAS) {
    por(coxa, esfera(0.21, 12), COBRE, [0, 0, 0]);
    por(coxa, cilindro(0.11, 0.08, COXA, 8), GRAFITE, [0, -COXA / 2, 0]);
    por(coxa, chapa(1.12, 0.4, 0.1), ESMALTE, [0, -0.05, 0.13]);
    por(coxa, cilindro(0.035, 0.035, 0.9, 6), COBRE, [0, -0.6, -0.13]);
    por(canela, esfera(0.14, 10), COBRE, [0, 0, 0]);
    por(canela, cilindro(0.075, 0.05, CANELA, 8), GRAFITE, [0, -CANELA / 2, 0]);
    por(canela, chapa(0.95, 0.26, 0.07), ESMALTE_VELHO, [0, -0.08, 0.08]);
    por(canela, cilindro(0.022, 0.022, 0.8, 6), CABO, [0, -0.45, -0.08]);
    por(pe, cilindro(0.09, 0.22, PE, 10), GRAFITE, [0, -PE / 2, 0]);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      por(pe, caixa(0.1, 0.07, 0.24, 0.02), ESMALTE_VELHO, [Math.sin(a) * 0.2, -PE + 0.035, Math.cos(a) * 0.2], { gira: [0, a, 0] });
    }
  }
  return juntar(p, { articulada: true });
}

// Contra a luz, só a borda acende; o corpo fica escuro. As peças claras tomam a cor do estado.
const CONTRALUZ = /* glsl */ `
  float frente = max(dot(olhar, uParaLuz), 0.);
  float borda = pow(1. - saturate(-dot(olhar, n)), 5.) * saturate(.4 + .6 * n.y);
  outgoingLight += uLuzCor * (.03 + .22 * frente * frente) * borda;
  // Um fio de luz em todo o contorno, mais forte por cima e do lado do buraco negro.
  float fio = pow(1. - saturate(-dot(olhar, n)), 3.5);
  outgoingLight += (uNeblina * .5 + uLuzCor * .06 * smoothstep(-.2, .8, dot(n, uParaLuz))) * fio * (.35 + .65 * saturate(n.y + .3)) * (1. - uFechado * .3);
  outgoingLight += vec3(1.4, .55, .16) * uDor * (.12 + pow(1. - saturate(-dot(olhar, n)), 2.));
  if (gLuz > 0.) outgoingLight = uOlho * uOlho * gLuz * .3;`;

/** O clarão do tambor: um plano virado para a câmera, que cresce com a distância para se ver a 40 m. */
export function criarOlho() {
  const uniforms = {
    ...AR, uCor: { value: new Color() }, uForca: { value: 0 }, uRaio: { value: 0.5 }, uAnel: { value: 0 }, uFenda: { value: 0 }, uTapa: { value: 0 },
    uVira: { value: new Vector3(0, 0, 1) },
  };
  const malha = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    vertexShader: /* glsl */ `
      uniform float uRaio; uniform vec3 uVira; varying vec2 vP; varying float vLonge, vFrente;
      void main() {
        vP = position.xy * 3.;
        vec3 centro = modelMatrix[3].xyz;
        vLonge = distance(centro, cameraPosition);
        vFrente = .05 + .95 * smoothstep(-.35, .45, dot(uVira, normalize(cameraPosition - centro)));
        vec4 v = viewMatrix * vec4(centro, 1.);
        v.xy += position.xy * 3. * uRaio * (1. + max(0., vLonge - 14.) / 26.);
        v.xyz *= 1. - min(.9, vLonge * .2) / vLonge; // na frente das chapas em volta
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCor; uniform float uForca, uAnel, uFenda, uTapa; varying vec2 vP; varying float vLonge, vFrente;
      void main() {
        vec2 p = vec2(vP.x * mix(1., .75, uFenda), vP.y * mix(1., 5., uFenda));
        float r = length(p);
        float cheio = exp(-r * r * 9.) * .75 + exp(-r * r * 60.) * .5;
        float aro = exp(-pow((r - .72) * 9., 2.)) * .8 + exp(-r * r * 40.) * .7;
        float halo = exp(-length(vP) * 2.4) * .16 * (1. - smoothstep(1.8, 3., length(vP)));
        float forma = mix(cheio, aro, uAnel);
        vec3 c = uCor * (forma * 1.6 + halo) + mix(uCor, vec3(1., .8, .65), .4) * exp(-r * r * 60.) * (1. - uAnel) * .22;
        gl_FragColor = vec4(c * 1.2 * uForca * vFrente * exp(-vLonge * .009), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // Contra o céu claro, a luz somada viraria branco: uTapa cobre o que há atrás, e a cor aparece.
        gl_FragColor.a = min(1., uTapa * vFrente * forma * 1.3);
      }`,
  }));
  malha.renderOrder = 22;
  malha.frustumCulled = false;
  return { malha, uniforms };
}

// O bote: arma, golpeia e fica em cima de quem caiu. Só imagem; a regra já derrubou a pessoa.
const BOTE = { arma: 0.28, bate: 0.42, fica: 1.7, volta: 2.8, distancia: 4.1 };
const PERTO_DO_BOTE = 9; // caçando a menos disto, ela já se abre
const suave = (t) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

/**
 * As geometrias podem ser divididas entre a viva e os corpos; quem as passou as libera.
 * @param {{scene: import('three').Scene, geometrias?: {perto: import('three').BufferGeometry, longe?: import('three').BufferGeometry}}} opcoes
 */
export function criarMaquinaVisivel({ scene, geometrias: divididas }) {
  const geometrias = divididas ?? { perto: geometriaDaMaquina() };
  const uOlho = { value: new Color() };
  const uDor = { value: 0 };
  const uCorpo = { value: new Vector4() }; // estica a partir dos próprios pés
  const tinta = criarTinta('maquina', {
    puxa: VIVO,
    metal: 0.4, ferrugem: 1, corroi: 0.06, detalhe: 1.7, relevo: 0.005, lados: true, funcoes: 'uniform vec3 uOlho; uniform float uDor;', brilho: CONTRALUZ, uniforms: { uOlho, uDor, uCorpo },
    neblina: 'mix(comNeblina(gl_FragColor.rgb, vMundo), gl_FragColor.rgb, .36)', // escura contra a névoa
  });
  const { malha, ossos } = criarCorpo(geometrias.perto, tinta, 21, 3.6);
  const olho = criarOlho();
  scene.add(malha, olho.malha);
  const corAgora = new Color();
  const luzAgora = { ...OLHOS.vagar };
  let atenta = 0; // 1 quando ouve um barulho, e cai a 0: o olho clareia e cresce
  let tranco = 0; // 1 quando leva um tiro, e cai a 0
  let ladoDoTranco = 1;
  let bote = null; // { t, x, z, rotY }
  let ameaca = 0;
  let mortaSeg = 0;
  let tomba = 0;

  let antes = null;
  let vx = 0;
  let vz = 0;
  let fase = 0;
  let relogio = 0;
  let pose = { ...POSES.vagar };
  const pes = PERNAS.map(() => ({ chao: new Vector3(), saiu: new Vector3(), noAr: false, tornozelo: new Vector3() }));

  const v = Array.from({ length: 9 }, () => new Vector3());
  const frente = new Vector3();
  const direita = new Vector3();
  const cima = new Vector3();
  const centro = new Vector3();

  /** Onde o pé descansa, visto do corpo. */
  function descanso(perna, x, z, rotY, abre, em) {
    const s = Math.sin(rotY);
    const c = Math.cos(rotY);
    const lado = perna.lado * (0.72 + abre);
    const longe = perna.frente * (1.05 + abre * 0.6);
    em.set(x + c * lado - s * longe, 0, z - s * lado - c * longe);
    foraDaArvore(em);
    em.y = altura(em.z);
    return em;
  }

  function andar(dt, m, caida) {
    const rapidez = Math.hypot(vx, vz);
    // Passadas mais longas quando corre. Metade do ciclo o pé fica preso ao chão.
    const passada = Math.min(1.9, 0.7 + rapidez * 0.2);
    let torto = 0;
    PERNAS.forEach((perna, i) => {
      const d = descanso(perna, m.x, m.z, m.rotY, caida * 0.5, v[0]);
      if (!pes[i].noAr) torto = Math.max(torto, d.distanceTo(pes[i].chao));
    });
    const parada = rapidez < 0.12;
    const algumNoAr = pes.some((p) => p.noAr);
    const ritmo = parada ? (torto > 0.28 || algumNoAr ? 1.1 : 0) : rapidez / (2 * passada);
    // Se o corpo girou mais do que o passo previa, os pés se apressam.
    fase = (fase + dt * ritmo * (torto > 1.35 ? 1.6 : 1)) % 1;

    PERNAS.forEach((perna, i) => {
      const pe = pes[i];
      const f = (fase + perna.grupo * 0.5) % 1;
      // Parada, termina o passo que começou e só dá outro se estiver torta.
      const deveVoar = f >= 0.5 && ritmo > 0 && (!parada || pe.noAr || torto > 0.28);
      if (deveVoar && !pe.noAr) pe.saiu.copy(pe.chao);
      const pousa = descanso(perna, m.x, m.z, m.rotY, caida * 0.5, v[0]);
      if (deveVoar) {
        const t = (f - 0.5) * 2;
        const resta = ritmo > 0 ? ((1 - t) * 0.5) / ritmo : 0;
        // Cai à frente do descanso, para passar por ele no meio do apoio.
        pousa.x += vx * resta + (parada ? 0 : (vx / rapidez) * passada * 0.5);
        pousa.z += vz * resta + (parada ? 0 : (vz / rapidez) * passada * 0.5);
        foraDaArvore(pousa);
        const suave = t * t * (3 - 2 * t);
        pe.chao.lerpVectors(pe.saiu, pousa, suave);
        pe.chao.y = altura(pe.chao.z) + Math.sin(t * Math.PI) * (0.22 + Math.min(rapidez, 6) * 0.06);
      } else if (pe.noAr) pe.chao.y = altura(pe.chao.z);
      pe.noAr = deveVoar;
    });
  }

  return {
    malha,
    /** Para o teste: os pés no chão e quais estão no ar. */
    pes,
    /** Levou um tiro. */
    acertar() {
      tranco = 1;
      ladoDoTranco = -ladoDoTranco;
    },
    /** Ouviu um barulho e vai atrás dele. */
    ouvir() {
      atenta = 1;
    },
    /** Derrubou alguém em `vitima`: a imagem ataca ali e só depois alcança a posição do servidor. */
    atacar(vitima) {
      const de = antes ?? vitima;
      const [dx, dz] = [de.x - vitima.x, de.z - vitima.z];
      const d = Math.hypot(dx, dz) || 1;
      const [ux, uz] = d === 1 && dx === 0 ? [0, 1] : [dx / d, dz / d];
      bote = {
        t: 0, deX: de.x, deZ: de.z, ...resolverColisao(vitima.x + ux * BOTE.distancia, vitima.z + uz * BOTE.distancia, RAIO_DO_BOTE), rotY: Math.atan2(ux, uz),
      };
    },
    /** @param {{x:number, z:number, estado:string}[]} [jogadores] para se abrir ao chegar perto */
    atualizar(dt, noServidor, jogadores = [], camera = null) {
      trocarPorDistancia(malha, geometrias, noServidor, camera);
      const morta = noServidor.estado === 'morta';
      // O buraco negro tira o chão dela: o servidor diz quanto e a que altura; na queda, em qualquer estado.
      const solto = morta ? 0 : Math.max(noServidor.solto ?? 0, quantoSolta(AR.uEngole.value));
      const ergue = noServidor.ergue ?? 0;
      uCorpo.value.set(noServidor.x, altura(noServidor.z) + ergue - (morta ? MORTA_BOIA : 0), noServidor.z, solto);
      if (solto > 0) bote = null;
      if (morta && mortaSeg > PARA_DE_SE_MEXER_SEG) return;
      mortaSeg = morta ? mortaSeg + dt : 0;
      if (morta) bote = null;
      let m = noServidor;
      let arma = 0;
      let bate = 0;
      if (bote) {
        bote.t += dt;
        const chega = suave(bote.t / 0.25);
        const solta = suave((bote.t - BOTE.fica) / (BOTE.volta - BOTE.fica));
        const x = bote.deX + (bote.x - bote.deX) * chega;
        const z = bote.deZ + (bote.z - bote.deZ) * chega;
        m = {
          x: x + (noServidor.x - x) * solta, z: z + (noServidor.z - z) * solta,
          rotY: bote.rotY + giroCurto(noServidor.rotY - bote.rotY) * solta, estado: solta > 0.3 ? noServidor.estado : 'cacar',
        };
        arma = suave(bote.t / BOTE.arma) * (1 - suave((bote.t - BOTE.arma) / 0.1));
        bate = suave((bote.t - BOTE.arma) / (BOTE.bate - BOTE.arma)) * (1 - suave((bote.t - BOTE.bate - 0.5) / 0.9));
        if (bote.t >= BOTE.volta) bote = null;
      }
      tranco = Math.max(0, tranco - dt / 0.5);
      const susto = tranco * tranco;
      atenta = Math.max(0, atenta - dt / 1.6);
      const perto = m.estado === 'cacar'
        && jogadores.some((j) => j.estado === 'ativo' && Math.hypot(j.x - m.x, j.z - m.z) < PERTO_DO_BOTE);
      ameaca = aproximar(ameaca, perto || bote ? 1 : 0, 6, Math.min(dt, 0.1));
      const passo = Math.min(dt, 0.1);
      relogio += dt;
      const saltou = !antes || Math.hypot(m.x - antes.x, m.z - antes.z) > 4;
      if (saltou) {
        PERNAS.forEach((perna, i) => {
          descanso(perna, m.x, m.z, m.rotY, 0, pes[i].chao);
          pes[i].noAr = false;
        });
        vx = vz = 0;
        if (!antes) pose = { ...POSES[m.estado] };
      } else if (dt > 0) {
        vx = aproximar(vx, (m.x - antes.x) / dt, 14, passo);
        vz = aproximar(vz, (m.z - antes.z) / dt, 14, passo);
      }
      antes = { x: m.x, z: m.z };

      const alvo = POSES[solto > 0.05 ? 'vagar' : m.estado];
      for (const k of Object.keys(alvo)) pose[k] = aproximar(pose[k], alvo[k], k === 'abre' ? 7 : 4.5, passo);
      const caida = Math.min(1, Math.max(0, (1.3 - pose.alto) / 0.65));
      tomba = saltou && morta ? 1 : aproximar(tomba, morta ? 1 : 0, 3, passo);
      malha.userData.anda = !morta || tomba < 0.99; // corpo parado não precisa medir velocidade em pos.js
      if (!saltou) andar(passo, m, caida);

      const treme = m.estado === 'atordoada' ? 1 : 0;
      const tremor = (n) => treme * Math.sin(relogio * (47 + n * 9) + n * 2) * 0.022;
      const respira = Math.sin(relogio * 1.6) * 0.02;
      const inclinaChao = (altura(m.z + 1) - altura(m.z - 1)) / 2;

      frente.set(-Math.sin(m.rotY), 0, -Math.cos(m.rotY));
      frente.y = inclinaChao * frente.z - pose.avanca * 0.35 + arma * 0.55 + susto * 0.3 - bate * 0.25;
      frente.y += Math.sin(relogio * 1.9) * 0.6 * solto;
      frente.normalize();
      direita.set(Math.cos(m.rotY), Math.sin(relogio * 1.4 + 1) * 0.8 * solto + caida * 0.28 + tomba * 0.3 + susto * 0.35 * ladoDoTranco, -Math.sin(m.rotY)).normalize();
      cima.crossVectors(direita, frente).normalize();
      const quica = Math.abs(Math.sin(fase * Math.PI * 2)) * Math.min(1, Math.hypot(vx, vz) / 3) * 0.06;
      centro.set(m.x + tremor(1), altura(m.z) + ergue + pose.alto + respira * (1 - caida) + quica + tremor(2), m.z + tremor(3));

      // Recua para armar e com o tiro; no golpe, o peso vai todo para a frente.
      centro.addScaledVector(frente, bate * 0.75 - arma * 0.4 - susto * 0.35);
      centro.y += arma * 0.45 - bate * 0.1;

      const atras = v[1].copy(frente).negate();
      apontar(ossos[CORPO], centro, v[2].copy(centro).sub(cima), atras);

      const giro = Math.sin(relogio * 0.9) * pose.vira;
      const nuca = v[3].copy(centro).addScaledVector(frente, 1.12).addScaledVector(cima, 0.12);
      const sobe = pose.pescoco + arma * 0.7 + susto * 0.6 - bate * 0.2;
      const cabeca = v[4].copy(nuca)
        .addScaledVector(frente, Math.cos(sobe) * PESCOCO_M)
        .addScaledVector(cima, Math.sin(sobe) * PESCOCO_M)
        .addScaledVector(direita, Math.sin(giro) * 0.35 + tremor(4) * 2);
      apontar(ossos[PESCOCO], nuca, cabeca, cima);

      // A cabeça nivela: escuta para a frente mesmo com o pescoço erguido.
      const olha = v[5].copy(frente).multiplyScalar(Math.cos(giro)).addScaledVector(direita, Math.sin(giro));
      olha.y += sobe * 0.18 + tremor(5) * 3;
      olha.normalize();
      apontar(ossos[CABECA], cabeca, v[6].copy(cabeca).add(olha), cima);
      const ladoDaCabeca = v[6].crossVectors(olha, cima).normalize();
      const topoDaCabeca = v[7].crossVectors(ladoDaCabeca, olha).normalize();
      PETALAS.forEach((osso, i) => {
        const a = (i / PETALAS.length) * Math.PI * 2 + Math.PI / 6;
        const pulsa = pose.abre * (0.04 * (1 - tomba) * Math.sin(relogio * 5 + i) + treme * 0.25 * Math.sin(relogio * 19 + i * 2.3));
        const aberta = Math.max(pose.abre, ameaca * (0.62 + 0.06 * Math.sin(relogio * 23 + i * 1.7)), arma, susto * 0.8) * (1 - bate * 0.55);
        const abre = -0.1 + aberta * 1.3 + pulsa;
        const fora = v[8].copy(ladoDaCabeca).multiplyScalar(Math.cos(a)).addScaledVector(topoDaCabeca, Math.sin(a));
        const raiz = v[0].copy(cabeca).addScaledVector(fora, 0.24).addScaledVector(olha, 0.12);
        const ponta = v[2].copy(raiz).addScaledVector(olha, Math.cos(abre)).addScaledVector(fora, Math.sin(abre));
        apontar(ossos[osso], raiz, ponta, fora);
      });

      PERNAS.forEach((perna, i) => {
        const [coxa, canela, pe] = perna.ossos.map((n) => ossos[n]);
        const quadril = v[0].copy(centro)
          .addScaledVector(direita, perna.lado * 0.48).addScaledVector(frente, perna.frente * 0.78);
        const tornozelo = pes[i].tornozelo.copy(pes[i].chao);
        tornozelo.y += PE;
        // Sem chão, as pernas pendem e esperneiam.
        if (solto > 0) {
          tornozelo.lerp(v[2].copy(quadril).addScaledVector(direita, perna.lado * (0.5 + 0.35 * Math.sin(relogio * 8 + i * 2.2)))
            .addScaledVector(frente, perna.frente * 0.4 + 0.6 * Math.sin(relogio * 10 + i * 1.7))
            .addScaledVector(cima, -(COXA + CANELA) * (0.7 + 0.2 * Math.sin(relogio * 9 + i))), solto);
        }
        const polo = v[2].copy(direita).multiplyScalar(perna.lado * 0.7)
          .addScaledVector(frente, perna.frente * 0.75);
        polo.y += 0.9;
        const meio = joelho(quadril, tornozelo, COXA, CANELA, polo, v[6]);
        apontar(coxa, quadril, meio, polo);
        apontar(canela, meio, tornozelo, polo);
        pe.position.copy(tornozelo);
        pe.rotation.set(0, giroCurto(m.rotY), 0);
      });
      malha.boundingSphere.center.copy(centro);

      const luz = OLHOS[m.estado];
      if (saltou) corAgora.setRGB(...luz.cor);
      else corAgora.lerp(uOlho.value.setRGB(...luz.cor), 1 - Math.exp(-9 * passo));
      for (const k of ['forca', 'raio', 'anel', 'fenda']) luzAgora[k] = saltou ? luz[k] : aproximar(luzAgora[k], luz[k], 9, passo);
      const pisca = 1 - (luz.pisca > 0 ? 0.35 * (0.5 + 0.5 * Math.sin(relogio * luz.pisca * Math.PI * 2)) : 0);
      uOlho.value.copy(corAgora).multiplyScalar(0.6 + 0.4 * pisca);
      olho.uniforms.uCor.value.copy(corAgora);
      olho.uniforms.uForca.value = luzAgora.forca * pisca * (susto > 0.05 ? 0.3 + Math.random() : 1) * (1 + atenta * 2.2);
      uDor.value = susto;
      olho.uniforms.uRaio.value = luzAgora.raio * 0.8 * (1 + ameaca * 0.25 + atenta * 0.9);
      olho.uniforms.uAnel.value = luzAgora.anel;
      olho.uniforms.uFenda.value = luzAgora.fenda;
      esticarCorpo(olho.malha.position.copy(cabeca).addScaledVector(olha, 0.22), uCorpo.value, camera);
      olho.malha.visible = AR.uEngole.value === 0; // na queda o corpo vira fio, e a luz ficaria para trás
      // O tambor só ilumina para onde aponta: por trás, quase nada.
      olho.uniforms.uVira.value.copy(olha);
    },
    destruir() {
      scene.remove(malha, olho.malha);
      olho.malha.geometry.dispose();
      olho.malha.material.dispose();
      malha.skeleton.dispose();
      if (!divididas) geometrias.perto.dispose();
      tinta.dispose();
    },
  };
}
