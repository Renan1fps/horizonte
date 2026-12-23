// Chão, casca e rocha: cor e relevo por camada do vale.
import { GLSL_RELEVO } from './atmosfera.js';

export const CHAO = {
  nome: 'chao',
  funcoes: /* glsl */ `
    ${GLSL_RELEVO}
    uniform sampler2D uFolhas;
    float gMolhado;
    vec3 gVariacao;
    float cascalhoEm(vec2 p) {
      vec4 r = texture2D(uRuido, p * .71 + .13);
      return smoothstep(.45, .75, r.g) * .7 + r.b * .5;
    }
    float estriasEm(vec3 p) { return texture2D(uRuido, vec2(p.x * .02 + p.z * .02, p.y * .13)).a; }
    // Altura do que forra o chão. fundo e crista já resolvidos por quem chama.
    float relevoEm(vec2 p, float crista, float fundo) {
      return texture2D(uFolhas, p * .31).a * mix(mix(.03, .012, crista), .008, fundo)
        + cascalhoEm(p) * .035 * fundo;
    }
    vec3 ceuRefletido(vec3 d) {
      float alto = clamp(d.y, 0., 1.);
      vec3 c = mix(corDoAr(d), uZenite, smoothstep(0., .6, alto));
      float s = max(dot(d, uParaLuz), 0.);
      return c + uLuzCor * (pow(s, 90.) * 1.6 + pow(s, 900.) * 9.);
    }
  `,
  cor: /* glsl */ `
    vec2 p = vMundo.xz;
    float crista = naCrista(p.y), fundo = noFundo(p.y);
    vec4 r1 = texture2D(uRuido, p * .017), r2 = texture2D(uRuido, p * .093 + .37);
    vec4 fA = texture2D(uFolhas, p * .31), fB = texture2D(uFolhas, mat2(.8, -.6, .6, .8) * p * .19 + .4);
    vec4 folhas = mix(fA, fB, smoothstep(.42, .58, r2.r));
    float deitado = normalize(vNormalMundo).y;
    float parede = 1. - smoothstep(.62, .84, deitado + (r2.a - .5) * .25);
    float trilha = vColor.r * smoothstep(.25, .6, r2.a + vColor.r * .35);

    vec3 terra = mix(vec3(.10, .066, .04), vec3(.17, .115, .07), r2.g);
    vec3 mata = folhas.rgb * mix(vec3(.62, .52, .42), vec3(1.05, .8, .55), r1.g);
    float musgo = smoothstep(.5, .66, r1.a * .55 + r2.a * .45) * (1. - trilha);
    mata = mix(mata, vec3(.055, .085, .02) * (.6 + folhas.a * 1.6), musgo * .85);
    mata = mix(mata, terra * (.55 + folhas.a * .9), trilha * .7);

    float palha = texture2D(uRuido, p * vec2(1.7, .5)).b * .6 + texture2D(uRuido, p.yx * vec2(1.3, .6)).b * .4;
    vec3 seco = mix(vec3(.12, .085, .042), vec3(.235, .18, .09), r2.a) * (.25 + palha * .6 + folhas.a * 1.3);
    seco = mix(seco, vec3(.085, .09, .032) * (.5 + folhas.a * 1.2), smoothstep(.45, .62, r1.a) * .8);
    seco = mix(seco, terra * 1.15 * (.45 + r2.b * .5 + folhas.a * .7), trilha * .8);

    float poca = smoothstep(.4, .52, r1.a * .6 + r2.r * .4 + trilha * .05);
    float cascalho = cascalhoEm(p);
    vec3 preto = mix(vec3(.014, .013, .015), vec3(.06, .052, .048), r2.a * .5 + cascalho * .55) * (.5 + folhas.a * .9);
    preto = mix(preto, vec3(.006), poca);

    vec3 c = mix(mix(mata, seco, crista), preto, fundo);
    float estrias = estriasEm(vMundo);
    vec3 rocha = mix(vec3(.085, .088, .095), vec3(.23, .22, .21), estrias * .7 + r2.b * .4);
    rocha = mix(rocha, vec3(.07, .09, .03), smoothstep(.55, .7, r1.g) * .5 * (1. - fundo));
    rocha *= mix(1., .25, fundo);
    diffuseColor.rgb = mix(c, rocha, parede);

    gMolhado = fundo * mix(.09, 1., poca) * smoothstep(.9, .985, deitado);
    // O passo cresce com a distância, para o relevo sumir antes de cintilar.
    float e = max(.012, distance(vMundo, cameraPosition) * .0012);
    float h = relevoEm(p, crista, fundo);
    vec3 forrado = vec3(relevoEm(p + vec2(e, 0.), crista, fundo) - h, 0., relevoEm(p + vec2(0., e), crista, fundo) - h) / e;
    vec3 degraus = vec3(0., estriasEm(vMundo + vec3(0., .12, 0.)) - estrias, 0.) * 4.;
    gVariacao = mix(forrado * (1. - fundo * poca), degraus, parede);
  `,
  normal: 'normal = comRelevo(normal, gVariacao);',
  brilho: /* glsl */ `
    if (gMolhado > .01) {
      vec3 olhar = normalize(vMundo - cameraPosition);
      vec3 n = inverseTransformDirection(normal, viewMatrix);
      vec3 onda = vec3(texture2D(uRuido, vMundo.xz * .5 + uVento * .01).b - .5, 0.,
                       texture2D(uRuido, vMundo.zx * .5 - uVento * .012).b - .5);
      n = normalize(mix(n, vec3(0., 1., 0.) + onda * .03, smoothstep(.6, 1., gMolhado)));
      vec3 refl = reflect(olhar, n);
      refl.y = abs(refl.y);
      float fresnel = .03 + .97 * pow(1. - saturate(-dot(olhar, n)), 5.);
      outgoingLight += ceuRefletido(refl) * fresnel * gMolhado * .6;
    }
  `,
};

/**
 * Troncos e galhos. A casca é presa à própria peça: `vCasca` dá a volta em x e sobe em y, nas duas em número
 * de repetições da textura. A volta é sempre inteira, para não haver emenda.
 */
const casca = (nome, vertice) => ({
  nome,
  atributos: 'varying vec2 vCasca;',
  vertice,
  funcoes: /* glsl */ `
    varying vec2 vCasca;
    uniform sampler2D uCasca;
    float gFundo, gMusgo;
    float altoDaCasca(vec2 uv) { return texture2D(uCasca, uv).r + texture2D(uCasca, uv * vec2(3., 2.) + .37).r * .22; }
    vec3 comPlacas(vec3 pos, vec3 n, float quanto) {
      vec2 dx = dFdx(vCasca), dy = dFdy(vCasca);
      float h = altoDaCasca(vCasca);
      vec2 d = vec2(altoDaCasca(vCasca + dx) - h, altoDaCasca(vCasca + dy) - h) * quanto;
      vec3 sx = dFdx(pos), sy = dFdy(pos);
      vec3 r1 = cross(sy, n), r2 = cross(n, sx);
      float det = dot(sx, r1);
      return normalize(abs(det) * n - sign(det) * (d.x * r1 + d.y * r2));
    }
  `,
  cor: /* glsl */ `
    vec3 nm = normalize(vNormalMundo);
    vec4 k = texture2D(uCasca, vCasca), fina = texture2D(uCasca, vCasca * vec2(3., 2.) + .37);
    float crista = naCrista(vMundo.z);
    gFundo = noFundo(vMundo.z);
    float acima = vMundo.y - alturaDoVale(vMundo.z);
    float placa = k.r;
    vec3 c = mix(vec3(.042, .031, .023), mix(vec3(.15, .115, .085), vec3(.23, .185, .14), k.g), placa);
    c *= .72 + .3 * fina.r + .25 * (k.b - .5);
    c = mix(c, c * vec3(1.25, 1.1, .9), crista);
    vec4 m = texture2D(uRuido, vMundo.xz * .11 + vMundo.y * .06), mf = texture2D(uRuido, vMundo.xy * .7 + vMundo.z * .7);
    // O musgo pega embaixo, no lado da sombra e por cima dos galhos.
    float pega = m.a + .2 * exp(-max(acima, 0.) * .35) + .1 * nm.y + .06 * dot(nm, -uParaLuz) + (mf.g - .5) * .3 + (placa - .5) * .1;
    gMusgo = smoothstep(.56, .68, pega) * (1. - crista * .75) * (1. - gFundo);
    c = mix(c, mix(vec3(.03, .045, .012), vec3(.095, .125, .035), mf.b * .6 + mf.g * .5), gMusgo * .85);
    // Líquen claro em manchas pequenas
    c = mix(c, vec3(.27, .29, .23), smoothstep(.66, .74, mf.a + (m.g - .5) * .5) * .4 * placa * (1. - gFundo) * (1. - gMusgo));
    c = mix(c, vec3(.02, .019, .02) * (.4 + placa), gFundo * .92);
    c *= mix(.45, 1., smoothstep(-.1, .7, acima)); // escurece no encontro com o chão
    diffuseColor.rgb = c;
  `,
  normal: `normal = comPlacas(-vViewPosition, normal, ${nome === 'casca' ? '.03' : '.012'} * (1. - .5 * gMusgo));`,
  brilho: /* glsl */ `
    vec3 olhar = normalize(vMundo - cameraPosition);
    vec3 n = normalize(vNormalMundo); // a borda usa a forma, não as placas: senão ela serrilha
    float f = pow(1. - saturate(-dot(olhar, n)), 4.);
    outgoingLight += corDoAr(reflect(olhar, n)) * f * mix(.02, .3, gFundo);
    float contra = max(dot(olhar, uParaLuz), 0.);
    outgoingLight += uLuzCor * f * (.003 + .012 * contra) * smoothstep(-.3, .6, dot(n, uParaLuz)) * (1. - gFundo);
  `,
});
/** No tronco, a volta e a altura dependem da escala de cada árvore. */
export const CASCA = casca('casca', /* glsl */ `
  {
    float raioDoTronco = length(instanceMatrix[0].xyz), altoDoTronco = length(instanceMatrix[1].xyz);
    vCasca = vec2(uv.x * max(1., floor(raioDoTronco * 2.6 + .5)), uv.y * altoDoTronco * .27 + instanceMatrix[3].x);
  }`);
/** No galho, a geometria já traz a volta e o comprimento. */
export const CASCA_DO_GALHO = casca('galho', 'vCasca = vec2(uv.x, uv.y * length(instanceMatrix[1].xyz) * .5 + instanceMatrix[3].x);');
