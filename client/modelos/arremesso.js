// A isca antes de cair: na mão da pessoa, com o arco à vista, e voando para quem olha.
import {
  AdditiveBlending, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, Vector3, Euler,
} from 'three';
import { aparenciaPossivel } from '../aparencia.js';
import { arremessar } from '../../shared/arremesso.js';
import { altura } from '../../shared/terreno.js';
import { geometriaDaMaoComIsca } from './arma.js';
import { criarIsca } from './objetos.js';
import { aproximar, criarTinta } from './pecas.js';

const PONTOS = 26;
const PASSO_SEG = 1 / 30; // o de shared/arremesso.js
const NA_MAO = new Vector3(0.105, -0.088, -0.25);
const ESCALA = 0.4; // a mesma da arma: bem junto do olho, não atravessa os troncos
const RAIO_DA_ISCA = 0.13; // o do modelo
const RAIO_NA_MAO = 0.056;

export function criarArremesso({ scene }) {
  const geometria = criarIsca();
  const tinta = criarTinta('isca-na-mao', { claro: 0.2, detalhe: 4, neblina: 'gl_FragColor.rgb' });
  const luva = criarTinta('luva', { metal: 0.6, ferrugem: 0.85, claro: 0.22, detalhe: 5, relevo: 0.00038, neblina: 'gl_FragColor.rgb' });
  let veste = aparenciaPossivel();
  const mao = new Mesh(geometriaDaMaoComIsca(RAIO_NA_MAO, veste), luva);
  /** Só no primeiro estado que diz outra coisa: na descida a roupa não muda. */
  function vestir(aparencia) {
    const nova = aparenciaPossivel(aparencia);
    if (nova.corpo === veste.corpo && nova.cor === veste.cor) return;
    veste = nova;
    mao.geometry.dispose();
    mao.geometry = geometriaDaMaoComIsca(RAIO_NA_MAO, veste);
  }
  const bola = new Mesh(geometria, tinta);
  bola.scale.setScalar(RAIO_NA_MAO / RAIO_DA_ISCA);
  bola.position.y = -RAIO_NA_MAO;
  bola.frustumCulled = mao.frustumCulled = false;
  const naMao = new Group();
  naMao.add(mao, bola);
  naMao.visible = false;
  naMao.scale.setScalar(ESCALA);

  // O arco: contas de luz que afinam até o chão, e um aro onde ela vai parar.
  const luz = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: 'void main() { gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      void main() {
        gl_FragColor = vec4(vec3(2.2, .7, .12), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const contas = new InstancedMesh(new SphereGeometry(1, 8, 6), luz, PONTOS);
  const aro = new Mesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        float r = length(vP);
        float f = exp(-pow((r - .8) * 14., 2.)) + .25 * exp(-r * r * 30.);
        gl_FragColor = vec4(vec3(1.5, .62, .2) * f, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  for (const m of [contas, aro]) {
    m.visible = false;
    m.frustumCulled = false;
    m.renderOrder = 25;
  }
  scene.add(naMao, contas, aro);

  const voando = []; // { malha, pontos, t }
  const matriz = new Matrix4();
  const giro = new Quaternion();
  const euler = new Euler(0, 0, 0, 'YXZ');
  const lugar = new Vector3();
  const tamanho = new Vector3();
  let sobe = 0;

  function mostrarArco(camera, chao) {
    const { pontos } = arremessar({ x: camera.x, y: camera.y, z: camera.z }, camera.rotY, camera.rotX);
    const fim = pontos.length - 1;
    for (let i = 0; i < PONTOS; i++) {
      const f = 0.06 + (i / (PONTOS - 1)) * 0.94;
      const p = pontos[Math.round(f * fim)];
      // Começa na mão, do lado direito, e encontra o arco de verdade logo adiante.
      const lado = 0.22 * Math.max(0, 1 - f * 3);
      lugar.set(p.x + Math.cos(camera.rotY) * lado, p.y - lado * 0.8, p.z - Math.sin(camera.rotY) * lado);
      const longe = Math.hypot(p.x - camera.x, p.y - camera.y, p.z - camera.z);
      contas.setMatrixAt(i, matriz.compose(lugar, giro.identity(), tamanho.setScalar(0.005 + longe * 0.0048)));
    }
    contas.instanceMatrix.needsUpdate = true;
    const { x, z } = pontos[fim];
    aro.position.set(x, chao(z) + 0.05, z);
    aro.rotation.set(Math.atan2(chao(z - 0.5) - chao(z + 0.5), 1), 0, 0);
    aro.scale.setScalar(0.55);
  }

  return {
    /** Alguém lançou: a isca segue o mesmo arco do servidor. */
    lancar({ x, z, dados }) {
      const { pontos } = arremessar({ x, y: dados.y, z }, dados.rotY, dados.rotX);
      const malha = new Mesh(geometria, tinta);
      malha.castShadow = true;
      scene.add(malha);
      voando.push({ malha, pontos, t: 0 });
    },
    /** @param {import('../../shared/contratos.js').Visao} visao */
    atualizar(dt, { eu, camera, iscaNaMao = false }) {
      vestir(eu?.aparencia);
      sobe = aproximar(sobe, iscaNaMao ? 1 : 0, 14, Math.min(dt, 0.1));
      naMao.visible = iscaNaMao;
      contas.visible = aro.visible = iscaNaMao;
      if (iscaNaMao) {
        giro.setFromEuler(euler.set(camera.rotX, camera.rotY, 0));
        lugar.copy(NA_MAO);
        lugar.y -= (1 - sobe) * 0.25;
        naMao.position.copy(lugar.applyQuaternion(giro)).add(camera);
        naMao.quaternion.copy(giro);
        mostrarArco(camera, altura);
      }
      for (let i = voando.length - 1; i >= 0; i--) {
        const voo = voando[i];
        voo.t += dt / PASSO_SEG;
        const n = Math.floor(voo.t);
        if (n >= voo.pontos.length - 1) {
          scene.remove(voo.malha);
          voando.splice(i, 1);
          continue;
        }
        const [a, b] = [voo.pontos[n], voo.pontos[n + 1]];
        const f = voo.t - n;
        voo.malha.position.set(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f);
        voo.malha.rotation.set(voo.t * 0.35, voo.t * 0.2, 0);
      }
    },
    destruir() {
      for (const { malha } of voando) scene.remove(malha);
      scene.remove(naMao, contas, aro);
      geometria.dispose();
      mao.geometry.dispose();
      luva.dispose();
      tinta.dispose();
      contas.geometry.dispose();
      contas.dispose();
      luz.dispose();
      aro.geometry.dispose();
      aro.material.dispose();
    },
  };
}
