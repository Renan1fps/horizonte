// O que se faz com a imagem pronta: oclusão, sombra de contato, luz no ar, antisserrilhado temporal,
// desfoque de movimento, bloom e a curva de cinema. Tudo em luz linear, até a última passada.
import { GLSL_AR, GLSL_PUXAR } from './atmosfera.js';

export const TELA_CHEIA = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }
`;

const DISTANCIA = /* glsl */ `
  uniform sampler2D uProfundidade;
  uniform vec2 uPertoLonge;
  uniform vec4 uLente; // P[0][0], P[1][1], P[2][0], P[2][1]
  float distanciaDe(float z) { return uPertoLonge.x * uPertoLonge.y / (uPertoLonge.y - z * (uPertoLonge.y - uPertoLonge.x)); }
  float distanciaEm(vec2 uv) { return distanciaDe(textureLod(uProfundidade, uv, 0.).r); }
  vec3 lugarEm(vec2 uv, float d) { return vec3((uv * 2. - 1. + uLente.zw) * d / uLente.xy, -d); }
`;

/** Meia resolução. R: luz do céu que chega ao ponto. G: sombra de contato. B: distância. */
export const OCLUSAO = /* glsl */ `
  varying vec2 vUv;
  ${DISTANCIA}
  uniform vec2 uPixel;
  uniform vec3 uLuzNaVista;
  uniform float uPasso, uContato;
  const float PI = 3.14159265, RAIO = 1.5;
  float grao(vec2 p) { return fract(52.9829189 * fract(dot(p + 5.588238 * uPasso, vec2(.06711056, .00583715)))); }
  void main() {
    float d = distanciaEm(vUv);
    if (d > 90.) { gl_FragColor = vec4(1., 1., d, 1.); return; }
    vec3 p = lugarEm(vUv, d);
    // A normal sai dos vizinhos mais próximos em distância, para não dobrar nas beiradas.
    vec2 ex = vec2(uPixel.x, 0.), ey = vec2(0., uPixel.y);
    vec3 e = lugarEm(vUv - ex, distanciaEm(vUv - ex)), w = lugarEm(vUv + ex, distanciaEm(vUv + ex));
    vec3 b = lugarEm(vUv - ey, distanciaEm(vUv - ey)), c = lugarEm(vUv + ey, distanciaEm(vUv + ey));
    vec3 dx = abs(e.z - p.z) < abs(w.z - p.z) ? p - e : w - p;
    vec3 dy = abs(b.z - p.z) < abs(c.z - p.z) ? p - b : c - p;
    vec3 n = normalize(cross(dx, dy));
    vec3 v = normalize(-p);
    p += n * d * .0015;

    float g1 = grao(gl_FragCoord.xy), g2 = grao(gl_FragCoord.yx + 17.3);
    vec2 raioUv = min(RAIO * uLente.xy * .5 / d, vec2(.16, .28));
    float soma = 0.;
    for (int i = 0; i < 2; i++) {
      float fi = (float(i) + g1) * PI * .5;
      vec3 dir = vec3(cos(fi), sin(fi), 0.);
      vec3 fora = dir - dot(dir, v) * v;
      vec3 eixo = normalize(cross(dir, v));
      vec3 np = n - eixo * dot(n, eixo);
      float tam = max(length(np), 1e-4);
      float gama = sign(dot(fora, np)) * acos(clamp(dot(np, v) / tam, -1., 1.));
      float corte[2];
      for (int s = 0; s < 2; s++) {
        float lado = s == 0 ? -1. : 1.;
        float baixo = cos(gama + lado * PI * .5);
        float alto = baixo;
        for (int j = 0; j < 5; j++) {
          float t = (float(j) + g2) / 5.;
          vec2 uv = vUv + dir.xy * lado * raioUv * t * t + dir.xy * lado * uPixel;
          if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) break;
          vec3 q = lugarEm(uv, distanciaEm(uv)) - p;
          float longe = length(q);
          float vale = clamp(1. - longe / RAIO, 0., 1.);
          alto = max(alto, mix(baixo, dot(q / longe, v), vale));
        }
        corte[s] = acos(clamp(alto, -1., 1.));
      }
      float h0 = gama + max(-corte[0] - gama, -PI * .5), h1 = gama + min(corte[1] - gama, PI * .5);
      soma += tam * .25 * (-cos(2. * h0 - gama) + cos(gama) + 2. * h0 * sin(gama) - cos(2. * h1 - gama) + cos(gama) + 2. * h1 * sin(gama));
    }
    float ao = clamp(soma * .5, 0., 1.);
    ao = mix(ao, 1., smoothstep(55., 90., d));

    // Sombra de contato: um raio curto até a luz, na própria imagem. Pega o que o mapa de sombra não vê.
    float contato = 1.;
    if (uContato > .5 && d < 45. && dot(n, uLuzNaVista) > .02) {
      float alcance = .28 + .012 * d;
      for (int i = 0; i < 12; i++) {
        vec3 q = p + uLuzNaVista * alcance * (float(i) + g1) / 12.;
        vec2 uv = ((q.xy * uLente.xy / -q.z) - uLente.zw) * .5 + .5;
        if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) break;
        float dentro = -q.z - distanciaEm(uv);
        if (dentro > .004 + .0012 * d && dentro < .12 + .01 * d) { contato = smoothstep(.4, 1., (float(i) + g1) / 12.) * .85; break; }
      }
      contato = mix(contato, 1., smoothstep(25., 45., d));
    }
    gl_FragColor = vec4(ao, contato, d, 1.);
  }
`;

/** Alisa o grão da oclusão sem passar de um objeto para outro. */
export const ALISAR = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uImagem;
  uniform vec2 uPixel;
  void main() {
    vec4 meio = textureLod(uImagem, vUv, 0.);
    vec2 soma = meio.rg;
    float pesos = 1.;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      if (x == 0 && y == 0) continue;
      vec4 c = textureLod(uImagem, vUv + vec2(x, y) * uPixel, 0.);
      float w = max(0., 1. - abs(c.b - meio.b) / (meio.b * .03 + .02)) * exp(-float(x * x + y * y) * .16);
      soma += c.rg * w;
      pesos += w;
    }
    gl_FragColor = vec4(soma / pesos, meio.b, 1.);
  }
`;

/** Meia resolução. Anda pelo ar até a primeira coisa e soma o que a luz alcança, lendo o mapa de sombra. */
export const VOLUME = /* glsl */ `
  varying vec2 vUv;
  ${DISTANCIA}
  ${GLSL_AR}
  uniform highp sampler2DShadow uSombra;
  uniform mat4 uParaSombra, uParaMundo;
  const int PASSOS = 18;
  const float ATE = 58.;
  void main() {
    float d = distanciaEm(vUv);
    vec3 raio = (uParaMundo * vec4(lugarEm(vUv, 1.), 0.)).xyz; // anda 1 m em distância da câmera
    float fim = min(d, ATE);
    float tamanho = length(raio);
    float g = grao(gl_FragCoord.xy);
    float soma = 0., resta = 1., antes = 0.;
    for (int i = 0; i < PASSOS; i++) {
      float t = (float(i) + g) / float(PASSOS);
      t = t * t * .6 + t * .4; // mais passos perto
      float z = t * fim;
      vec3 p = cameraPosition + raio * z;
      vec4 s = uParaSombra * vec4(p, 1.);
      s.xyz /= s.w;
      vec2 beira = abs(s.xy * 2. - 1.);
      float dentro = 1. - smoothstep(.85, 1., max(beira.x, beira.y));
      float luz = mix(.4, texture(uSombra, vec3(s.xy, s.z - .0008)), dentro);
      float acima = max(p.y - alturaDoVale(p.z), 0.);
      float fumo = .35 + 1.3 * textureLod(uRuido, p.xz * .021 + vec2(uVento * .006, p.y * .03 - uVento * .004), 0.).g;
      float densa = fumo * exp(-acima * .055) * (z - antes) * tamanho * .021;
      soma += luz * densa * resta;
      resta *= exp(-densa * .9);
      antes = z;
    }
    float c = dot(normalize(raio), uParaLuz);
    float frente = max(c, 0.);
    float fase = .22 + .9 * frente * frente * frente * frente; // a névoa espalha quase tudo para a frente
    gl_FragColor = vec4(soma * fase, 0., d, 1.);
  }
`;

/** Põe a luz do ar sobre a cena, respeitando as beiradas. */
export const COMPOR = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uImagem, uVolume;
  uniform vec2 uPixelDoVolume;
  uniform vec3 uLuzCor;
  uniform float uForca;
  ${DISTANCIA}
  void main() {
    float d = distanciaEm(vUv), soma = 0., pesos = 1e-4;
    for (int i = 0; i < 4; i++) {
      vec2 onde = vec2(i & 1, i >> 1) - .5;
      vec4 v = textureLod(uVolume, vUv + onde * uPixelDoVolume * 1.5, 0.);
      float w = 1. / (.02 + abs(min(v.b, 70.) - min(d, 70.)) / min(d, 70.));
      soma += v.r * w;
      pesos += w;
    }
    // O céu já traz o clarão dele, e o centro do buraco negro continua preto.
    float ceu = 1. - .9 * smoothstep(70., 260., d);
    gl_FragColor = vec4(textureLod(uImagem, vUv, 0.).rgb + uLuzCor * uForca * ceu * soma / pesos, 1.);
  }
`;

// Para onde o ponto andou desde o quadro anterior, em uv.
const VELOCIDADE = /* glsl */ `
  uniform sampler2D uMovidos;
  uniform mat4 uVolta; // da tela de agora para a de antes, só pela câmera
  vec2 velocidadeEm(vec2 uv, float z) {
    vec4 m = textureLod(uMovidos, uv, 0.);
    if (m.a > .5) return m.rg;
    vec4 antes = uVolta * vec4(vec3(uv, z) * 2. - 1., 1.);
    return uv - (antes.xy / antes.w * .5 + .5);
  }
`;

/** Só o que se mexe sozinho: máquina, amigos, arma, nave, cabine do guincho. */
export const MOVIDOS = {
  vertexShader: /* glsl */ `
    #include <common>
    #include <skinning_pars_vertex>
    uniform mat4 uMundoAntes, uTelaAgora, uTelaDeAntes;
    #ifdef USE_SKINNING
      uniform highp sampler2D uOssosAntes;
      mat4 ossoAntes(float i) {
        int lado = textureSize(uOssosAntes, 0).x, j = int(i) * 4, x = j % lado, y = j / lado;
        return mat4(texelFetch(uOssosAntes, ivec2(x, y), 0), texelFetch(uOssosAntes, ivec2(x + 1, y), 0),
          texelFetch(uOssosAntes, ivec2(x + 2, y), 0), texelFetch(uOssosAntes, ivec2(x + 3, y), 0));
      }
    #endif
    varying vec4 vAgora, vAntes;
    varying float vLonge;
    uniform float uVento, uDesfaz, uPuxa;
    ${GLSL_PUXAR}
    void main() {
      #include <skinbase_vertex>
      #include <begin_vertex>
      vec3 antes = transformed;
      #ifdef USE_SKINNING
        antes = (bindMatrixInverse * ossoAntes(skinIndex.x) * bindMatrix * vec4(position, 1.)).xyz; // peças rígidas: um osso só
      #endif
      #include <skinning_vertex>
      vec4 mundo = modelMatrix * vec4(transformed, 1.);
      vec4 mundoAntes = uMundoAntes * vec4(antes, 1.);
      if (uEngole > 0. || (uPuxa > .5 && uDesfaz > .02)) {
        vec3 foi = puxar(mundo.xyz, position, mundo.xyz, uPuxa).xyz;
        mundoAntes.xyz += foi - mundo.xyz;
        mundo.xyz = foi;
      }
      vAgora = uTelaAgora * mundo;
      vAntes = uTelaDeAntes * mundoAntes;
      vec4 vista = viewMatrix * mundo;
      vLonge = -vista.z;
      gl_Position = projectionMatrix * vista;
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec4 vAgora, vAntes;
    varying float vLonge;
    ${DISTANCIA}
    void main() {
      if (vLonge > distanciaDe(texelFetch(uProfundidade, ivec2(gl_FragCoord.xy), 0).r) * 1.004 + .002) discard;
      gl_FragColor = vec4((vAgora.xy / vAgora.w - vAntes.xy / vAntes.w) * .5, 0., 1.);
    }
  `,
};

/** Junta o quadro de agora com o passado, no lugar para onde cada ponto andou. */
export const TEMPORAL = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uImagem, uPassado;
  uniform vec2 uPixel;
  uniform float uRecomeca;
  ${DISTANCIA}
  ${VELOCIDADE}
  // O brilho pesa menos: um ponto aceso não pisca sozinho.
  vec3 guarda(vec3 c) { return c / (1. + max(c.r, max(c.g, c.b))); }
  vec3 solta(vec3 c) { return c / max(1. - max(c.r, max(c.g, c.b)), 1e-3); }
  vec3 paraY(vec3 c) { return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); }
  vec3 deY(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
  vec3 passadoEm(vec2 uv) { // Catmull-Rom em cinco leituras: não borra a cada quadro
    vec2 p = uv / uPixel, c = floor(p - .5) + .5, f = p - c;
    vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f);
    vec2 w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2;
    vec2 t0 = (c - 1.) * uPixel, t3 = (c + 2.) * uPixel, t12 = (c + w2 / w12) * uPixel;
    vec4 s = vec4(textureLod(uPassado, vec2(t12.x, t0.y), 0.).rgb, 1.) * (w12.x * w0.y)
      + vec4(textureLod(uPassado, vec2(t0.x, t12.y), 0.).rgb, 1.) * (w0.x * w12.y)
      + vec4(textureLod(uPassado, t12, 0.).rgb, 1.) * (w12.x * w12.y)
      + vec4(textureLod(uPassado, vec2(t3.x, t12.y), 0.).rgb, 1.) * (w3.x * w12.y)
      + vec4(textureLod(uPassado, vec2(t12.x, t3.y), 0.).rgb, 1.) * (w12.x * w3.y);
    return max(s.rgb / s.a, vec3(0.));
  }
  void main() {
    vec3 agora = vec3(0.), media = vec3(0.), quadrado = vec3(0.);
    float maisPerto = 1.;
    vec2 onde = vUv;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 uv = vUv + vec2(x, y) * uPixel;
      vec3 c = paraY(guarda(max(textureLod(uImagem, uv, 0.).rgb, vec3(0.))));
      if (x == 0 && y == 0) agora = c;
      media += c;
      quadrado += c * c;
      float z = textureLod(uProfundidade, uv, 0.).r;
      if (z < maisPerto) { maisPerto = z; onde = uv; }
    }
    vec2 anda = velocidadeEm(onde, maisPerto);
    vec2 antes = vUv - anda;
    if (uRecomeca > .5 || antes.x < 0. || antes.y < 0. || antes.x > 1. || antes.y > 1.) {
      gl_FragColor = vec4(solta(deY(agora)), 1.);
      return;
    }
    media /= 9.;
    vec3 folga = sqrt(max(quadrado / 9. - media * media, vec3(0.))) * 1.15 + 1e-4;
    vec3 passado = paraY(guarda(passadoEm(antes)));
    vec3 v = passado - media, u = abs(v / folga);
    float m = max(u.x, max(u.y, u.z));
    if (m > 1.) passado = media + v / m;
    float pressa = length(anda / uPixel);
    float peso = mix(.07, .16, clamp(pressa * .06, 0., 1.));
    gl_FragColor = vec4(solta(max(deY(mix(passado, agora, peso)), vec3(0.))), 1.);
  }
`;

/** Obturador de 180°: a imagem escorre pela metade do caminho que cada ponto andou. */
export const DESFOQUE = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uImagem;
  uniform vec2 uPixel;
  uniform float uObturador, uPasso;
  ${DISTANCIA}
  ${VELOCIDADE}
  void main() {
    vec3 cor = textureLod(uImagem, vUv, 0.).rgb;
    float z = textureLod(uProfundidade, vUv, 0.).r;
    vec2 v = velocidadeEm(vUv, z) * uObturador;
    float px = length(v / uPixel);
    if (px < 1.) { gl_FragColor = vec4(cor, 1.); return; }
    v *= min(1., 34. / px);
    float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uPasso, vec2(.06711056, .00583715))));
    float d = distanciaDe(z), pesos = 1.;
    vec3 soma = cor;
    for (int i = 0; i < 9; i++) {
      vec2 uv = vUv + v * ((float(i) + g) / 9. - .5);
      if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) continue;
      // O que está bem na frente e parado, como a arma, não escorre sobre o fundo.
      float w = distanciaEm(uv) < d * .6 ? .03 : 1.;
      soma += textureLod(uImagem, uv, 0.).rgb * w;
      pesos += w;
    }
    gl_FragColor = vec4(soma / pesos, 1.);
  }
`;

export const DESCER = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uImagem;
  uniform vec2 uPixel;
  uniform float uPrimeira;
  vec3 em(float x, float y) { return textureLod(uImagem, vUv + vec2(x, y) * uPixel, 0.).rgb; }
  float peso(vec3 c) { return uPrimeira > .5 ? 1. / (1. + max(c.r, max(c.g, c.b))) : 1.; }
  void main() {
    vec3 c = em(0., 0.);
    vec3 a1 = (em(-1., -1.) + em(1., -1.) + em(-1., 1.) + em(1., 1.)) * .25;
    vec3 a2 = (em(-2., -2.) + em(0., -2.) + em(-2., 0.) + c) * .25, a3 = (em(2., -2.) + em(0., -2.) + em(2., 0.) + c) * .25;
    vec3 a4 = (em(-2., 2.) + em(0., 2.) + em(-2., 0.) + c) * .25, a5 = (em(2., 2.) + em(0., 2.) + em(2., 0.) + c) * .25;
    float w1 = peso(a1) * .5, w2 = peso(a2) * .125, w3 = peso(a3) * .125, w4 = peso(a4) * .125, w5 = peso(a5) * .125;
    gl_FragColor = vec4((a1 * w1 + a2 * w2 + a3 * w3 + a4 * w4 + a5 * w5) / (w1 + w2 + w3 + w4 + w5), 1.);
  }
`;

export const SUBIR = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uImagem;
  uniform vec2 uPixel;
  uniform float uQuanto;
  void main() {
    vec3 s = vec3(0.);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
      s += textureLod(uImagem, vUv + vec2(x, y) * uPixel, 0.).rgb * float((2 - abs(x)) * (2 - abs(y)));
    gl_FragColor = vec4(s / 16., uQuanto);
  }
`;

/** Nitidez, bloom, exposição, curva de cinema, cor, vinheta e grão. Sai pronto para o monitor. */
export const SAIDA = /* glsl */ `
  varying vec2 vUv;
  ${DISTANCIA}
  uniform sampler2D uImagem, uBloom;
  uniform vec2 uPixel;
  uniform vec3 uBuracoNaTela; // onde está o centro dele, e quanto ele está à frente
  uniform float uQuantoBloom, uNitidez, uExposicao, uPasso, uEntorta, uTempo, uEngole, uPreto;

  float onda(float a) { return sin(a) * .5 + sin(a * 2.3 + 1.7) * .3 + sin(a * 4.1 + 4.) * .2; }
  // Em volta de um ponto as voltas são inteiras, ou apareceria uma emenda.
  float ondaEmVolta(float a, float t) { return sin(a * 6. + t) * .5 + sin(a * 14. + t * 2.3 + 1.7) * .3 + sin(a * 25. + t * 4.1 + 4.) * .2; }
  // Perto da Maré a imagem se estica em fios na direção do buraco negro e ondula. O meio da tela, onde se mira,
  // e a arma na mão ficam no lugar.
  vec2 entortar(vec2 uv) {
    vec2 tela = vec2(uPixel.y / uPixel.x, 1.);
    vec2 v = (uv - uBuracoNaTela.xy) * tela;
    float r = max(length(v), 1e-4), a = atan(v.y, v.x);
    float fio = .5 + .5 * ondaEmVolta(a, uTempo * .12);
    float puxa = (.03 + .13 * fio * fio) * smoothstep(.34, .95, r) * uBuracoNaTela.z;
    float corre = .012 * sin(r * 10. + uTempo * 1.7 + sin(a * 2.) * .8 + sin(a * 5. + 1.7) * .4) * smoothstep(.3, .7, r) * mix(.6, 1., uBuracoNaTela.z);
    vec2 anda = -v / r * min(r * puxa - corre, .075) / tela;
    anda += .005 * vec2(onda(uv.y * 7. + uTempo * .8), onda(uv.x * 6. - uTempo * .7));
    anda *= uEntorta * mix(smoothstep(.03, .3, length((uv - .5) * tela)), 1., smoothstep(.0, .3, uEngole));
    // Em volta da arma a força cai aos poucos, para o fundo não ter um degrau na beira dela.
    anda *= smoothstep(.12, .5, length((uv - vec2(.65, .17)) * vec2(1.4, 1.)));
    vec2 nova = clamp(uv + anda, uPixel, 1. - uPixel);
    float d = min(distanciaEm(uv), distanciaEm(nova)) + uEngole * 20.;
    return mix(uv, nova, smoothstep(1.1, 2.2, d));
  }
  vec3 curva(vec3 c) { // ACES de Stephen Hill, com a mesma exposição do Three.js
    c = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * (c * uExposicao / .6);
    c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .432951) + .238081);
    return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.);
  }
  float claro(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
  void main() {
    vec2 uv = uEntorta > .002 ? entortar(vUv) : vUv;
    vec3 c = textureLod(uImagem, uv, 0.).rgb;
    vec3 a = textureLod(uImagem, uv + vec2(uPixel.x, 0.), 0.).rgb, b = textureLod(uImagem, uv - vec2(uPixel.x, 0.), 0.).rgb;
    vec3 d = textureLod(uImagem, uv + vec2(0., uPixel.y), 0.).rgb, e = textureLod(uImagem, uv - vec2(0., uPixel.y), 0.).rgb;
    // A nitidez não passa do mais claro nem do mais escuro em volta: não cria halo.
    vec3 menor = min(c, min(min(a, b), min(d, e))), maior = max(c, max(max(a, b), max(d, e)));
    c = clamp(c + (c - (a + b + d + e) * .25) * uNitidez, menor, maior);
    // Onde a imagem anda, as cores se separam um pouco.
    vec2 anda = uv - vUv;
    if (uEntorta > .002) {
      c.r = mix(c.r, textureLod(uImagem, uv + anda * .03, 0.).r, .85);
      c.b = mix(c.b, textureLod(uImagem, uv - anda * .03, 0.).b, .85);
    }
    // Na queda, a luz escorre em fios para o centro.
    if (uEngole > .02) {
      vec2 v = (uBuracoNaTela.xy - uv) * uEntorta * uBuracoNaTela.z * .06 * smoothstep(.02, .4, uEngole) * (1. - .85 * smoothstep(.42, .6, uEngole));
      float g = fract(sin(dot(gl_FragCoord.xy + uPasso, vec2(12.9898, 78.233))) * 43758.5453);
      vec3 soma = c;
      for (int i = 0; i < 14; i++) soma += min(textureLod(uImagem, clamp(uv + v * (float(i) + g) / 14., uPixel, 1. - uPixel), 0.).rgb, vec3(6.));
      c = soma / 15.;
    }
    c = mix(c, textureLod(uBloom, uv, 0.).rgb, uQuantoBloom);
    vec2 longe = vUv - .5;
    c *= 1. - .3 * smoothstep(.25, .95, dot(longe, longe) * 1.7);
    c = curva(c);
    // Sombra um pouco fria, luz um pouco quente.
    float l = claro(c);
    c *= mix(vec3(.98, .998, 1.03), vec3(1.012, 1., .98), smoothstep(.02, .5, l));
    c = max(mix(vec3(claro(c)), c, 1.12), vec3(0.));
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
    float g = fract(sin(dot(gl_FragCoord.xy + uPasso * 1.37, vec2(12.9898, 78.233))) * 43758.5453) - .5;
    c += g * (1. / 255. + .012 * (1. - l) * smoothstep(0., .06, l));
    c *= 1. - uPreto;
    gl_FragColor = vec4(c, 1.);
  }
`;
