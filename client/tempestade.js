// A tempestade de poeira: quanto dela já chegou, e o que voa com o vento, numa chamada só. O resto (o ar mais
// curto, a luz fechada e as copas sacudindo) sai de AR.uTempestade, em cena.js e shaders/atmosfera.js.
import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, ShaderMaterial, Vector3 } from 'three';
import { gerador } from '../shared/terreno.js';
import { AR, GLSL_AR } from './shaders/atmosfera.js';

const LENCOIS = 64; // bancos de poeira, largos e ralos
const CISCOS = 900; // folhas e areia, em risco
const NO_AVISO = 0.35;
const CHEGA_SEG = 2.5;
const PASSA_SEG = 5;
const VENTO = new Vector3(13, 0.3, 5.5); // m/s: atravessa o vale

/** Quanto falta de tempestade para o quadro seguinte, de 0 a 1. No aviso, ela já se anuncia. */
export function quantoVenta(antes, surpresa, dt) {
  const minha = surpresa?.tipo === 'tempestade' ? surpresa : null;
  const alvo = !minha ? 0 : minha.fase === 'agora' ? 1 : NO_AVISO * Math.min(1, Math.max(0, 1 - minha.restaSeg / 20));
  const passo = dt / (alvo > antes ? CHEGA_SEG : PASSA_SEG);
  return alvo > antes ? Math.min(alvo, antes + passo) : Math.max(alvo, antes - passo);
}

/** @param {{scene: import('three').Scene}} opcoes */
export function criarTempestade({ scene }) {
  const sorteio = gerador(83);
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const total = LENCOIS + CISCOS;
  g.setAttribute('lugar', new InstancedBufferAttribute(Float32Array.from({ length: total * 4 }, sorteio), 4));
  g.setAttribute('largo', new InstancedBufferAttribute(Float32Array.from({ length: total }, (_, i) => (i < LENCOIS ? 1 : 0)), 1));
  const uAndou = { value: new Vector3() };
  const malha = new Mesh(g, new ShaderMaterial({
    uniforms: { ...AR, uAndou, uRumo: { value: VENTO.clone().normalize() } }, transparent: true, depthWrite: false, side: DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 lugar; attribute float largo;
      varying vec2 vP; varying vec3 vMundo; varying float vForca, vLargo, vSorte;
      ${GLSL_AR}
      uniform vec3 uAndou, uRumo;
      void main() {
        vec3 lado = mix(vec3(30., 12., 30.), vec3(56., 9., 56.), largo);
        vec3 p = lugar.xyz * lado + uAndou * mix(.75 + .6 * lugar.w, .55 + .2 * lugar.w, largo);
        p.y += (1. - largo) * .5 * sin(uVento * 2.3 + lugar.w * 50.);
        p = mod(p - cameraPosition + lado * .5, lado) - lado * .5; // a caixa anda com a câmera
        float d = length(p);
        vec3 olhar = p / max(d, .01);
        vec3 deLado = normalize(cross(olhar, uRumo) + vec3(0., .001, 0.));
        // Os ciscos rodam no próprio eixo e ficam compridos no rumo do vento; os lençóis são bancos deitados.
        float gira = uVento * (3. + 5. * lugar.w) + lugar.x * 40.;
        vec2 medida = mix(vec2(.06 + .3 * lugar.w * lugar.x, .006 + .02 * abs(sin(gira)) * (1. - lugar.w)), vec2(9., 2.6) * (.6 + .7 * lugar.w), largo);
        vec3 pos = p + cameraPosition;
        if (largo > .5) pos.y = alturaDoVale(pos.z) + .4 + 3.2 * lugar.y;
        pos += uRumo * position.x * medida.x + deLado * position.y * medida.y;
        vForca = uTempestade * mix(smoothstep(.8, 2.2, d) * (1. - smoothstep(11., 15., d)), smoothstep(5., 12., d) * (1. - smoothstep(20., 28., d)), largo);
        vP = position.xy; vMundo = pos; vLargo = largo; vSorte = lugar.w;
        gl_Position = vForca > .003 ? projectionMatrix * viewMatrix * vec4(pos, 1.) : vec4(0., 0., 2., 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying vec3 vMundo; varying float vForca, vLargo, vSorte;
      ${GLSL_AR}
      void main() {
        float s = max(dot(normalize(vMundo - cameraPosition), uParaLuz), 0.);
        vec3 poeira = uNeblina * mix(.8, 1.35, vSorte) + uEspalha * (.05 + .3 * s * s * s);
        vec3 cor; float a;
        if (vLargo > .5) {
          float nuvem = texture2D(uRuido, vP * vec2(.2, .1) + vec2(vSorte * 7. - uVento * .05, vSorte * 3.)).g;
          vec2 b = 1. - vP * vP;
          cor = poeira;
          a = .8 * b.x * b.y * smoothstep(.3, .7, nuvem);
        } else {
          if (abs(vP.y) > 1. - vP.x * vP.x) discard;
          cor = comNeblina(mix(vec3(.1, .055, .025), vec3(.3, .2, .1), vSorte) * (uNeblina * 1.6 + uLuzCor * .1), vMundo);
          a = .85;
        }
        gl_FragColor = vec4(cor, a * vForca);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  malha.name = 'tempestade';
  malha.frustumCulled = false;
  malha.renderOrder = 22;
  malha.visible = false;
  scene.add(malha);

  return {
    malha,
    /** @param {number} dt @param {object|null|undefined} surpresa  a de EstadoRapido @param {number} [parte]  quantos ciscos, de 0 a 1 */
    atualizar(dt, surpresa, parte = 1) {
      const forca = quantoVenta(AR.uTempestade.value, AR.uEngole.value > 0 ? null : surpresa, dt);
      AR.uTempestade.value = forca;
      malha.visible = forca > 0;
      g.instanceCount = LENCOIS + Math.round(CISCOS * parte);
      uAndou.value.addScaledVector(VENTO, dt * (0.4 + 0.6 * forca));
      return forca;
    },
    destruir() {
      scene.remove(malha);
      g.dispose();
      malha.material.dispose();
    },
  };
}
