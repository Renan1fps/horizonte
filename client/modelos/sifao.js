// O sifão: um fole vivo sobre três pernas de arame, com uma tromba que termina em corneta. É da oficina da
// máquina grande: o mesmo esmalte, cobre e grafite. Suga o ar das pessoas, e a barriga acende conforme enche.
import { Color, Vector3, Vector4 } from 'three';
import { altura } from '../../shared/terreno.js';
import {
  apontar, aproximar, criarCorpo, criarTinta, formas, joelho, juntar, peca, trocarPorDistancia,
} from './pecas.js';
import { AR, VIVO } from '../shaders/atmosfera.js';
import { quantoSolta } from '../voo.js';

const ESMALTE = '#6e634f';
const ESMALTE_VELHO = '#4b4234';
const GRAFITE = '#26282b';
const COBRE = '#8a4f2c';
const COURO_VELHO = '#2f2019';
const LUZ = '#ffffff'; // a cor de verdade vem do quanto ele já sugou

const BASE = 0;
const DOBRAS = [1, 2, 3, 4]; // os gomos do fole, de baixo para cima
const TOPO = 5;
const TROMBA = [6, 7, 8, 9, 10, 11];
const PERNAS = [
  { ossos: [12, 13], angulo: 0.55 },
  { ossos: [14, 15], angulo: -0.55 },
  { ossos: [16, 17], angulo: Math.PI },
];
const OSSOS = 18;
const COXA = 0.62;
const CANELA = 0.78;
const GOMO = 0.115; // altura de cada gomo em repouso
const MORTO_BOIA = 0.6; // o corpo no chão estica como se estivesse nesta altura
const ELO = 0.2; // comprimento de cada pedaço da tromba
const PASSO_SEG = 0.17;
const TORTO = 0.3; // m fora do lugar para levantar o pé

const SOME_A = 130; // m
const VULTO_A = 28; // m: daqui para longe, só a silhueta
const SOMBRA_ATE = { vivo: 20, morto: 10 }; // m: o corpo caído já está rente ao chão
const PARA_DE_SE_MEXER_SEG = 3; // depois de morto

/**
 * @param {number} [parte] de 0 a 1: quantos lados cada peça mantém
 * @param {{vulto?: boolean}} [opcoes] vulto: só o que forma a silhueta e a luz da barriga, para bem longe
 */
export function geometriaDoSifao(parte = 1, { vulto = false } = {}) {
  const { anel, caixa, cilindro, esfera } = formas(parte);
  const p = [];
  const por = (osso, g, c, em, resto) => p.push(peca(g, c, { osso, em, ...resto }));
  const miudo = vulto ? () => {} : por; // aros, varetas e juntas: de longe, menores que um ponto da tela

  // Base: uma bacia de cobre, de onde saem as pernas.
  por(BASE, cilindro(0.3, 0.17, 0.16, 16), COBRE, [0, 0, 0]);
  miudo(BASE, anel(0.3, 0.028, 22), GRAFITE, [0, 0.08, 0], { gira: [Math.PI / 2, 0, 0] });
  miudo(BASE, esfera(0.15, 12), GRAFITE, [0, -0.08, 0], { escala: [1, 0.7, 1] });
  for (const { angulo } of PERNAS) {
    miudo(BASE, esfera(0.075, 10), COBRE, [-Math.sin(angulo) * 0.22, -0.04, -Math.cos(angulo) * 0.22]);
  }

  // Fole: gomos de couro com aro de metal; o vão entre eles mostra a luz de dentro.
  DOBRAS.forEach((osso, i) => {
    const r = [0.31, 0.335, 0.33, 0.29][i];
    por(osso, cilindro(r * 0.8, r, GOMO * 0.5, 18), COURO_VELHO, [0, GOMO * 0.25, 0], { tipo: 2 });
    miudo(osso, cilindro(r, r * 0.8, GOMO * 0.5, 18), COURO_VELHO, [0, -GOMO * 0.25, 0], { tipo: 2 });
    miudo(osso, anel(r, 0.013, 24), i % 2 ? COBRE : ESMALTE, [0, 0, 0], { gira: [Math.PI / 2, 0, 0] });
    por(osso, cilindro(r * 0.79, r * 0.79, GOMO * 0.36, 18), LUZ, [0, GOMO * 0.5, 0], { luz: 1.6 });
  });

  // Topo: a tampa de esmalte amassada, com duas varetas que guiam o fole.
  por(TOPO, esfera(0.27, 18), ESMALTE, [0, 0.02, 0], { escala: [1, 0.55, 1] });
  miudo(TOPO, anel(0.265, 0.03, 22), ESMALTE_VELHO, [0, 0, 0], { gira: [Math.PI / 2, 0, 0] });
  miudo(TOPO, caixa(0.1, 0.05, 0.34, 0.02), ESMALTE_VELHO, [0, 0.15, 0.03], { gira: [0.12, 0, 0] });
  miudo(TOPO, cilindro(0.05, 0.065, 0.09, 10), COBRE, [0, 0.17, 0.16], { gira: [0.4, 0, 0] });
  for (const s of [-1, 1]) {
    miudo(TOPO, cilindro(0.013, 0.013, 0.62, 6), GRAFITE, [s * 0.35, -0.24, 0.04]);
    miudo(TOPO, caixa(0.13, 0.03, 0.05, 0.01), GRAFITE, [s * 0.3, 0.02, 0.04]);
    miudo(TOPO, esfera(0.026, 8), COBRE, [s * 0.35, -0.56, 0.04]);
  }

  // Tromba: elos que afinam, e no fim a corneta. Cada osso desce em -Y.
  TROMBA.forEach((osso, i) => {
    const r = 0.085 - i * 0.007;
    por(osso, cilindro(r, r * 0.92, ELO * 1.04, 10), COURO_VELHO, [0, -ELO / 2, 0], { tipo: 2 });
    for (const y of [0.15, 0.5, 0.85]) miudo(osso, anel(r * 1.02, 0.011, 14), i % 2 ? COBRE : GRAFITE, [0, -ELO * y, 0], { gira: [Math.PI / 2, 0, 0] });
  });
  const boca = TROMBA.at(-1);
  por(boca, cilindro(0.05, 0.13, 0.15, 16), COBRE, [0, -ELO - 0.05, 0]);
  miudo(boca, anel(0.13, 0.014, 20), ESMALTE, [0, -ELO - 0.125, 0], { gira: [Math.PI / 2, 0, 0] });
  miudo(boca, cilindro(0.1, 0.1, 0.012, 16), LUZ, [0, -ELO - 0.1, 0], { luz: 1.3 });

  // Pernas de arame, com um pé pequeno.
  for (const { ossos: [coxa, canela] } of PERNAS) {
    por(coxa, cilindro(0.034, 0.026, COXA, 8), GRAFITE, [0, -COXA / 2, 0]);
    miudo(coxa, caixa(0.075, 0.34, 0.03, 0.012), ESMALTE, [0, -0.24, 0.036]);
    miudo(canela, esfera(0.045, 8), COBRE, [0, 0, 0]);
    por(canela, cilindro(0.024, 0.012, CANELA, 7), GRAFITE, [0, -CANELA / 2, 0]);
    miudo(canela, cilindro(0.014, 0.05, 0.04, 8), COBRE, [0, -CANELA + 0.02, 0]);
  }
  return juntar(p, { articulada: true });
}

const BRILHO = /* glsl */ `
  float fio = pow(1. - saturate(-dot(olhar, n)), 3.5);
  outgoingLight += (uNeblina * .4 + uLuzCor * .06 * smoothstep(-.2, .8, dot(n, uParaLuz))) * fio * (.35 + .65 * saturate(n.y + .3));
  outgoingLight += vec3(1.4, .55, .16) * uDor * (.12 + fio);
  if (gLuz > 0.) outgoingLight = uDentro * gLuz;`;

const FRIO = new Color(0.1, 0.34, 0.42); // vazio
const CHEIO = new Color(0.55, 1.75, 2.1); // farto de ar

/**
 * Um sifão. Vivo ou morto é o mesmo corpo: ao morrer, ele cai e para onde está.
 * @param {{scene: import('three').Scene, geometrias: {perto: import('three').BufferGeometry, longe?: import('three').BufferGeometry, vulto?: import('three').BufferGeometry}}} opcoes
 */
export function criarSifaoVisivel({ scene, geometrias }) {
  const uDentro = { value: new Color() };
  const uDor = { value: 0 };
  const uCorpo = { value: new Vector4() }; // estica a partir dos próprios pés
  const tinta = criarTinta('sifao', {
    puxa: VIVO,
    metal: 0.45, ferrugem: 1, corroi: 0.05, detalhe: 3, relevo: 0.002, funcoes: 'uniform vec3 uDentro; uniform float uDor;',
    brilho: BRILHO, uniforms: { uDentro, uDor, uCorpo }, neblina: 'mix(comNeblina(gl_FragColor.rgb, vMundo), gl_FragColor.rgb, .28)',
  });
  const { malha, ossos } = criarCorpo(geometrias.perto, tinta, OSSOS, 2.2);
  scene.add(malha);

  let relogio = Math.random() * 20;
  let antes = null;
  let vx = 0;
  let vz = 0;
  let cheio = 0;
  let dor = 0;
  let caido = 0;
  let mortoSeg = 0;
  let estica = 0; // 0 a tromba fareja o chão, 1 aponta para a presa
  let vulto = false;
  let andando = -1; // qual perna está no ar
  const pes = PERNAS.map(() => ({ chao: new Vector3(), de: new Vector3(), t: 1 }));
  const v = Array.from({ length: 10 }, () => new Vector3());
  const frente = new Vector3();
  const direita = new Vector3();
  const cima = new Vector3();
  const ponta = new Vector3();
  const boca = new Vector3();

  function descanso(angulo, x, z, rotY, abre, em) {
    const a = rotY + angulo;
    em.set(x - Math.sin(a) * abre, 0, z - Math.cos(a) * abre);
    em.y = altura(em.z);
    return em;
  }

  function pisar(dt, m) {
    const rapidez = Math.hypot(vx, vz);
    PERNAS.forEach(({ angulo }, i) => {
      const pe = pes[i];
      const alvo = descanso(angulo, m.x, m.z, m.rotY, 0.62, v[0]);
      alvo.x += vx * 0.16;
      alvo.z += vz * 0.16;
      if (pe.t >= 1 && andando < 0 && alvo.distanceTo(pe.chao) > TORTO) {
        pe.t = 0;
        pe.de.copy(pe.chao);
        andando = i;
      }
      if (pe.t >= 1) return;
      pe.t = Math.min(1, pe.t + dt / PASSO_SEG);
      pe.chao.lerpVectors(pe.de, alvo, pe.t);
      pe.chao.y = altura(pe.chao.z) + Math.sin(pe.t * Math.PI) * (0.12 + Math.min(rapidez, 4) * 0.03);
      if (pe.t >= 1) andando = -1;
    });
  }

  return {
    malha,
    /** A boca da corneta, no mundo. */
    boca,
    acertar() {
      dor = 1;
    },
    /** @param {{x:number,z:number,rotY:number,estado:string}} m @param {{x:number,y:number,z:number}|null} presa */
    atualizar(dt, m, presa, camera) {
      const morto = m.estado === 'morto';
      const longe = camera ? Math.hypot(m.x - camera.x, m.z - camera.z) : 0;
      malha.visible = longe < SOME_A;
      // Com folga, para não trocar a cada quadro em cima da linha. Na queda todos correm juntos pela tela.
      vulto = Boolean(geometrias.vulto) && longe > VULTO_A - (vulto ? 3 : 0) && AR.uEngole.value === 0;
      if (vulto) malha.geometry = geometrias.vulto;
      else trocarPorDistancia(malha, geometrias, m, camera);
      malha.castShadow = longe < (morto ? SOMBRA_ATE.morto : SOMBRA_ATE.vivo);
      // O buraco negro tira o chão dele: o servidor diz quanto e a que altura; na queda, todos.
      const solto = morto ? 0 : Math.max(m.solto ?? 0, quantoSolta(AR.uEngole.value));
      const ergue = m.ergue ?? 0;
      uCorpo.value.set(m.x, altura(m.z) + ergue - (morto ? MORTO_BOIA : 0), m.z, solto);
      if (morto && mortoSeg > PARA_DE_SE_MEXER_SEG) return;
      if (morto) mortoSeg += dt;
      const passo = Math.min(dt, 0.1);
      relogio += passo;
      const saltou = !antes || Math.hypot(m.x - antes.x, m.z - antes.z) > 3;
      if (saltou) {
        PERNAS.forEach(({ angulo }, i) => {
          descanso(angulo, m.x, m.z, m.rotY, 0.62, pes[i].chao);
          pes[i].t = 1;
        });
        andando = -1;
        vx = vz = 0;
        if (morto) caido = 1; // já estava no chão quando apareceu
      } else if (dt > 0) {
        vx = aproximar(vx, (m.x - antes.x) / dt, 12, passo);
        vz = aproximar(vz, (m.z - antes.z) / dt, 12, passo);
      }
      antes = { x: m.x, z: m.z };
      caido = aproximar(caido, morto ? 1 : 0, 5, passo);
      malha.userData.anda = !vulto && (!morto || caido < 0.99); // corpo parado não precisa medir velocidade em pos.js
      if (!morto && !saltou) pisar(passo, m);

      const suga = m.estado === 'sugar';
      cheio = aproximar(cheio, suga ? 1 : m.estado === 'saciado' ? 0.8 : 0, suga ? 0.35 : 0.5, passo);
      dor = Math.max(0, dor - passo / 0.4);
      const ferido = m.estado === 'ferido' ? 1 - solto : 0;
      estica = aproximar(estica, morto ? 0 : suga ? 1 - solto : m.estado === 'seguir' ? 0.45 : 0, 7, passo);

      // O corpo: baixo quando cai, inclinado para onde vai.
      frente.set(-Math.sin(m.rotY), 0, -Math.cos(m.rotY));
      direita.set(Math.cos(m.rotY), 0, -Math.sin(m.rotY));
      cima.set(0, 1, 0).addScaledVector(frente, 0.1 + estica * 0.18 - ferido * 0.5 - dor * 0.3)
        .addScaledVector(direita, Math.sin(relogio * 1.3) * 0.05 * (1 - caido) + caido * 2.4 + Math.sin(relogio * 2.3) * 0.7 * solto)
        .addScaledVector(frente, Math.sin(relogio * 1.7 + 1) * 0.5 * solto).normalize();
      const alto = 0.72 + Math.sin(relogio * 2.1) * 0.015 - ferido * 0.18;
      const base = v[1].set(m.x, altura(m.z) + ergue + alto * (1 - caido) + 0.24 * caido, m.z);
      const tras = v[2].copy(frente).negate();
      const embaixo = v[3];
      apontar(ossos[BASE], base, embaixo.copy(base).sub(cima), tras);

      // O fole respira: devagar andando, forte sugando, murcho quando morre.
      const folego = suga ? Math.sin(relogio * 7) * 0.3 : Math.sin(relogio * 2.4) * 0.12;
      const gomo = GOMO * (1 + (folego + cheio * 0.3) * (1 - caido) - caido * 0.4 - ferido * 0.25);
      const no = v[4].copy(base).addScaledVector(cima, 0.1);
      for (const osso of DOBRAS) {
        no.addScaledVector(cima, gomo * 0.5);
        apontar(ossos[osso], no, embaixo.copy(no).sub(cima), tras);
        no.addScaledVector(cima, gomo * 0.5);
      }
      no.addScaledVector(cima, 0.05);
      apontar(ossos[TOPO], no, embaixo.copy(no).sub(cima), tras);

      // A tromba sai da frente do topo e faz uma curva até a ponta.
      const raiz = v[5].copy(no).addScaledVector(frente, 0.2);
      const varre = Math.sin(relogio * 1.7) * 0.45 * (1 - estica) * (1 - caido);
      ponta.copy(raiz).addScaledVector(frente, 0.55).addScaledVector(direita, varre + caido * 0.5);
      ponta.y = altura(ponta.z) + ergue + 0.2 - caido * 0.12;
      // Solta, a tromba chicoteia para o buraco.
      ponta.addScaledVector(AR.uBuraco.value, 0.7 * solto).addScaledVector(direita, Math.sin(relogio * 7) * 0.4 * solto);
      ponta.y += (1.2 + Math.sin(relogio * 5) * 0.4) * solto;
      if (presa && estica > 0.01) {
        const rumo = v[6].set(presa.x, presa.y, presa.z).sub(raiz);
        rumo.setLength(Math.min(rumo.length(), ELO * TROMBA.length * 0.97));
        ponta.lerp(rumo.add(raiz), estica);
      }
      const arco = v[7].copy(raiz).addScaledVector(frente, 0.5 - caido * 0.3);
      arco.y += (0.3 + Math.sin(relogio * 3) * 0.04) * (1 - caido) * (1 - estica * 0.6);
      const de = v[8].copy(raiz);
      TROMBA.forEach((osso, i) => {
        const t = (i + 1) / TROMBA.length;
        const para = v[9].copy(raiz).multiplyScalar((1 - t) ** 2)
          .addScaledVector(arco, 2 * t * (1 - t)).addScaledVector(ponta, t * t);
        apontar(ossos[osso], de, para, cima);
        // O elo tem tamanho fixo; a curva dá só a direção, e uma folga curta encolhe ou estica o couro.
        const estira = Math.min(1.5, Math.max(0.5, de.distanceTo(para) / ELO));
        ossos[osso].scale.set(1, estira, 1);
        de.copy(para);
      });
      boca.copy(de);

      PERNAS.forEach(({ ossos: [coxa, canela], angulo }, i) => {
        const a = m.rotY + angulo;
        const fora = v[6].set(-Math.sin(a), 0, -Math.cos(a));
        const quadril = v[0].copy(base).addScaledVector(fora, 0.2);
        const pe = v[7].copy(pes[i].chao).addScaledVector(fora, caido * 0.35);
        // Sem chão, as pernas pendem e esperneiam.
        if (solto > 0) pe.lerp(v[8].copy(quadril).addScaledVector(fora, 0.55 + 0.35 * Math.sin(relogio * 11 + i * 2.1)).addScaledVector(cima, -0.95 + 0.4 * Math.sin(relogio * 9 + i * 1.3)), solto);
        const polo = v[8].copy(fora);
        polo.y = 0.9 - caido * 0.5;
        const meio = joelho(quadril, pe, COXA, CANELA, polo, v[9]);
        apontar(ossos[coxa], quadril, meio, polo);
        apontar(ossos[canela], meio, pe, polo);
      });
      malha.boundingSphere.center.copy(base);

      const pulsa = 0.8 + 0.2 * Math.sin(relogio * (suga ? 14 : 2.4));
      uDentro.value.copy(FRIO).lerp(CHEIO, cheio).multiplyScalar(pulsa * (1 - caido * 0.97));
      uDor.value = dor * dor;
    },
    destruir() {
      scene.remove(malha);
      malha.skeleton.dispose();
      tinta.dispose();
    },
  };
}

/** Para onde a tromba aponta: o peito de quem está mais perto e de pé. */
export function presaDe({ x, z }, jogadores, ate) {
  let melhor = null;
  let menor = ate;
  for (const j of jogadores) {
    const d = Math.hypot(j.x - x, j.z - z);
    if (j.estado !== 'ativo' || d >= menor) continue;
    menor = d;
    melhor = j;
  }
  return melhor && { id: melhor.id, x: melhor.x, y: altura(melhor.z) + (melhor.salto ?? 0) + 1.3, z: melhor.z };
}
