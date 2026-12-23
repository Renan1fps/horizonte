// Nave, guincho e Núcleo.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, InstancedMesh, Matrix4,
  Mesh, PlaneGeometry, ShaderMaterial, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../../shared/config.js';
import { altura } from '../../shared/terreno.js';
import { AR, GLSL_AR } from '../shaders/atmosfera.js';
import { geometriaDosDestrocos } from './destrocos.js';
import { PANO, anel, caixa, cilindro, criarTinta, esfera, haste, juntar, malhaFixa, peca } from './pecas.js';

const { nave: NAVE, guincho: GUINCHO, nucleo: NUCLEO } = CONFIG;
const AMBAR = '#ff9f35';
const CASCO = '#a89a80';
const CASCO_ESCURO = '#6d6353';
const REMENDO = '#8c4f30';
const FERRO = '#33363a';
const COBRE_DO_CANO = '#7a4a2c';

/** Plano aditivo. `giraSo` gira só em volta do eixo vertical, como um facho. */
function criarLuz({ largura, alto, giraSo = false, desenho, uniforms = {} }) {
  const material = new ShaderMaterial({
    uniforms: { ...AR, ...uniforms },
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv2; varying float vLonge;
      void main() {
        vUv2 = uv;
        vec3 centro = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;
        vLonge = distance(centro, cameraPosition);
        vec3 lado = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 sobe = ${giraSo ? 'vec3(0., 1., 0.)' : 'vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1])'};
        ${giraSo ? 'lado = normalize(vec3(lado.x, 0., lado.z));' : ''}
        gl_Position = projectionMatrix * viewMatrix * vec4(centro + (lado * position.x + sobe * position.y) * length(modelMatrix[1].xyz), 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv2; varying float vLonge;
      ${GLSL_AR}
      ${Object.keys(uniforms).map((u) => `uniform float ${u};`).join('\n')}
      void main() {
        vec2 p = vUv2 * 2. - 1.;
        vec3 c;
        ${desenho}
        gl_FragColor = vec4(c * 2.2, 1.); // luz de verdade: na imagem HDR ela precisa vencer a névoa
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const malha = new Mesh(new PlaneGeometry(largura, alto), material);
  malha.renderOrder = 22;
  return malha;
}

function liberar(scene, ...malhas) {
  for (const m of malhas) {
    scene.remove(m);
    m.geometry.dispose();
    m.material.dispose();
  }
}

const CHAO_DA_NAVE = 3.5;
/** O olho de quem está a bordo, medido do centro da nave no chão: de pé, de frente para a porta. */
export const OLHO_NA_NAVE = { y: CHAO_DA_NAVE + 2.2, z: 0.7 };

/** Onde cada amigo se senta, de frente para o corredor. `piso` é medido do chão embaixo da nave. */
export const BANCOS_DA_NAVE = [[-1, 2.1], [1, 1.9], [-1, 1.2]].map(([s, z]) => ({
  x: NAVE.x + s * 1.42, z: NAVE.z + z, rotY: (s * Math.PI) / 2, piso: CHAO_DA_NAVE + 0.67,
}));

/** O que se vê de dentro: uma cabine estreita com a porta aberta para o vale. */
function geometriaDaCabineDaNave() {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em: [em[0], em[1] + CHAO_DA_NAVE, em[2]], ...resto }));
  por(caixa(3.8, 0.1, 5.2, 0.02), FERRO, [0, 0.62, 0.4]);
  por(caixa(3.8, 0.1, 5.2, 0.02), CASCO_ESCURO, [0, 3.2, 0.4]);
  por(caixa(3.8, 2.7, 0.1, 0.02), CASCO_ESCURO, [0, 1.9, -2.1]);
  for (const s of [-1, 1]) {
    por(caixa(0.1, 2.7, 5.2, 0.02), CASCO_ESCURO, [s * 1.85, 1.9, 0.4]);
    por(caixa(0.95, 2.7, 0.16, 0.03), CASCO, [s * 1.45, 1.9, 2.95]); // o batente
    por(caixa(0.1, 2.2, 0.26, 0.03), REMENDO, [s * 0.99, 1.75, 2.95]);
    por(caixa(0.03, 1.7, 0.03, 0.01), AMBAR, [s * 1.07, 1.75, 2.83], { luz: 1.8 });
    por(caixa(0.55, 0.12, 3.2, 0.04), REMENDO, [s * 1.52, 1.12, 0.6]); // bancos
    por(caixa(0.1, 0.6, 3.2, 0.04), REMENDO, [s * 1.76, 1.55, 0.6]);
    por(cilindro(0.025, 0.025, 1.5, 8), CASCO, [s * 1.2, 1.75, 2.75]);
    for (const z of [0.1, 1.3, 2.4]) por(caixa(0.09, 2.6, 0.12, 0.02), FERRO, [s * 1.78, 1.9, z]);
    por(cilindro(0.05, 0.05, 4.6, 8), COBRE_DO_CANO, [s * 1.55, 3.05, 0.4], { gira: [Math.PI / 2, 0, 0] });
  }
  por(caixa(3.8, 0.42, 0.16, 0.03), CASCO, [0, 3.02, 2.95]);
  por(caixa(1.9, 0.08, 0.24, 0.02), REMENDO, [0, 2.8, 2.95]);
  por(caixa(0.5, 0.06, 0.12, 0.02), AMBAR, [0, 3.1, 1.6], { luz: 2.4 });
  por(caixa(2, 0.05, 0.3, 0.01), AMBAR, [0, 0.66, 2.95], { luz: 0.6 });
  return juntar(p);
}

/** A rampa dobra na soleira da porta e desce até o chão. Estica em Z ao abrir. */
const RAMPA = { comprida: 6, desce: 0.74, segundos: 1.6 };
function geometriaDaRampa() {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  const { comprida: L } = RAMPA;
  por(caixa(1.5, 0.08, L, 0.02), CASCO_ESCURO, [0, 0, L / 2]);
  for (let i = 0; i < 13; i++) por(caixa(1.4, 0.05, 0.08, 0.01), FERRO, [0, 0.06, 0.3 + (i * (L - 0.5)) / 12]);
  for (const s of [-1, 1]) {
    por(caixa(0.07, 0.16, L, 0.02), REMENDO, [s * 0.77, 0.05, L / 2]);
    por(caixa(0.05, 0.03, L - 0.3, 0.01), AMBAR, [s * 0.68, 0.075, L / 2], { luz: 2 });
  }
  return juntar(p);
}

/** Casco sobre pernas: anda-se embaixo dele, porque a nave não tem colisão nas regras. */
export function criarNave({ scene }) {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  const CHAO = CHAO_DA_NAVE;

  por(cilindro(2.5, 3.4, 0.7, 20), CASCO_ESCURO, [0, CHAO + 0.35, 0]);
  por(cilindro(3.1, 3.4, 1.7, 20), CASCO, [0, CHAO + 1.5, 0]);
  por(cilindro(1.7, 3.1, 1.3, 20), CASCO, [0, CHAO + 3, 0]);
  por(cilindro(1.2, 1.7, 0.5, 16), CASCO_ESCURO, [0, CHAO + 3.9, 0]);
  por(anel(3.42, 0.09, 40), FERRO, [0, CHAO + 0.72, 0], { gira: [Math.PI / 2, 0, 0] });
  por(anel(3.14, 0.07, 40), REMENDO, [0, CHAO + 2.34, 0], { gira: [Math.PI / 2, 0, 0] });
  por(anel(2.75, 0.05, 40), AMBAR, [0, CHAO + 0.03, 0], { gira: [Math.PI / 2, 0, 0], luz: 2.2 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    const cor = i % 3 === 0 ? REMENDO : i % 3 === 1 ? CASCO_ESCURO : CASCO;
    por(caixa(1.2 + (i % 2) * 0.5, 0.7 + (i % 3) * 0.28, 0.12, 0.03), cor,
      [Math.sin(a) * 3.24, CHAO + 1.45 + (i % 2) * 0.25, Math.cos(a) * 3.24], { gira: [-0.17, a, 0] });
  }
  // A porta olha para o vale (+Z), com a luz que guia a volta.
  por(caixa(1.7, 1.6, 0.3, 0.1), FERRO, [0, CHAO + 1.35, 3.25], { gira: [-0.17, 0, 0] });
  por(caixa(1.2, 1.15, 0.2, 0.06), AMBAR, [0, CHAO + 1.33, 3.36], { gira: [-0.17, 0, 0], luz: 2.8 });
  por(caixa(1.24, 0.07, 0.24, 0.02), FERRO, [0, CHAO + 1.33, 3.38], { gira: [-0.17, 0, 0] });

  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    por(cilindro(0.16, 0.12, 4.3, 8), FERRO, [s * 3.75, 1.98, c * 3.75], { gira: [-c * 0.35, 0, s * 0.35] });
    por(cilindro(0.09, 0.09, 2.6, 8), CASCO_ESCURO, [s * 3.0, 2.5, c * 3.0], { gira: [-c * 0.95, 0, s * 0.95] });
    por(cilindro(0.35, 0.6, 0.2, 12), CASCO_ESCURO, [s * 4.5, 0.08, c * 4.5]);
    // Bocais
    por(cilindro(0.34, 0.55, 0.75, 14), FERRO, [s * 1.9, CHAO - 0.25, c * 1.9]);
    por(cilindro(0.3, 0.3, 0.06, 14), REMENDO, [s * 1.9, CHAO - 0.5, c * 1.9], { luz: 0.6 });
  }
  // Coluna com a alavanca e o bico de ar.
  por(cilindro(0.28, 0.34, CHAO, 12), CASCO_ESCURO, [0, CHAO / 2, 0]);
  por(caixa(0.6, 0.8, 0.5, 0.06), FERRO, [0, 1.15, 0.22]);
  por(cilindro(0.03, 0.03, 0.55, 8), CASCO, [0.12, 1.5, 0.5], { gira: [0.6, 0, 0] });
  por(esfera(0.075, 10), '#ff5a2a', [0.12, 1.73, 0.66], { luz: 1 });
  por(cilindro(0.13, 0.13, 0.7, 12), '#7cc4d8', [-0.36, 1.1, 0.28]);
  por(anel(0.42, 0.045, 24), AMBAR, [0, 2.1, 0], { gira: [Math.PI / 2, 0, 0], luz: 2 });
  // Mastro
  por(cilindro(0.05, 0.12, 4.2, 8), FERRO, [0.5, CHAO + 6.1, -0.4]);
  por(caixa(1.3, 0.05, 0.05, 0.01), FERRO, [0.5, CHAO + 7.3, -0.4]);
  por(esfera(0.17, 12), AMBAR, [0.5, CHAO + 8.3, -0.4], { luz: 5 });

  const chao = altura(NAVE.z);
  const tinta = criarTinta('nave', { metal: 0.6, ferrugem: 0.7 });
  const malha = malhaFixa(juntar(p), tinta);
  malha.position.set(NAVE.x, chao, NAVE.z);
  const rampa = malhaFixa(geometriaDaRampa(), tinta);
  rampa.rotation.x = RAMPA.desce;
  rampa.visible = false;
  // Lá dentro não bate sol: a luz vem das lâmpadas e do que entra pela porta.
  const dentro = malhaFixa(geometriaDaCabineDaNave(), criarTinta('cabine', { metal: 0.25, ferrugem: 0.6, claro: 0.5, neblina: 'gl_FragColor.rgb' }));
  dentro.castShadow = dentro.receiveShadow = false;
  malha.userData.anda = rampa.userData.anda = dentro.userData.anda = true; // pos.js mede a velocidade delas
  dentro.visible = false;

  const uForca = { value: 1 };
  const farol = criarLuz({
    largura: 26, alto: 26, uniforms: { uForca },
    desenho: /* glsl */ `
      float r = length(p);
      float some = exp(-vLonge * .008); // a neblina come menos a luz do que as coisas
      c = vec3(1., .56, .2) * (exp(-r * 26.) * 9. + exp(-r * 7.) * .55) * smoothstep(-20., 90., vLonge) * some * uForca * (1. - smoothstep(.6, 1., r));`,
  });
  const facho = criarLuz({
    largura: 3, alto: 60, giraSo: true, uniforms: { uForca },
    desenho: /* glsl */ `
      float x = 1. - abs(p.x);
      c = vec3(1., .55, .2) * x * x * x * .33 * pow(1. - vUv2.y, 1.4) * smoothstep(0., .03, vUv2.y)
        * exp(-vLonge * .005) * smoothstep(8., 30., vLonge) * uForca;`,
  });
  scene.add(malha, rampa, dentro, farol, facho);

  let subiu = 0;
  let aberta = 0;
  function posicionar() {
    malha.position.y = chao + subiu;
    rampa.position.set(NAVE.x, chao + CHAO + 0.55 + subiu, NAVE.z + 3.3);
    dentro.position.set(NAVE.x, chao + subiu, NAVE.z);
    farol.position.set(NAVE.x + 0.5, chao + CHAO + 8.3 + subiu, NAVE.z - 0.4);
    facho.position.set(NAVE.x + 0.5, chao + CHAO + 8.3 + subiu + 30, NAVE.z - 0.4);
  }
  posicionar();

  return {
    malha,
    bocais: () => ({ x: NAVE.x, y: malha.position.y + CHAO - 0.6, z: NAVE.z, raio: 1.9 }),
    atualizar(dt, { estado, eu, naveSubiu = 0 }, relogio) {
      const partindo = naveSubiu > 0;
      const aBordo = Boolean(eu.naNave);
      subiu = naveSubiu;
      const ligado = estado.motorRestaSeg !== null || partindo;
      uForca.value = ligado ? 1.25 + 0.5 * Math.sin(relogio * 6) : 1;
      aberta = Math.min(1, Math.max(0, aberta + (estado.motorRestaSeg !== null && !partindo ? dt : -dt) / RAMPA.segundos));
      rampa.scale.z = Math.max(0.02, aberta);
      rampa.visible = aberta > 0 && subiu < 600;
      dentro.visible = aBordo;
      AR.uLampadas.value[3].set(NAVE.x, chao + 2.6 + subiu, NAVE.z, aBordo ? 0 : 2.5);
      malha.visible = !aBordo && subiu < 600;
      farol.visible = facho.visible = subiu < 600;
      posicionar();
      if (ligado && !partindo) malha.position.x = NAVE.x + Math.sin(relogio * 61) * 0.012;
      return ligado;
    },
    destruir: () => liberar(scene, malha, rampa, dentro, farol, facho),
  };
}

export function criarGuincho({ scene }) {
  const ferro = criarTinta('guincho', { metal: 0.6, ferrugem: 1, detalhe: 1.6, relevo: 0.006 });
  const CABO_ALTO = 4.6;

  const torre = [];
  const por = (lista, g, c, em, resto) => lista.push(peca(g, c, { em, ...resto }));
  const barra = (lista, de, para, raio, c, raioNoFim) => lista.push(peca(haste(de, para, raio, raioNoFim, 10), c));
  /** Chapa de junção com quatro parafusos, virada para +Z e -Z. */
  const junta = (lista, [x, y, z], lado = 0.34) => {
    for (const s of [-1, 1]) {
      por(lista, caixa(lado, lado, 0.035, 0.01), CASCO_ESCURO, [x, y, z + s * 0.15]);
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) por(lista, cilindro(0.022, 0.026, 0.03, 6), CASCO, [x + dx * lado * 0.33, y + dy * lado * 0.33, z + s * 0.175], { gira: [Math.PI / 2, 0, 0] });
    }
  };
  // Dois cavaletes: cada pé vai do bloco de concreto à viga, e as travessas ligam os dois.
  const PE = 2.15;
  const ALTO = 5.2;
  const noPe = (s, t, z) => [s * (PE + (1.3 - PE) * t), 0.25 + (ALTO - 0.25) * t, z * (1 - t * 0.75)];
  for (const s of [-1, 1]) {
    for (const f of [-1, 1]) {
      const z = f * 0.62;
      barra(torre, noPe(s, 0, z), noPe(s, 1, z), 0.085, FERRO, 0.07);
      por(torre, caixa(0.52, 0.42, 0.46, 0.05), '#6f6c64', [s * PE, 0.06, z]);
      por(torre, caixa(0.34, 0.04, 0.3, 0.01), CASCO_ESCURO, [s * PE, 0.285, z]);
      for (const dx of [-0.12, 0.12]) por(torre, cilindro(0.02, 0.02, 0.07, 6), CASCO, [s * PE + dx, 0.32, z + f * 0.09]);
    }
    for (const t of [0.22, 0.5, 0.78]) barra(torre, noPe(s, t, -0.62), noPe(s, t, 0.62), 0.04, REMENDO);
    barra(torre, noPe(s, 0.22, -0.62), noPe(s, 0.5, 0.62), 0.025, FERRO);
    barra(torre, noPe(s, 0.5, 0.62), noPe(s, 0.78, -0.62), 0.025, FERRO);
    // Mão-francesa entre o pé e a viga
    barra(torre, noPe(s, 0.72, 0), [s * 0.45, ALTO - 0.06, 0], 0.045, REMENDO);
    junta(torre, [s * 1.3, ALTO - 0.03, 0]);
    junta(torre, [s * 0.45, ALTO - 0.02, 0], 0.22);
    barra(torre, noPe(s, 0.72, -0.2), noPe(s, 0.72, 0.2), 0.06, CASCO_ESCURO);
  }
  por(torre, caixa(3.1, 0.07, 0.28, 0.012), REMENDO, [0, ALTO + 0.12, 0]); // viga em I
  por(torre, caixa(3.1, 0.2, 0.08, 0.01), REMENDO, [0, ALTO, 0]);
  por(torre, caixa(3.1, 0.07, 0.28, 0.012), REMENDO, [0, ALTO - 0.12, 0]);
  // Roldana entre duas chapas, no eixo que atravessa as duas
  const ROLDANA = CABO_ALTO + 0.2;
  for (const s of [-1, 1]) {
    por(torre, caixa(0.05, 0.62, 0.34, 0.015), CASCO_ESCURO, [s * 0.2, ROLDANA + 0.12, 0]);
    por(torre, cilindro(0.07, 0.07, 0.05, 8), CASCO, [s * 0.24, ROLDANA, 0], { gira: [0, 0, Math.PI / 2] });
    por(torre, cilindro(0.3, 0.3, 0.02, 24), CASCO, [s * 0.15, ROLDANA, 0], { gira: [0, 0, Math.PI / 2] });
  }
  por(torre, cilindro(0.24, 0.24, 0.3, 24), FERRO, [0, ROLDANA, 0], { gira: [0, 0, Math.PI / 2] });
  por(torre, cilindro(0.04, 0.04, 0.52, 10), CASCO, [0, ROLDANA, 0], { gira: [0, 0, Math.PI / 2] });
  // Lâmpada na ponta da viga, com gaiola
  const [LX, LY] = [1.45, ALTO - 0.5];
  barra(torre, [LX, ALTO - 0.1, 0], [LX, LY + 0.22, 0], 0.02, FERRO);
  por(torre, cilindro(0.06, 0.2, 0.14, 18), CASCO_ESCURO, [LX, LY + 0.16, 0]);
  por(torre, esfera(0.075, 14), AMBAR, [LX, LY, 0], { luz: 6 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    barra(torre, [LX + Math.sin(a) * 0.12, LY + 0.1, Math.cos(a) * 0.12], [LX + Math.sin(a) * 0.09, LY - 0.11, Math.cos(a) * 0.09], 0.007, FERRO);
  }
  por(torre, anel(0.115, 0.007, 18), FERRO, [LX, LY - 0.01, 0], { gira: [Math.PI / 2, 0, 0] });
  por(torre, anel(0.09, 0.007, 18), FERRO, [LX, LY - 0.11, 0], { gira: [Math.PI / 2, 0, 0] });
  // Fio da lâmpada, descendo pelo pé até o painel
  const fio = [[LX, ALTO + 0.1, 0.1], noPe(1, 0.8, 0.75), noPe(1, 0.4, 0.75), [1.68, 1.15, 0.95]];
  fio.slice(1).forEach((ate, i) => barra(torre, fio[i], ate, 0.012, '#17181a'));
  // Painel de quem opera
  por(torre, caixa(0.44, 0.06, 0.4, 0.02), '#6f6c64', [1.5, 0.03, 0.95]);
  por(torre, caixa(0.1, 0.85, 0.1, 0.015), FERRO, [1.5, 0.45, 0.95]);
  por(torre, caixa(0.42, 0.5, 0.24, 0.035), CASCO_ESCURO, [1.5, 1.0, 0.95]);
  por(torre, caixa(0.36, 0.42, 0.03, 0.012), CASCO, [1.5, 1.0, 1.075]);
  por(torre, caixa(0.05, 0.24, 0.03, 0.008), '#0c0c0e', [1.56, 1.0, 1.09]);
  barra(torre, [1.56, 1.0, 1.08], [1.56, 1.1, 1.28], 0.016, CASCO);
  por(torre, esfera(0.042, 10), '#ff5a2a', [1.56, 1.115, 1.3], { luz: 0.6 });
  por(torre, cilindro(0.045, 0.045, 0.03, 16), '#e9dcc0', [1.4, 1.1, 1.09], { gira: [Math.PI / 2, 0, 0] });
  por(torre, cilindro(0.018, 0.018, 0.03, 10), AMBAR, [1.4, 0.92, 1.09], { gira: [Math.PI / 2, 0, 0], luz: 1.6 });
  const torres = new InstancedMesh(juntar(torre), ferro, 2);
  [GUINCHO.zCima, GUINCHO.zBaixo].forEach((z, i) => {
    torres.setMatrixAt(i, new Matrix4().makeTranslation(GUINCHO.x, altura(z), z));
  });
  torres.computeBoundingSphere();
  torres.castShadow = torres.receiveShadow = true;

  const de = new Vector3(GUINCHO.x, altura(GUINCHO.zCima) + CABO_ALTO, GUINCHO.zCima);
  const ate = new Vector3(GUINCHO.x, altura(GUINCHO.zBaixo) + CABO_ALTO, GUINCHO.zBaixo);
  const comprimento = de.distanceTo(ate);
  const cabo = malhaFixa(juntar([-0.12, 0.12].map((x) =>
    peca(new CylinderGeometry(0.022, 0.022, comprimento, 5, 1), '#1c1d20', { em: [x, 0, 0] }))), ferro);
  cabo.position.copy(de).add(ate).multiplyScalar(0.5);
  cabo.rotation.x = Math.atan2(ate.z - de.z, ate.y - de.y);

  // Cabine aberta: quem desce vê o vale.
  const c = [];
  por(c, cilindro(1.34, 1.3, 0.05, 28), CASCO_ESCURO, [0, 0.08, 0]);
  por(c, cilindro(1.26, 1.1, 0.12, 28), FERRO, [0, 0.0, 0]);
  por(c, anel(1.33, 0.04, 40), REMENDO, [0, 0.07, 0], { gira: [Math.PI / 2, 0, 0] });
  for (let i = -4; i <= 4; i++) por(c, caixa(2 * Math.sqrt(1.25 ** 2 - (i * 0.27) ** 2), 0.02, 0.2, 0.006), i % 2 ? '#5b4a38' : '#66543f', [0, 0.115, i * 0.27]); // tábuas
  // Seis colunas do piso ao telhado; a grade fecha tudo menos a porta.
  const COLUNAS = 6;
  const coluna = (i) => ((i + 0.5) / COLUNAS) * Math.PI * 2;
  const naBorda = (a, y, r = 1.28) => [Math.sin(a) * r, y, Math.cos(a) * r];
  for (let i = 0; i < COLUNAS; i++) {
    const a = coluna(i);
    barra(c, naBorda(a, 0.06), naBorda(a, 2.86), 0.034, FERRO);
    por(c, caixa(0.13, 0.1, 0.13, 0.015), CASCO_ESCURO, naBorda(a, 0.14), { gira: [0, a, 0] });
    por(c, caixa(0.11, 0.09, 0.11, 0.015), CASCO_ESCURO, naBorda(a, 2.8), { gira: [0, a, 0] });
    if (i === COLUNAS - 1) continue; // a porta
    const b = coluna(i + 1);
    const PARTES = 5;
    for (let k = 0; k < PARTES; k++) {
      const [de, ate] = [a + ((b - a) * k) / PARTES, a + ((b - a) * (k + 1)) / PARTES];
      barra(c, naBorda(de, 1.06), naBorda(ate, 1.06), 0.03, CASCO);
      barra(c, naBorda(de, 0.6), naBorda(ate, 0.6), 0.018, FERRO);
      if (k > 0) barra(c, naBorda(de, 0.1), naBorda(de, 1.05), 0.012, FERRO);
    }
  }
  // Telhado de chapas, com aba e cume
  por(c, cilindro(0.3, 1.46, 0.42, 18), REMENDO, [0, 3.09, 0]);
  por(c, anel(1.46, 0.028, 40), CASCO_ESCURO, [0, 2.89, 0], { gira: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    barra(c, naBorda(a, 2.91, 1.45), naBorda(a, 3.31, 0.3), 0.016, CASCO_ESCURO);
  }
  por(c, cilindro(0.16, 0.32, 0.12, 14), FERRO, [0, 3.35, 0]);
  barra(c, [0, 3.35, 0], [0, CABO_ALTO - 0.1, 0], 0.05, FERRO);
  // Carrinho que corre nos cabos
  por(c, caixa(0.36, 0.2, 0.5, 0.03), CASCO_ESCURO, [0, CABO_ALTO - 0.12, 0]);
  for (const s of [-1, 1]) for (const z of [-0.17, 0.17]) por(c, cilindro(0.08, 0.08, 0.04, 14), CASCO, [s * 0.12, CABO_ALTO + 0.02, z], { gira: [0, 0, Math.PI / 2] });
  // Lâmpada pendurada no centro
  barra(c, [0, 2.95, 0], [0, 2.62, 0], 0.012, FERRO);
  por(c, cilindro(0.05, 0.19, 0.12, 18), CASCO_ESCURO, [0, 2.58, 0]);
  por(c, esfera(0.07, 14), AMBAR, [0, 2.48, 0], { luz: 6 });
  por(c, caixa(0.5, 0.34, 0.012, 0.004), '#8a7a52', [0.35, 1.45, -1.23], { gira: [0.05, -0.28, 0.04], tipo: PANO }); // lona amarrada
  const cabine = malhaFixa(juntar(c), ferro);
  cabine.userData.anda = true;
  // O brilho no ar em volta de cada lâmpada; a luz nas coisas vem de uLampadas.
  const halos = [0, 1, 2].map(() => criarLuz({
    largura: 3.2, alto: 3.2,
    desenho: /* glsl */ `
      float r = length(p);
      c = vec3(1., .6, .28) * (exp(-r * 16.) * 1.1 + exp(-r * 4.5) * .2) * exp(-vLonge * .006) * (1. - smoothstep(.6, 1., r));`,
  }));
  scene.add(torres, cabo, cabine, ...halos);
  const lampadas = AR.uLampadas.value;
  [GUINCHO.zCima, GUINCHO.zBaixo].forEach((z, i) => {
    halos[i].position.set(GUINCHO.x + LX, altura(z) + LY, z);
    lampadas[i].set(GUINCHO.x + LX, altura(z) + LY, z, 3);
  });

  return {
    cabine,
    atualizar(pos, relogio) {
      const z = GUINCHO.zCima + (GUINCHO.zBaixo - GUINCHO.zCima) * pos;
      const andando = pos > 0 && pos < 1;
      cabine.position.set(GUINCHO.x, altura(z), z);
      cabine.rotation.z = andando ? Math.sin(relogio * 2.1) * 0.02 : 0;
      halos[2].position.set(GUINCHO.x, altura(z) + 2.48, z);
      lampadas[2].set(GUINCHO.x, altura(z) + 2.48, z, 2.6);
    },
    destruir() {
      scene.remove(torres, cabo, cabine);
      for (const m of [torres, cabo, cabine]) m.geometry.dispose();
      torres.dispose();
      ferro.dispose();
      liberar(scene, ...halos);
    },
  };
}

/** O círculo no chão mostra até onde o tempo do Núcleo alcança. */
function criarBolha() {
  const VOLTAS = 96;
  const p = [];
  const indices = [];
  for (let i = 0; i <= VOLTAS; i++) {
    const a = (i / VOLTAS) * Math.PI * 2;
    for (const [r, t] of [[NUCLEO.raio - 1.1, 0], [NUCLEO.raio, 1]]) p.push(Math.sin(a) * r, t, Math.cos(a) * r);
    if (i === VOLTAS) break;
    const n = i * 2;
    indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setIndex(indices);
  const malha = new Mesh(g, new ShaderMaterial({
    uniforms: AR, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: /* glsl */ `
      varying float vBorda; varying vec3 vMundo;
      ${GLSL_AR}
      void main() {
        vBorda = position.y;
        vMundo = (modelMatrix * vec4(position.x, 0., position.z, 1.)).xyz;
        vMundo.y = alturaDoVale(vMundo.z) + .05;
        gl_Position = projectionMatrix * viewMatrix * vec4(vMundo, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying float vBorda; varying vec3 vMundo;
      ${GLSL_AR}
      void main() {
        float linha = smoothstep(.93, .97, vBorda) * 1.6 + pow(vBorda, 5.) * .4;
        float onda = .7 + .6 * texture2D(uRuido, vMundo.xz * .05 + uVento * .03).g;
        float d = distance(vMundo, cameraPosition);
        gl_FragColor = vec4(vec3(.45, .75, 1.) * linha * onda * exp(-d * .02), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  malha.frustumCulled = false;
  malha.renderOrder = 22;
  return malha;
}

const VE_OS_DESTROCOS = 260; // m: além disso a neblina já os cobriu

export function criarNucleo({ scene }) {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  por(esfera(0.24, 24), '#050507', [0, 0, 0]);
  for (let i = 0; i < 3; i++) por(anel(0.33, 0.022, 32), i ? FERRO : CASCO, [0, 0, 0], { gira: [i * 1.05, i * 0.7, 0] });
  for (const s of [-1, 1]) por(cilindro(0.07, 0.1, 0.12, 10), REMENDO, [0, s * 0.35, 0]);
  const tinta = criarTinta('nucleo', { metal: 1, ferrugem: 0.3 });
  const bola = malhaFixa(juntar(p), tinta);

  const s = [];
  const suporte = (g, c, em, resto) => s.push(peca(g, c, { em, ...resto }));
  suporte(cilindro(0.9, 1.2, 0.35, 8), FERRO, [0, 0.15, 0]);
  suporte(cilindro(0.35, 0.55, 0.5, 8), CASCO_ESCURO, [0, 0.55, 0]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    suporte(caixa(0.12, 1.5, 0.2, 0.03), i % 2 ? CASCO : REMENDO,
      [Math.sin(a) * 0.62, 0.95, Math.cos(a) * 0.62], { gira: [Math.cos(a) * 0.25, a, -Math.sin(a) * 0.25] });
  }
  // O suporte e a nave de onde ele saiu são uma malha só.
  const sucata = criarTinta('destrocos', { metal: 0.6, ferrugem: 1 });
  const pedestal = malhaFixa(mergeGeometries([juntar(s), geometriaDosDestrocos()]), sucata);
  pedestal.position.set(NUCLEO.x, altura(NUCLEO.z), NUCLEO.z);

  const halo = criarLuz({
    largura: 3.4, alto: 3.4,
    desenho: /* glsl */ `
      float r = length(p) * 1.7;
      float raio = .235;
      float braco = texture2D(uRuido, vec2(atan(p.y, p.x) / 6.2832 + uVento * .05, r * .3 - uVento * .06)).g;
      c = vec3(.55, .8, 1.) * (exp(-pow((r - raio) / .02, 2.)) * 3. + .5 * exp(-max(r - raio, 0.) * 5.) * (.3 + braco * 1.4)) * .6
        * step(raio * .9, r) * (1. - smoothstep(1.1, 1.65, r)) * exp(-vLonge * .012);`,
  });
  const bolha = criarBolha();
  scene.add(bola, pedestal, halo, bolha);
  const frente = new Vector3();

  return {
    bola,
    bolha,
    atualizar(visao, relogio) {
      const { estado: { nucleo, jogadores }, meuId, camera } = visao;
      const chao = altura(nucleo.z);
      pedestal.visible = Math.hypot(camera.x - NUCLEO.x, camera.z - NUCLEO.z) < VE_OS_DESTROCOS;
      const portador = jogadores.find(({ id }) => id === nucleo.portador);
      bola.position.set(nucleo.x, chao + (nucleo.ativo ? 0.45 : 1.25) + Math.sin(relogio * 1.3) * 0.04, nucleo.z);
      if (portador) {
        const minha = portador.id === meuId;
        const rotY = minha ? camera.rotY : portador.rotY;
        frente.set(-Math.sin(rotY), 0, -Math.cos(rotY));
        // Na mão de quem joga ele fica menor e mais baixo, para não tapar a vista.
        if (minha) bola.position.set(camera.x, camera.y - 0.72, camera.z).addScaledVector(frente, 1.05);
        else bola.position.set(portador.x, chao + 1.13, portador.z).addScaledVector(frente, 0.5);
      }
      bola.scale.setScalar(portador?.id === meuId ? 0.7 : 1);
      halo.scale.copy(bola.scale);
      bola.rotation.set(relogio * 0.3, relogio * 0.5, 0);
      halo.position.copy(bola.position);
      bolha.visible = nucleo.ativo;
      bolha.position.set(nucleo.x, 0, nucleo.z);
    },
    destruir() {
      liberar(scene, bola, pedestal, halo, bolha);
    },
  };
}
