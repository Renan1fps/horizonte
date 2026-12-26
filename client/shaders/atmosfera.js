// O ar do vale: neblina com luz espalhada, usada por tudo o que a T08 desenha.
import {
  Color, Matrix4, MeshDepthMaterial, MeshStandardMaterial, ShaderChunk, Vector2, Vector3, Vector4,
} from 'three';
import { CONFIG } from '../../shared/config.js';
import { INCLINACAO_MAXIMA } from './texturas.js';

/** O que se desenha por cima de tudo, sem passar pela curva de cor: os nomes dos amigos. */
export const CAMADA_LIVRE = 1;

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
  uDesfaz: { value: 0 }, // quanto o cenário já se desfez, de 0 a 1 (na Maré)
  uEngole: { value: 0 }, // da Maré ao resumo, de 0 a 1: quanto o buraco negro já engoliu
  uAgito: { value: 0 }, // quanto o que é leve treme; quase nada com a tecla B
  uVoo: { value: new Vector3() }, // o que a câmera já andou desde a Maré: quem cai junto anda igual
  uCorpo: { value: new Vector4(0, 0, 0, 0) }, // cada corpo tem o seu: x, y dos pés, z, e quanto já perdeu o chão
  uFirme: { value: 0 }, // 1 com a arma na altura do olho: a mira não pode entortar
  uVento: { value: 0 },
  uTempestade: { value: 0 }, // quanto a tempestade de poeira já chegou, de 0 a 1
  uNuvens: { value: 0 },
  uRuido: { value: null },
  uPasso: { value: 0 }, // o número do quadro: muda o grão que o antisserrilhado depois alisa
  // O quadro anterior, para o que só se sabe olhando a tela: R luz ambiente que chega, G sombra de contato,
  // B distância. A cor dele serve aos reflexos do chão molhado.
  uTelaAntes: { value: null },
  uCorAntes: { value: null },
  uVistaAntes: { value: new Matrix4() },
  uUsaTela: { value: new Vector2(0, 0) }, // x: oclusão e contato; y: reflexos
  // x, y, z e força das lâmpadas: duas torres do guincho, a cabine e o anel sob a nave.
  uLampadas: { value: [0, 1, 2, 3].map(() => new Vector4(0, -999, 0, 0)) },
};

const numero = (n) => n.toFixed(4);
const trechos = CONFIG.vale.perfil.slice(1).map(([z, y], i) => {
  const [zAntes, yAntes] = CONFIG.vale.perfil[i];
  return `y = mix(y, ${numero(y)}, clamp((z - ${numero(zAntes)}) / ${numero(z - zAntes)}, 0., 1.));`;
});

const ALTURA_DO_VALE = /* glsl */ `
float alturaDoVale(float z) {
  float y = ${numero(CONFIG.vale.perfil[0][1])};
  ${trechos.join('\n  ')}
  return y;
}`;

/** Do que o buraco negro puxa: muda quando e quanto a peça cede. */
export const CENARIO = 0;
export const VIVO = 1;
export const NA_MAO = 2;
export const ITEM = 3;

// Tudo no mundo. `p` é o ponto na própria peça, que não muda quando ela anda: a sorte de cada ponto sai dele.
// Antes da Maré só cede o que é leve; depois dela, tudo corre para o centro do buraco, o de longe primeiro, e
// como cada ponto parte numa hora as peças viram fios.
export const GLSL_PUXAR = /* glsl */ `
  uniform vec3 uBuraco;
  uniform float uEngole, uAgito, uFirme;
  uniform vec3 uVoo;
  uniform vec4 uCorpo;
  ${ALTURA_DO_VALE}
  float sorteDoPonto(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  vec4 puxar(vec3 w, vec3 p, vec3 base, float tipo) {
    vec3 onde = w;
    if (tipo > .5) {
      float t = uEngole * 10., cede;
      if (tipo < 1.5) {
        // Um corpo: os pés ficam, a cabeça vai. ${'`'}esticarCorpo${'`'}, em modelos/estica.js, é a mesma conta para um ponto só.
        vec3 r = w - uCorpo.xyz;
        float alto = clamp(r.y, 0., 4.);
        // Colado aos olhos, como no banco da nave, ele só treme: esticado, taparia a porta.
        float longe = mix(smoothstep(1.2, 3.5, distance(uCorpo.xyz + vec3(0., 1., 0.), cameraPosition)), 1., smoothstep(0., .1, uEngole));
        float quanto = (.75 * smoothstep(.15, 1., uDesfaz) + .8 * uCorpo.w) * longe + .55 * t;
        float fio = mix(1., .75 + .5 * sorteDoPonto(floor(vec3(p.x, 0., p.z) * 14.)), smoothstep(.1, .3, uEngole)); // tiras em pé, não cacos
        onde.xz = uCorpo.xz + r.xz * (1. - .4 * smoothstep(.3, 2., alto) * min(quanto, 1.));
        vec3 rumo = normalize(mix(vec3(0., 1., 0.) + uBuraco * .6, uBuraco, smoothstep(.1, .35, uEngole)));
        cede = alto * (.3 + .3 * alto) * quanto;
        onde += rumo * cede * fio;
        onde.x += sin(alto * 2.2 - uVento * 3.) * .13 * alto * min(quanto, 1.5);
        if (uEngole > 0.) {
          // Voa com a câmera; quem estava ao lado ou atrás é trazido para a frente dela.
          vec3 c = uCorpo.xyz + vec3(0., 1., 0.) + uVoo - cameraPosition;
          float frente = dot(c, uBuraco), vem = smoothstep(.2, 3., t);
          vec3 lado = c - uBuraco * frente;
          float fica = max(frente, 4. + 5. * sorteDoPonto(floor(uCorpo.xyz * 3.)));
          onde += uVoo + uBuraco * ((fica - frente) * vem - (1. - smoothstep(0., .8, alto)) * t * .3);
          onde += lado * (min(1., (1.1 + .25 * fica) / max(length(lado), .01)) - 1.) * vem;
        }
        cede = min(cede, .4);
      } else if (tipo < 2.5) {
        // Os cotovelos ficam; mãos e arma vão para o buraco. ${'`'}cederNaMao${'`'}, em modelos/estica.js, é a mesma conta.
        float cai = smoothstep(0., .15, uEngole);
        float s = smoothstep(-.4, -.02, p.y) * mix(.06 + .94 * clamp((.1 - p.z) / .75, 0., 1.), .35 + .65 * clamp((.42 - p.z) / 1.07, 0., 1.), cai);
        vec3 olhar = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        vec3 rumo = normalize(mix(olhar, uBuraco, mix(.45 * (1. - uFirme), 1., cai)));
        float fio = 1. + (sorteDoPonto(floor(p * 40.)) - .5) * .9 * smoothstep(.15, .4, uEngole);
        // Longe, a mão sumiria na perspectiva: ela engorda um pouco conforme vai.
        vec3 doOlho = w - cameraPosition;
        doOlho -= rumo * dot(doOlho, rumo);
        onde += doOlho * (pow(1. + s * .45 * t * t, .5) - 1.);
        float quanto = .5 * smoothstep(.15, 1., uDesfaz) * (1. - .65 * uFirme);
        onde += rumo * s * (quanto + .13 * t * t * fio);
        onde += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * sin(s * 7. - uVento * 5.) * s * s * (.12 * quanto + .09 * t) * (1. - uFirme);
        onde.y += cos(s * 6. - uVento * 4.) * s * s * .055 * t;
        cede = s * .05;
      } else {
        float acima = clamp(w.y - alturaDoVale(w.z), 0., 3.);
        cede = .07 + acima * .55;
        onde += normalize(uBuraco + vec3(0., .35, 0.)) * cede * (.7 + .6 * sorteDoPonto(floor(p * 9.))) * (uDesfaz * uDesfaz + 1.5 * uEngole);
        if (uEngole > 0.) onde += uVoo + vec3(0., .3 * t * t, 0.) + uBuraco * (.5 * t * t + acima * .36 * t * t);
      }
      onde += uAgito * cede * .3 * vec3(sin(uVento * 47. + p.y * 9.), sin(uVento * 39. + p.x * 11.), sin(uVento * 53. + p.z * 7.));
    }
    if (uEngole <= 0.) return vec4(onde, 0.);
    float frente = dot(base - cameraPosition, uBuraco);
    float sorte = mix(sorteDoPonto(floor((tipo > .5 && tipo < 1.5 ? uCorpo.xyz : base) * 2.)), sorteDoPonto(floor((tipo < .5 ? p : vec3(p.x, 0., p.z)) * 11.)), .4);
    float quando = tipo < .5 ? .08 + .28 * (1. - clamp(frente / 260., 0., 1.)) : tipo > 1.5 && tipo < 2.5 ? .4 : .42;
    quando += .12 * sorte;
    float a = clamp((uEngole - quando) / .28, 0., 1.);
    a *= a;
    vec3 centro = cameraPosition + uBuraco * 1500.;
    // Enrola enquanto cai.
    vec3 v = onde - centro;
    float g = a * (1. - a) * 2.4;
    v = v * cos(g) + cross(uBuraco, v) * sin(g) + uBuraco * dot(uBuraco, v) * (1. - cos(g));
    return vec4(centro + v * (1. - a * sqrt(a)), a);
  }
`;

// Depois dos ossos: leva `transformed` para onde o buraco puxou.
export const PUXAR = (tipo) => /* glsl */ `
  if (uEngole > 0. || (${numero(tipo)} > .5 && uDesfaz > .02)) {
    mat4 daPeca = modelMatrix;
    #ifdef USE_INSTANCING
      daPeca = modelMatrix * instanceMatrix;
    #endif
    vec3 estava = (daPeca * vec4(transformed, 1.)).xyz;
    #ifdef USE_INSTANCING
      vec3 daBase = daPeca[3].xyz;
    #else
      vec3 daBase = estava;
    #endif
    vec4 foi = puxar(estava, position, daBase, ${numero(tipo)});
    transformed += inverse(mat3(daPeca)) * (foi.xyz - estava);
    vFio = foi.w;
  }
`;

export const GLSL_AR = /* glsl */ `
uniform vec3 uParaLuz, uLuzCor, uNeblina, uEspalha, uZenite, uFrio;
uniform float uDensidade, uFechado, uVento, uNuvens, uClarao, uMirante, uTempestade;
uniform sampler2D uRuido;
uniform float uPasso;
uniform vec4 uLampadas[4];

// Grão que muda a cada quadro e não forma desenho.
float grao(vec2 p) { return fract(52.9829189 * fract(dot(p + 5.588238 * uPasso, vec2(.06711056, .00583715)))); }

vec3 luzDasLampadas(vec3 pos, vec3 n) {
  float soma = 0.;
  for (int i = 0; i < 4; i++) {
    vec3 v = uLampadas[i].xyz - pos;
    float d2 = dot(v, v);
    if (d2 > 200.) continue;
    float some = 1. - d2 / 200.;
    soma += uLampadas[i].w * (.25 + .75 * max(dot(n, v) / sqrt(d2 + .01), 0.)) * some * some / (1.6 + d2 * .4);
  }
  return vec3(1., .57, .27) * soma;
}
${ALTURA_DO_VALE}
float naCrista(float z) { return 1. - smoothstep(92., 128., z); }
float noFundo(float z) { return smoothstep(340., 385., z); }

vec3 corDoAr(vec3 dir) {
  float s = max(dot(dir, uParaLuz), 0.);
  float s2 = s * s, s8 = s2 * s2 * s2 * s2;
  // Só do lado da luz a neblina é dourada; de costas para ela, o ar devolve o frio do céu.
  vec3 naMata = mix(mix(uNeblina, uFrio * 1.4, .7), uNeblina, smoothstep(.15, .95, s)) + uEspalha * (.2 * s2 + .42 * s8 + .4 * s8 * s8 * s8 + .75 * uClarao * s2 * s);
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
  float densa = mix(1. + mancha * (.7 + 1.5 * uTempestade), .5, smoothstep(1., 24., acima));
  densa *= 1. + .25 * smoothstep(16., 62., cameraPosition.y - pos.y); // do mirante, o vale some na neblina
  float x = d * uDensidade * densa;
  // Do mirante, o ar é limpo por perto e só fecha ao longe, no mesmo lugar de antes.
  float cobre = 1. - exp(-x * x * mix(1., min(x * x / 3., 1.), uMirante));
  // No Fundo, o alto das paredes e dos picos passa da neblina: longe, ainda se vê a rocha, e não um recorte liso.
  cobre *= 1. - .55 * noFundo(cameraPosition.z) * smoothstep(6., 45., pos.y - 5.) * smoothstep(50., 140., d);
  return mix(cor, corDoAr(v / max(d, 1e-3)), cobre);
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
    float solta = (1. + 1.7 * uTempestade) * ${altura};
    transformed.x += uTempestade * ${numero(forca)} * 1.6 * ${altura}; // deita para o lado do vento
    transformed.x += ${numero(forca)} * solta * (sin(fase) + .45 * sin(fase * 2.7 + noMundo.y));
    transformed.z += ${numero(forca)} * .7 * solta * cos(fase * 1.3 + noMundo.y * .5);
  }
`;

// O buraco negro puxa a peça para ele, no mundo: `forca` é quanto a ponta anda, em alturas da peça.
const INCLINA = (forca, altura) => /* glsl */ `
  #ifdef USE_INSTANCING
  {
    mat3 m = mat3(instanceMatrix);
    float puxa = (uAtracao + 1.6 * uDesfaz * uDesfaz + 2.6 * pow(uDesfaz, 6.)) * ${numero(forca)} * ${altura} * length(m[1]) * (1. + .1 * sin(uVento * 2.1 + instanceMatrix[3].x * .4 + instanceMatrix[3].z * .3));
    vec3 paraLa = vec3(normalize(uParaLuz.xz), -.25).xzy * puxa;
    transformed += (paraLa * m) / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
  }
  #endif
`;

// Perto da Maré as árvores de fora do corredor, onde ninguém anda, são arrancadas: tombam, sobem e se esticam
// na direção do buraco negro. Tronco, galhos e folhas têm a mesma base, então vão juntos.
const SOLTA = /* glsl */ `
  #ifdef USE_INSTANCING
  if (uDesfaz > .02) {
    mat3 m = mat3(instanceMatrix);
    vec3 base = instanceMatrix[3].xyz;
    float sorte = fract(sin(dot(floor(base.xz * 8.), vec2(12.9898, 78.233))) * 43758.5453);
    float fora = max(smoothstep(${numero(CONFIG.vale.meiaLargura + 1)}, ${numero(CONFIG.vale.meiaLargura + 1.4)}, abs(base.x)), step(base.z, -3.));
    fora = max(fora, smoothstep(.0, .2, uEngole));
    float solta = smoothstep(.12 + sorte * .72, .4 + sorte * .72, uDesfaz) * fora;
    if (solta > 0.) {
      vec3 w = m * transformed;
      vec3 puxao = normalize(vec3(uParaLuz.x, max(uParaLuz.y, 0.) + .55, uParaLuz.z));
      vec3 eixo = normalize(cross(vec3(0., 1., 0.), puxao));
      float a = solta * (.5 + .7 * sorte) + .05 * solta * sin(uVento * .9 + sorte * 40.);
      w = w * cos(a) + cross(eixo, w) * sin(a) + eixo * dot(eixo, w) * (1. - cos(a));
      // Espaguete: comprida para o lado do puxão, fina nos outros.
      float ao = dot(w, puxao);
      w = (w - puxao * ao) * (1. - .35 * solta) + puxao * ao * (1. + 1.1 * solta * uDesfaz);
      w += puxao * solta * solta * (9. + 26. * sorte) * (.4 + uDesfaz);
      transformed = (w * m) / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
    }
  }
  #endif
`;

function trocar(codigo, de, para) {
  if (!codigo.includes(de)) throw new Error(`O shader do Three.js mudou: falta ${de}`);
  return codigo.replace(de, para);
}

// O que o material descobre antes da luz: `cor` muda estes três.
const SUPERFICIE = /* glsl */ `
  uniform float uAtracao, uDesfaz;
  uniform vec3 uBuraco;
  float gFio = .5;
  float gRugoso = .9, gMetal = 0., gFresta = 1., gEspelho = 1.;
  uniform sampler2D uTelaAntes, uCorAntes;
  uniform mat4 uVistaAntes;
  uniform vec2 uUsaTela;

  // x: luz ambiente que chega; y: sombra de contato. Lidos do quadro anterior, no mesmo ponto do mundo.
  vec2 vistoNaTela(vec3 pos) {
    if (uUsaTela.x < .5) return vec2(1.);
    vec4 c = uVistaAntes * vec4(pos, 1.);
    vec3 uv = c.xyw / vec3(c.w, c.w, 1.) * vec3(.5, .5, 1.) + vec3(.5, .5, 0.);
    if (c.w <= 0. || any(lessThan(uv.xy, vec2(0.))) || any(greaterThan(uv.xy, vec2(1.)))) return vec2(1.);
    vec4 t = textureLod(uTelaAntes, uv.xy, 0.);
    return mix(vec2(1.), t.rg, 1. - smoothstep(.03, .1, abs(t.b - c.w) / c.w));
  }

  // Reflexo do que está na tela: anda pelo raio até passar atrás de alguma coisa.
  vec4 reflexoNaTela(vec3 pos, vec3 dir) {
    if (uUsaTela.y < .5) return vec4(0.);
    float passo = .35 * (.6 + .8 * grao(gl_FragCoord.xy)), anda = passo, antes = 0.;
    for (int i = 0; i < 18; i++) {
      vec4 c = uVistaAntes * vec4(pos + dir * anda, 1.);
      vec2 uv = c.xy / c.w * .5 + .5;
      if (c.w <= 0. || any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) return vec4(0.);
      float falta = c.w - textureLod(uTelaAntes, uv, 0.).b;
      if (falta > 0. && falta < passo * 1.5 + .3) {
        float a = antes, b = anda;
        for (int k = 0; k < 4; k++) {
          float m = (a + b) * .5;
          vec4 cm = uVistaAntes * vec4(pos + dir * m, 1.);
          uv = cm.xy / cm.w * .5 + .5;
          if (cm.w > textureLod(uTelaAntes, uv, 0.).b) b = m; else a = m;
        }
        vec2 beira = smoothstep(vec2(0.), vec2(.08), uv) * smoothstep(vec2(0.), vec2(.08), 1. - uv);
        return vec4(min(textureLod(uCorAntes, uv, 0.).rgb, vec3(8.)), beira.x * beira.y);
      }
      antes = anda;
      passo *= 1.28;
      anda += passo;
    }
    return vec4(0.);
  }

  // O mapa do céu não sabe do vale: a copa tapa quase todo ele na Mata, e as paredes, parte no Fundo.
  vec3 ceuQueChega(vec3 pos) {
    float mata = (1. - naCrista(pos.z)) * (1. - noFundo(pos.z));
    float acima = pos.y - alturaDoVale(pos.z);
    vec3 sobCopa = mix(vec3(.62, .7, .5), vec3(1.), smoothstep(3., 21., acima));
    return mix(mix(vec3(1.), sobCopa, mata), vec3(.6), noFundo(pos.z));
  }
`;

const LUZ_QUE_CHEGA = /* glsl */ `
  {
    vec2 tela = vistoNaTela(vMundo);
    float ao = min(tela.x, gFresta);
    vec3 ceuAqui = ceuQueChega(vMundo);
    reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion(ao, diffuseColor.rgb) * ceuAqui;
    reflectedLight.indirectSpecular *= gEspelho * computeSpecularOcclusion(saturate(dot(geometryNormal, geometryViewDir)), ao, material.roughness);
    reflectedLight.directDiffuse *= tela.y;
    reflectedLight.indirectDiffuse *= 1. + (1.8 + 4. * (1. - ceuAqui.r)) * uAtracao; // no céu vermelho, o chão na sombra ainda mostra o caminho
    reflectedLight.directSpecular *= tela.y * gEspelho;
    // O reflexo do buraco negro na lama molhada satura aos poucos, sem virar um recorte branco.
    reflectedLight.directSpecular /= 1. + .4 * max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.g);
  }
`;

/**
 * MeshStandardMaterial com o ar do vale: luz do céu, reflexos, rugosidade e metal.
 * @param {object} parametros  do MeshStandardMaterial
 * @param {{nome:string, vento?:{forca:number, altura:string}, inclina?:{forca:number, altura:string}, solta?:boolean, folhagem?:number,
 *   cor?:string, normal?:string, brilho?:string, neblina?:string, reflexo?:string, funcoes?:string, atributos?:string, vertice?:string}} partes
 *   trechos GLSL: `cor` muda diffuseColor, gRugoso, gMetal, gFresta e gEspelho (o brilho que se perde entre
 *   os grãos de uma superfície áspera); `normal` muda normal; `reflexo` muda
 *   radiance, a luz que a superfície espelha; `brilho` soma em outgoingLight;
 *   `folhagem` deixa a luz atravessar
 */
export function criarMaterial(parametros, partes) {
  const material = new MeshStandardMaterial({ ...parametros, fog: false });
  material.customProgramCacheKey = () => partes.nome;
  const tipo = partes.puxa ?? CENARIO;
  material.userData.puxa = tipo;
  material.userData.corpo = partes.uniforms?.uCorpo;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, AR, partes.uniforms);
    let v = shader.vertexShader;
    let f = shader.fragmentShader;
    v = trocar(v, '#include <common>', `#include <common>
      varying vec3 vMundo; varying vec3 vNormalMundo; varying vec3 vLocal; varying float vVivo; varying float vFio;
      uniform float uVento, uAtracao, uDesfaz, uTempestade;
      uniform vec3 uParaLuz;
      ${GLSL_PUXAR}
      ${partes.atributos ?? ''}`);
    v = trocar(v, '#include <begin_vertex>', `#include <begin_vertex>
      vLocal = position;
      vFio = 0.;
      #ifdef USE_SKINNING
        vVivo = 1.;
      #else
        vVivo = 0.;
      #endif
      ${partes.vertice ?? ''}
      ${partes.vento ? VENTO(partes.vento.forca, partes.vento.altura) : ''}
      ${partes.inclina ? INCLINA(partes.inclina.forca, partes.inclina.altura) : ''}
      ${partes.solta ? SOLTA : ''}`);
    v = trocar(v, '#include <project_vertex>', `${PUXAR(tipo)}
      #include <project_vertex>
      {
        ${POSICAO}
        vMundo = noMundo.xyz;
        vNormalMundo = inverseTransformDirection(transformedNormal, viewMatrix);
      }`);
    f = trocar(f, '#include <common>', `#include <common>
      varying vec3 vMundo; varying vec3 vNormalMundo; varying vec3 vLocal; varying float vVivo; varying float vFio;
      ${GLSL_AR}
      ${SUPERFICIE}
      ${partes.funcoes ?? ''}`);
    f = trocar(f, '#include <color_fragment>', `#include <color_fragment>
      if (vFio > .02) {
        // Entre um fio e outro aparece o buraco: o recorte corre sempre para o centro dele.
        vec3 v = vMundo - cameraPosition, ex = normalize(cross(vec3(0., 1., 0.), uBuraco));
        float volta = atan(dot(v, cross(uBuraco, ex)), dot(v, ex)) / 6.2832;
        float fio = texture2D(uRuido, vec2(volta * 2., .3)).g * .5 + texture2D(uRuido, vec2(volta * 7., .7)).g * .5;
        if (fio < mix(.36, .69, smoothstep(.02, .4, vFio)) || vFio > .97) discard;
        gFio = fio;
      }\n{ ${partes.cor ?? ''} }`);
    f = trocar(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = saturate(gMetal);');
    f = trocar(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = saturate(gRugoso);');
    f = trocar(f, '#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      radiance *= ceuQueChega(vMundo);
      { ${partes.reflexo ?? ''} }`);
    f = trocar(f, '#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LUZ_QUE_CHEGA}`);
    if (partes.folhagem) {
      // Um nível mais nítido que o da distância: o antisserrilhado junta os quadros e a folha não vira mancha.
      f = trocar(f, '#include <map_fragment>', 'diffuseColor *= texture2D(map, vMapUv, -1.);');
      // A luz que atravessa a folha chega por trás, onde a conta do espelho não vale e estoura.
      f = trocar(f, '#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.directSpecular = vec3(0.);\nreflectedLight.indirectSpecular *= .5;');
      f = trocar(f, '#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
      f = trocar(f, '#include <lights_physical_pars_fragment>', trocar(
        ShaderChunk.lights_physical_pars_fragment,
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
      vec3 semAr = gl_FragColor.rgb;
      gl_FragColor.rgb = ${partes.neblina ?? 'comNeblina(gl_FragColor.rgb, vMundo)'};
      // Nos últimos minutos, tudo que tem ossos (máquinas e amigos) passa da neblina: corpo escuro, beira fria.
      if (vVivo > .5 && uDesfaz > .1) {
        float longe = smoothstep(6., 22., length(vMundo - cameraPosition));
        float beira = pow(1. - abs(dot(normalize(vNormalMundo), normalize(vMundo - cameraPosition))), 2.);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, semAr * mix(.5, 1., smoothstep(.5, 1.5, semAr.r)) + vec3(.03, .1, .17) * beira, .85 * longe * smoothstep(.1, .5, uDesfaz));
      }
      // Esticado, primeiro arde; depois a luz dele já não escapa.
      gl_FragColor.rgb = gl_FragColor.rgb * pow(1. - vFio, 3.) + mix(vec3(.5, .07, .015), vec3(2.6, 1.1, .34), smoothstep(.45, .85, gFio)) * vFio * pow(1. - vFio, 4.) * 1.5;`);
    shader.vertexShader = v;
    shader.fragmentShader = f;
  };
  return material;
}

/** A sombra de uma peça que balança, ou que se solta do chão, tem de ir junto. */
export function criarSombra({ map = null, vento = null, alphaTest = 0, solta = false }) {
  const material = new MeshDepthMaterial({ map, alphaTest });
  material.customProgramCacheKey = () => `sombra-${vento?.forca}-${vento?.altura}-${solta}`;
  material.onBeforeCompile = (shader) => {
    const { uVento, uDesfaz, uParaLuz, uBuraco, uEngole, uAgito, uFirme, uVoo, uCorpo } = AR;
    Object.assign(shader.uniforms, { uVento, uDesfaz, uParaLuz, uBuraco, uEngole, uAgito, uFirme, uVoo, uCorpo });
    shader.vertexShader = trocar(shader.vertexShader, '#include <common>',
      `#include <common>\nuniform float uVento, uDesfaz, uTempestade;\nuniform vec3 uParaLuz;\n${GLSL_PUXAR}`);
    shader.vertexShader = trocar(shader.vertexShader, '#include <begin_vertex>',
      `#include <begin_vertex>\n${vento ? VENTO(vento.forca, vento.altura) : ''}\n${solta ? SOLTA : ''}`);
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

/** Lê um mapa de relevo: inclinação do relevo nos eixos da textura, em metros por metro. */
export const GLSL_INCLINACAO = /* glsl */ `
vec2 inclinacao(vec4 mapa) { return (mapa.rg - .502) * ${(INCLINACAO_MAXIMA * 2).toFixed(1)}; }
`;

/**
 * Longe, o recorte perde folhas nos mipmaps; isto devolve o volume. A beira some em grão, e não num corte
 * seco: o antisserrilhado junta os quadros e ela fica macia.
 */
export const GLSL_RECORTE = /* glsl */ `
  vec2 passoUv = fwidth(vMapUv) * RECORTE_LADO;
  float nivel = max(0., log2(max(passoUv.x, passoUv.y)));
  diffuseColor.a *= 1. + nivel * RECORTE_VOLUME;
  // Carta de folhas vista de quina vira um risco: ela some antes.
  vec3 daCarta = normalize(cross(dFdx(vMundo), dFdy(vMundo)));
  diffuseColor.a *= smoothstep(.04, .22, abs(dot(daCarta, normalize(vMundo - cameraPosition))));
  float beiraDaFolha = max(fwidth(diffuseColor.a), .02);
  diffuseColor.a += (grao(gl_FragCoord.xy) - .5) * min(beiraDaFolha, .5);
`;
