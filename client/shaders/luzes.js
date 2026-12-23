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
    uniform float uAndou, uEscala;
    void main() {
      vec3 lado = vec3(26., 12., 26.);
      vec3 p = position * lado;
      p += uAndou * vec3(.35 + sorte * .3, -.05 + .1 * sorte, -.5);
      p += .35 * vec3(sin(uAndou * .9 + sorte * 60.), sin(uAndou * .7 + sorte * 90.), cos(uAndou * .8 + sorte * 30.));
      p = mod(p - cameraPosition + lado * .5, lado) - lado * .5; // a caixa anda com a câmera
      vec3 dir = normalize(p);
      float d = length(p);
      float contra = max(dot(dir, uParaLuz), 0.);
      vLuz = (.06 + .8 * pow(contra, 4.)) * smoothstep(.6, 2., d) * (1. - smoothstep(8., 13., d));
      vLuz *= 1. - smoothstep(.978, .99, contra); // nunca na frente do buraco negro
      vec4 v = viewMatrix * vec4(p + cameraPosition, 1.);
      gl_Position = projectionMatrix * v;
      gl_PointSize = clamp(uEscala * (.010 + .012 * sorte) / max(-v.z, .1), 1., 6.);
    }
  `,
  fragmentShader: /* glsl */ `
    varying float vLuz;
    uniform vec3 uLuzCor;
    void main() {
      float r = length(gl_PointCoord - .5) * 2.;
      float a = (1. - smoothstep(.2, 1., r)) * vLuz;
      if (a < .004) discard;
      gl_FragColor = vec4(uLuzCor * .55, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};
