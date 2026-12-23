// Ferramentas comuns dos modelos: juntar peças rígidas, articular e pintar.
import {
  BackSide, Bone, BoxGeometry, BufferAttribute, Color, CylinderGeometry, DoubleSide, Matrix4, Mesh,
  Quaternion, ShaderMaterial, Skeleton, SkinnedMesh, Sphere, SphereGeometry, TorusGeometry, Vector3, Euler,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AR, GLSL_AR, GLSL_PUXAR, VIVO, criarMaterial } from '../shaders/atmosfera.js';

export const caixa = (x, y, z, canto = 0.03) => {
  const g = new RoundedBoxGeometry(x, y, z, 2, Math.min(canto, x / 2.01, y / 2.01, z / 2.01));
  g.userData.quinas = true; // a tinta sabe onde fica a beirada, e a gasta
  return g;
};
export const reta = (x, y, z) => new BoxGeometry(x, y, z);
export const cilindro = (cima, baixo, altura, lados = 10) => new CylinderGeometry(cima, baixo, altura, lados);
export const esfera = (raio, lados = 14) => new SphereGeometry(raio, lados, Math.ceil(lados * 0.7));
export const anel = (raio, grosso, lados = 20) => new TorusGeometry(raio, grosso, 6, lados);

/** As mesmas formas com menos lados, para o que se vê de longe. Com `parte` 1, são as de cima. */
export function formas(parte) {
  if (parte >= 1) return { caixa, cilindro, esfera, anel };
  const menos = (lados) => Math.max(5, Math.round(lados * parte));
  return {
    caixa: (x, y, z) => reta(x, y, z),
    cilindro: (cima, baixo, altura, lados = 10) => cilindro(cima, baixo, altura, menos(lados)),
    esfera: (raio, lados = 14) => esfera(raio, menos(lados)),
    anel: (raio, grosso, lados = 20) => new TorusGeometry(raio, grosso, 3, menos(lados)),
  };
}

/** De perto, o modelo inteiro; a mais de `metros`, o leve. O nível dos gráficos escolhe (graficos.js). */
export const LEVE_A = { metros: 26 };
export function trocarPorDistancia(malha, { perto, longe }, lugar, camera) {
  if (!camera || !longe) return;
  const d = Math.hypot(lugar.x - camera.x, lugar.z - camera.z);
  // Com folga, para não trocar a cada quadro em cima da linha.
  const metros = AR.uEngole.value > 0 ? 0 : LEVE_A.metros; // na queda todos aparecem juntos, borrados
  malha.geometry = d < metros + (malha.geometry === perto ? 2 : -2) ? perto : longe;
}

/** Leva uma geometria em pé sobre a origem (+Y) para a reta que sai de `de` e vai a `para`. */
export function deitar(g, de, para) {
  const a = new Vector3(...de);
  const rumo = new Vector3(...para).sub(a).normalize();
  return g.applyMatrix4(new Matrix4().compose(a, new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), rumo), new Vector3(1, 1, 1)));
}
/** Barra redonda entre dois pontos: as peças se encontram de verdade. */
export function haste(de, para, raio, raioNoFim = raio, lados = 10) {
  const alto = Math.hypot(para[0] - de[0], para[1] - de[1], para[2] - de[2]);
  return deitar(new CylinderGeometry(raioNoFim, raio, alto, lados).translate(0, alto / 2, 0), de, para);
}

/** Do que a peça é feita: muda a trama, o brilho e o jeito de gastar. */
export const PINTADO = 0;
export const PANO = 1;
export const COURO = 2;

/**
 * Peça posta no lugar e pintada. Cor acima de 1 acende: a peça brilha sozinha.
 * @param {import('three').BufferGeometry} geometria
 * @param {number|string} cor
 * @param {{osso?:number, em?:number[], gira?:number[], escala?:number[], luz?:number, tipo?:number}} [onde]
 */
export function peca(geometria, cor, { osso = 0, em = [0, 0, 0], gira = [0, 0, 0], escala = [1, 1, 1], luz = 0, tipo = PINTADO } = {}) {
  const g = geometria.index ? geometria.toNonIndexed() : geometria;
  const n = g.attributes.position.count;
  // O quarto canal da cor leva o material (parte inteira) e a beirada (fração).
  const cores = new Float32Array(n * 4);
  const normais = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    const reta = geometria.userData.quinas ? Math.max(Math.abs(normais.getX(i)), Math.abs(normais.getY(i)), Math.abs(normais.getZ(i))) : 1;
    cores[i * 4 + 3] = tipo + Math.min(0.9, (1 - reta) * 3);
  }
  g.applyMatrix4(new Matrix4().compose(
    new Vector3(...em), new Quaternion().setFromEuler(new Euler(...gira)), new Vector3(...escala),
  ));
  const tinta = new Color(cor);
  if (luz > 0) tinta.multiplyScalar((1.05 + luz * 0.3) / Math.max(tinta.r, tinta.g, tinta.b));
  const ossos = new Uint16Array(n * 4);
  const pesos = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    tinta.toArray(cores, i * 4);
    ossos[i * 4] = osso;
    pesos[i * 4] = 1;
  }
  g.setAttribute('color', new BufferAttribute(cores, 4));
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
  funcoes: /* glsl */ `
    float gLuz, gTipo, gLiso;
    // A altura das falhas, lida em três pontos vizinhos: sai lisa, sem os degraus de dFdx(altura).
    float altoEm(vec3 l) {
      vec3 o = l * DETALHE;
      vec4 r = texture2D(uRuido, o.xy * .31 + o.z * .23);
      vec4 r2 = texture2D(uRuido, o.zy * 1.7 + o.x * 1.1);
      if (gTipo < .5) return -smoothstep(.5, .66, r.g * .45 + r2.g * .35 + r2.b * .2) + r2.g * .15;
      if (gTipo < 1.5) return r.g * 1.2 + r2.r * .5;
      return r2.g * .5 - pow(1. - abs(r2.g * 2. - 1.), 6.) * .5;
    }
    vec3 comSaliencia(vec3 pos, vec3 n, float quanto) {
      float h = altoEm(vLocal);
      vec2 d = vec2(altoEm(vLocal + dFdx(vLocal)) - h, altoEm(vLocal + dFdy(vLocal)) - h) * quanto;
      vec3 sx = dFdx(pos), sy = dFdy(pos);
      vec3 r1 = cross(sy, n), r2 = cross(n, sx);
      float det = dot(sx, r1);
      vec3 g = sign(det) * (d.x * r1 + d.y * r2);
      return normalize(abs(det) * n - g);
    }
  `,
  cor: /* glsl */ `
    vec3 tinta = vColor.rgb;
    float forte = max(tinta.r, max(tinta.g, tinta.b));
    gLuz = step(1.001, forte) * forte;
    vec3 onde = vLocal * DETALHE;
    vec4 r = texture2D(uRuido, onde.xy * .31 + onde.z * .23);
    vec4 r2 = texture2D(uRuido, onde.zy * 1.7 + onde.x * 1.1);
    float gasto = smoothstep(.5, .66, r.g * .45 + r2.g * .35 + r2.b * .2 + CORROI);
    gTipo = floor(vColor.a + .02);
    float quina = clamp((vColor.a - gTipo) / .9, 0., 1.);
    vec3 c = tinta * (.72 + .5 * r2.a);
    if (gTipo < .5) {
      vec3 oxido = mix(vec3(.10, .05, .025), vec3(.27, .11, .035), r2.b);
      c = mix(c, mix(tinta * .3, oxido, FERRUGEM), gasto * .75);
      // A tinta sai primeiro nas beiradas.
      gLiso = smoothstep(.42, .62, quina * .75 + (r2.g - .5) * .9) * (1. - gasto * .6);
      c = mix(c, vec3(.42, .4, .37) * (.6 + .6 * r2.b), gLiso * .8);
      // Tinta é um verniz sobre o ferro: só onde ela saiu aparece metal; a ferrugem não espelha nada.
      gMetal = clamp(METAL * gLiso * 1.5, 0., .92);
      gRugoso = mix(mix(.62, .5, METAL) + .22 * (r2.g - .5), .95, gasto * .8);
      gRugoso = mix(gRugoso, .3 + .25 * r2.b, gLiso);
      gFresta = 1. - .35 * gasto;
    } else if (gTipo < 1.5) {
      vec2 fio = vec2(vLocal.y + vLocal.x * .35, vLocal.z - vLocal.x * .5) * 1500.;
      vec2 fw = fwidth(fio);
      float trama = sin(fio.x) * sin(fio.y) * (1. - smoothstep(.8, 2.6, max(fw.x, fw.y)));
      c = tinta * (.5 + .75 * r2.a) * (1. + .22 * trama);
      c = mix(c, tinta * vec3(.42, .34, .27), smoothstep(.5, .7, r.g) * .7); // sujo
      gLiso = 0.;
      gRugoso = .96;
    } else {
      float vinco = 1. - abs(r2.g * 2. - 1.);
      c = tinta * (.45 + .7 * r2.a) * (1. - .45 * pow(vinco, 6.));
      c = mix(c, tinta * 1.9 + .02, smoothstep(.5, .72, r.g * .6 + r2.b * .4) * .45);
      gLiso = .25;
      gRugoso = .52 + .3 * r2.a;
    }
    diffuseColor.rgb = gLuz > 0. ? tinta / forte : c;
  `,
  brilho: /* glsl */ `
    vec3 olhar = normalize(vMundo - cameraPosition);
    vec3 n = inverseTransformDirection(normal, viewMatrix);
    float f = pow(1. - saturate(-dot(olhar, n)), 3.);
    outgoingLight += diffuseColor.rgb * uNeblina * CLARO;
    if (gLuz > 0.) outgoingLight = diffuseColor.rgb * gLuz;
  `,
};

/** Pano, plástico ou chapa gastos. `detalhe` aperta as manchas, para peças pequenas; `brilho` e `funcoes`
 *  são GLSL somado ao da pintura, e `corMais` vem depois da cor; `relevo` é a altura das falhas da tinta, em metros,
 *  e `corroi` espalha a ferrugem. */
export function criarTinta(nome, {
  metal = 0.4, ferrugem = 0, claro = 0, lados = false, neblina, detalhe = 1, funcoes = '', corMais = '', brilho = '', uniforms, relevo = 0.004 / detalhe, corroi = 0, puxa,
} = {}) {
  return criarMaterial({ vertexColors: true, side: lados ? DoubleSide : 0 }, {
    nome: `tinta-${nome}`,
    funcoes: PINTURA.funcoes.replace('DETALHE', detalhe.toFixed(2)) + funcoes,
    cor: PINTURA.cor.replace('FERRUGEM', ferrugem.toFixed(2)).replace('DETALHE', detalhe.toFixed(2)).replace('CORROI', corroi.toFixed(3))
      .replaceAll('METAL', metal.toFixed(2)) + corMais,
    normal: relevo ? `if (gLuz <= 0.) normal = comSaliencia(-vViewPosition, normal, ${relevo.toFixed(5)});` : '',
    brilho: PINTURA.brilho.replace('CLARO', claro.toFixed(2)) + brilho,
    neblina,
    uniforms,
    puxa,
  });
}

/** Na queda, o corpo voa para longe de onde está: a posição dele não diz mais se aparece na tela. */
function naoCortarNaQueda(malha) {
  Object.defineProperty(malha, 'frustumCulled', { get: () => AR.uEngole.value === 0 });
}

/** Corpo de peças rígidas. Os ossos são todos soltos e ficam em coordenadas do mundo. */
export function criarCorpo(geometria, material, quantosOssos, raio) {
  const ossos = Array.from({ length: quantosOssos }, () => new Bone());
  const malha = new SkinnedMesh(geometria, material);
  malha.add(...ossos);
  malha.bind(new Skeleton(ossos, ossos.map(() => new Matrix4())), new Matrix4());
  malha.boundingSphere = new Sphere(new Vector3(), raio);
  naoCortarNaQueda(malha);
  malha.userData.anda = true; // pos.js mede a velocidade dela na tela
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
  const uniforms = { ...AR, uCor: { value: new Color() }, uCorpo: corpo.malha.material.userData.corpo ?? AR.uCorpo };
  const material = new ShaderMaterial({
    uniforms,
    side: BackSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 vMundo;
      uniform float uVento, uDesfaz;
      ${GLSL_PUXAR}
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        float longe = distance(transformed, cameraPosition);
        transformed += normalize(objectNormal) * (.012 + .0022 * longe);
        if (uDesfaz > .02) transformed = puxar(transformed, position, transformed, ${VIVO.toFixed(1)}).xyz;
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
  naoCortarNaQueda(malha);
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
