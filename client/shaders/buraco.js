// O buraco negro como uma câmera o veria: cada raio de luz é seguido na métrica de Schwarzschild, com o
// buraco de massa 1. A conta pesada vira uma tabela, feita uma vez; na placa, cada ponto só a consulta.
import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat } from 'three';

/** Raios que passam mais perto do que isto caem no buraco: é o tamanho da sombra. */
export const B_CRITICO = Math.sqrt(27);
const TABELA = { largura: 512, altura: 256, alcance: 8, passosPorLinha: 6 };

/** Da coluna da tabela, de 0 a 1, ao raio na tela em sombras. Os pontos se juntam na borda da sombra. */
const raioDaColuna = (c) => 1 + Math.sign(c - 0.5) * (2 * c - 1) ** 2 * TABELA.alcance;

/**
 * Pura. Segue um raio que chega à câmera passando a `b` do centro e anota 1/distância a cada ângulo, de 0
 * a 2π em volta do buraco. Quem cai fica em 0,5 (o horizonte); quem escapa, em 0.
 * @param {number} b @param {number} linhas @returns {Float32Array}
 */
export function seguirRaio(b, linhas, passosPorLinha = TABELA.passosPorLinha) {
  const saida = new Float32Array(linhas);
  const h = (Math.PI * 2) / (linhas - 1) / passosPorLinha;
  const curva = (u) => 3 * u * u - u;
  let u = 0;
  let v = 1 / b;
  let fim = null;
  for (let i = 1; i < linhas; i++) {
    for (let k = 0; k < passosPorLinha && fim === null; k++) {
      const [u1, v1] = [v, curva(u)];
      const [u2, v2] = [v + (h / 2) * v1, curva(u + (h / 2) * u1)];
      const [u3, v3] = [v + (h / 2) * v2, curva(u + (h / 2) * u2)];
      const [u4, v4] = [v + h * v3, curva(u + h * u3)];
      u += (h / 6) * (u1 + 2 * u2 + 2 * u3 + u4);
      v += (h / 6) * (v1 + 2 * v2 + 2 * v3 + v4);
      if (u >= 0.5) fim = 0.5;
      else if (u <= 0) fim = 0;
    }
    saida[i] = fim ?? u;
  }
  return saida;
}

export function texturaDosRaios() {
  const { largura, altura } = TABELA;
  const dados = new Uint16Array(largura * altura);
  for (let c = 0; c < largura; c++) {
    const raio = Math.max(raioDaColuna((c + 0.5) / largura), 0.01);
    const linha = seguirRaio(raio * B_CRITICO, altura);
    for (let l = 0; l < altura; l++) dados[l * largura + c] = DataUtils.toHalfFloat(linha[l]);
  }
  const textura = new DataTexture(dados, largura, altura, RedFormat, HalfFloatType);
  textura.minFilter = textura.magFilter = LinearFilter;
  textura.wrapS = textura.wrapT = ClampToEdgeWrapping;
  textura.needsUpdate = true;
  return textura;
}

/** Espera uRuido, uRaios, uGiro e uDisco. Tudo em (x, y, na direção de quem olha). */
export const GLSL_BURACO = /* glsl */ `
  uniform sampler2D uRaios;
  uniform float uGiro;   // volta de 0 a 1, e recomeça
  uniform vec3 uDisco;   // cor do gás longe do centro
  // O disco é visto 9° acima do plano dele e tombado 14° na tela.
  const vec3 EIXO = vec3(-.2389, .9582, .1564);
  const float DENTRO = 6., FORA = 19.;

  float raioEm(float r, float volta) { // 1 / distância do gás ao centro
    float c = .5 + .5 * sign(r - 1.) * sqrt(abs(r - 1.) / ${TABELA.alcance.toFixed(1)});
    return textureLod(uRaios, vec2(c, (volta / 6.283185 * ${TABELA.altura - 1}. + .5) / ${TABELA.altura}.), 0.).r;
  }

  // O gás de dentro gira mais depressa. Girar sem parar enrolaria os fios até virarem chiado, então
  // duas camadas se revezam: cada uma recomeça enquanto a outra está inteira.
  float fios(float dist, float volta, float nitidez) {
    float gira = .9 * pow(DENTRO / dist, 1.5), soma = 0.;
    for (int i = 0; i < 2; i++) {
      float f = fract(uGiro + float(i) * .5);
      vec2 uv = vec2(dist * .085 + float(i) * .37, volta - gira * (f - .5));
      float n = textureLod(uRuido, uv, 0.).g * .62
        + textureLod(uRuido, uv * vec2(3., 2.) + .31, 0.).g * .38 * nitidez + .19 * (1. - nitidez);
      soma += n * (1. - abs(2. * f - 1.));
    }
    return mix(.5, soma, .35 + .65 * nitidez);
  }

  // Cor já multiplicada pela opacidade, e opacidade, do gás que o raio cruza depois de andar "volta".
  vec4 gas(vec2 lado, float r, float volta) {
    float dist = 1. / max(raioEm(r, volta), .02);
    float passo = min(fwidth(dist), 6.);
    float borda = smoothstep(DENTRO - passo, DENTRO + .5 + passo, dist) * (1. - smoothstep(FORA * .5, FORA, dist));
    vec3 lugar = vec3(sin(volta) * lado, cos(volta));
    vec3 a1 = normalize(cross(EIXO, vec3(0., 0., 1.))), a2 = cross(EIXO, a1);
    float n = fios(dist, atan(dot(lugar, a2), dot(lugar, a1)) / 6.283185, 1. - smoothstep(.25, 2., passo));
    float fio = smoothstep(.22, .78, n);

    // Efeito Doppler e luz presa pela gravidade: o lado que vem é mais claro e mais branco.
    float vem = pow(dist, -1.5) * r * ${B_CRITICO.toFixed(4)} * (EIXO.x * lado.y - EIXO.y * lado.x);
    float g = sqrt(max(1. - 3. / dist, .02)) / max(1. - vem, .3);
    float quente = pow(DENTRO / dist, 1.7) * pow(g / .75, 2.4);
    vec3 cor = mix(uDisco * uDisco, uDisco, smoothstep(.02, .35, quente));
    cor = mix(cor, vec3(1., .84, .64), smoothstep(.5, 2.6, quente) * .85);
    float alfa = borda * mix(.3 + .7 * fio, 1., smoothstep(FORA * .55, DENTRO, dist) * .6);
    return vec4(cor * quente * (.35 + 1.5 * fio * fio) * 2.2 * alfa, alfa);
  }

  // Põe o buraco e o disco sobre o céu. p em raios da sombra; de dia o disco precisa de mais força.
  vec3 comBuraco(vec3 cor, vec2 p, float r, float forca) {
    vec2 lado = p / max(r, 1e-3);
    float volta = atan(EIXO.z, -dot(EIXO.xy, lado)); // onde o raio cruza o plano do disco
    vec4 perto = gas(lado, r, volta);
    vec4 atras = gas(lado, r, volta + 3.141593); // a face de baixo, vista por cima da curva
    float w = max(fwidth(r), .004);
    cor *= smoothstep(1. - w, 1. + w, r);
    cor = cor * (1. - atras.a) + atras.rgb * forca;
    // O anel de fótons: luz que deu mais de uma volta antes de escapar.
    float largo = max(w * .7, .008), claro = 1. + .7 * lado.x;
    cor += mix(uDisco, vec3(1., .92, .8), .6) * exp(-pow((r - 1.012) / largo, 2.)) * 2.4 * claro * (.008 / largo);
    return cor * (1. - perto.a) + perto.rgb * forca;
  }
`;
