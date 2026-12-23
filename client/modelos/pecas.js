// Ferramentas comuns dos modelos: juntar peças rígidas, articular e pintar.
import {
  BackSide, Bone, BoxGeometry, BufferAttribute, Color, CylinderGeometry, DoubleSide, Matrix4, Mesh,
  Quaternion, ShaderMaterial, Skeleton, SkinnedMesh, Sphere, SphereGeometry, TorusGeometry, Vector3, Euler,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AR, GLSL_AR, criarMaterial } from '../shaders/atmosfera.js';

export const caixa = (x, y, z, canto = 0.03) =>
  new RoundedBoxGeometry(x, y, z, 2, Math.min(canto, x / 2.01, y / 2.01, z / 2.01));
export const reta = (x, y, z) => new BoxGeometry(x, y, z);
export const cilindro = (cima, baixo, altura, lados = 10) => new CylinderGeometry(cima, baixo, altura, lados);
export const esfera = (raio, lados = 14) => new SphereGeometry(raio, lados, Math.ceil(lados * 0.7));
export const anel = (raio, grosso, lados = 20) => new TorusGeometry(raio, grosso, 6, lados);

/**
 * Peça posta no lugar e pintada. Cor acima de 1 acende: a peça brilha sozinha.
 * @param {import('three').BufferGeometry} geometria
 * @param {number|string} cor
 * @param {{osso?:number, em?:number[], gira?:number[], escala?:number[], luz?:number}} [onde]
 */
export function peca(geometria, cor, { osso = 0, em = [0, 0, 0], gira = [0, 0, 0], escala = [1, 1, 1], luz = 0 } = {}) {
  const g = geometria.index ? geometria.toNonIndexed() : geometria;
  g.applyMatrix4(new Matrix4().compose(
    new Vector3(...em), new Quaternion().setFromEuler(new Euler(...gira)), new Vector3(...escala),
  ));
  const tinta = new Color(cor);
  if (luz > 0) tinta.multiplyScalar((1.05 + luz * 0.3) / Math.max(tinta.r, tinta.g, tinta.b));
  const n = g.attributes.position.count;
  const cores = new Float32Array(n * 3);
  const ossos = new Uint16Array(n * 4);
  const pesos = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    tinta.toArray(cores, i * 3);
    ossos[i * 4] = osso;
    pesos[i * 4] = 1;
  }
  g.setAttribute('color', new BufferAttribute(cores, 3));
  g.setAttribute('skinIndex', new BufferAttribute(ossos, 4));
  g.setAttribute('skinWeight', new BufferAttribute(pesos, 4));
  if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

/** Uma geometria só, para uma única chamada de desenho. */
export function juntar(pecas, { articulada = false } = {}) {
  const g = mergeGeometries(pecas);
  g.deleteAttribute('uv');
  if (!articulada) {
    g.deleteAttribute('skinIndex');
    g.deleteAttribute('skinWeight');
  }
  for (const p of pecas) p.dispose();
  return g;
}

/** Quem se mexe perde um pouco menos de contraste na neblina, para dar tempo de reagir. */
export const VER_LONGE = 'mix(comNeblina(gl_FragColor.rgb, vMundo), gl_FragColor.rgb, .16)';

const PINTURA = {
  funcoes: 'float gLuz;',
  cor: /* glsl */ `
    vec3 tinta = vColor.rgb;
    float forte = max(tinta.r, max(tinta.g, tinta.b));
    gLuz = step(1.001, forte) * forte;
    vec3 onde = vLocal * DETALHE;
    vec4 r = texture2D(uRuido, onde.xy * .31 + onde.z * .23);
    vec4 r2 = texture2D(uRuido, onde.zy * 1.7 + onde.x * 1.1);
    float gasto = smoothstep(.5, .66, r.g * .45 + r2.g * .35 + r2.b * .2);
    vec3 c = tinta * (.72 + .5 * r2.a);
    c = mix(c, mix(tinta * .3, vec3(.10, .05, .025), FERRUGEM), gasto * .75);
    diffuseColor.rgb = gLuz > 0. ? tinta / forte : c;
  `,
  brilho: /* glsl */ `
    vec3 olhar = normalize(vMundo - cameraPosition);
    vec3 n = inverseTransformDirection(normal, viewMatrix);
    float f = pow(1. - saturate(-dot(olhar, n)), 3.);
    outgoingLight += corDoAr(reflect(olhar, n)) * (.03 + f * .35) * METAL;
    outgoingLight += diffuseColor.rgb * uNeblina * CLARO;
    if (gLuz > 0.) outgoingLight = diffuseColor.rgb * gLuz;
  `,
};

/** Pano, plástico ou chapa gastos. `detalhe` aperta as manchas, para peças pequenas; `brilho` e `funcoes`
 *  são GLSL somado ao da pintura. */
export function criarTinta(nome, {
  metal = 0.4, ferrugem = 0, claro = 0, lados = false, neblina, detalhe = 1, funcoes = '', brilho = '', uniforms,
} = {}) {
  return criarMaterial({ vertexColors: true, side: lados ? DoubleSide : 0 }, {
    nome: `tinta-${nome}`,
    funcoes: PINTURA.funcoes + funcoes,
    cor: PINTURA.cor.replace('FERRUGEM', ferrugem.toFixed(2)).replace('DETALHE', detalhe.toFixed(2)),
    brilho: PINTURA.brilho.replace('METAL', metal.toFixed(2)).replace('CLARO', claro.toFixed(2)) + brilho,
    neblina,
    uniforms,
  });
}

/** Corpo de peças rígidas. Os ossos são todos soltos e ficam em coordenadas do mundo. */
export function criarCorpo(geometria, material, quantosOssos, raio) {
  const ossos = Array.from({ length: quantosOssos }, () => new Bone());
  const malha = new SkinnedMesh(geometria, material);
  malha.add(...ossos);
  malha.bind(new Skeleton(ossos, ossos.map(() => new Matrix4())), new Matrix4());
  malha.boundingSphere = new Sphere(new Vector3(), raio);
  malha.castShadow = true;
  malha.receiveShadow = true;
  return { malha, ossos };
}

const X = new Vector3();
const Y = new Vector3();
const Z = new Vector3();
const base = new Matrix4();

/** Põe o osso em `de`, com o -Y dele virado para `para` e o +Z virado para `lado`. */
export function apontar(osso, de, para, lado) {
  Y.subVectors(de, para).normalize();
  Z.copy(lado).addScaledVector(Y, -lado.dot(Y));
  if (Z.lengthSq() < 1e-8) Z.set(Y.z, Y.x, Y.y).addScaledVector(Y, -(Y.z * Y.x + Y.x * Y.y + Y.y * Y.z));
  Z.normalize();
  X.crossVectors(Y, Z);
  osso.position.copy(de);
  osso.quaternion.setFromRotationMatrix(base.makeBasis(X, Y, Z));
}

const reto = new Vector3();
const dobra = new Vector3();

/** Onde fica o joelho de uma perna de dois ossos. Encurta `pe` se ele estiver longe demais. */
export function joelho(quadril, pe, a, b, polo, saida) {
  reto.subVectors(pe, quadril);
  let d = reto.length();
  const maximo = (a + b) * 0.999;
  if (d > maximo) {
    pe.copy(quadril).addScaledVector(reto, maximo / d);
    d = maximo;
  }
  reto.normalize();
  const ao = (a * a - b * b + d * d) / (2 * d);
  dobra.copy(polo).addScaledVector(reto, -polo.dot(reto)).normalize();
  return saida.copy(quadril).addScaledVector(reto, ao)
    .addScaledVector(dobra, Math.sqrt(Math.max(0, a * a - ao * ao)));
}

/** Casca virada do avesso: aparece só na borda. */
export function criarContorno(corpo) {
  const uniforms = { ...AR, uCor: { value: new Color() } };
  const material = new ShaderMaterial({
    uniforms,
    side: BackSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 vMundo;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        float longe = distance(transformed, cameraPosition);
        transformed += normalize(objectNormal) * (.012 + .0022 * longe);
        vMundo = transformed;
        gl_Position = projectionMatrix * viewMatrix * vec4(transformed, 1.);
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      varying vec3 vMundo;
      uniform vec3 uCor;
      ${GLSL_AR}
      void main() {
        gl_FragColor = vec4(mix(uCor, comNeblina(uCor, vMundo), .45), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const malha = new SkinnedMesh(corpo.malha.geometry, material);
  malha.bind(corpo.malha.skeleton, new Matrix4());
  malha.boundingSphere = corpo.malha.boundingSphere;
  return { malha, cor: uniforms.uCor.value };
}

export function malhaFixa(geometria, material) {
  const malha = new Mesh(geometria, material);
  malha.castShadow = true;
  malha.receiveShadow = true;
  return malha;
}

export const aproximar = (atual, alvo, porSeg, dt) => atual + (alvo - atual) * (1 - Math.exp(-porSeg * dt));
export const giroCurto = (a) => Math.atan2(Math.sin(a), Math.cos(a));
