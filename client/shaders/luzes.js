// Raios de luz entre as copas e pólen no ar.
import { GLSL_AR } from './atmosfera.js';

/** Cada raio é um plano fino, deitado na direção da luz e virado para a câmera. */
export const RAIOS = {
  vertexShader: /* glsl */ `
    attribute vec4 raio; // x, z, largura, sorte
    varying vec2 vUv2; varying float vForca; varying vec3 vMundo;
    ${GLSL_AR}
    void main() {
      vec3 base = vec3(raio.x, alturaDoVale(raio.y) - .3, raio.y);
      float comprimento = 34.;
      vec3 meio = base + uParaLuz * comprimento * position.y;
      vec3 lado = normalize(cross(uParaLuz, cameraPosition - meio));
      vec3 pos = meio + lado * raio.z * (position.x - .5) * (1. + position.y * .5);
      vUv2 = position.xy;
      vMundo = pos;
      float perto = distance(cameraPosition.xz, meio.xz);
      float contra = max(dot(normalize(meio - cameraPosition), uParaLuz), 0.);
      vForca = mix(.38, 1., smoothstep(.15, .7, uParaLuz.y)) * smoothstep(7., 20., perto) * (1. - smoothstep(48., 80., perto)) * (.3 + .9 * contra * contra)
        * (.5 + .5 * sin(raio.w * 40. + uVento * .13));
      gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.);
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec2 vUv2; varying float vForca; varying vec3 vMundo;
    ${GLSL_AR}
    uniform float uQuanto;
    void main() {
      float borda = sin(vUv2.x * 3.14159);
      borda *= borda;
      float pontas = smoothstep(.02, .5, vUv2.y) * (1. - smoothstep(.5, 1., vUv2.y));
      float fios = .55 + .9 * texture2D(uRuido, vec2(vUv2.x * .35 + vMundo.x * .01, vUv2.y * .05 + uVento * .004)).g;
      gl_FragColor = vec4(uLuzCor * borda * borda * pontas * fios * vForca * uQuanto * .028, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export const POLEN = {
  vertexShader: /* glsl */ `
    attribute float sorte;
    varying float vLuz;
    ${GLSL_AR}
    uniform float uAndou, uEscala, uFolga;
    uniform vec3 uBuraco;
    void main() {
      vec3 lado = vec3(26., 12., 26.);
      vec3 p = position * lado;
      p += uAndou * vec3(.35 + sorte * .3, -.05 + .1 * sorte, -.5);
      p += .35 * vec3(sin(uAndou * .9 + sorte * 60.), sin(uAndou * .7 + sorte * 90.), cos(uAndou * .8 + sorte * 30.));
      p = mod(p - cameraPosition + lado * .5, lado) - lado * .5; // a caixa anda com a câmera
      vec3 dir = normalize(p);
      float d = length(p);
      float contra = max(dot(dir, uParaLuz), 0.);
      vLuz = (.015 + .7 * pow(contra, 4.)) * smoothstep(.6, 2., d) * (1. - smoothstep(8., 13., d));
      vLuz *= 1. - smoothstep(uFolga - .012, uFolga, dot(dir, uBuraco)); // nunca na frente do buraco negro
      vec4 v = viewMatrix * vec4(p + cameraPosition, 1.);
      gl_Position = projectionMatrix * v;
      gl_PointSize = clamp(uEscala * (.009 + .011 * sorte) / max(-v.z, .1), 1.5, 6.);
    }
  `,
  fragmentShader: /* glsl */ `
    varying float vLuz;
    uniform vec3 uLuzCor;
    void main() {
      float r = length(gl_PointCoord - .5) * 2.;
      float a = (1. - smoothstep(0., 1., r)) * vLuz;
      if (a < .004) discard;
      gl_FragColor = vec4(uLuzCor * .55, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

/** Folhas e, no Fundo, cinza: soltas do chão, voam na direção do buraco negro. */
export const FOLHAS_AO_VENTO = {
  vertexShader: /* glsl */ `
    attribute vec4 lugar; // onde começa, de 0 a 1, e a sorte
    varying vec2 vP; varying vec3 vMundo; varying float vSorte;
    ${GLSL_AR}
    uniform vec3 uDeriva;
    uniform float uTempo, uAtracao;
    void main() {
      vec3 lado = vec3(34., 13., 34.);
      vec3 p = lugar.xyz * lado + uDeriva * (.6 + .8 * lugar.w);
      p += .5 * vec3(sin(uTempo * 1.3 + lugar.w * 60.), sin(uTempo * 1.1 + lugar.x * 40.), cos(uTempo * 1.5 + lugar.y * 50.));
      p = mod(p - cameraPosition + lado * .5, lado) - lado * .5; // a caixa anda com a câmera
      float d = length(p);
      vec3 a = vec3(uTempo * (1.5 + 3. * lugar.w) + lugar.x * 6.3, uTempo * (1. + 2. * lugar.y) + lugar.z * 6.3, 0.);
      vec3 u = vec3(cos(a.x), sin(a.x) * .6, sin(a.x) * .8), v = normalize(cross(u, vec3(sin(a.y), cos(a.y), .3)));
      float tamanho = mix(.03, .075, lugar.y) * (1. - .55 * noFundo(p.z + cameraPosition.z));
      tamanho *= smoothstep(lugar.w * .75, lugar.w * .75 + .2, uAtracao) * smoothstep(1., 2.6, d) * (1. - smoothstep(13., 17., d));
      vec3 pos = p + cameraPosition + (normalize(u) * position.x * .55 + v * position.y) * tamanho;
      vP = position.xy; vMundo = pos; vSorte = lugar.w;
      gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.);
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec2 vP; varying vec3 vMundo; varying float vSorte;
    ${GLSL_AR}
    void main() {
      if (abs(vP.x) > 1. - vP.y * vP.y) discard; // folha: duas pontas e a barriga no meio
      vec3 dir = normalize(vMundo - cameraPosition);
      float contra = max(dot(dir, uParaLuz), 0.);
      vec3 cor = mix(vec3(.16, .085, .03), vec3(.3, .17, .05), vSorte);
      cor = mix(cor, vec3(.035, .03, .03), noFundo(vMundo.z));
      cor *= uNeblina * 1.2 + uLuzCor * (.07 + .3 * contra * contra * contra);
      gl_FragColor = vec4(comNeblina(cor, vMundo), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};
