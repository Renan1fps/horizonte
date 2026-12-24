// O batedor: a sirene que voa. Da mesma oficina da máquina e do sifão: esmalte, cobre, grafite e couro velho.
// O corpo é um tambor de sirene, o rosto é a corneta e as asas são de couro em varas de cobre, como um leque.
// Não ataca: ronda alto e, quando acha alguém, para no ar e chama os outros. Morto, despenca girando e fica no chão.
import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Quaternion, Vector3, Vector4 } from 'three';
import { altura } from '../../shared/terreno.js';
import { AR, VIVO } from '../shaders/atmosfera.js';
import { esticarCorpo } from './estica.js';
import { criarOlho } from './maquina.js';
import { apontar, aproximar, criarCorpo, criarTinta, formas, haste, juntar, peca, trocarPorDistancia } from './pecas.js';

/** @typedef {'rondar'|'avisar'|'morto'} EstadoDoBatedor */

const ESMALTE = '#6e634f';
const ESMALTE_VELHO = '#4b4234';
const GRAFITE = '#26282b';
const COBRE = '#8a4f2c';
const COURO_VELHO = '#46301f';
const REMENDOS = ['#5f5a46', '#5e4433', '#8a5f45'];
const LUZ = '#ffffff'; // a cor de verdade vem do estado
const DE_PANO = 1;
const DE_COURO = 2;

const CORPO = 0;
const CORNETA = 1;
// Cada asa tem dois ossos com a mesma origem, no ombro: o de fora gira em volta do cotovelo, e o couro dobra entre eles.
const ASAS = [{ dentro: 2, fora: 3, lado: -1 }, { dentro: 4, fora: 5, lado: 1 }];
const CAUDA = [6, 7, 8, 9, 10, 11];
const OSSOS = 12;
const ELO = 0.26;
const OMBRO = [0.15, 0.16, -0.12];
const PESCOCO = [0, -0.02, -0.52];
const RABO = [0, 0.02, 0.56];

// Na asa, x é para fora, z para trás. As varas saem do cotovelo ou do punho e vão até a barra do couro.
const COTOVELO = [0.72, 0.03, -0.2];
const PUNHO = [1.2, 0.02, -0.36];
const VARAS = [
  [[0, 0, 0], [0.05, -0.02, 0.62]], [COTOVELO, [0.62, -0.02, 0.98]], [PUNHO, [1.2, -0.02, 1.02]],
  [PUNHO, [1.78, 0, 0.72]], [PUNHO, [2.25, 0.04, 0.08]],
];
const RECORTE = 0.24; // quanto a barra entra entre duas varas

const POSES = {
  rondar: { bate: 3.4, abre: 0.32, plana: 0.62, inclina: 0.06, corneta: -0.18, treme: 0 },
  // Parou no ar e olha: desconfiou de alguém, e ainda dá para se esconder.
  encarar: { bate: 8, abre: 0.5, plana: 0, inclina: 0.42, corneta: -0.5, treme: 0 },
  avisar: { bate: 9.5, abre: 0.62, plana: 0, inclina: 0.62, corneta: -0.75, treme: 1 },
  morto: { bate: 0, abre: 0, plana: 0, inclina: -0.04, corneta: 0.08, treme: 0 },
};
const LUZES = {
  rondar: { cor: [1, 0.5, 0.17], forca: 0.5, raio: 0.2, pisca: 0.2 },
  encarar: { cor: [1, 0.4, 0.1], forca: 1.05, raio: 0.3, pisca: 0.9 },
  avisar: { cor: [1, 0.07, 0.025], forca: 1.5, raio: 0.45, pisca: 1.6 },
  morto: { cor: [1, 0.07, 0.025], forca: 0, raio: 0.2, pisca: 0 },
};
const PAROU = 0.3; // m/s: rondando, nem na curva mais fechada ele vai tão devagar
const QUEDA = { g: 13, maxima: 17, gira: 4.2, barriga: 0.27, tomba: 0.3, assentaSeg: 2.5 }; // m/s², m/s, rad/s, m do chão ao eixo, rad, s

/** Um pedaço de corneta, aberto nas duas pontas: de dentro se vê o fundo. */
const funil = (cima, baixo, alto, lados) => new CylinderGeometry(cima, baixo, alto, lados, 1, true);

/**
 * O couro entre duas varas, com a barra recortada e a barriga que o vento faz.
 * `trecho` [u0, u1, t0, t1] tira só um pedaço, para um remendo, afastado `acima`.
 */
function painel([a, A], [b, B], N, M, [u0, u1, t0, t1] = [0, 1, 0, 1], acima = 0) {
  const p = [];
  const uv = [];
  const indices = [];
  const ponto = (de, ate, t) => de.map((v, i) => v + (ate[i] - v) * t);
  for (let k = 0; k <= M; k++) {
    const u = u0 + (u1 - u0) * (k / M);
    const fim = 1 - RECORTE * Math.sin(Math.PI * u) ** 0.8;
    for (let i = 0; i <= N; i++) {
      const s = t0 + (t1 - t0) * (i / N);
      const t = s * fim;
      const [q, r] = [ponto(a, A, t), ponto(b, B, t)];
      const barriga = 0.11 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, t + 0.15));
      p.push(q[0] + (r[0] - q[0]) * u, q[1] + (r[1] - q[1]) * u + barriga + acima, q[2] + (r[2] - q[2]) * u);
      uv.push(u, s);
    }
  }
  for (let k = 0; k < M; k++) {
    for (let i = 0; i < N; i++) {
      const n = k * (N + 1) + i;
      indices.push(n, n + 1, n + N + 1, n + 1, n + N + 2, n + N + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** O couro escurece junto das varas e na barra, onde pega mais mão, óleo e vento. */
function encardir(g) {
  const { color, uv } = g.attributes;
  for (let i = 0; i < color.count; i++) {
    const [u, t] = [uv.getX(i), uv.getY(i)];
    const quanto = (0.4 + 0.6 * Math.sin(Math.PI * u) ** 0.6) * (1 - 0.55 * Math.max(0, t - 0.8) / 0.2) * (0.75 + 0.25 * Math.min(1, t * 2));
    color.setXYZ(i, color.getX(i) * quanto, color.getY(i) * quanto, color.getZ(i) * quanto);
  }
  return g;
}

/** O osso de fora assume aos poucos depois do cotovelo. */
function dobrarAsa(g, { dentro, fora }) {
  const { position, skinIndex, skinWeight } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const t = Math.min(1, Math.max(0, (Math.abs(position.getX(i)) - COTOVELO[0] + 0.12) / 0.3));
    const quanto = t * t * (3 - 2 * t);
    skinIndex.setXY(i, dentro, fora);
    skinWeight.setXY(i, 1 - quanto, quanto);
  }
  return g;
}

/**
 * @param {number} [parte] de 0 a 1: quantos lados cada peça mantém
 * @param {{vulto?: boolean}} [opcoes] vulto: só a silhueta e a luz, para bem longe
 */
export function geometriaDoBatedor(parte = 1, { vulto = false } = {}) {
  const { anel, caixa, cilindro, esfera } = formas(parte);
  const p = [];
  const por = (osso, g, c, em, resto) => p.push(peca(g, c, { osso, em, ...resto }));
  const miudo = vulto ? () => {} : por;
  const deitado = [Math.PI / 2, 0, 0];

  // Tambor da sirene: frente em -Z. As janelas em volta mostram a luz de dentro.
  por(CORPO, cilindro(0.2, 0.25, 0.42, 20), ESMALTE, [0, 0, -0.2], { gira: deitado });
  por(CORPO, cilindro(0.27, 0.27, 0.26, 20), GRAFITE, [0, 0, 0.12], { gira: deitado });
  por(CORPO, cilindro(0.25, 0.1, 0.34, 18), ESMALTE_VELHO, [0, 0.01, 0.4], { gira: deitado });
  for (const z of [-0.41, -0.01, 0.25]) miudo(CORPO, anel(z < -0.3 ? 0.21 : 0.275, 0.022, 26), COBRE, [0, 0, z]);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    miudo(CORPO, caixa(0.055, 0.02, 0.19, 0.008), LUZ, [Math.sin(a) * 0.268, Math.cos(a) * 0.268, 0.12], { gira: [0, 0, -a], luz: 1.4 });
    if (i % 2) miudo(CORPO, cilindro(0.012, 0.012, 0.02, 6), COBRE, [Math.sin(a) * 0.235, Math.cos(a) * 0.235, -0.15], { gira: [0, 0, -a] });
  }
  // Espinha de chapas por cima, da corneta ao rabo.
  [[-0.34, 0.25, 0.1], [-0.1, 0.3, 0.13], [0.16, 0.31, 0.15], [0.42, 0.24, 0.11]].forEach(([z, y, alto], i) => {
    por(CORPO, caixa(0.05, alto, 0.24, 0.02), i % 2 ? ESMALTE_VELHO : ESMALTE, [0, y, z], { gira: [-0.35, 0, 0] });
  });
  // Pés de gancho, recolhidos debaixo do corpo.
  for (const s of [-1, 1]) {
    miudo(CORPO, haste([s * 0.13, -0.2, 0.08], [s * 0.18, -0.42, 0.22], 0.022, 0.016, 8), GRAFITE, [0, 0, 0]);
    miudo(CORPO, haste([s * 0.18, -0.42, 0.22], [s * 0.17, -0.47, 0.02], 0.016, 0.005, 8), COBRE, [0, 0, 0]);
    miudo(CORPO, esfera(0.03, 8), COBRE, [s * 0.18, -0.42, 0.22]);
    por(CORPO, esfera(0.1, 12), COBRE, [s * OMBRO[0], OMBRO[1], OMBRO[2]]);
  }

  // Corneta: origem no pescoço, a boca para -Y. Uma grande e duas menores, de lado.
  por(CORNETA, cilindro(0.075, 0.075, 0.24, 14), GRAFITE, [0, -0.08, 0]);
  for (let i = 0; i < 3; i++) miudo(CORNETA, anel(0.082, 0.014, 16), COBRE, [0, -0.02 - i * 0.055, 0], { gira: deitado });
  [[0.085, 0.11, 0.14, 0.25], [0.11, 0.19, 0.13, 0.375], [0.19, 0.34, 0.1, 0.485]].forEach(([de, ate, alto, y], i) => {
    por(CORNETA, funil(de, ate, alto, parte < 1 ? 12 : 28), i === 1 ? ESMALTE_VELHO : COBRE, [0, -y, 0]);
  });
  por(CORNETA, anel(0.34, 0.022, 30), ESMALTE, [0, -0.535, 0], { gira: deitado });
  por(CORNETA, cilindro(0.1, 0.1, 0.012, 22), LUZ, [0, -0.32, 0], { luz: 1.5 });
  miudo(CORNETA, esfera(0.045, 12), GRAFITE, [0, -0.36, 0]);
  for (let i = 0; i < 3; i++) { // a grade na frente da luz
    const a = (i / 3) * Math.PI;
    miudo(CORNETA, haste([Math.cos(a) * 0.2, -0.44, Math.sin(a) * 0.2], [-Math.cos(a) * 0.2, -0.44, -Math.sin(a) * 0.2], 0.009, 0.009, 6), GRAFITE, [0, 0, 0]);
  }
  for (const s of [-1, 1]) {
    miudo(CORNETA, haste([s * 0.06, -0.12, 0], [s * 0.2, -0.26, 0.03], 0.03, 0.036, 10), GRAFITE, [0, 0, 0]);
    por(CORNETA, funil(0.04, 0.115, 0.2, parte < 1 ? 8 : 18), COBRE, [s * 0.255, -0.345, 0.04], { gira: [0, 0, s * 0.55] });
    miudo(CORNETA, anel(0.115, 0.012, 18), ESMALTE, [s * 0.307, -0.43, 0.04], { gira: [Math.PI / 2, s * -0.55, 0] });
  }

  // Asas
  for (const asa of ASAS) {
    const { lado } = asa;
    const naAsa = (g, c, resto) => p.push(dobrarAsa(peca(g, c, resto), asa));
    const v = ([x, y, z]) => [x * lado, y, z];
    const varas = VARAS.map(([de, ate]) => [v(de), v(ate)]);
    naAsa(haste(v([0, 0, 0]), v(COTOVELO), 0.05, 0.036, parte < 1 ? 5 : 12), ESMALTE);
    naAsa(haste(v(COTOVELO), v(PUNHO), 0.036, 0.028, parte < 1 ? 5 : 12), ESMALTE);
    if (!vulto) {
      naAsa(esfera(0.055, 10), COBRE, { em: v(COTOVELO) });
      naAsa(esfera(0.045, 10), COBRE, { em: v(PUNHO) });
      naAsa(haste(v(PUNHO), v([1.24, 0.1, -0.56]), 0.02, 0.004, 8), GRAFITE); // a garra do polegar
    }
    varas.slice(1).forEach(([de, ate]) => naAsa(haste(de, ate, 0.02, 0.006, parte < 1 ? 4 : 8), COBRE));
    const [N, M] = vulto ? [2, 3] : parte < 1 ? [3, 4] : [10, 10];
    varas.slice(1).forEach((vara, i) => p.push(encardir(dobrarAsa(peca(painel(varas[i], vara, N, M), COURO_VELHO, { tipo: DE_COURO }), asa))));
    // Remendos diferentes em cada asa: panos costurados dos dois lados.
    if (!vulto) {
      const onde = lado > 0 ? [[1, [0.2, 0.62, 0.45, 0.72]], [3, [0.4, 0.8, 0.3, 0.55]]] : [[0, [0.3, 0.75, 0.5, 0.8]], [2, [0.25, 0.7, 0.35, 0.6]]];
      onde.forEach(([i, trecho], k) => {
        for (const acima of [-0.006, 0.006]) naAsa(painel(varas[i], varas[i + 1], 3, 4, trecho, acima), REMENDOS[(k + (lado > 0 ? 0 : 1)) % 3], { tipo: DE_PANO });
      });
    }
  }

  // Cauda: elos que afinam e, no fim, um leme de chapa com uma lanterna. Cada osso desce em -Y.
  CAUDA.forEach((osso, i) => {
    const r = 0.055 - i * 0.006;
    por(osso, cilindro(r, r * 0.8, ELO, 10), GRAFITE, [0, -ELO / 2, 0]);
    miudo(osso, anel(r * 1.15, 0.013, 14), i % 2 ? ESMALTE : COBRE, [0, -0.02, 0], { gira: deitado });
  });
  const leme = CAUDA.at(-1);
  for (const s of [-1, 1]) por(leme, caixa(0.2, 0.34, 0.018, 0.008), s > 0 ? ESMALTE : ESMALTE_VELHO, [s * 0.095, -ELO - 0.08, 0], { gira: [0, 0, s * 0.45] });
  por(leme, esfera(0.045, 10), LUZ, [0, -ELO - 0.02, 0.03], { luz: 1.6 });
  return juntar(p, { articulada: true });
}

const BRILHO = /* glsl */ `
  float fio = pow(1. - saturate(-dot(olhar, n)), 3.5);
  outgoingLight += (uNeblina * .4 + uLuzCor * .06 * smoothstep(-.2, .8, dot(n, uParaLuz))) * fio * (.35 + .65 * saturate(n.y + .3));
  // Couro fino: contra o buraco negro, a luz atravessa.
  if (gTipo > 1.5) outgoingLight += uLuzCor * diffuseColor.rgb * 1.1 * pow(max(dot(olhar, uParaLuz), 0.), 2.);
  else if (gTipo > .5) outgoingLight += uLuzCor * diffuseColor.rgb * .35 * pow(max(dot(olhar, uParaLuz), 0.), 2.);
  outgoingLight += vec3(1.4, .55, .16) * uDor * (.1 + fio);
  if (gLuz > 0.) outgoingLight = uDentro * gLuz;`;

const VULTO_A = 70; // m

/** @param {{scene: import('three').Scene, geometrias?: {perto:object, longe:object, vulto:object}}} opcoes */
export function criarBatedor({ scene, geometrias }) {
  const minhas = geometrias ?? {
    perto: geometriaDoBatedor(), longe: geometriaDoBatedor(0.45), vulto: geometriaDoBatedor(0.45, { vulto: true }),
  };
  const uDentro = { value: new Color() };
  const uDor = { value: 0 };
  const uCorpo = { value: new Vector4() }; // estica a partir de baixo dele
  const tinta = criarTinta('batedor', {
    puxa: VIVO, lados: true, metal: 0.45, ferrugem: 1, corroi: 0.05, detalhe: 2.4, relevo: 0.002,
    funcoes: 'uniform vec3 uDentro; uniform float uDor;', brilho: BRILHO, uniforms: { uDentro, uDor, uCorpo },
    neblina: 'mix(comNeblina(gl_FragColor.rgb, vMundo), gl_FragColor.rgb, .45)', // escuro contra o céu
  });
  const { malha, ossos } = criarCorpo(minhas.perto, tinta, OSSOS, 3.2);
  const olho = criarOlho();
  scene.add(malha, olho.malha);

  let relogio = Math.random() * 20;
  let fase = relogio;
  let antes = null;
  let rapidez = 3.6; // m/s
  let deLado = 0; // inclina para dentro da curva
  let dor = 0; // 1 quando leva um tiro, e cai a 0
  let queda = null; // { y, vy, giro, noChaoSeg }
  let deitado = 0;
  let ultimoY = 0;
  const pose = { ...POSES.rondar };
  const luz = { ...LUZES.rondar, cor: [...LUZES.rondar.cor] };
  const Y = new Vector3(0, 1, 0);
  const X = new Vector3(1, 0, 0);
  const Z = new Vector3(0, 0, 1);
  const corpo = new Quaternion();
  const giro = new Quaternion();
  const dentro = new Quaternion();
  const dobra = new Quaternion();
  const onde = new Vector3();
  const v = Array.from({ length: 6 }, () => new Vector3());
  const cauda = CAUDA.map(() => new Vector3()); // onde estava o fim de cada elo: ela vem atrás
  const noMundo = ([x, y, z], em) => em.set(x, y, z).applyQuaternion(corpo).add(onde);

  function trocar(b, camera) {
    const longe = camera ? Math.hypot(b.x - camera.x, b.z - camera.z) : 0;
    malha.visible = true;
    if (longe > VULTO_A && AR.uEngole.value === 0) malha.geometry = minhas.vulto;
    else trocarPorDistancia(malha, minhas, b, camera);
    malha.castShadow = longe < (b.estado === 'morto' ? 12 : 40);
  }

  return {
    malha,
    /** Onde ele está agora, no mundo: é dali que saem as faíscas. */
    onde,
    acertar() {
      dor = 1;
    },
    esconder() {
      malha.visible = olho.malha.visible = false;
    },
    /**
     * Morto, `y` não vem: vem `caiDe`, e `assentado` se já estava no chão quando apareceu.
     * @returns {boolean} se bateu no chão neste quadro
     * @param {number} dt 
     * @param {{x:number,y?:number,z:number,rotY:number,estado:EstadoDoBatedor,caiDe?:number,assentado?:boolean}} b  y é a altura no mundo
     */
    atualizar(dt, b, camera) {
      const morto = b.estado === 'morto';
      const chao = altura(b.z);
      if (morto && queda?.noChaoSeg > QUEDA.assentaSeg) {
        trocar(b, camera);
        return false;
      }
      const passo = Math.min(dt, 0.1);
      relogio += passo;
      let bateu = false;
      if (morto) {
        if (!queda) {
          const y = b.assentado ? chao + QUEDA.barriga : antes ? ultimoY : chao + (b.caiDe ?? 0);
          queda = { y, vy: 0, giro: 0, noChaoSeg: b.assentado ? 1 : 0 };
          if (b.assentado) { // já estava parado: sem o resto da batida de asa
            deitado = 1;
            Object.assign(pose, POSES.morto);
          }
        }
        if (queda.y > chao + QUEDA.barriga) {
          queda.vy = Math.min(QUEDA.maxima, queda.vy + QUEDA.g * passo);
          queda.y = Math.max(chao + QUEDA.barriga, queda.y - queda.vy * passo);
          queda.giro += QUEDA.gira * passo * Math.min(1, queda.vy / 6);
          bateu = queda.y <= chao + QUEDA.barriga;
        } else {
          queda.noChaoSeg += passo;
          deitado = aproximar(deitado, 1, 9, passo);
        }
      }
      const y = morto ? queda.y : b.y;
      ultimoY = y;
      const caindo = morto ? 1 - deitado : 0;
      dor = Math.max(0, dor - passo / 0.35);
      const rotY = b.rotY + (queda?.giro ?? 0);
      trocar(b, camera);
      malha.userData.anda = malha.geometry !== minhas.vulto && (!morto || queda.noChaoSeg < QUEDA.assentaSeg); // corpo parado não precisa medir velocidade em pos.js
      if (antes && dt > 0) rapidez = aproximar(rapidez, Math.hypot(b.x - antes.x, b.z - antes.z) / dt, 14, passo);
      const jeito = b.estado === 'rondar' && rapidez < PAROU ? 'encarar' : b.estado;
      const alvo = POSES[jeito];
      for (const k of Object.keys(pose)) pose[k] = aproximar(pose[k], alvo[k], 4, passo);
      const virou = antes && dt > 0 && !morto ? Math.atan2(Math.sin(b.rotY - antes.rotY), Math.cos(b.rotY - antes.rotY)) / dt : 0;
      deLado = aproximar(deLado, morto ? QUEDA.tomba + caindo * 0.9 : Math.max(-0.7, Math.min(0.7, virou * 0.8)), morto ? 7 : 3, passo);
      const novo = !antes;
      antes = { x: b.x, z: b.z, rotY: b.rotY };

      // Rondando, bate algumas vezes e plana; avisando, bate sem parar para ficar no lugar.
      const planando = pose.plana * (0.5 + 0.5 * Math.sin(relogio * 0.9));
      fase += passo * pose.bate * (1 - planando * 0.7);
      const bate = Math.sin(fase) * pose.abre * (1 - planando * 0.85);
      const atrasada = Math.sin(fase - 0.9) * pose.abre * (1 - planando * 0.85);
      const treme = pose.treme * Math.sin(relogio * 47) * 0.012 + dor * dor * Math.sin(relogio * 61) * 0.09;

      onde.set(b.x + treme, y - bate * 0.22, b.z);
      uCorpo.value.set(b.x, morto ? chao - 0.6 : y - 1, b.z, 0);
      corpo.setFromAxisAngle(Y, rotY).multiply(giro.setFromAxisAngle(Z, deLado)).multiply(giro.setFromAxisAngle(X, pose.inclina + caindo * 0.5 + dor * 0.25));
      ossos[CORPO].position.copy(onde);
      ossos[CORPO].quaternion.copy(corpo);

      // A corneta varre o chão; avisando, aponta para baixo e pulsa.
      const varre = morto ? 0.35 : Math.sin(relogio * 0.7) * 0.5 * (1 - pose.treme);
      const desce = pose.corneta - pose.inclina;
      const rumo = v[0].set(-Math.sin(varre) * Math.cos(desce), Math.sin(desce), -Math.cos(varre) * Math.cos(desce)).applyQuaternion(corpo);
      const pescoco = noMundo(PESCOCO, v[1]);
      apontar(ossos[CORNETA], pescoco, v[2].copy(pescoco).add(rumo), v[3].set(0, 1, 0).applyQuaternion(corpo));
      const sopro = 1 + pose.treme * 0.07 * Math.sin(relogio * 10);
      ossos[CORNETA].scale.set(sopro, 1, sopro);

      for (const { dentro: osso, fora, lado } of ASAS) {
        const ombro = noMundo([OMBRO[0] * lado, OMBRO[1], OMBRO[2]], v[2]);
        dentro.copy(corpo).multiply(giro.setFromAxisAngle(Z, lado * (morto ? caindo * 0.95 + deitado * -0.2 - lado * deLado * deitado : 0.16 + bate)));
        ossos[osso].position.copy(ombro);
        ossos[osso].quaternion.copy(dentro);
        // A ponta chega depois e dobra para baixo na subida.
        dobra.setFromAxisAngle(Z, lado * (morto ? caindo * (0.5 + 0.35 * Math.sin(relogio * 23 + lado)) + deitado * (lado < 0 ? 0.75 : 0.1) : -0.22 + atrasada * 0.9 - bate * 0.35)); // a esquerda quebrou
        const cotovelo = v[3].set(COTOVELO[0] * lado, COTOVELO[1], COTOVELO[2]);
        const depois = v[4].copy(cotovelo).applyQuaternion(dobra);
        ossos[fora].position.copy(ombro).add(cotovelo.sub(depois).applyQuaternion(dentro));
        ossos[fora].quaternion.copy(dentro).multiply(dobra);
      }

      // Cada elo quer ficar atrás do anterior, um pouco caído, e chega com atraso.
      const de = noMundo(RABO, v[2]);
      const tras = v[3].set(0, -0.14 - 0.5 * pose.treme, 1).applyQuaternion(corpo);
      tras.y += caindo * 1.2; // na queda ela fica para cima
      tras.normalize();
      const cima = v[4].set(0, 1, 0).applyQuaternion(corpo);
      CAUDA.forEach((osso, i) => {
        const quer = v[5].copy(de).addScaledVector(tras, ELO).addScaledVector(X, Math.sin(relogio * 2.2 - i * 0.7) * 0.02 * (i + 1));
        quer.y += Math.sin(relogio * 1.7 - i * 0.8) * 0.014 * (i + 1);
        if (morto) quer.y = Math.max(quer.y, chao + 0.06);
        if (novo || cauda[i].distanceTo(quer) > 1.5) cauda[i].copy(quer);
        else cauda[i].lerp(quer, 1 - Math.exp(-(16 - i * 1.7) * passo));
        cauda[i].sub(de).setLength(ELO).add(de);
        apontar(ossos[osso], de, cauda[i], cima);
        de.copy(cauda[i]);
      });
      malha.boundingSphere.center.copy(onde);

      const quer = LUZES[jeito];
      for (const k of ['forca', 'raio', 'pisca']) luz[k] = aproximar(luz[k], quer[k], 6, passo);
      luz.cor.forEach((c, i) => { luz.cor[i] = aproximar(c, quer.cor[i], 6, passo); });
      const pulso = b.estado === 'avisar' ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(relogio * luz.pisca * Math.PI * 2)) : 0.9 + 0.1 * Math.sin(relogio * 1.3);
      // Morrendo, a luz falha até apagar.
      const falha = morto ? caindo * (Math.sin(relogio * 31) > 0 ? 1 : 0.15) : 1;
      uDentro.value.setRGB(...luz.cor).multiplyScalar((0.2 + luz.forca * 0.6) * pulso * falha + dor * 0.8);
      uDor.value = dor * dor;
      olho.uniforms.uCor.value.setRGB(...luz.cor);
      // De lado, a corneta esconde a luz de dentro.
      const deFrente = camera ? v[5].set(camera.x, camera.y, camera.z).sub(pescoco).normalize().dot(rumo) : 1;
      olho.uniforms.uForca.value = luz.forca * pulso * falha * Math.min(1, Math.max(0, (deFrente - 0.25) / 0.45));
      olho.uniforms.uRaio.value = luz.raio;
      olho.uniforms.uTapa.value = Math.min(1, olho.uniforms.uForca.value);
      olho.uniforms.uVira.value.copy(rumo);
      esticarCorpo(olho.malha.position.copy(pescoco).addScaledVector(rumo, 0.36), uCorpo.value, camera);
      olho.malha.visible = AR.uEngole.value === 0 && (!morto || caindo > 0.05); // na queda do fim o corpo vira fio, e a luz ficaria para trás
      return bateu;
    },
    destruir() {
      scene.remove(malha, olho.malha);
      malha.skeleton.dispose();
      tinta.dispose();
      olho.malha.geometry.dispose();
      olho.malha.material.dispose();
      if (!geometrias) for (const g of Object.values(minhas)) g.dispose();
    },
  };
}
