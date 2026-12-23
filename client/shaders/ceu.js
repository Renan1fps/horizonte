// Céu, buraco negro e montanhas.
import { GLSL_AR } from './atmosfera.js';

export const CEU = {
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = position;
      vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
      gl_Position = p.xyww; // sempre atrás de tudo
    }
  `,
  fragmentShader: /* glsl */ `
    #include <common>
    varying vec3 vDir;
    uniform float uRaio;   // raio aparente da sombra do buraco negro, em radianos
    uniform float uGiro;
    uniform vec3 uDisco;   // cor do disco
    ${GLSL_AR}

    float nuvem(vec2 p) {
      float n = texture2D(uRuido, p).a * .62 + texture2D(uRuido, p * 2.7 + .3).a * .27
        + texture2D(uRuido, p * 7.3 + .7).a * .11;
      return n;
    }

    // Disco visto quase de lado, em (x, y) medidos em raios do buraco.
    float disco(vec2 q, float r) {
      float risco = textureLod(uRuido, vec2(r * .21, atan(q.y, q.x) / 6.2832 + uGiro / max(r, 1.) * .3), 0.).g; // sem mipmap: a volta do ângulo riscaria o céu
      float borda = smoothstep(1.35, 1.75, r) * (1. - smoothstep(2.6, 5.2, r));
      return borda * (.35 + 1.3 * risco) * 2.6 / r;
    }

    void main() {
      vec3 d = normalize(vDir);
      vec3 eixoX = normalize(cross(vec3(0., 1., 0.), uParaLuz));
      vec3 eixoY = cross(uParaLuz, eixoX);
      float frente = dot(d, uParaLuz);
      vec2 p = vec2(dot(d, eixoX), dot(d, eixoY)) / max(frente, .05) / tan(uRaio);
      float r = frente > .05 ? length(p) : 1e3;

      // A gravidade entorta o que está atrás.
      vec3 dc = normalize(d - (eixoX * p.x + eixoY * p.y) * tan(uRaio) * min(1.6 / max(r * r, .2), 3.) * step(r, 40.));
      float alto = max(dc.y, 0.);

      vec3 fundo = mix(corDoAr(d) * .85, uZenite * (1. - .3 * uMirante), smoothstep(0., mix(.55, .4, uMirante), alto));
      float s = max(frente, 0.);
      fundo += uEspalha * .14 * pow(s, 8.);

      vec2 plano = dc.xz / (alto + .16);
      vec2 anda = vec2(.35, -1.) * uNuvens;
      float n = nuvem(plano * .055 + anda * .01);
      float n2 = nuvem(plano * .055 + anda * .01 + uParaLuz.xz * .02 + .004);
      float cobre = smoothstep(.42, .64, n);
      float lado = clamp((n - n2) * 7. + .5, 0., 1.); // o lado voltado para a luz é claro
      vec3 nuvemCor = mix(uZenite * .55 + uNeblina * .16, uNeblina * .75 + uEspalha * .3 * mix(1., .25 + .75 * s * s, uMirante), lado);
      nuvemCor += uLuzCor * (.1 * pow(s, 10.) + .09 * uClarao * s * s * lado) * (1. - cobre * .6);
      vec3 cor = mix(fundo, nuvemCor, cobre * .85 * smoothstep(.0, .12, alto));

      // O buraco negro.
      float vista = 1. - .55 * cobre * smoothstep(1.2, 5., r);
      vec2 q = mat2(.966, .259, -.259, .966) * p;
      vec2 chato = vec2(q.x, q.y / .16);
      float rd = length(chato);
      float dentro = 1. - smoothstep(.97, 1.03, r);
      float corre = 1. + .55 * clamp(-q.x / 3., -1., 1.); // um lado vem na nossa direção
      float arco = smoothstep(1.02, 1.12, r) * exp(-(r - 1.1) * 4.2) * (q.y > 0. ? 1. : .55);
      float anel = exp(-pow((r - 1.05) / .035, 2.));
      float faixa = disco(chato, rd) * (q.y > 0. ? 1. - dentro : 1.);
      // Na Mata fechada há neblina na frente dele: sem isto, ele vira pontos pretos entre as folhas.
      float encoberto = smoothstep(.4, .7, uFechado);
      cor *= mix(1., .015, dentro * (1. - encoberto));
      vec3 quente = mix(uDisco, vec3(1., .93, .8), .45);
      vec3 luz = uDisco * (arco * 6. + faixa * 2.4) * corre + quente * anel * 9. * corre;
      luz += uDisco * .5 * exp(-max(r - 1., 0.) * .5) * (1. - dentro);
      // Perto do buraco o céu escurece, para o disco se destacar.
      cor *= mix(1., .4, exp(-max(r - 1., 0.) * .8));
      cor += luz * vista * step(r, 60.);

      // Neblina baixa: na Mata cobre quase tudo.
      float veu = exp(-max(d.y, 0.) * mix(16., 5., uFechado));
      float some = clamp(veu * mix(.75, 1., uFechado), 0., 1.) * mix(1., .35, exp(-max(r - 1., 0.) * 1.3));
      cor = mix(cor, corDoAr(d), some);
      cor += claraoDoAlto(d) * (1. - dentro * (1. - encoberto));

      gl_FragColor = vec4(cor, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
    }
  `,
};

export const MONTANHAS = {
  nome: 'montanhas',
  funcoes: 'float gNada;',
  cor: /* glsl */ `
    vec3 n = normalize(vNormalMundo);
    vec4 a = texture2D(uRuido, vMundo.xz * .0011), b = texture2D(uRuido, vec2(vMundo.x + vMundo.z, vMundo.y * 1.7) * .0035);
    vec3 rocha = mix(vec3(.05, .06, .075), vec3(.2, .2, .21), b.a * .8 + a.b * .3);
    float mato = smoothstep(.62, .85, n.y + (a.a - .5) * .5) * (1. - smoothstep(120., 330., vMundo.y));
    rocha = mix(rocha, vec3(.035, .05, .03), mato);
    float neve = smoothstep(330., 520., vMundo.y + (b.a - .5) * 260.) * smoothstep(.38, .62, n.y + (b.g - .5) * .35);
    diffuseColor.rgb = mix(rocha, vec3(.55, .6, .68), neve);
  `,
  normal: /* glsl */ `
    vec4 g = texture2D(uRuido, vMundo.xz * .006) + texture2D(uRuido, vec2(vMundo.x - vMundo.z, vMundo.y * 1.4) * .008);
    normal = normalize(normal + (viewMatrix * vec4(g.g - 1., 0., g.b - 1., 0.)).xyz * .9);
  `,
  neblina: /* glsl */ `mix(gl_FragColor.rgb, mix(corDoAr(normalize(vMundo - cameraPosition)), uZenite * 1.5,
      (.5 - .35 * uFechado) * smoothstep(-.05, 0., normalize(vMundo - cameraPosition).y) * (1. - pow(max(dot(normalize(vMundo - cameraPosition), uParaLuz), 0.), 12.))),
    clamp(mix(.42, .93, uFechado) - .1 * uMirante + .5 * (1. - uMirante) * exp(-max(vMundo.y - 60., 0.) * .011)
      + .12 * smoothstep(700., 2600., distance(vMundo, cameraPosition)), 0., 1.));
    // Do mirante, o pé da encosta se desfaz na serra que está atrás, em vez de boiar no céu.
    gl_FragColor.a = mix(1., 1. - exp(-max(vMundo.y - 90., 0.) * .009), uMirante)`,
};

/** A serra vista do mirante: azulada, com nuvens baixas presas nas encostas. */
export const NA_SERRA = {
  nome: 'serra',
  funcoes: 'uniform float uSerra;',
  neblina: /* glsl */ `gl_FragColor.rgb;
    {
      vec3 dir = normalize(vMundo - cameraPosition);
      float contra = pow(max(dot(dir, uParaLuz), 0.), 12.);
      vec3 longe = mix(corDoAr(dir), uFrio * 1.35, .6 * (1. - contra));
      vec3 c = mix(gl_FragColor.rgb * .8, longe, .42 + .42 * smoothstep(1500., 3900., distance(vMundo, cameraPosition)));
      float giro = atan(dir.x, dir.z);
      vec2 p = vec2(giro * .55 + uNuvens * .0004, dir.y * 1.9);
      // Nuvens baixas em bancos: fundo reto e escuro, topo redondo e claro.
      vec2 larga = p * vec2(2.3, 2.6);
      float n = texture2D(uRuido, larga).a * .72 + texture2D(uRuido, larga * 2.9 + .4).a * .28;
      float acima = texture2D(uRuido, larga + vec2(0., .04)).a * .72 + texture2D(uRuido, larga * 2.9 + .4 + vec2(0., .1)).a * .28;
      float faixa = smoothstep(.02, .06, dir.y) * (1. - smoothstep(.1, .25, dir.y));
      float nuvem = smoothstep(.46, .6, n) * faixa;
      float topo = clamp(.45 + (n - acima) * 5., 0., 1.);
      vec3 clara = mix(uFrio * 1.1, uFrio * 1.45 + uNeblina * .5 + uEspalha * (.1 + .6 * contra), topo);
      c = mix(c, clara, nuvem * .8);
      c = mix(c, corDoAr(dir), 1. - smoothstep(-.06, .075, dir.y));
      c += claraoDoAlto(dir) * .75;
      gl_FragColor = vec4(c, uSerra);
    }`,
};
