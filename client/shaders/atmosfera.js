// O ar do vale: neblina com luz espalhada, usada por tudo o que a T08 desenha.
import { Color, MeshLambertMaterial, MeshDepthMaterial, ShaderChunk, Vector3, Vector4 } from 'three';
import { CONFIG } from '../../shared/config.js';

/** Uniforms compartilhados. `ceu.js` cuida da luz e `cena.js`, da neblina e do vento. */
export const AR = {
  uParaLuz: { value: new Vector3(0, 1, 0) },
  uBuraco: { value: new Vector3(0, 0, 1) }, // o centro da sombra dele no céu
  uLuzCor: { value: new Color(1, 1, 1) },
  uNeblina: { value: new Color(0.5, 0.55, 0.6) },
  uEspalha: { value: new Color(1, 0.8, 0.5) },
  uZenite: { value: new Color(0.2, 0.3, 0.5) },
  uClarao: { value: 0 }, // com o buraco negro alto e fora da vista, o clarão dele ainda enche o céu
  uDensidade: { value: 0.01 },
  uFrio: { value: new Color(0.1, 0.13, 0.19) }, // o ar longe do buraco negro, visto do mirante
  uMirante: { value: 0 }, // 1 no alto da Crista, 0 no resto do vale
  uFechado: { value: 0.3 }, // quanto a neblina cobre as montanhas e o céu baixo
  uAtracao: { value: 0 }, // quanto o buraco negro puxa o planeta, de 0 a 1
  uVento: { value: 0 },
  uNuvens: { value: 0 },
  uRuido: { value: null },
  // x, y, z e força das lâmpadas: duas torres do guincho, a cabine e o anel sob a nave.
  uLampadas: { value: [0, 1, 2, 3].map(() => new Vector4(0, -999, 0, 0)) },
};

const numero = (n) => n.toFixed(4);
const trechos = CONFIG.vale.perfil.slice(1).map(([z, y], i) => {
  const [zAntes, yAntes] = CONFIG.vale.perfil[i];
  return `y = mix(y, ${numero(y)}, clamp((z - ${numero(zAntes)}) / ${numero(z - zAntes)}, 0., 1.));`;
});

export const GLSL_AR = /* glsl */ `
uniform vec3 uParaLuz, uLuzCor, uNeblina, uEspalha, uZenite, uFrio;
uniform float uDensidade, uFechado, uVento, uNuvens, uClarao, uMirante;
uniform sampler2D uRuido;
uniform vec4 uLampadas[4];

vec3 luzDasLampadas(vec3 pos, vec3 n) {
  float soma = 0.;
  for (int i = 0; i < 4; i++) {
    vec3 v = uLampadas[i].xyz - pos;
    float d2 = dot(v, v);
    if (d2 > 200.) continue;
    float some = 1. - d2 / 200.;
    soma += uLampadas[i].w * (.25 + .75 * max(dot(n, v) / sqrt(d2 + .01), 0.)) * some * some / (1.6 + d2 * .4);
  }
  return vec3(1., .5, .17) * soma;
}
float alturaDoVale(float z) {
  float y = ${numero(CONFIG.vale.perfil[0][1])};
  ${trechos.join('\n  ')}
  return y;
}
float naCrista(float z) { return 1. - smoothstep(92., 128., z); }
float noFundo(float z) { return smoothstep(340., 385., z); }

vec3 corDoAr(vec3 dir) {
  float s = max(dot(dir, uParaLuz), 0.);
  float s2 = s * s, s8 = s2 * s2 * s2 * s2;
  vec3 naMata = uNeblina + uEspalha * (.2 * s2 + .42 * s8 + .4 * s8 * s8 * s8 + .75 * uClarao * s2 * s);
  vec3 doAlto = mix(uFrio, uNeblina * .8, smoothstep(.55, 1., s)) + uEspalha * (.2 * s8 + .5 * s8 * s8 * s8);
  return mix(naMata, doAlto, uMirante);
}
// O buraco negro alto fica fora da vista: o clarão desce do alto do céu em raios largos.
vec3 claraoDoAlto(vec3 dir) {
  float s = max(dot(dir, uParaLuz), 0.);
  vec3 lado = normalize(cross(vec3(0., 1., 0.), uParaLuz));
  float volta = atan(dot(dir, cross(uParaLuz, lado)), dot(dir, lado)) / 6.2832;
  float leque = textureLod(uRuido, vec2(volta * 3., .3 + uNuvens * .0015), 0.).a;
  float s2 = s * s;
  return uEspalha * uClarao * (1. - .8 * uMirante) * s2 * s2 * s * (.9 + 2.4 * smoothstep(.38, .7, leque));
}
// Mais densa junto do chão, com manchas que andam.
vec3 comNeblina(vec3 cor, vec3 pos) {
  vec3 v = pos - cameraPosition;
  float d = length(v);
  float acima = pos.y - alturaDoVale(pos.z);
  float mancha = texture2D(uRuido, pos.xz * .011 + vec2(uVento * .004, uVento * .0025)).r - .5;
  float densa = mix(1. + mancha * .7, .5, smoothstep(1., 24., acima));
  densa *= 1. + .25 * smoothstep(16., 62., cameraPosition.y - pos.y); // do mirante, o vale some na neblina
  float x = d * uDensidade * densa;
  return mix(cor, corDoAr(v / max(d, 1e-3)), 1. - exp(-x * x));
}
`;

const POSICAO = /* glsl */ `
  vec4 noMundo = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
    noMundo = instanceMatrix * noMundo;
  #endif
  noMundo = modelMatrix * noMundo;
`;

// O balanço cresce com a altura dentro da peça; a fase vem do lugar no mundo.
const VENTO = (forca, altura) => /* glsl */ `
  {
    ${POSICAO}
    float fase = uVento * 1.1 + noMundo.x * .35 + noMundo.z * .28;
    float solta = ${altura};
    transformed.x += ${numero(forca)} * solta * (sin(fase) + .45 * sin(fase * 2.7 + noMundo.y));
    transformed.z += ${numero(forca)} * .7 * solta * cos(fase * 1.3 + noMundo.y * .5);
  }
`;

// O buraco negro puxa a peça para ele, no mundo: `forca` é quanto a ponta anda, em alturas da peça.
const INCLINA = (forca, altura) => /* glsl */ `
  #ifdef USE_INSTANCING
  {
    mat3 m = mat3(instanceMatrix);
    float puxa = uAtracao * ${numero(forca)} * ${altura} * length(m[1]) * (1. + .1 * sin(uVento * 2.1 + instanceMatrix[3].x * .4 + instanceMatrix[3].z * .3));
    vec3 paraLa = vec3(normalize(uParaLuz.xz), -.25).xzy * puxa;
    transformed += (paraLa * m) / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
  }
  #endif
`;

function trocar(codigo, de, para) {
  if (!codigo.includes(de)) throw new Error(`O shader do Three.js mudou: falta ${de}`);
  return codigo.replace(de, para);
}

/**
 * MeshLambertMaterial com o ar do vale.
 * @param {object} parametros  do MeshLambertMaterial
 * @param {{nome:string, vento?:{forca:number, altura:string}, inclina?:{forca:number, altura:string}, folhagem?:number,
 *   cor?:string, normal?:string, brilho?:string, neblina?:string, funcoes?:string, atributos?:string, vertice?:string}} partes
 *   trechos GLSL: `cor` muda diffuseColor, `normal` muda normal, `brilho` soma em outgoingLight;
 *   `folhagem` deixa a luz atravessar
 */
export function criarMaterial(parametros, partes) {
  const material = new MeshLambertMaterial({ ...parametros, fog: false });
  material.customProgramCacheKey = () => partes.nome;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, AR, partes.uniforms);
    let v = shader.vertexShader;
    let f = shader.fragmentShader;
    v = trocar(v, '#include <common>', `#include <common>
      varying vec3 vMundo; varying vec3 vNormalMundo; varying vec3 vLocal;
      uniform float uVento, uAtracao;
      uniform vec3 uParaLuz;
      ${partes.atributos ?? ''}`);
    v = trocar(v, '#include <begin_vertex>', `#include <begin_vertex>
      vLocal = position;
      ${partes.vertice ?? ''}
      ${partes.vento ? VENTO(partes.vento.forca, partes.vento.altura) : ''}
      ${partes.inclina ? INCLINA(partes.inclina.forca, partes.inclina.altura) : ''}`);
    v = trocar(v, '#include <project_vertex>', `#include <project_vertex>
      {
        ${POSICAO}
        vMundo = noMundo.xyz;
        vNormalMundo = inverseTransformDirection(transformedNormal, viewMatrix);
      }`);
    f = trocar(f, '#include <common>', `#include <common>
      varying vec3 vMundo; varying vec3 vNormalMundo; varying vec3 vLocal;
      ${GLSL_AR}
      ${partes.funcoes ?? ''}`);
    f = trocar(f, '#include <color_fragment>', `#include <color_fragment>\n{ ${partes.cor ?? ''} }`);
    if (partes.folhagem) {
      f = trocar(f, '#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);');
      f = trocar(f, '#include <lights_lambert_pars_fragment>', trocar(
        ShaderChunk.lights_lambert_pars_fragment,
        'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
        `float contra = saturate(dot(geometryViewDir, -directLight.direction));
         float dotNL = saturate(dot(geometryNormal, directLight.direction) * .6 + .4) * .75
           + ${numero(partes.folhagem)} * (${partes.soNaBorda
    // A copa é uma massa: a luz atravessa só onde ela acaba, contra o buraco negro.
    ? '.05 + contra * contra * contra * contra * (.12 + 1.1 * pow(1. - abs(dot(geometryNormal, geometryViewDir)), 1.5))'
    : '.18 + contra * contra * contra'});`,
      ));
    }
    f = trocar(f, '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>\n{ ${partes.normal ?? ''} }`);
    f = trocar(f, '#include <opaque_fragment>', `
      outgoingLight += diffuseColor.rgb * luzDasLampadas(vMundo, normalize(vNormalMundo));
      { ${partes.brilho ?? ''} }
      #include <opaque_fragment>
      gl_FragColor.rgb = ${partes.neblina ?? 'comNeblina(gl_FragColor.rgb, vMundo)'};`);
    shader.vertexShader = v;
    shader.fragmentShader = f;
  };
  return material;
}

/** A sombra de uma peça que balança tem de balançar junto. */
export function criarSombraComVento(map, vento, alphaTest) {
  const material = new MeshDepthMaterial({ map, alphaTest });
  material.customProgramCacheKey = () => `sombra-${vento.forca}-${vento.altura}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uVento = AR.uVento;
    shader.vertexShader = trocar(shader.vertexShader, '#include <common>',
      '#include <common>\nuniform float uVento;');
    shader.vertexShader = trocar(shader.vertexShader, '#include <begin_vertex>',
      `#include <begin_vertex>\n${VENTO(vento.forca, vento.altura)}`);
  };
  return material;
}

/** Inclina a normal pela variação da altura, em metros por metro, nos eixos do mundo. */
export const GLSL_RELEVO = /* glsl */ `
vec3 comRelevo(vec3 normalDaVista, vec3 variacao) {
  vec3 n = inverseTransformDirection(normalDaVista, viewMatrix);
  variacao -= n * dot(variacao, n);
  return normalize(mat3(viewMatrix) * (n - variacao));
}
`;

/** Longe, o recorte perde folhas nos mipmaps; isto devolve o volume. */
export const GLSL_RECORTE = /* glsl */ `
  vec2 passoUv = fwidth(vMapUv) * RECORTE_LADO;
  float nivel = max(0., log2(max(passoUv.x, passoUv.y)));
  diffuseColor.a *= 1. + nivel * RECORTE_VOLUME;
`;
