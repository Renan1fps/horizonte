// O céu do vale: buraco negro, nuvens, montanhas e a luz que ele joga.
// Direção da luz: para onde ela viaja, do buraco negro ao chão, como a de um raio.
import {
  BufferAttribute, BufferGeometry, Color, DirectionalLight, Mesh, ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import { forcaDaAtracao } from '../shared/atracao.js';
import { CONFIG } from '../shared/config.js';
import { gerador } from '../shared/terreno.js';
import { AR, criarMaterial } from './shaders/atmosfera.js';
import { texturaDosRaios } from './shaders/buraco.js';
import { quantoEngoliu } from './voo.js';
import { CEU, MONTANHAS, NA_SERRA } from './shaders/ceu.js';

/** @typedef {import('../shared/contratos.js').Visao} Visao */

const GRAU = Math.PI / 180;
const ELEVACAO = [24, 5]; // graus, no começo e na Maré: sempre à frente de quem desce
const AZIMUTE = [-8, 6]; // em volta de +Z: a luz vem do Fundo, um pouco de lado
const RAIO_APARENTE = [4.2, 17]; // graus, sem atração e com toda ela
const RAIO_AO_ENGOLIR = 76; // graus: maior que a tela, mesmo com a vista aberta do voo
const GIRO_SEG = 45; // uma troca completa das camadas do disco
const SOMBRA = { lado: 2048, meia: 48, recuo: 150, alcance: 300, ancora: 6 };

const limitar = (v, min, max) => Math.min(Math.max(v, min), max);

/**
 * Pura. Elevação de 24° no começo a 5° na Maré.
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

/** Pura. Raio da sombra do buraco negro no céu, em radianos: cresce com a atração e, na queda, tapa tudo. */
export function raioDoBuraco(planetaMin, engoliu = 0) {
  const raio = RAIO_APARENTE[0] + (RAIO_APARENTE[1] - RAIO_APARENTE[0]) * forcaDaAtracao(planetaMin);
  return (raio + (RAIO_AO_ENGOLIR - raio) * Math.min(1, engoliu / 0.9) ** 2.4) * GRAU;
}

/** Pura. Quantas vezes mais depressa o céu corre: cada vez mais perto da Maré, e disparado na queda. */
export function pressaDoCeu(desfez, engoliu) {
  return 1 + 12 * desfez ** 2 + 45 * engoliu;
}

// Cores lineares ao longo da expedição: dourado no alto, vermelho com a Maré. `em` é a parte do tempo.
const HORAS = [
  { em: 0, luz: [1, 0.8, 0.5], forca: 5.4, neblina: [0.37, 0.285, 0.175], espalha: [1.2, 0.76, 0.33], clarao: 0.25,
    zenite: [0.11, 0.165, 0.27], frio: [0.15, 0.185, 0.25], disco: [1, 0.68, 0.32], chao: [0.26, 0.18, 0.1], ambiente: 1.4 },
  { em: 1 / 2, luz: [1, 0.66, 0.33], forca: 5, neblina: [0.34, 0.25, 0.17], espalha: [1.18, 0.6, 0.24], clarao: 0.12,
    zenite: [0.13, 0.15, 0.23], frio: [0.15, 0.16, 0.21], disco: [1, 0.54, 0.2], chao: [0.24, 0.15, 0.09], ambiente: 1.3 },
  { em: 5 / 6, luz: [1, 0.35, 0.14], forca: 4.6, neblina: [0.19, 0.098, 0.085], espalha: [1.06, 0.32, 0.11], clarao: 0,
    zenite: [0.06, 0.045, 0.09], frio: [0.09, 0.075, 0.12], disco: [1, 0.36, 0.11], chao: [0.18, 0.09, 0.065], ambiente: 1.5 },
  { em: 1, luz: [1, 0.26, 0.11], forca: 3.6, neblina: [0.11, 0.052, 0.058], espalha: [0.92, 0.2, 0.07], clarao: 0,
    zenite: [0.028, 0.022, 0.055], frio: [0.055, 0.048, 0.095], disco: [1, 0.27, 0.07], chao: [0.13, 0.06, 0.06], ambiente: 1.4 },
];

function horaEm(planetaMin) {
  const agora = limitar(planetaMin / CONFIG.mareMin, 0, 1);
  const b = HORAS[Math.max(1, HORAS.findIndex(({ em }) => agora <= em))];
  const a = HORAS[HORAS.indexOf(b) - 1];
  const t = limitar((agora - a.em) / (b.em - a.em), 0, 1);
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
const PERTO = { voltas: 330, aneis: 45, oitavas: 5, de: 620, ate: 3420, cresce: 1700, escala: 900, forca: 2.2, alto: 860, abertura: 0.42, meio: 0.07 };
const SERRA = { voltas: 300, aneis: 42, oitavas: 5, de: 1400, ate: 4300, cresce: 1200, escala: 1150, forca: 1.9, alto: 2300, abertura: 0.42, meio: 0.12 };

/** Um anel de montanhas em volta do vale, com uma abertura por onde se vê o buraco negro. */
function geometriaDasMontanhas({ voltas: VOLTAS, aneis: ANEIS, oitavas, de, ate, cresce, escala, forca, alto, abertura: largura, meio }) {
  const ruido = ruidoSuave(71);
  const cristas = (x, y) => {
    let soma = 0;
    let peso = 0.55;
    for (let o = 0, f = 1; o < oitavas; o++, f *= 2.05, peso *= 0.48) {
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
      const y = -60 + sobe * pico * alto * (meio + (1 - meio) * abertura)
        + sobe * cristas(x / 170 + 3, z / 170) ** 2 * 60; // a abertura também é de rocha, não uma curva lisa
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

/** @param {{scene: import('three').Scene, texturas: object}} opcoes  uniforms da rocha */
export function criarCeu({ scene, texturas }) {
  const uniformes = {
    ...AR, uRaio: { value: raioDoBuraco(0) }, uGiro: { value: 0 }, uDisco: { value: new Color() },
    uRaios: { value: texturaDosRaios() }, uEspiral: { value: 0 },
  };
  const ceu = new Mesh(
    new SphereGeometry(10, 32, 20),
    new ShaderMaterial({ ...CEU, uniforms: uniformes, depthWrite: false, side: 1 }),
  );
  ceu.frustumCulled = false;
  ceu.renderOrder = 10; // depois dos opacos: só pinta o que sobrou

  const montanhas = new Mesh(geometriaDasMontanhas(PERTO), criarMaterial({}, { ...MONTANHAS, uniforms: texturas }));
  montanhas.frustumCulled = false;
  montanhas.renderOrder = 5; // antes do céu e da serra, que ficam atrás

  const uSerra = { value: 1 };
  const serra = new Mesh(
    geometriaDasMontanhas(SERRA),
    criarMaterial({ transparent: true }, { ...MONTANHAS, ...NA_SERRA, funcoes: MONTANHAS.funcoes + NA_SERRA.funcoes, uniforms: { ...texturas, uSerra } }),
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

  scene.add(ceu, montanhas, serra, luz, luz.target);
  // A luz do céu inteiro vem de ambiente.js, que fotografa este céu. O chão devolve parte dela.
  const luzDoChao = new Color();

  let direcao = direcaoDaLuz(0);
  const olhar = new Vector3();

  function iluminar(planetaMin, engoliu = 0) {
    direcao = direcaoDaLuz(planetaMin);
    const hora = horaEm(planetaMin);
    AR.uParaLuz.value.copy(direcao).negate();
    AR.uAtracao.value = forcaDaAtracao(planetaMin);
    // Ao crescer, ele sobe um pouco: a luz continua rasante, e a sombra não se esconde atrás do vale.
    const raio = raioDoBuraco(planetaMin);
    uniformes.uRaio.value = raioDoBuraco(planetaMin, engoliu);
    const sobe = Math.asin(-direcao.y) + (raio - RAIO_APARENTE[0] * GRAU) * 0.6;
    const chao = Math.cos(sobe) / Math.hypot(direcao.x, direcao.z);
    AR.uBuraco.value.set(-direcao.x * chao, Math.sin(sobe), -direcao.z * chao);
    AR.uLuzCor.value.setRGB(...hora.luz).multiplyScalar(hora.forca);
    AR.uNeblina.value.setRGB(...hora.neblina);
    AR.uEspalha.value.setRGB(...hora.espalha);
    AR.uZenite.value.setRGB(...hora.zenite);
    AR.uFrio.value.setRGB(...hora.frio);
    AR.uClarao.value = hora.clarao;
    uniformes.uDisco.value.setRGB(...hora.disco);
    luz.color.setRGB(...hora.luz);
    luz.intensity = hora.forca * (1 - 0.6 * engoliu);
    luzDoChao.setRGB(...hora.chao).multiplyScalar(hora.ambiente / Math.PI);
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
      iluminar(visao.estado.planetaMin, quantoEngoliu(visao.estado));
      const pressa = pressaDoCeu(AR.uDesfaz.value, AR.uEngole.value);
      // Quem está em cima vê as nuvens dispararem quando alguém desce.
      AR.uNuvens.value += dt * visao.eu.fator * pressa;
      uniformes.uGiro.value = (uniformes.uGiro.value + (dt / GIRO_SEG) * (1 + (pressa - 1) * 0.35)) % 1;
      uniformes.uEspiral.value = (uniformes.uEspiral.value + dt * 0.012 * AR.uAtracao.value * pressa) % 1;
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
    /** Extra, usado por cena.js: lado do mapa de sombra; 0 desliga. */
    sombra(lado) {
      luz.castShadow = lado > 0;
      if (!lado || luz.shadow.mapSize.x === lado) return;
      luz.shadow.mapSize.set(lado, lado);
      luz.shadow.map?.dispose();
      luz.shadow.map = null;
    },
    /** Extras, usados por ambiente.js e pos.js. */
    uniformes,
    luzDoChao,
    luz,
  };
}
