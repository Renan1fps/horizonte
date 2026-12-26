// O ponto que alguém marcou: um aro no chão e um fio de luz, na cor de quem apontou. O nome e a distância, que se
// veem através de tudo, são do hud; aqui é só o sinal no lugar. As quatro marcas saem numa chamada.
import {
  BufferAttribute, Color, CustomBlending, InstancedBufferAttribute, InstancedMesh, Matrix4, OneFactor, OneMinusSrcAlphaFactor,
  PlaneGeometry, ShaderMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../../shared/config.js';
import { altura } from '../../shared/terreno.js';
import { AR } from '../shaders/atmosfera.js';
import { CORES } from './traje.js';

const RAIO = { maquina: 1.7, nucleo: 1.5, cabana: 3.5, sifao: 1.1, batedor: 1.1 }; // m; o resto é pequeno
const RAIO_COMUM = 0.75;
const NO_CHAO = 0.9; // m: mais alta que isso, a marca 'chao' está num tronco ou numa pedra
const LARGURA = 0.05; // m, do fio
const ACIMA = 0.04;
const SOME_SEG = 0.8;
const CHEGA_SEG = 0.35;

/** Aro deitado e duas faixas de pé, em cruz. `fio` diz qual é qual. */
function geometria() {
  const partes = [new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), ...[0, Math.PI / 2].map((a) => new PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY(a))];
  partes.forEach((g, i) => g.setAttribute('fio', new BufferAttribute(new Float32Array(g.attributes.position.count).fill(i ? 1 : 0), 1)));
  const g = mergeGeometries(partes);
  for (const p of partes) p.dispose();
  return g;
}

/** @param {{scene: import('three').Scene}} opcoes */
export function criarMarcas({ scene }) {
  const g = geometria();
  const cor = new InstancedBufferAttribute(new Float32Array(CONFIG.maxJogadores * 4), 4); // rgb e força
  const medida = new InstancedBufferAttribute(new Float32Array(CONFIG.maxJogadores * 3), 3); // raio, alto e caimento do chão
  g.setAttribute('cor', cor);
  g.setAttribute('medida', medida);
  const malha = new InstancedMesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    side: 2, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec4 cor; attribute vec3 medida; attribute float fio;
      varying vec4 vCor; varying vec2 vP; varying float vFio;
      void main() {
        vCor = cor;
        vFio = fio;
        vec3 p = position;
        if (fio > .5) {
          vP = vec2(uv.x * 2. - 1., uv.y);
          float largo = ${LARGURA} * max(1., distance(instanceMatrix[3].xyz, cameraPosition) / 12.); // de longe não vira risco de um pixel
          p *= vec3(largo, medida.y, largo);
        } else {
          vP = position.xz;
          p.xz *= medida.x;
          p.y = p.z * medida.z;
        }
        gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vCor; varying vec2 vP; varying float vFio;
      void main() {
        float f;
        if (vFio > .5) f = (1. - vP.x * vP.x) * .7 * (1. - vP.y * .85);
        else {
          float r = length(vP);
          f = smoothstep(.76, .8, r) * (1. - smoothstep(.88, .92, r)) + .16 * smoothstep(.2, .8, r) * (1. - step(.8, r));
        }
        f *= vCor.a;
        if (f < .004) discard;
        gl_FragColor = vec4(vCor.rgb * 1.5 * f, f * .75);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), CONFIG.maxJogadores);
  malha.count = 0;
  malha.frustumCulled = false;
  malha.renderOrder = 22;
  scene.add(malha);

  const tintas = CORES.map((c) => new Color(c));
  const matriz = new Matrix4();
  const desde = new Map(); // de quem -> { chave, seg }: a marca nova chega fechando

  return {
    malha,
    /** @param {number} dt @param {import('../../shared/contratos.js').Visao} visao */
    atualizar(dt, { estado }) {
      const marcas = AR.uEngole.value === 0 ? estado.marcas ?? [] : [];
      for (const quem of desde.keys()) if (!marcas.some((m) => m.quem === quem)) desde.delete(quem);
      let n = 0;
      for (const m of marcas) {
        if (n === CONFIG.maxJogadores) break;
        if (m.tipo === 'chao' && m.y - altura(m.z) > NO_CHAO) continue; // lá em cima fica só o rótulo do hud
        const dono = estado.jogadores.find(({ id }) => id === m.quem);
        const antes = desde.get(m.quem);
        const nova = !antes || antes.tipo !== m.tipo || antes.alvo !== m.alvo || m.restaSeg > antes.resta + 0.5;
        const vida = { tipo: m.tipo, alvo: m.alvo, resta: m.restaSeg, seg: nova ? 0 : antes.seg + dt };
        desde.set(m.quem, vida);
        const chega = Math.max(0, 1 - vida.seg / CHEGA_SEG);
        const forca = Math.min(1, Math.max(0, m.restaSeg / SOME_SEG)) * (1 - chega * 0.5);
        const chao = altura(m.z);
        const { r, g: verde, b } = tintas[dono?.cor ?? 0];
        cor.setXYZW(n, r, verde, b, forca);
        medida.setXYZ(n, (RAIO[m.tipo] ?? RAIO_COMUM) * (1 + chega * chega * 1.5), Math.max(0.6, m.y - chao), altura(m.z + 0.5) - altura(m.z - 0.5));
        malha.setMatrixAt(n, matriz.makeTranslation(m.x, chao + ACIMA, m.z));
        n++;
      }
      malha.count = n;
      if (n > 0) cor.needsUpdate = medida.needsUpdate = malha.instanceMatrix.needsUpdate = true;
    },
    destruir() {
      scene.remove(malha);
      malha.dispose();
      g.dispose();
      malha.material.dispose();
    },
  };
}
