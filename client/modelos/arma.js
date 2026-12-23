// A arma: uma lançadora curta de ferro, com a munição escrita na traseira. Serve à mão da própria pessoa,
// desenhada bem junto da câmera, e à dos amigos.
import {
  AdditiveBlending, CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SRGBColorSpace,
  ShaderMaterial, Vector3, Euler,
} from 'three';
import { anel, aproximar, caixa, cilindro, criarTinta, giroCurto, juntar, peca } from './pecas.js';

const FERRO = '#3a3d40';
const CHAPA = '#7d7058';
const COBRE = '#8a4f2c';
const COURO = '#4a3322';
const PANO = '#5b5344';
const AMBAR = '#ffab4a';

/** A empunhadura fica na origem e o cano aponta para -Z. */
export function pecasDaArma(osso = 0) {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { osso, em, ...resto }));
  const deitado = [Math.PI / 2, 0, 0];
  por(caixa(0.075, 0.1, 0.34, 0.014), CHAPA, [0, 0.055, -0.1]);
  por(caixa(0.055, 0.03, 0.4, 0.008), FERRO, [0, 0.118, -0.12]);
  por(caixa(0.082, 0.05, 0.12, 0.01), FERRO, [0, 0.035, -0.2]);
  por(cilindro(0.047, 0.047, 0.11, 12), COBRE, [0, 0.02, -0.1], { gira: deitado });
  por(cilindro(0.021, 0.021, 0.34, 12), FERRO, [0, 0.062, -0.42], { gira: deitado });
  por(cilindro(0.033, 0.033, 0.13, 12), CHAPA, [0, 0.062, -0.35], { gira: deitado });
  por(cilindro(0.036, 0.03, 0.07, 12), FERRO, [0, 0.062, -0.58], { gira: deitado });
  por(cilindro(0.022, 0.022, 0.004, 12), '#050505', [0, 0.062, -0.617], { gira: deitado });
  for (const z of [-0.42, -0.46, -0.5]) por(anel(0.029, 0.007, 14), COBRE, [0, 0.062, z]);
  por(cilindro(0.009, 0.009, 0.24, 6), COBRE, [0.045, 0.085, -0.3], { gira: deitado });
  por(caixa(0.046, 0.15, 0.062, 0.014), COURO, [0, -0.055, 0.025], { gira: [0.25, 0, 0] });
  por(anel(0.03, 0.006, 12), FERRO, [0, -0.02, -0.055], { gira: [0, Math.PI / 2, 0] });
  // Mira: um poste com brasa e duas abas
  por(caixa(0.007, 0.03, 0.007, 0.002), AMBAR, [0, 0.145, -0.31], { luz: 1.6 });
  for (const s of [-1, 1]) por(caixa(0.008, 0.028, 0.014, 0.002), FERRO, [s * 0.017, 0.144, 0.03]);
  // Moldura do contador
  por(caixa(0.098, 0.066, 0.02, 0.006), FERRO, [0, 0.07, 0.078]);
  return p;
}

function geometriaNaMao() {
  const p = pecasDaArma();
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  // Mão direita no cabo, esquerda embaixo do cano; as mangas saem por baixo da tela.
  por(caixa(0.085, 0.095, 0.09, 0.03), COURO, [0.012, -0.05, 0.035], { gira: [0.25, 0, 0] });
  for (let i = 0; i < 3; i++) por(caixa(0.082, 0.027, 0.045, 0.012), COURO, [0, -0.02 - i * 0.031, -0.012 + i * 0.008], { gira: [0.2, 0, 0] });
  por(cilindro(0.045, 0.066, 0.5, 14), PANO, [0.09, -0.23, 0.236], { gira: [-0.9, 0, 0.32] });
  por(cilindro(0.06, 0.06, 0.035, 12), FERRO, [0.034, -0.121, 0.102], { gira: [-0.9, 0, 0.32] });
  por(caixa(0.095, 0.06, 0.1, 0.026), COURO, [-0.012, 0, -0.32]);
  for (let i = 0; i < 4; i++) por(caixa(0.028, 0.05, 0.023, 0.01), COURO, [0.043, 0.03, -0.36 + i * 0.027]);
  por(cilindro(0.043, 0.07, 0.8, 14), PANO, [-0.194, -0.28, -0.04], { gira: [-0.8, 0, -0.45] });
  por(cilindro(0.057, 0.057, 0.035, 12), FERRO, [-0.05, -0.074, -0.255], { gira: [-0.8, 0, -0.45] });
  return juntar(p);
}

/** Um mostrador pequeno com quantos tiros restam. */
function criarContador() {
  if (typeof document === 'undefined' || !document.createElement('canvas').getContext) return null; // nos testes
  const tela = document.createElement('canvas');
  tela.width = 160;
  tela.height = 100;
  const textura = new CanvasTexture(tela);
  textura.colorSpace = SRGBColorSpace;
  const malha = new Mesh(new PlaneGeometry(0.084, 0.0525), new MeshBasicMaterial({ map: textura, fog: false, toneMapped: false }));
  malha.position.set(0, 0.07, 0.0895);
  let antes = null;
  return {
    malha,
    escrever(tiros) {
      if (tiros === antes) return;
      antes = tiros;
      const c = tela.getContext('2d');
      c.fillStyle = '#120b06';
      c.fillRect(0, 0, 160, 100);
      c.fillStyle = tiros === 0 ? '#ff5a35' : '#ffbe6a';
      c.font = "700 88px Bahnschrift, 'Segoe UI', sans-serif";
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(tiros), 80, 55);
      textura.needsUpdate = true;
    },
    dispose() {
      textura.dispose();
      malha.geometry.dispose();
      malha.material.dispose();
    },
  };
}

function criarClarao() {
  const uniforms = { uForca: { value: 0 }, uGiro: { value: 0 } };
  const malha = new Mesh(new PlaneGeometry(0.5, 0.5), new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      varying vec2 vP; uniform float uForca, uGiro;
      void main() {
        float r = length(vP);
        float a = atan(vP.y, vP.x) + uGiro;
        float pontas = pow(abs(cos(a * 2.5)), 5.) * .75 + .25;
        float f = exp(-r * r * 26.) * 2.5 + exp(-r * 4.2) * pontas * 1.5;
        gl_FragColor = vec4(mix(vec3(1., .42, .1), vec3(1., .9, .65), exp(-r * 6.)) * f * 3. * uForca * (1. - smoothstep(.7, 1., r)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  malha.position.set(0, 0.062, -0.64);
  malha.renderOrder = 30;
  malha.visible = false;
  return { malha, uniforms };
}

// Tudo é encolhido em volta do olho: a imagem é a mesma, e o cano não atravessa os troncos.
const ESCALA = 0.4;
const DESCANSO = new Vector3(0.25, -0.27, -0.58);
const CLARAO_SEG = 0.07;

/** A arma na mão da própria pessoa. */
export function criarArmaNaMao({ scene }) {
  const uClaraoDoTiro = { value: 0 };
  const geometria = geometriaNaMao();
  const tinta = criarTinta('arma', {
    metal: 0.55, ferrugem: 0.8, claro: 0.25, detalhe: 5, neblina: 'gl_FragColor.rgb',
    funcoes: 'uniform float uClaraoDoTiro;', uniforms: { uClaraoDoTiro },
    brilho: 'outgoingLight += diffuseColor.rgb * vec3(3.2, 1.7, .7) * uClaraoDoTiro * smoothstep(.1, -.6, vLocal.z);',
  });
  const malha = new Mesh(geometria, tinta);
  malha.receiveShadow = true;
  malha.frustumCulled = false;
  const contador = criarContador();
  const clarao = criarClarao();
  const grupo = new Group();
  grupo.add(malha, clarao.malha);
  if (contador) grupo.add(contador.malha);
  grupo.scale.setScalar(ESCALA);
  grupo.visible = false;
  scene.add(grupo);

  let coice = 0;
  let velocidade = 0;
  let baixa = 1; // 0 em mira, 1 guardada
  let claraoSeg = 0;
  let passada = 0;
  let rapidez = 0;
  let atraso = { x: 0, y: 0 };
  let antes = null;
  const olho = new Quaternion();
  const giro = new Quaternion();
  const onde = new Vector3();
  const euler = new Euler(0, 0, 0, 'YXZ');

  return {
    grupo,
    atirar() {
      velocidade += 17;
      claraoSeg = CLARAO_SEG;
      clarao.uniforms.uGiro.value = Math.random() * 6;
    },
    /** A boca do cano, no mundo. */
    boca: () => grupo.localToWorld(new Vector3(0, 0.062, -0.65)),
    /** @param {import('../../shared/contratos.js').Visao} visao */
    atualizar(dt, { eu, camera }) {
      const passo = Math.min(dt, 0.05);
      const naMao = eu.estado === 'ativo' && !eu.nucleo && !eu.naNave;
      const ocupada = eu.progresso > 0 && eu.alvo;
      baixa = aproximar(baixa, naMao ? (ocupada ? 0.6 : 0) : 1.2, naMao ? 9 : 14, passo);
      grupo.visible = baixa < 1.1;

      // O coice é uma mola: sobe num quadro e volta em uns 0,35 s.
      velocidade += (-coice * 260 - velocidade * 22) * passo;
      coice += velocidade * passo;
      claraoSeg = Math.max(0, claraoSeg - dt);
      const luz = claraoSeg / CLARAO_SEG;
      clarao.malha.visible = luz > 0;
      clarao.uniforms.uForca.value = luz;
      uClaraoDoTiro.value = luz;

      if (antes) {
        const andou = Math.hypot(eu.x - antes.x, eu.z - antes.z);
        if (dt > 0 && andou < 2) rapidez = aproximar(rapidez, andou / dt, 8, passo);
        passada += (Math.min(andou, 1) / 1.6) * Math.PI;
        // Fica um pouco para trás do olhar.
        const puxa = (v) => Math.max(-0.06, Math.min(0.06, v));
        atraso.x = aproximar(puxa(atraso.x + giroCurto(camera.rotY - antes.rotY) * 0.3), 0, 9, passo);
        atraso.y = aproximar(puxa(atraso.y + (camera.rotX - antes.rotX) * 0.3), 0, 9, passo);
      }
      antes = { x: eu.x, z: eu.z, rotY: camera.rotY, rotX: camera.rotX };
      const anda = Math.min(1, rapidez / 3.2);
      const corre = Math.min(1, Math.max(0, (rapidez - 3.6) / 1.4));

      olho.setFromEuler(euler.set(camera.rotX, camera.rotY, 0));
      onde.copy(DESCANSO);
      onde.x += Math.cos(passada) * 0.012 * anda + atraso.x - corre * 0.05;
      onde.y += Math.abs(Math.sin(passada)) * 0.014 * anda - atraso.y - baixa * 0.42 - corre * 0.05 + coice * 0.03;
      onde.z += coice * 0.13;
      grupo.position.copy(onde).multiplyScalar(ESCALA).applyQuaternion(olho);
      grupo.position.x += camera.x;
      grupo.position.y += camera.y;
      grupo.position.z += camera.z;
      giro.setFromEuler(euler.set(0.02 + coice * 0.3 - baixa * 0.8 - corre * 0.28 - atraso.y, 0.05 + corre * 0.4 + atraso.x * 1.5, coice * 0.05 + corre * 0.12));
      grupo.quaternion.copy(olho).multiply(giro);
      grupo.updateMatrixWorld();
      contador?.escrever(eu.municao);
    },
    destruir() {
      scene.remove(grupo);
      geometria.dispose();
      tinta.dispose();
      contador?.dispose();
      clarao.malha.geometry.dispose();
      clarao.malha.material.dispose();
    },
  };
}
