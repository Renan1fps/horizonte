// O céu do vale: buraco negro, nuvens, montanhas e a luz que ele joga.
// Direção da luz: para onde ela viaja, do buraco negro ao chão, como a de um raio.
import {
  AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, HemisphereLight, Mesh,
  ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { CONFIG } from '../shared/config.js';
import { gerador } from '../shared/terreno.js';
import { AR, criarMaterial } from './shaders/atmosfera.js';
import { CEU, MONTANHAS, NA_SERRA } from './shaders/ceu.js';

/** @typedef {import('../shared/contratos.js').Visao} Visao */

const GRAU = Math.PI / 180;
const ELEVACAO = [65, 5]; // graus, aos 0 e aos 60 minutos do planeta
const AZIMUTE = [-34, 10]; // em volta de +Z: a luz vem do Fundo, um pouco de lado
const RAIO_APARENTE = 4.2 * GRAU;
const SOMBRA = { lado: 2048, meia: 48, recuo: 150, alcance: 300, ancora: 6 };

const limitar = (v, min, max) => Math.min(Math.max(v, min), max);

/**
 * Pura. Elevação de 65° em 0 a 5° em 60 minutos do planeta.
 * @param {number} planetaMin
 * @returns {Vector3} unitário, de cima para baixo
 */
export function direcaoDaLuz(planetaMin) {
  const t = limitar(planetaMin / CONFIG.mareMin, 0, 1);
  const elevacao = (ELEVACAO[0] + (ELEVACAO[1] - ELEVACAO[0]) * t) * GRAU;
  const azimute = (AZIMUTE[0] + (AZIMUTE[1] - AZIMUTE[0]) * t) * GRAU;
  return new Vector3(
    -Math.sin(azimute) * Math.cos(elevacao),
    -Math.sin(elevacao),
    -Math.cos(azimute) * Math.cos(elevacao),
  );
}

// Cores lineares ao longo da expedição: dourado no alto, vermelho com a Maré.
const HORAS = [
  { min: 0, luz: [1, 0.83, 0.58], forca: 5.2, neblina: [0.34, 0.42, 0.5], espalha: [0.95, 0.76, 0.48],
    zenite: [0.12, 0.2, 0.33], disco: [1, 0.68, 0.32], ceu: [0.5, 0.62, 0.8], chao: [0.24, 0.17, 0.1], ambiente: 1.5 },
  { min: 30, luz: [1, 0.68, 0.36], forca: 5, neblina: [0.3, 0.32, 0.36], espalha: [1.05, 0.66, 0.32],
    zenite: [0.1, 0.15, 0.26], disco: [1, 0.56, 0.22], ceu: [0.46, 0.5, 0.64], chao: [0.24, 0.15, 0.09], ambiente: 1.35 },
  { min: 50, luz: [1, 0.44, 0.17], forca: 4.6, neblina: [0.2, 0.165, 0.185], espalha: [1.05, 0.42, 0.14],
    zenite: [0.07, 0.085, 0.16], disco: [1, 0.42, 0.13], ceu: [0.38, 0.35, 0.46], chao: [0.2, 0.11, 0.07], ambiente: 1.6 },
  { min: 60, luz: [1, 0.26, 0.09], forca: 3.6, neblina: [0.13, 0.085, 0.1], espalha: [0.95, 0.22, 0.07],
    zenite: [0.045, 0.045, 0.09], disco: [1, 0.3, 0.08], ceu: [0.3, 0.24, 0.32], chao: [0.16, 0.07, 0.05], ambiente: 1.4 },
];

function horaEm(planetaMin) {
  const depois = Math.max(1, HORAS.findIndex(({ min }) => planetaMin <= min));
  const b = planetaMin > 60 ? HORAS.at(-1) : HORAS[depois];
  const a = HORAS[HORAS.indexOf(b) - 1];
  const t = limitar((planetaMin - a.min) / (b.min - a.min), 0, 1);
  const entre = (x, y) => (Array.isArray(x) ? x.map((v, i) => v + (y[i] - v) * t) : x + (y - x) * t);
  return Object.fromEntries(Object.keys(a).map((chave) => [chave, entre(a[chave], b[chave])]));
}

function ruidoSuave(semente) {
  const lado = 64;
  const sorteio = gerador(semente);
  const grade = Float32Array.from({ length: lado * lado }, sorteio);
  const em = (x, y) => grade[(((y % lado) + lado) % lado) * lado + (((x % lado) + lado) % lado)];
  const suave = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [suave(x - x0), suave(y - y0)];
    const cima = em(x0, y0) + (em(x0 + 1, y0) - em(x0, y0)) * fx;
    const baixo = em(x0, y0 + 1) + (em(x0 + 1, y0 + 1) - em(x0, y0 + 1)) * fx;
    return cima + (baixo - cima) * fy;
  };
}

// As de perto fecham o vale. A serra, maior e mais longe, só aparece do alto da Crista.
const PERTO = { de: 620, ate: 3420, cresce: 1700, escala: 900, forca: 2.2, alto: 860, abertura: 0.3, meio: 0.12 };
const SERRA = { de: 1400, ate: 4300, cresce: 1200, escala: 1150, forca: 1.9, alto: 2300, abertura: 0.3, meio: 0.2 };

/** Um anel de montanhas em volta do vale, com uma abertura por onde se vê o buraco negro. */
function geometriaDasMontanhas({ de, ate, cresce, escala, forca, alto, abertura: largura, meio }) {
  const VOLTAS = 320;
  const ANEIS = 44;
  const ruido = ruidoSuave(71);
  const cristas = (x, y) => {
    let soma = 0;
    let peso = 0.55;
    for (let o = 0, f = 1; o < 6; o++, f *= 2.05, peso *= 0.48) {
      soma += peso * (1 - Math.abs(ruido(x * f + o * 7.1, y * f + o * 3.7) * 2 - 1));
    }
    return soma;
  };
  const posicoes = new Float32Array(VOLTAS * ANEIS * 3);
  const indices = [];
  for (let a = 0; a < VOLTAS; a++) {
    const angulo = (a / VOLTAS) * Math.PI * 2; // 0 é +Z
    const abertura = 1 - Math.exp(-((Math.atan2(Math.sin(angulo), Math.cos(angulo)) / largura) ** 2));
    for (let r = 0; r < ANEIS; r++) {
      const raio = de + (r / (ANEIS - 1)) ** 1.25 * (ate - de);
      const x = Math.sin(angulo) * raio;
      const z = 280 + Math.cos(angulo) * raio;
      const sobe = limitar((raio - de) / cresce, 0, 1) ** 1.15;
      const pico = cristas(x / escala + 9, z / escala + 4) ** forca;
      const y = -60 + sobe * pico * alto * (meio + (1 - meio) * abertura);
      posicoes.set([x, y, z], (a * ANEIS + r) * 3);
      if (r === ANEIS - 1) continue;
      const i = a * ANEIS + r;
      const j = ((a + 1) % VOLTAS) * ANEIS + r;
      indices.push(i, i + 1, j, j, i + 1, j + 1);
    }
  }
  const geometria = new BufferGeometry();
  geometria.setAttribute('position', new BufferAttribute(posicoes, 3));
  geometria.setIndex(indices);
  geometria.computeVertexNormals();
  return geometria;
}

/** @param {{scene: import('three').Scene}} opcoes */
export function criarCeu({ scene }) {
  const uniformes = { ...AR, uRaio: { value: RAIO_APARENTE }, uGiro: { value: 0 }, uDisco: { value: new Color() } };
  const ceu = new Mesh(
    new SphereGeometry(10, 32, 20),
    new ShaderMaterial({ ...CEU, uniforms: uniformes, depthWrite: false, side: 1 }),
  );
  ceu.frustumCulled = false;
  ceu.renderOrder = 10; // depois dos opacos: só pinta o que sobrou

  const montanhas = new Mesh(geometriaDasMontanhas(PERTO), criarMaterial({}, MONTANHAS));
  montanhas.frustumCulled = false;
  montanhas.renderOrder = 9;

  const uSerra = { value: 1 };
  const serra = new Mesh(
    geometriaDasMontanhas(SERRA),
    criarMaterial({ transparent: true }, { ...MONTANHAS, ...NA_SERRA, uniforms: { uSerra } }),
  );
  serra.frustumCulled = false;
  serra.renderOrder = 11; // por cima do céu, atrás de tudo o que está perto

  const luz = new DirectionalLight();
  luz.castShadow = true;
  luz.shadow.mapSize.set(SOMBRA.lado, SOMBRA.lado);
  Object.assign(luz.shadow.camera, {
    left: -SOMBRA.meia, right: SOMBRA.meia, top: SOMBRA.meia, bottom: -SOMBRA.meia,
    near: 1, far: SOMBRA.alcance,
  });
  luz.shadow.bias = -0.0006;
  luz.shadow.normalBias = 0.06;
  luz.shadow.radius = 2.2;

  const doCeu = new HemisphereLight();
  const minimo = new AmbientLight(0xffffff, 0.12);
  scene.add(ceu, montanhas, serra, luz, luz.target, doCeu, minimo);

  let direcao = direcaoDaLuz(0);
  const olhar = new Vector3();

  function iluminar(planetaMin) {
    direcao = direcaoDaLuz(planetaMin);
    const hora = horaEm(planetaMin);
    AR.uParaLuz.value.copy(direcao).negate();
    AR.uLuzCor.value.setRGB(...hora.luz).multiplyScalar(hora.forca);
    AR.uNeblina.value.setRGB(...hora.neblina);
    AR.uEspalha.value.setRGB(...hora.espalha);
    AR.uZenite.value.setRGB(...hora.zenite);
    uniformes.uDisco.value.setRGB(...hora.disco);
    luz.color.setRGB(...hora.luz);
    luz.intensity = hora.forca;
    doCeu.color.setRGB(...hora.ceu);
    doCeu.groundColor.setRGB(...hora.chao);
    doCeu.intensity = hora.ambiente;
  }

  /**
   * O mapa de sombra fica preso a pontos fixos do vale, de 6 em 6 m. Assim ele não escorrega a cada
   * passo, e quando a luz gira ele gira em torno de um ponto perto da câmera.
   */
  function seguir(camera) {
    camera.getWorldDirection(olhar);
    const { ancora, recuo, meia } = SOMBRA;
    const noPasso = (v) => Math.round(v / ancora) * ancora;
    const frente = meia * 0.55;
    luz.target.position.set(
      noPasso(camera.position.x + olhar.x * frente),
      noPasso(camera.position.y),
      noPasso(camera.position.z + olhar.z * frente),
    );
    luz.position.copy(luz.target.position).addScaledVector(direcao, -recuo);
  }

  iluminar(0);

  return {
    /** @param {number} dt @param {Visao} visao */
    atualizar(dt, visao) {
      iluminar(visao.estado.planetaMin);
      // Quem está em cima vê as nuvens dispararem quando alguém desce.
      AR.uNuvens.value += dt * visao.eu.fator;
      uniformes.uGiro.value += dt * 0.12;
    },
    /** @returns {Vector3} para onde a luz viaja agora */
    direcaoDaLuz() {
      return direcao.clone();
    },
    /** Extra, usado por cena.js: põe a sombra em volta da câmera. */
    seguir,
    /** Extra, usado por cena.js: 1 no alto da Crista, 0 no resto do vale. */
    mostrarSerra(quanto) {
      uSerra.value = quanto;
      serra.visible = quanto > 0.01;
    },
    /** Extra, usado por cena.js. */
    sombra(ligada) {
      luz.castShadow = ligada;
    },
  };
}
