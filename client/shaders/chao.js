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

/** Troncos e galhos. A casca é o ruído esticado na vertical. */
export const CASCA = {
  nome: 'casca',
  funcoes: /* glsl */ `
    ${GLSL_RELEVO}
    vec3 gVariacao; float gBrilho;
    float cascaEm(vec2 uv) {
      float fendas = 1. - abs(texture2D(uRuido, uv).g * 2. - 1.);
      return saturate(1.02 - pow(fendas, 4.) * .75) * .05 + texture2D(uRuido, uv * vec2(1.9, 4.)).g * .02;
    }
  `,
  cor: /* glsl */ `
    // vMapUv não existe sem mapa: a volta vem da normal, e a altura, do mundo.
    vec3 nm = normalize(vNormalMundo);
    vec3 pesos = pow(abs(vec3(nm.x, 0., nm.z)) + 1e-3, vec3(3.));
    pesos /= pesos.x + pesos.z;
    vec2 a = vec2(vMundo.z * .8, vMundo.y * .055), b = vec2(vMundo.x * .8 + .3, vMundo.y * .055);
    vec4 r = texture2D(uRuido, a) * pesos.x + texture2D(uRuido, b) * pesos.z;
    vec4 rr = texture2D(uRuido, a * vec2(1.9, 4.)) * pesos.x + texture2D(uRuido, b * vec2(1.9, 4.)) * pesos.z;
    float fendas = 1. - abs(r.g * 2. - 1.);
    float casca = saturate(1.02 - pow(fendas, 4.) * .75) * (.45 + rr.g * .5 + rr.b * .45);
    float crista = naCrista(vMundo.z), fundo = noFundo(vMundo.z);
    float acima = vMundo.y - alturaDoVale(vMundo.z);
    vec3 c = mix(vec3(.05, .036, .026), vec3(.21, .16, .115), casca);
    c = mix(c, c * vec3(1.3, 1.12, .9), crista);
    vec4 m = texture2D(uRuido, vMundo.xz * .11 + vMundo.y * .06);
    float musgo = smoothstep(.5, .66, m.a + .22 * exp(-max(acima, 0.) * .5) - .04) * (1. - crista * .7);
    c = mix(c, vec3(.06, .085, .022) * (.5 + rr.a), musgo * .8);
    c = mix(c, vec3(.02, .019, .02) * (.4 + casca), fundo * .92);
    c *= mix(.45, 1., smoothstep(-.1, .7, acima)); // escurece no encontro com o chão
    diffuseColor.rgb = c;
    float e = max(.01, distance(vMundo, cameraPosition) * .0012);
    vec2 passo = vec2(e * .8, 0.);
    gVariacao = vec3((cascaEm(b + passo) - cascaEm(b)) * pesos.z, 0., (cascaEm(a + passo) - cascaEm(a)) * pesos.x) / e;
    gBrilho = fundo;
  `,
  normal: 'normal = comRelevo(normal, gVariacao);',
  brilho: /* glsl */ `
    vec3 olhar = normalize(vMundo - cameraPosition);
    vec3 n = inverseTransformDirection(normal, viewMatrix);
    float f = pow(1. - saturate(-dot(olhar, n)), 4.);
    outgoingLight += corDoAr(reflect(olhar, n)) * f * mix(.05, .3, gBrilho);
    float contra = max(dot(olhar, uParaLuz), 0.);
    outgoingLight += uLuzCor * f * (.004 + .035 * contra) * smoothstep(-.3, .6, dot(n, uParaLuz)) * (1. - gBrilho);
  `,
};
