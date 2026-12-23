// A luz que vem do céu inteiro: um mapa HDR tirado do próprio céu do jogo, filtrado para cada rugosidade.
// Segue o relógio do planeta. Nada é baixado.
import {
  Color, CubeCamera, HalfFloatType, LinearFilter, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry,
  WebGLCubeRenderTarget,
} from 'three';
import { CONFIG } from '../shared/config.js';
import { AR } from './shaders/atmosfera.js';
import { CEU } from './shaders/ceu.js';

const LADO = 256;
const MUDOU_MIN = CONFIG.mareMin / 150; // minutos do planeta entre dois mapas
const ESPERA_SEG = 1.5; // e no máximo um mapa a cada isto, mesmo com o tempo correndo no Fundo

/** @param {{renderer: import('three').WebGLRenderer, scene: Scene, uniformes: object}} opcoes  uniformes do céu */
export function criarAmbiente({ renderer, scene, uniformes }) {
  const uChao = { value: new Color(0.1, 0.07, 0.04) };
  const ceu = new Mesh(
    new SphereGeometry(10, 32, 20),
    new ShaderMaterial({ ...CEU, defines: { PARA_A_LUZ: 1 }, uniforms: { ...uniformes, uChao }, depthWrite: false, side: 1 }),
  );
  ceu.frustumCulled = false;
  const soCeu = new Scene();
  soCeu.add(ceu);
  const cubo = new WebGLCubeRenderTarget(LADO, { type: HalfFloatType, minFilter: LinearFilter, generateMipmaps: false });
  const camera = new CubeCamera(0.1, 100, cubo);
  const filtro = new PMREMGenerator(renderer);
  let mapa = null;
  let feitoEm = NaN;
  let espera = 0;
  let falta = false; // o cubo está pronto; o filtro fica para o quadro seguinte

  function fotografarCeu() {
    // O mapa serve ao vale todo: a neblina de cada camada entra depois, no material.
    const { uMirante, uFechado } = AR;
    const [mirante, fechado] = [uMirante.value, uFechado.value];
    uMirante.value = 0.3;
    uFechado.value = 0.22;
    camera.update(renderer, soCeu);
    uMirante.value = mirante;
    uFechado.value = fechado;
  }

  function filtrar() {
    mapa = filtro.fromCubemap(cubo.texture, mapa);
    scene.environment = mapa.texture;
  }

  return {
    /** @param {number} dt @param {number} planetaMin @param {Color} chao  a luz que o chão devolve */
    atualizar(dt, planetaMin, chao) {
      espera -= dt;
      uChao.value.copy(chao);
      if (falta) {
        filtrar();
        falta = false;
        return;
      }
      if (mapa && (espera > 0 || Math.abs(planetaMin - feitoEm) < MUDOU_MIN)) return;
      fotografarCeu();
      feitoEm = planetaMin;
      espera = ESPERA_SEG;
      if (mapa) falta = true;
      else filtrar();
    },
  };
}
