// Os eventos surpresa que têm lugar no vale: os destroços que caem do céu e o ninho de sifões. A tempestade é do
// ar inteiro e fica em tempestade.js. No máximo três chamadas: os sinais, os pedaços e o ninho.
import {
  BufferAttribute, Color, CustomBlending, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  PlaneGeometry, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../../shared/config.js';
import { altura, gerador } from '../../shared/terreno.js';
import { AR } from '../shaders/atmosfera.js';
import { COURO, anel, caixa, cilindro, criarTinta, esfera, haste, juntar, peca } from './pecas.js';

const { destrocos: REGRA, ninho: NINHO } = CONFIG.surpresas;
const SINAIS = REGRA.quantos * 2 + 1; // o aviso e o baque de cada um, e o clarão do ninho
const QUEDA_SEG = 1.5; // antes disso, está alto demais para se ver
const RUMO = new Vector3(0.42, 1, -0.3).normalize(); // de onde vêm
const VELOCIDADE = 72; // m/s
const BAQUE_SEG = 0.9;
const ENTERRA = 0.35; // m, no chão macio
const CRESCE_SEG = 6;

const ALERTA = new Color(2.6, 0.62, 0.14);
const FOGO = new Color(4.2, 1.7, 0.5);
const POEIRA = new Color(0.9, 0.62, 0.36);
const AR_ROUBADO = new Color(0.3, 1.05, 1.25); // o mesmo da barriga dos sifões

/** Um aro deitado e duas faixas de pé, em cruz, que seguem o eixo de cada um. */
function geometriaDoSinal() {
  const partes = [new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), ...[0, Math.PI / 2].map((a) => new PlaneGeometry(2, 1).translate(0, 0.5, 0).rotateY(a))];
  partes.forEach((g, i) => g.setAttribute('pe', new BufferAttribute(new Float32Array(g.attributes.position.count).fill(i ? 1 : 0), 1)));
  const g = mergeGeometries(partes);
  for (const p of partes) p.dispose();
  return g;
}

/** Um pedaço de casco com costelas, tubo e fuligem. Rasteiro: não segura ninguém, então não pode parecer parede. */
export function geometriaDoPedacoQueCai() {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  const sorteio = gerador(97);
  por(esfera(0.62, 10), '#2a2622', [0, 0.05, 0], { escala: [1.25, 0.62, 0.95], gira: [0.2, 0.4, 0.1] });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + sorteio();
    const r = 0.5 + sorteio() * 0.25;
    por(caixa(0.55 + sorteio() * 0.4, 0.06, 0.4 + sorteio() * 0.35, 0.02), ['#a89a80', '#6d6353', '#8c4f30'][i % 3],
      [Math.sin(a) * r, 0.12 + sorteio() * 0.22, Math.cos(a) * r], { gira: [(sorteio() - 0.5) * 1.3, a, (sorteio() - 0.5) * 1.1] });
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    p.push(peca(haste([Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2], [Math.sin(a) * 1.05, 0.25 + sorteio() * 0.4, Math.cos(a) * 1.05], 0.04, 0.025, 7), i % 2 ? '#33363a' : '#7a4a2c'));
  }
  por(cilindro(0.17, 0.24, 0.5, 12), '#33363a', [0.3, 0.3, -0.25], { gira: [0.9, 0.3, 0.5] });
  por(anel(0.24, 0.03, 16), '#7a4a2c', [0.42, 0.17, -0.42], { gira: [0.9, 0.3, 0.5] });
  // O que ainda está em brasa: uma luz só no material, que esfria
  for (const [x, y, z] of [[-0.3, 0.38, 0.2], [0.05, 0.4, -0.05], [0.45, 0.2, 0.35], [-0.55, 0.15, -0.3]]) por(caixa(0.2, 0.05, 0.07, 0.01), '#ff8a3a', [x, y, z], { gira: [0.3, x * 5, 0.2], luz: 1 });
  return juntar(p);
}

/** O ninho: sucata e mangueiras trançadas em roda, com bolsas de ar roubado acesas. Baixo, para se andar por cima. */
export function geometriaDoNinho() {
  const p = [];
  const sorteio = gerador(101);
  const em = (a, r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
  const R = NINHO.raio * 0.62;
  for (let volta = 0; volta < 3; volta++) {
    const raio = R + (volta - 1) * 0.42;
    const gomos = 22;
    for (let i = 0; i < gomos; i++) {
      if (i > 18 && volta !== 1) continue; // a boca do ninho
      const a = (i / gomos) * Math.PI * 2 + volta * 0.2;
      const b = a + (Math.PI * 2 / gomos) * 1.25;
      const y = [0.16, 0.42, 0.14][volta];
      p.push(peca(haste(em(a, raio + (sorteio() - 0.5) * 0.35, y + sorteio() * 0.12), em(b, raio + (sorteio() - 0.5) * 0.35, y + sorteio() * 0.12), 0.15 + sorteio() * 0.08, 0.13, 8),
        ['#2f2019', '#26282b', '#3b2a1c'][i % 3], { tipo: COURO }));
      if (i % 2 === 0) p.push(peca(haste(em(a, raio + 0.5, 0.02), em(a + 0.18, raio - 0.55, 0.8 + sorteio() * 0.5), 0.04, 0.014, 6), i % 4 ? '#8a4f2c' : '#6b6963'));
      if (i % 3 === volta) p.push(peca(caixa(0.5 + sorteio() * 0.4, 0.05, 0.34, 0.015), ['#6e634f', '#4b4234'][i % 2], { em: em(a, raio, y + 0.12), gira: [(sorteio() - 0.5) * 0.8, a, (sorteio() - 0.5) * 0.9] }));
    }
  }
  // Bolsas cheias de ar, com aros, e as mangueiras que correm delas para o meio
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.35;
    const r = R + (i % 3 - 1) * 0.4;
    const t = 0.3 + (i % 3) * 0.07;
    p.push(peca(esfera(t, 12), '#ffffff', { em: em(a, r, 0.6), escala: [1, 0.85, 1], luz: 1 }));
    p.push(peca(anel(t * 1.01, 0.02, 16), '#26282b', { em: em(a, r, 0.6), gira: [Math.PI / 2, 0, 0] }));
    p.push(peca(anel(t * 1.01, 0.016, 16), '#8a4f2c', { em: em(a, r, 0.6), gira: [0, a, 0] }));
    const meio = em(a + 0.25, r * 0.6, 0.06);
    p.push(peca(haste(em(a, r - 0.15, 0.25), meio, 0.05, 0.045, 7), '#2f2019', { tipo: COURO }), peca(haste(meio, em(a + 0.5, 0.7, 0.05), 0.045, 0.03, 7), '#2f2019', { tipo: COURO }));
  }
  // Uma esteira rala por baixo do prêmio
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const r = Math.sqrt(i / 26) * R * 0.85;
    p.push(peca(haste(em(a, r, 0.03), em(a + 0.6, r + 0.5, 0.05), 0.025, 0.015, 5), i % 3 ? '#2f2019' : '#6b6963', { tipo: COURO }));
  }
  return juntar(p);
}

/** @param {{scene: import('three').Scene}} opcoes */
export function criarSurpresas({ scene }) {
  // Sinais: o aro que fecha, o risco de fogo, o baque e o clarão do ninho.
  const gSinal = geometriaDoSinal();
  const cor = new InstancedBufferAttribute(new Float32Array(SINAIS * 4), 4); // rgb e força
  const jeito = new InstancedBufferAttribute(new Float32Array(SINAIS * 2), 2); // 0 aro, 1 coluna, 2 onda; e quanto já fechou
  gSinal.setAttribute('cor', cor);
  gSinal.setAttribute('jeito', jeito);
  const sinais = new InstancedMesh(gSinal, new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, side: 2,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec4 cor; attribute vec2 jeito; attribute float pe;
      varying vec4 vCor; varying vec2 vP, vJeito; varying float vPe;
      void main() {
        vCor = cor; vJeito = jeito; vPe = pe;
        vP = pe > .5 ? vec2(uv.x * 2. - 1., uv.y) : position.xz;
        bool some = pe > .5 ? jeito.x > 1.5 || (jeito.x < .5 && jeito.y < .001) : jeito.x > .5 && jeito.x < 1.5;
        gl_Position = some ? vec4(0., 0., 2., 1.) : projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vCor; varying vec2 vP, vJeito; varying float vPe;
      void main() {
        float f, tapa = .55;
        if (vPe > .5) {
          float meio = 1. - vP.x * vP.x;
          f = pow(meio, 3.) * pow(1. - vP.y, vJeito.x > .5 ? 1.6 : 1.) * (vJeito.x > .5 ? smoothstep(0., .04, vP.y) : .5);
          tapa = .25;
        } else {
          float r = length(vP);
          if (vJeito.x > 1.5) f = smoothstep(.45, .92, r) * (1. - smoothstep(.92, 1., r));
          else {
            // A beira é onde machuca; o aro de dentro fecha até o meio na hora do baque.
            float dentro = 1. - vJeito.y;
            f = smoothstep(.9, .93, r) * (1. - smoothstep(.97, 1., r));
            f += .9 * smoothstep(dentro - .07, dentro, r) * (1. - smoothstep(dentro, dentro + .02, r));
            f += (.1 + .3 * vJeito.y) * step(r, .95) * (.55 + .45 * step(.5, fract((vP.x + vP.y) * 3.5)));
          }
        }
        f *= vCor.a;
        if (f < .004) discard;
        gl_FragColor = vec4(vCor.rgb * f, min(f * tapa, 1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), SINAIS);
  const uBrasa = { value: 1 };
  const uAceso = { value: new Color() };
  const tintaDoPedaco = criarTinta('pedaco', { metal: 0.5, ferrugem: 1, detalhe: 1.6, relevo: 0.004, funcoes: 'uniform float uBrasa;', uniforms: { uBrasa },
    brilho: 'if (gLuz > 0.) outgoingLight = mix(vec3(.03, .02, .015), vec3(3.4, .9, .16), uBrasa);' });
  const tintaDoNinho = criarTinta('ninho', { metal: 0.3, ferrugem: 1, detalhe: 1.6, relevo: 0.004, funcoes: 'uniform vec3 uAceso;', uniforms: { uAceso },
    brilho: 'if (gLuz > 0.) outgoingLight = uAceso * (.55 + .45 * abs(dot(olhar, n)));' });
  const pedacos = new InstancedMesh(geometriaDoPedacoQueCai(), tintaDoPedaco, REGRA.quantos);
  const ninho = new Mesh(geometriaDoNinho(), tintaDoNinho);
  for (const malha of [sinais, pedacos]) {
    malha.count = 0;
    malha.frustumCulled = false;
  }
  pedacos.receiveShadow = ninho.receiveShadow = true;
  sinais.renderOrder = 22;
  ninho.visible = false;
  scene.add(sinais, pedacos, ninho);

  const caindo = new Map(); // id -> { x, z, resta, sorte }
  const noChao = []; // os que já bateram: { x, z, sorte, seg }
  let vida = 0; // quanto o ninho já cresceu
  let aceso = 0;
  let relogio = 0;
  let n = 0;
  const matriz = new Matrix4();
  const onde = new Vector3();
  const giro = new Quaternion();
  const eixo = new Vector3();
  const escala = new Vector3();
  const CIMA = new Vector3(0, 1, 0);
  const deitado = new Quaternion();
  const queda = new Quaternion().setFromUnitVectors(CIMA, RUMO);

  /** Acompanha a ladeira do vale. */
  const inclinar = (z, meio) => deitado.setFromUnitVectors(CIMA, eixo.set(0, 1, -(altura(z + meio) - altura(z - meio)) / (2 * meio)).normalize());
  const sinal = (tinta, forca, tipo, quanto, x, y, z, largo, alto, rumo) => {
    if (n >= SINAIS || forca <= 0) return;
    cor.setXYZW(n, tinta.r, tinta.g, tinta.b, forca);
    jeito.setXY(n, tipo, quanto);
    sinais.setMatrixAt(n++, matriz.compose(onde.set(x, y, z), rumo, escala.set(largo, alto, largo)));
  };

  function mostrarDestrocos(dt, surpresa) {
    const alvos = surpresa?.tipo === 'destrocos' ? surpresa.alvos ?? [] : [];
    for (const { id, x, z, restaSeg } of alvos) {
      const antes = caindo.get(id);
      // O estado chega aos saltos; a queda anda pelo relógio daqui enquanto os dois concordam.
      const aqui = antes ? antes.resta - dt : restaSeg;
      caindo.set(id, { x, z, resta: Math.max(0, Math.abs(aqui - restaSeg) < 0.25 ? aqui : restaSeg), sorte: antes?.sorte ?? Math.random() });
    }
    for (const id of caindo.keys()) if (!alvos.some((a) => a.id === id)) caindo.delete(id);
    let i = 0;
    const pedaco = (x, y, z, rumo, tamanho) => {
      if (i < REGRA.quantos) pedacos.setMatrixAt(i++, matriz.compose(onde.set(x, y, z), rumo, escala.setScalar(tamanho)));
    };
    for (const { x, z, resta, sorte } of caindo.values()) {
      const chao = altura(z);
      const quanto = Math.min(1, Math.max(0.002, 1 - resta / REGRA.marcaSeg));
      const pisca = 0.75 + 0.25 * Math.sin(relogio * (8 + quanto * 22));
      sinal(ALERTA, (0.55 + 0.45 * quanto) * pisca, 0, quanto, x, chao + 0.05, z, REGRA.raio, 5, inclinar(z, REGRA.raio));
      if (resta > QUEDA_SEG) continue;
      const longe = resta * VELOCIDADE;
      const [px, py, pz] = [x + RUMO.x * longe, chao + RUMO.y * longe, z + RUMO.z * longe];
      giro.setFromAxisAngle(eixo.set(0.6, 0.3, 0.7).normalize(), sorte * 6 + resta * 7);
      pedaco(px, py, pz, giro, 1.15);
      sinal(FOGO, 1, 1, 0, px, py, pz, 0.5, 17, queda);
    }
    for (const b of noChao) {
      b.seg += dt;
      const t = b.seg / BAQUE_SEG;
      if (t < 1) sinal(POEIRA, (1 - t) ** 2 * 0.9, 2, 0, b.x, altura(b.z) + 0.12, b.z, 1 + 4.5 * (1 - (1 - t) ** 3), 1, inclinar(b.z, 2));
    }
    // Os mais novos primeiro: se faltar lugar, somem os antigos.
    for (const b of noChao) pedaco(b.x, altura(b.z) - ENTERRA * 0.4, b.z, giro.setFromAxisAngle(CIMA, b.sorte * 6.28).premultiply(inclinar(b.z, 1)), 1.1);
    uBrasa.value = noChao.length ? Math.exp(-noChao[0].seg / 9) : 1;
    pedacos.count = i;
    if (i > 0) pedacos.instanceMatrix.needsUpdate = true;
  }

  function mostrarNinho(dt, surpresa) {
    const vivo = surpresa?.tipo === 'ninho';
    if (vivo && (vida === 0 || ninho.position.x !== surpresa.x || ninho.position.z !== surpresa.z)) {
      ninho.position.set(surpresa.x, altura(surpresa.z), surpresa.z);
      ninho.quaternion.copy(inclinar(surpresa.z, 3));
    }
    if (vivo) vida = Math.min(1, vida + dt / CRESCE_SEG);
    aceso = Math.min(1, Math.max(0, aceso + (vivo ? dt / 3 : -dt / 2))); // sem os sifões, o ar escapa e tudo apaga
    ninho.visible = vida > 0;
    if (!ninho.visible) return;
    const s = 1 - (1 - vida) ** 2;
    ninho.scale.set(0.4 + 0.6 * s, s, 0.4 + 0.6 * s);
    const pulso = 0.8 + 0.2 * Math.sin(relogio * 1.9);
    uAceso.value.copy(AR_ROUBADO).multiplyScalar(0.05 + 0.75 * aceso * pulso);
    const { x, y, z } = ninho.position;
    sinal(AR_ROUBADO, 0.4 * aceso * s * pulso, 1, 0, x, y, z, 2.6, 13, deitado.identity());
  }

  return {
    sinais, pedacos, ninho,
    /** Bateu: o pedaço fica no chão até o fim da partida. */
    bater({ x, z, dados }) {
      const sorte = caindo.get(dados?.id)?.sorte ?? Math.random();
      caindo.delete(dados?.id);
      noChao.unshift({ x, z, sorte, seg: 0 });
      noChao.length = Math.min(noChao.length, REGRA.quantos);
    },
    /** @param {number} dt @param {import('../../shared/contratos.js').Visao} visao */
    atualizar(dt, { estado }) {
      relogio += dt;
      n = 0;
      const surpresa = AR.uEngole.value > 0 ? null : estado.surpresa;
      mostrarDestrocos(dt, surpresa);
      mostrarNinho(dt, surpresa);
      sinais.count = n;
      if (n > 0) cor.needsUpdate = jeito.needsUpdate = sinais.instanceMatrix.needsUpdate = true;
    },
    destruir() {
      scene.remove(sinais, pedacos, ninho);
      sinais.dispose();
      pedacos.dispose();
      for (const malha of [sinais, pedacos, ninho]) {
        malha.geometry.dispose();
        malha.material.dispose();
      }
    },
  };
}
