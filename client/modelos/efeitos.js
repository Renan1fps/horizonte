// Efeitos curtos: tiro, acerto, isca, aceno e a fumaça da nave.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, NormalBlending, Points, ShaderMaterial,
} from 'three';
import { AR, GLSL_AR } from '../shaders/atmosfera.js';

function criarNuvem(scene, quantos, aditiva) {
  const vivas = [];
  const g = new BufferGeometry();
  const posicao = new BufferAttribute(new Float32Array(quantos * 3), 3).setUsage(DynamicDrawUsage);
  const cor = new BufferAttribute(new Float32Array(quantos * 4), 4).setUsage(DynamicDrawUsage);
  const tamanho = new BufferAttribute(new Float32Array(quantos), 1).setUsage(DynamicDrawUsage);
  g.setAttribute('position', posicao);
  g.setAttribute('cor', cor);
  g.setAttribute('tamanho', tamanho);
  g.setDrawRange(0, 0);
  const pontos = new Points(g, new ShaderMaterial({
    uniforms: AR, transparent: true, depthWrite: false, blending: aditiva ? AdditiveBlending : NormalBlending,
    vertexShader: /* glsl */ `
      attribute vec4 cor; attribute float tamanho;
      varying vec4 vCor; varying vec3 vMundo;
      void main() {
        vCor = cor;
        vMundo = position;
        vec4 v = viewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * v;
        gl_PointSize = min(tamanho * projectionMatrix[1][1] * 540. / max(-v.z, .2), 400.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vCor; varying vec3 vMundo;
      ${GLSL_AR}
      void main() {
        vec2 p = gl_PointCoord * 2. - 1.;
        float r = length(p);
        if (r > 1.) discard;
        ${aditiva
          ? 'vec3 c = vCor.rgb * exp(-distance(vMundo, cameraPosition) * .015); float a = vCor.a * pow(1. - r, 2.);'
          : 'vec3 c = comNeblina(vCor.rgb * (uNeblina * 1.4 + uLuzCor * .12), vMundo); float a = vCor.a * (1. - smoothstep(.1, 1., r)) * (.5 + texture2D(uRuido, p * .12 + vMundo.xy * .03).g);'}
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  pontos.frustumCulled = false;
  pontos.visible = false;
  pontos.renderOrder = aditiva ? 24 : 23;
  scene.add(pontos);

  return {
    /** @param {{x,y,z, vx?,vy?,vz?, cor:number[], de:number, ate?:number, vida:number, cai?:number}} nova */
    soltar(nova) {
      if (vivas.length >= quantos) vivas.shift();
      vivas.push({ vx: 0, vy: 0, vz: 0, cai: 0, ate: nova.de, idade: 0, ...nova });
    },
    atualizar(dt) {
      for (let i = vivas.length - 1; i >= 0; i--) if ((vivas[i].idade += dt) >= vivas[i].vida) vivas.splice(i, 1);
      vivas.forEach((p, i) => {
        p.vy -= p.cai * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const t = p.idade / p.vida;
        posicao.setXYZ(i, p.x, p.y, p.z);
        cor.setXYZW(i, p.cor[0], p.cor[1], p.cor[2], p.cor[3] * (1 - t) * Math.min(1, t * 12 + 0.4));
        tamanho.setX(i, p.de + (p.ate - p.de) * t);
      });
      g.setDrawRange(0, vivas.length);
      pontos.visible = vivas.length > 0;
      if (vivas.length > 0) posicao.needsUpdate = cor.needsUpdate = tamanho.needsUpdate = true;
    },
    quantas: () => vivas.length,
    destruir() {
      scene.remove(pontos);
      g.dispose();
      pontos.material.dispose();
    },
  };
}

export function criarEfeitos({ scene }) {
  const faiscas = criarNuvem(scene, 320, true);
  const fumaca = criarNuvem(scene, 220, false);
  const acaso = (n) => (Math.random() - 0.5) * 2 * n; // só enfeite: não entra nas regras
  let soltaFumaca = 0;

  return {
    /** `meu`: sai do cano junto da câmera, que já desenha o próprio clarão. */
    tiro({ x, y, z, rotY, rotX, meu = false, leve = false }, alcance) {
      const rastros = leve ? 9 : 26;
      const dx = -Math.sin(rotY) * Math.cos(rotX);
      const dy = Math.sin(rotX);
      const dz = -Math.cos(rotY) * Math.cos(rotX);
      if (!meu) faiscas.soltar({ x: x + dx * 0.7, y: y + dy * 0.7 - 0.15, z: z + dz * 0.7, cor: [6, 3.2, 1.2, 1], de: 0.8, ate: 0.3, vida: 0.09 });
      for (let i = 0; i < rastros; i++) {
        const d = 1.5 + (i / rastros) * (alcance - 1.5);
        faiscas.soltar({
          x: x + dx * d, y: y + dy * d - (meu ? 0 : 0.15) * (1 - i / rastros), z: z + dz * d,
          vx: dx * 9, vy: dy * 9, vz: dz * 9, cor: [6, 3, 1, 1], de: 0.26, ate: 0.08, vida: 0.12 + (i / rastros) * 0.15,
        });
      }
      for (let i = 0; i < (leve ? 1 : 4); i++) fumaca.soltar({ x: x + dx, y: y + dy - 0.1, z: z + dz, vx: dx + acaso(0.4), vy: 0.4, vz: dz + acaso(0.4), cor: [0.8, 0.75, 0.7, meu ? 0.16 : 0.25], de: meu ? 0.08 : 0.2, ate: 0.9, vida: 0.8 });
    },
    acerto({ x, y, z, leve = false }) {
      if (leve) [x, y, z] = [x + acaso(0.7), y + acaso(0.5), z + acaso(0.7)];
      faiscas.soltar({ x, y, z, cor: [5, 4, 2.6, 1], de: leve ? 1.1 : 2.4, ate: 0.5, vida: 0.14 });
      for (let i = 0; i < (leve ? 1 : 5); i++) fumaca.soltar({ x: x + acaso(0.3), y: y + acaso(0.3), z: z + acaso(0.3), vx: acaso(0.8), vy: 0.7, vz: acaso(0.8), cor: [0.45, 0.42, 0.4, 0.4], de: 0.4, ate: 1.7, vida: 1.1 });
      for (let i = 0; i < (leve ? 12 : 44); i++) {
        faiscas.soltar({ x, y, z, vx: acaso(5), vy: 1 + Math.random() * 4, vz: acaso(5), cai: 12, cor: [4, 1.9, 0.6, 1], de: 0.09, ate: 0.03, vida: 0.4 + Math.random() * 0.4 });
      }
    },
    /** Curto-circuito: faíscas azuis que saltam do corpo. */
    choque({ x, y, z }, quantas) {
      for (let i = 0; i < quantas; i++) {
        faiscas.soltar({ x: x + acaso(0.8), y: y + acaso(0.3), z: z + acaso(0.8), vx: acaso(3), vy: 1 + Math.random() * 3, vz: acaso(3), cai: 9, cor: [1.4, 2.4, 5, 1], de: 0.08, ate: 0.02, vida: 0.25 + Math.random() * 0.35 });
      }
      faiscas.soltar({ x: x + acaso(0.6), y, z: z + acaso(0.6), cor: [1.2, 2, 4.5, 1], de: 1.1, ate: 0.3, vida: 0.09 });
    },
    /** Fios de ar que saem da pessoa e entram na tromba. */
    sugar(de, para) {
      const VIDA = 0.45;
      const x = de.x + acaso(0.22);
      const y = de.y + acaso(0.25);
      const z = de.z + acaso(0.22);
      faiscas.soltar({
        x, y, z, vx: (para.x - x) / VIDA, vy: (para.y - y) / VIDA, vz: (para.z - z) / VIDA,
        cor: [0.5, 1.5, 1.9, 0.75], de: 0.035, ate: 0.05, vida: VIDA,
      });
    },
    /** O fole estoura: o ar roubado escapa de uma vez. */
    estouro({ x, y, z }) {
      faiscas.soltar({ x, y, z, cor: [1, 3, 3.6, 1], de: 1.8, ate: 0.4, vida: 0.16 });
      for (let i = 0; i < 26; i++) faiscas.soltar({ x, y, z, vx: acaso(4), vy: 1 + Math.random() * 3, vz: acaso(4), cai: 5, cor: [0.6, 1.8, 2.2, 0.9], de: 0.09, ate: 0.02, vida: 0.4 + Math.random() * 0.4 });
      for (let i = 0; i < 9; i++) fumaca.soltar({ x: x + acaso(0.3), y, z: z + acaso(0.3), vx: acaso(1.4), vy: 0.8, vz: acaso(1.4), cor: [0.8, 0.95, 1, 0.35], de: 0.4, ate: 2.2, vida: 1.3 });
    },
    /** Fumaça de máquina ferida ou morta. */
    fumegar({ x, y, z }) {
      fumaca.soltar({ x: x + acaso(0.5), y, z: z + acaso(0.5), vx: acaso(0.25), vy: 0.7 + Math.random() * 0.5, vz: acaso(0.25), cor: [0.16, 0.15, 0.15, 0.5], de: 0.35, ate: 1.9, vida: 2.4 });
    },
    isca({ x, y, z }) {
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        faiscas.soltar({ x, y: y + 0.15, z, vx: Math.sin(a) * 5, vz: Math.cos(a) * 5, cor: [2.4, 0.9, 0.35, 0.7], de: 0.16, ate: 0.05, vida: 0.55 });
      }
    },
    aceno({ x, y, z }) {
      for (let i = 0; i < 8; i++) faiscas.soltar({ x: x + acaso(0.2), y: y + 0.2, z: z + acaso(0.2), vx: acaso(0.5), vy: 0.6 + Math.random() * 0.6, vz: acaso(0.5), cor: [2, 1.6, 1, 0.7], de: 0.07, ate: 0.02, vida: 0.9 });
    },
    /** Fumaça que sai dos bocais e se espalha rente ao chão. */
    motor(dt, { x, y, z, raio }, chao) {
      soltaFumaca += dt * 34;
      for (; soltaFumaca >= 1; soltaFumaca--) {
        const a = Math.random() * Math.PI * 2;
        const [s, c] = [Math.sin(a), Math.cos(a)];
        fumaca.soltar({
          x: x + s * raio, y: Math.max(chao + 0.4, Math.min(y, chao + 2)), z: z + c * raio,
          vx: s * (2 + Math.random() * 2), vy: 0.5 + Math.random() * 0.9, vz: c * (2 + Math.random() * 2),
          cor: [1, 0.93, 0.85, 0.3], de: 1.2, ate: 5.5, vida: 3 + Math.random() * 2,
        });
        faiscas.soltar({ x: x + s * raio, y, z: z + c * raio, vy: -5, cor: [4, 1.7, 0.5, 0.8], de: 0.5, ate: 0.1, vida: 0.25 });
      }
    },
    atualizar(dt) {
      faiscas.atualizar(dt);
      fumaca.atualizar(dt);
    },
    quantas: () => faiscas.quantas() + fumaca.quantas(),
    destruir() {
      faiscas.destruir();
      fumaca.destruir();
    },
  };
}
