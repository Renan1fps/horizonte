// Chão, casca e rocha: cor e relevo por camada do vale.
import { GLSL_INCLINACAO, GLSL_RELEVO } from './atmosfera.js';

/**
 * Rocha vista por três lados, sem esticar em parede nenhuma. `escala` em repetições por metro.
 * Uma cor calma por região e o detalhe no relevo: contraste de cor em manchas parece camuflagem.
 */
export const GLSL_ROCHA = /* glsl */ `
  uniform sampler2D uRocha, uRochaRelevo;
  struct Rocha { vec4 cor; vec3 variacao; float rugoso; float fresta; };
  Rocha rochaEm(vec3 p, vec3 n, float escala) {
    vec3 w = pow(abs(n), vec3(5.));
    w /= w.x + w.y + w.z;
    vec2 a = p.zy * escala, b = p.xz * escala + .37, c = p.xy * escala + .71;
    Rocha r;
    r.cor = texture2D(uRocha, a) * w.x + texture2D(uRocha, b) * w.y + texture2D(uRocha, c) * w.z;
    vec4 ra = texture2D(uRochaRelevo, a), rb = texture2D(uRochaRelevo, b), rc = texture2D(uRochaRelevo, c);
    vec2 ia = inclinacao(ra), ib = inclinacao(rb), ic = inclinacao(rc);
    r.variacao = vec3(0., ia.y, ia.x) * w.x + vec3(ib.x, 0., ib.y) * w.y + vec3(ic.x, ic.y, 0.) * w.z;
    vec4 media = ra * w.x + rb * w.y + rc * w.z;
    r.rugoso = media.b;
    r.fresta = media.a;
    return r;
  }
  vec3 corDaRocha(Rocha r, float regiao, float crista, float fundo) {
    vec3 clara = mix(vec3(.175, .172, .165), vec3(.235, .215, .185), crista);
    vec3 c = clara * mix(.82, 1.12, regiao) * mix(.82, 1.16, r.cor.g) * mix(.88, 1.06, r.cor.r);
    c *= 1. - .45 * r.cor.b;
    return c * mix(vec3(1.), vec3(.2, .19, .2), fundo);
  }
`;

export const BURACOS = 34; // no chão, de onde as placas saíram: um por placa de puxao.js

export const CHAO = {
  nome: 'chao',
  funcoes: /* glsl */ `
    uniform vec4 uBuracos[${BURACOS}]; // x, z, raio e quanto está aberto
    float gAberto, gParedeDele, gBeira;
    // O chão que falta: uma cova rasa, vista em perspectiva, com a beira comida.
    void verBuracos(vec3 pos) {
      gAberto = gParedeDele = gBeira = 0.;
      vec3 olhar = normalize(pos - cameraPosition);
      vec2 dentro = pos.xz + olhar.xz / max(-olhar.y, .22) * .7;
      float torto = (texture2D(uRuido, pos.xz * .19).g - .5) * .5 + (texture2D(uRuido, pos.xz * .9).a - .5) * .22;
      for (int i = 0; i < ${BURACOS}; i++) {
        vec4 b = uBuracos[i];
        if (b.w <= 0.) continue;
        float d = length(pos.xz - b.xy) / b.z + torto;
        if (d > 1.3) continue;
        float aberto = b.w * (1. - smoothstep(.94, .98, d));
        gBeira = max(gBeira, b.w * exp(-pow((d - .98) * 9., 2.)));
        if (aberto > gAberto) {
          gAberto = aberto;
          gParedeDele = smoothstep(.8, 1.05, length(dentro - b.xy) / b.z + torto);
        }
      }
    }
    ${GLSL_RELEVO}
    ${GLSL_INCLINACAO}
    ${GLSL_ROCHA}
    uniform sampler2D uFolhas, uFolhasRelevo, uTerra, uTerraRelevo;
    struct Forro { vec4 cor; vec2 inclina; float rugoso; float luz; };
    // A foto muda de lugar em manchas, e a troca segue a altura: a repetição não aparece nem na emenda.
    Forro forroEm(sampler2D cor, sampler2D relevo, vec2 uv, float mancha) {
      float k = mancha * 9., n = floor(k), f = fract(k);
      vec2 a = uv + sin(vec2(3., 7.) * n) * 3.7, b = uv + sin(vec2(3., 7.) * (n + 1.)) * 3.7;
      vec2 dx = dFdx(uv), dy = dFdy(uv);
      vec4 ca = textureGrad(cor, a, dx, dy), cb = textureGrad(cor, b, dx, dy);
      float t = smoothstep(.3, .7, f + (cb.a - ca.a) * .35);
      vec4 r = mix(textureGrad(relevo, a, dx, dy), textureGrad(relevo, b, dx, dy), t);
      return Forro(mix(ca, cb, t), inclinacao(r), r.b, r.a);
    }
    float gMolhado;
    vec3 gVariacao;
    float cascalhoEm(vec2 p) {
      vec4 r = texture2D(uRuido, p * .71 + .13);
      return smoothstep(.45, .75, r.g) * .7 + r.b * .5;
    }
  `,
  cor: /* glsl */ `
    vec2 p = vMundo.xz;
    float crista = naCrista(p.y), fundo = noFundo(p.y);
    vec4 r1 = texture2D(uRuido, p * .017), r2 = texture2D(uRuido, p * .093 + .37);
    float mancha = texture2D(uRuido, p * .021 + .61).r;
    Forro doLitter = forroEm(uFolhas, uFolhasRelevo, p * .42, mancha);
    Forro daTerra = forroEm(uTerra, uTerraRelevo, p * .45 + .3, mancha);
    vec4 folhas = doLitter.cor;
    folhas.rgb = mix(vec3(dot(folhas.rgb, vec3(.3, .6, .1))) * vec3(1.12, .98, .8), folhas.rgb, .62); // folha velha, sem o vermelho vivo
    float deitado = normalize(vNormalMundo).y;
    float parede = 1. - smoothstep(.62, .84, deitado + (r2.a - .5) * .25);
    float trilha = vColor.r * smoothstep(.25, .6, r2.a + vColor.r * .35);

    vec3 terra = mix(vec3(.10, .066, .04), vec3(.17, .115, .07), r2.g) * (.45 + 1.1 * daTerra.cor.a);
    // Folhas em montes, com terra, galhinhos e mato baixo aparecendo entre eles.
    float monte = smoothstep(.33, .52, r2.r * .5 + r1.g * .5 + (folhas.a - daTerra.cor.a) * .16) * (1. - trilha * .5);
    vec3 mata = mix(daTerra.cor.rgb * vec3(1.05, .92, .75), folhas.rgb * mix(vec3(.95, .74, .55), vec3(1.35, .98, .66), r1.g), monte);
    // No mirante a foto do mato seco domina, com folhas só onde o vento junta.
    monte *= 1. - .55 * crista;
    folhas.a = mix(daTerra.cor.a, folhas.a, monte);
    vec4 forro = vec4(0., 0., mix(daTerra.rugoso, doLitter.rugoso, monte), mix(daTerra.luz, doLitter.luz, monte));
    vec2 inclinaFolhas = mix(daTerra.inclina, doLitter.inclina, monte);
    float musgo = smoothstep(.5, .66, r1.a * .55 + r2.a * .45) * (1. - trilha);
    mata = mix(mata, vec3(.055, .085, .02) * (.4 + folhas.a * 1.8), musgo * .7);
    mata = mix(mata, terra * 1.25, trilha * .35) * mix(vec3(1.), vec3(2., 1.75, 1.45), 1. - musgo * .6) * (.45 + 1.05 * folhas.a) * (1. - .25 * trilha);

    float palha = texture2D(uRuido, p * vec2(1.7, .5)).b * .6 + texture2D(uRuido, p.yx * vec2(1.3, .6)).b * .4;
    vec3 seco = mix(vec3(.12, .085, .042), vec3(.235, .18, .09), r2.a) * (.25 + palha * .6 + folhas.a * 1.3);
    seco = mix(seco, mix(daTerra.cor.rgb * vec3(1.5, 1.3, .95), folhas.rgb * vec3(1.35, 1.05, .75), monte), .65);
    float verde = smoothstep(.38, .56, r1.a * .6 + r2.a * .4 + (daTerra.cor.a - .5) * .12);
    seco = mix(seco, vec3(.075, .105, .026) * (.3 + daTerra.cor.a * 1.7), verde * .8);
    seco = mix(seco, terra * 1.15 * (.45 + r2.b * .5 + folhas.a * .7), trilha * .8);

    float poca = smoothstep(.4, .52, r1.a * .6 + r2.r * .4 + trilha * .05);
    float cascalho = cascalhoEm(p);
    vec3 preto = mix(vec3(.014, .013, .015), vec3(.06, .052, .048), r2.a * .5 + cascalho * .55) * (.5 + folhas.a * .9);
    preto = mix(preto, vec3(.006), poca);

    vec3 c = mix(mix(mata, seco, crista), preto, fundo);
    vec3 nm = normalize(vNormalMundo);
    Rocha larga = rochaEm(vMundo, nm, .09), fina = rochaEm(vMundo, nm, .47);
    vec3 rocha = corDaRocha(larga, r1.g, crista, fundo) * mix(.8, 1.15, fina.cor.r);
    rocha = mix(rocha, vec3(.06, .08, .025), smoothstep(.5, .7, r1.a * .6 + nm.y * .35) * .75 * (1. - fundo) * (1. - crista * .6));
    diffuseColor.rgb = mix(c, rocha, parede);

    gMolhado = fundo * mix(.09, 1., poca) * smoothstep(.9, .985, deitado);
    vec4 pedrinha = texture2D(uRochaRelevo, p * .83);
    vec2 inclinaChao = inclinaFolhas * mix(mix(.62, .4, crista), .12, fundo) * (1. - trilha * .35)
      + inclinacao(pedrinha) * mix(mix(.06, .16 * (1. - .85 * verde), crista) + trilha * .2 * (1. - verde * crista), .4, fundo);
    vec3 forrado = vec3(inclinaChao.x, 0., inclinaChao.y) * (1. - fundo * poca);
    gVariacao = mix(forrado, (larga.variacao * .6 + fina.variacao * .25) * (1. - .3 * fundo), parede);
    // Folha seca é fosca, com um brilho de cera nas de cima; a terra batida é a mais fosca de todas.
    float rugosoDoChao = mix(mix(forro.b, .95, max(trilha * .7, musgo * .8)), mix(.62, .42, r2.a), fundo);
    rugosoDoChao = mix(rugosoDoChao, .04, gMolhado);
    gRugoso = mix(rugosoDoChao, mix(larga.rugoso, fina.rugoso, .5) - .06 * fundo, parede);
    gEspelho = mix(mix(.25, 1., fundo * smoothstep(.0, .5, gMolhado) * .7 + fundo * .3), .45, parede);
    gFresta = mix(mix(forro.a, 1., fundo * poca), larga.fresta * mix(1., fina.fresta, .6), parede);
  `,
  normal: /* glsl */ `
    if (gMolhado > .5) {
      gVariacao += vec3(texture2D(uRuido, vMundo.xz * .5 + uVento * .01).b - .5, 0.,
        texture2D(uRuido, vMundo.zx * .5 - uVento * .012).b - .5) * .035 * smoothstep(.5, 1., gMolhado);
    }
    normal = comRelevo(normal, gVariacao);`,
  // Perto da Maré o chão racha e a luz de dentro aparece: muito nas paredes, pouco na trilha.
  brilho: /* glsl */ `
    if (uDesfaz > .01) {
      verBuracos(vMundo);
      vec2 fundoDele = vMundo.xz + normalize(vMundo - cameraPosition).xz * .8;
      float brasa = smoothstep(.12, .5, 1. - texture2D(uRochaRelevo, fundoDele * .21).a);
      vec3 cova = mix(vec3(.012, .008, .008) + vec3(1.9, .4, .06) * brasa, vec3(.05, .026, .02) * (.5 + texture2D(uRocha, vMundo.xy * .4 + vMundo.z * .3).g), gParedeDele);
      outgoingLight = mix(outgoingLight, cova, gAberto) * (1. - .55 * gBeira * (1. - gAberto));
      vec2 q = vMundo.xz + vMundo.y * .6;
      vec4 g = texture2D(uRuido, q * .013);
      float veia = 1. - min(texture2D(uRochaRelevo, q * .06 + (g.rg - .5) * .15, -1.).a, .06 + texture2D(uRochaRelevo, q * .17 + .4, -.5).a);
      float abre = smoothstep(.62 - .5 * uDesfaz, .8 - .4 * uDesfaz, g.a + mix(.27, .3, smoothstep(26., 40., abs(vMundo.x)))) * uDesfaz * (1. - gAberto);
      float racha = smoothstep(.12, .34, veia) * abre;
      outgoingLight *= 1. - min(racha * 2., .9);
      outgoingLight += vec3(2.6, .62, .1) * smoothstep(.22, .46, veia) * abre * mix(.75, 1., smoothstep(26., 40., abs(vMundo.x))) * (.7 + .3 * sin(uVento * 2. + g.r * 20.));
    }`,
  reflexo: /* glsl */ `
    if (gMolhado > .25) {
      vec3 olhar = normalize(vMundo - cameraPosition);
      vec3 refl = reflect(olhar, inverseTransformDirection(normal, viewMatrix));
      refl.y = max(refl.y, .01);
      vec4 daTela = reflexoNaTela(vMundo + vec3(0., .03, 0.), normalize(refl));
      radiance = mix(radiance, daTela.rgb, daTela.a * smoothstep(.25, .6, gMolhado));
    }
  `,
};

/** Um pedaço do chão no ar: forro em cima, terra e pedra dos lados. Preso à peça, que gira. */
export const PLACA = {
  nome: 'placa-do-chao',
  funcoes: `${GLSL_INCLINACAO}${GLSL_ROCHA} uniform sampler2D uFolhas, uTerra;`,
  cor: /* glsl */ `
    vec3 lado = normalize(cross(dFdx(vLocal), dFdy(vLocal)));
    float crista = naCrista(vMundo.z), fundo = noFundo(vMundo.z);
    vec2 uv = vLocal.xz * .75;
    vec3 terra = texture2D(uTerra, uv).rgb, folhas = texture2D(uFolhas, uv).rgb;
    vec3 cima = mix(folhas * vec3(1.1, .85, .6), terra * vec3(1.5, 1.3, .95), .35 + .3 * crista);
    cima = mix(cima, vec3(.03, .027, .026), fundo);
    Rocha r = rochaEm(vLocal, lado, .5);
    vec3 corte = corDaRocha(r, .5, .3, fundo * .6) * mix(vec3(.42, .27, .17), vec3(.6, .5, .45), smoothstep(-.05, -.3, vLocal.y + (r.cor.g - .5) * .2));
    diffuseColor.rgb = mix(corte, cima, step(-.03, vLocal.y));
    gRugoso = .92;
    gEspelho = .4;`,
};

/** As pedras soltas: a mesma rocha das paredes, com musgo por cima e terra no pé. */
export const PEDRA = {
  nome: 'pedra',
  funcoes: CHAO.funcoes,
  cor: /* glsl */ `
    float crista = naCrista(vMundo.z), fundo = noFundo(vMundo.z);
    vec3 nm = normalize(vNormalMundo);
    vec4 r1 = texture2D(uRuido, vMundo.xz * .05), r2 = texture2D(uRuido, vMundo.xz * .43 + vMundo.y * .21);
    Rocha larga = rochaEm(vMundo, nm, .23), fina = rochaEm(vMundo, nm, 1.1);
    vec3 c = corDaRocha(larga, r1.a, crista, fundo) * mix(.85, 1.12, fina.cor.r);
    // Musgo: uma capa só, por cima e do lado da sombra, com a beira comida.
    float capa = nm.y * .75 + dot(nm, -uParaLuz) * .18 + (r2.a - .5) * .55 + (r1.g - .5) * .5 - larga.cor.b * .2;
    float musgo = smoothstep(.42, .62, capa) * (1. - fundo) * mix(1., .22, crista);
    c = mix(c, mix(vec3(.035, .05, .014), vec3(.085, .11, .03), r2.b), musgo);
    // Líquen em pintas pequenas, só na luz.
    c = mix(c, vec3(.33, .33, .26), smoothstep(.62, .68, r2.g) * smoothstep(.45, .6, r1.r) * .4 * (1. - musgo) * (1. - fundo));
    float acima = vMundo.y - alturaDoVale(vMundo.z);
    diffuseColor.rgb = c;
    gVariacao = (larga.variacao * .42 + fina.variacao * .2) * (1. - musgo * .6) + musgo * vec3(r2.b - .5, 0., r1.b - .5) * .7;
    gRugoso = mix(mix(larga.rugoso, fina.rugoso, .5) - .2 * fundo, .97, musgo);
    gFresta = larga.fresta * mix(1., fina.fresta, .6);
    gEspelho = .5;
  `,
  normal: 'normal = comRelevo(normal, gVariacao);',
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
    ${GLSL_INCLINACAO}
    uniform sampler2D uCasca, uCascaRelevo;
    float gFundo, gMusgo;
    vec3 comPlacas(vec3 pos, vec3 n, float quanto) {
      vec2 dx = dFdx(vCasca), dy = dFdy(vCasca);
      vec2 sobe = inclinacao(texture2D(uCascaRelevo, vCasca));
      vec2 d = vec2(dot(sobe, dx), dot(sobe, dy)) * quanto;
      vec3 sx = dFdx(pos), sy = dFdy(pos);
      vec3 r1 = cross(sy, n), r2 = cross(n, sx);
      float det = dot(sx, r1);
      return normalize(abs(det) * n - sign(det) * (d.x * r1 + d.y * r2));
    }
  `,
  cor: /* glsl */ `
    vec3 nm = normalize(vNormalMundo);
    vec4 k = texture2D(uCasca, vCasca);
    float crista = naCrista(vMundo.z);
    gFundo = noFundo(vMundo.z);
    float acima = vMundo.y - alturaDoVale(vMundo.z);
    float placa = k.a;
    vec3 c = k.rgb * vec3(2.9, 2.6, 2.25) * (.3 + 1.3 * placa);
    c = mix(c, c * vec3(1.25, 1.1, .9), crista);
    vec4 m = texture2D(uRuido, vMundo.xz * .11 + vMundo.y * .06), mf = texture2D(uRuido, vCasca * vec2(2., 4.) + .3); // presa ao tronco, para não esticar em faixas
    // O musgo pega embaixo, no lado da sombra e por cima dos galhos.
    float pega = m.a + .2 * exp(-max(acima, 0.) * .35) + .1 * nm.y + .06 * dot(nm, -uParaLuz) + (mf.g - .5) * .3 + (placa - .5) * .1;
    gMusgo = smoothstep(.56, .68, pega) * (1. - crista * .75) * (1. - gFundo);
    c = mix(c, mix(vec3(.03, .045, .012), vec3(.095, .125, .035), mf.b * .6 + mf.g * .5), gMusgo * .85);
    // Líquen claro em manchas pequenas
    c = mix(c, vec3(.27, .29, .23), smoothstep(.66, .74, mf.a + (m.g - .5) * .5) * .4 * placa * (1. - gFundo) * (1. - gMusgo));
    // Queimada: carvão nas frestas e cinza nas placas, mais clara do lado que o vento limpa.
    vec3 queimada = mix(vec3(.012, .011, .012), mix(vec3(.05, .046, .044), vec3(.2, .185, .17), m.g * .5 + mf.a * .5), placa * placa);
    c = mix(c, queimada, gFundo * .95);
    c *= mix(.45, 1., smoothstep(-.1, .7, acima)); // escurece no encontro com o chão
    diffuseColor.rgb = c;
    vec4 rel = texture2D(uCascaRelevo, vCasca);
    // Madeira queimada do Fundo brilha úmida; o musgo não brilha nada.
    gRugoso = mix(mix(rel.b, .97, gMusgo), rel.b * .62, gFundo);
    gFresta = rel.a;
    gEspelho = mix(.35, 1., gFundo);
  `,
  normal: `normal = comPlacas(-vViewPosition, normal, ${nome === 'casca' ? '1.1' : '.25'} * (1. - .5 * gMusgo));`,
});
/** No tronco, a volta e a altura dependem da escala de cada árvore. */
export const CASCA = casca('casca', /* glsl */ `
  {
    float raioDoTronco = length(instanceMatrix[0].xyz), altoDoTronco = length(instanceMatrix[1].xyz);
    vCasca = vec2(uv.x * max(1., floor(raioDoTronco * 1.7 + .5)), uv.y * altoDoTronco * .17 + instanceMatrix[3].x);
  }`);
/** No galho, a geometria já traz a volta e o comprimento. */
export const CASCA_DO_GALHO = casca('galho', 'vCasca = vec2(uv.x, uv.y * length(instanceMatrix[1].xyz) * .5 + instanceMatrix[3].x);');
