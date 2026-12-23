// Céu, buraco negro e montanhas.
import { GLSL_AR, GLSL_INCLINACAO, GLSL_RELEVO } from './atmosfera.js';
import { GLSL_BURACO } from './buraco.js';
import { GLSL_ROCHA } from './chao.js';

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
    uniform float uRaio;     // raio aparente da sombra do buraco negro, em radianos
    uniform float uAtracao;  // quanto ele puxa o planeta, de 0 a 1
    uniform float uEngole;   // na queda, de 0 a 1
    uniform float uEspiral;  // quanto as nuvens já caíram na direção dele
    uniform vec3 uBuraco;    // para onde fica o centro dele
    ${GLSL_AR}
    ${GLSL_BURACO}
    #ifdef PARA_A_LUZ
      uniform vec3 uChao; // a luz que o chão devolve, na metade de baixo do mapa que ilumina a cena
    #endif

    float nuvem(vec2 p) {
      float n = texture2D(uRuido, p).a * .62 + texture2D(uRuido, p * 2.7 + .3).a * .27
        + texture2D(uRuido, p * 7.3 + .7).a * .11;
      return n;
    }

    // Pontos fixos no céu; em volta do buraco a luz deles se curva em arcos.
    float estrelas(vec3 d) {
      vec2 p = vec2(atan(d.x, d.z) * 34., d.y * 38.);
      vec2 casa = floor(p);
      vec3 h = fract(sin(vec3(dot(casa, vec2(127.1, 311.7)), dot(casa, vec2(269.5, 183.3)), dot(casa, vec2(419.2, 371.9)))) * 43758.5453);
      vec2 longe = fract(p) - .2 - .6 * h.xy;
      vec2 w = clamp(vec2(length(dFdx(d)) + length(dFdy(d))) * 34. * .45, .02, .5);
      return step(.8, h.z) * (h.z - .75) * 4. * exp(-dot(longe / w, longe / w)) * step(w.x, .3);
    }

    void main() {
      vec3 d = normalize(vDir);
      vec3 eixoX = normalize(cross(vec3(0., 1., 0.), uBuraco));
      vec3 eixoY = cross(uBuraco, eixoX);
      float frente = dot(d, uBuraco);
      float abre = tan(uRaio);
      vec2 p = vec2(dot(d, eixoX), dot(d, eixoY)) / max(frente, .05) / abre;
      float r = frente > .05 ? length(p) : 1e3;
      float perto = 1. - smoothstep(20., 40., r);

      // A gravidade entorta o que está atrás.
      vec3 dc = normalize(d - (eixoX * p.x + eixoY * p.y) * abre * min(1.6 / max(r * r, .2), 3.) * perto);
      // E torce as nuvens em volta dele, cada vez mais.
      float torce = (uAtracao * 2.6 + uEngole * 3.) * exp(-r * abre * 1.7);
      vec2 pt = mat2(cos(torce), sin(torce), -sin(torce), cos(torce)) * p;
      vec3 dn = normalize(dc + (eixoX * (pt.x - p.x) + eixoY * (pt.y - p.y)) * abre * perto);
      float alto = max(dc.y, 0.);

      vec3 fundo = mix(corDoAr(d) * .85, uZenite * (1. - .3 * uMirante), smoothstep(0., mix(.55, .4, uMirante), alto));
      float s = max(dot(d, uParaLuz), 0.);
      fundo += uEspalha * .14 * pow(s, 8.);

      float altoN = max(dn.y, 0.);
      vec2 plano = dn.xz / (altoN + .16);
      vec2 anda = vec2(.35, -1.) * uNuvens;
      float n = nuvem(plano * .055 + anda * .01);
      float n2 = nuvem(plano * .055 + anda * .01 + uParaLuz.xz * .02 + .004);
      // Braços de nuvem que escorrem em espiral para dentro.
      float volta = atan(p.y, p.x) / 6.283185, fundoLog = log(max(r, .3));
      vec2 braco = vec2(volta * 2. + fundoLog * .55, fundoLog * .3 + uEspiral);
      float b1 = textureLod(uRuido, braco, 0.).a * .7 + textureLod(uRuido, braco * vec2(2., 3.) + .4, 0.).a * .3;
      float puxada = smoothstep(.12, .75, uAtracao) * exp(-r * abre * .9) * perto;
      n = mix(n, b1 * 1.04, puxada * .8);
      n2 = mix(n2, b1 * 1.04 - .03, puxada * .8);
      float cobre = smoothstep(.42, .64, n);
      float lado = clamp((n - n2) * 7. + .5, 0., 1.); // o lado voltado para a luz é claro
      vec3 nuvemCor = mix(uZenite * .55 + uNeblina * .16, uNeblina * .75 + uEspalha * .3 * mix(1., .25 + .75 * s * s, uMirante), lado);
      nuvemCor += uLuzCor * (.1 * pow(s, 10.) + .09 * uClarao * s * s * lado) * (1. - cobre * .6);
      vec3 cor = mix(fundo, nuvemCor, cobre * .85 * smoothstep(.0, .12, altoN));

      // Perto do buraco o céu escurece, para o disco se destacar, e as estrelas aparecem.
      float escuro = exp(-max(r - 1., 0.) * mix(1.05, .32, smoothstep(0., .4, uAtracao)));
      cor *= 1. - mix(.86, .95, smoothstep(0., .4, uAtracao)) * escuro;
      cor += vec3(1., .9, .82) * estrelas(dc) * (1. - cobre) * (.1 + uAtracao) * smoothstep(.1, .35, dc.y + uAtracao * .2) * perto;

      if (r < 8.5) {
        // Nuvens passam na frente das pontas do disco, não do centro.
        cor = mix(cor, comBuraco(cor, p, r, mix(1.7, 1., smoothstep(0., .4, uAtracao))), (1. - smoothstep(6., 8.5, r)) * (1. - .5 * cobre * smoothstep(1.4, 5., r)));
      }
      cor += uDisco * mix(.3, .045, smoothstep(0., .4, uAtracao)) * exp(-max(r - 1., 0.) * .4) * smoothstep(1., 3., r + uAtracao * 4.) * smoothstep(.97, 1.08, r) * perto; // clarão no ar

      // Neblina baixa. Na Mata ela cobre quase tudo, o buraco também: assim ele não vira pontos entre as folhas.
      float mata = smoothstep(.4, .7, uFechado);
      float veu = exp(-max(d.y, 0.) * mix(16., 5., uFechado));
      float some = clamp(veu * mix(.75, 1., uFechado), 0., 1.) * mix(1., .3, exp(-max(r - 1., 0.) * 1.3));
      some = max(some, smoothstep(.01, -.03, d.y)); // o que passa do horizonte some no ar
      some *= 1. - smoothstep(.04, .3, uEngole); // na queda não há mais chão nem ar na frente dele
      some = max(some, mata * mix(.85, .45, uAtracao) * perto);
      cor = mix(min(cor, vec3(mix(12., .5, mata))), corDoAr(d), some);
      cor += claraoDoAlto(d) * smoothstep(1., 6., r);

      #ifdef PARA_A_LUZ
        cor = mix(cor, uChao, smoothstep(.02, -.12, d.y));
      #endif
      gl_FragColor = vec4(cor, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export const MONTANHAS = {
  nome: 'montanhas',
  // Perto da Maré os picos se esticam para cima e tombam para o lado do buraco negro.
  vertice: /* glsl */ `
    if (uDesfaz > .01) {
      float alto = max(position.y + 40., 0.);
      vec2 rumo = normalize(uParaLuz.xz) * length(position.xz);
      float perto = exp(-2.2 * (1. - dot(normalize(position.xz), normalize(uParaLuz.xz))));
      float fio = .5 + .5 * sin(position.x * .013 + position.z * .009) * sin(position.x * .031 - position.z * .017 + 2.);
      float estica = uDesfaz * uDesfaz * perto * smoothstep(60., 420., alto);
      transformed.y += alto * estica * (.25 + 1.5 * fio * fio);
      transformed.xz += (rumo - position.xz) * estica * (.06 + .12 * fio);
    }`,
  funcoes: `${GLSL_RELEVO}${GLSL_INCLINACAO}${GLSL_ROCHA} vec3 gVariacao; float gBrasa;`,
  cor: /* glsl */ `
    vec3 n = normalize(vNormalMundo);
    // A montanha racha em brasa, depois se desmancha da crista para baixo.
    gBrasa = 0.;
    if (uDesfaz > .02) {
      vec2 aqui = vec2(vLocal.x + vLocal.z, vLocal.y * 1.6);
      float q = texture2D(uRuido, aqui * .0007).a * .8 + texture2D(uRuido, aqui * .0031 + .4).a * .2;
      float cai = smoothstep(.34, 1., uDesfaz);
      float falta = (q - .5) * .55 + 1.12 - vLocal.y / 900. - cai * .84;
      if (falta < 0.) discard;
      float racha = 1. - smoothstep(.0, .012, abs(texture2D(uRuido, aqui * .0013 + q * .12).a - .5));
      gBrasa = (1. - smoothstep(0., .018, falta)) * cai * .6
        + racha * smoothstep(.05, .5, uDesfaz) * smoothstep(.75, .2, falta) * .45;
    }
    vec4 a = texture2D(uRuido, vMundo.xz * .0011), b = texture2D(uRuido, vec2(vMundo.x + vMundo.z, vMundo.y * 1.7) * .0035);
    Rocha larga = rochaEm(vMundo, n, .0024), fina = rochaEm(vMundo, n, .011);
    gVariacao = larga.variacao * .5 + fina.variacao * .25;
    // Sulcos que descem a encosta: a água e a neve correm por eles.
    vec2 deLado = abs(n.x) > abs(n.z) ? vMundo.zy : vMundo.xy;
    vec2 desce = vec2(deLado.x * .0042 + (a.g - .5) * .9, deLado.y * .0011);
    float sulco = texture2D(uRuido, desce).a * .65 + texture2D(uRuido, desce * 2.7 + .3).a * .35;
    float aoLado = texture2D(uRuido, desce + vec2(.012, 0.)).a * .65 + texture2D(uRuido, desce * 2.7 + .3 + vec2(.0324, 0.)).a * .35;
    vec3 paraOLado = abs(n.x) > abs(n.z) ? vec3(0., 0., 1.) : vec3(1., 0., 0.);
    float empinado = 1. - smoothstep(.6, .92, n.y);
    gVariacao += paraOLado * (aoLado - sulco) * 7. * empinado;
    n = normalize(n - (gVariacao - n * dot(gVariacao, n)) * .3); // a neve assenta nos degraus, não na forma lisa
    gFresta = larga.fresta * mix(1., fina.fresta, .7) * mix(1., .55 + .9 * smoothstep(.3, .6, sulco), empinado);
    vec3 rocha = mix(vec3(.085, .09, .1), vec3(.21, .205, .2), larga.cor.r * .6 + b.a * .4) * mix(.75, 1.15, fina.cor.r) * .85;
    // Camadas de pedra, deitadas e um pouco tortas, que só aparecem na parede.
    float camada = texture2D(uRuido, vec2(vMundo.y * .0085 + a.r * 1.3 + (vMundo.x - vMundo.z) * .0004, .37)).r;
    rocha *= mix(1., mix(.62, 1.4, smoothstep(.36, .62, camada)), empinado);
    rocha = mix(rocha, rocha * vec3(1.22, 1., .8), smoothstep(.45, .65, a.b) * .7);
    // A mata sobe do pé da serra e se desfaz em pontas pelos sulcos.
    float mato = smoothstep(.42, .66, n.y + (a.a - .5) * .5) * (1. - smoothstep(130., 300., vMundo.y + (sulco - .5) * 420.));
    rocha = mix(rocha, vec3(.03, .046, .026) * (.6 + .9 * fina.cor.r), mato);
    float neve = smoothstep(300., 520., vMundo.y + (b.a - .5) * 260.) * smoothstep(.42, .6, n.y + (b.g - .5) * .3 + (.5 - sulco) * 1.1 * empinado) * (1. - .85 * uDesfaz); // a neve é a primeira a ir
    diffuseColor.rgb = mix(rocha, vec3(.62, .66, .72), neve);
    gVariacao *= 1. - .6 * neve;
    gRugoso = mix(.92, .6, neve);
  `,
  normal: 'normal = comRelevo(normal, gVariacao);',
  neblina: /* glsl */ `vec3(1.7, .36, .06) * gBrasa + mix(gl_FragColor.rgb, mix(corDoAr(normalize(vMundo - cameraPosition)), uZenite * 1.5,
      (.5 - .35 * uFechado) * smoothstep(60., 200., vMundo.y) * smoothstep(-.05, 0., normalize(vMundo - cameraPosition).y) * (1. - pow(max(dot(normalize(vMundo - cameraPosition), uParaLuz), 0.), 12.))),
    clamp(mix(.3, .86, smoothstep(.34, .72, uFechado)) - .05 * uMirante + .6 * exp(-max(vMundo.y - 10., 0.) * .018)
      + .16 * smoothstep(700., 2600., distance(vMundo, cameraPosition)), 0., 1.))`,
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
      vec3 c = mix(gl_FragColor.rgb * .85, longe, .16 + .5 * smoothstep(1400., 4000., distance(vMundo, cameraPosition)));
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
      c = mix(c, clara, nuvem * .6);
      c = mix(c, corDoAr(dir), 1. - smoothstep(-.06, .075, dir.y));
      c += claraoDoAlto(dir) * .75 + vec3(1.7, .36, .06) * gBrasa;
      gl_FragColor = vec4(c, uSerra);
    }`,
};
