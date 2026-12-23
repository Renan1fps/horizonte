// Os esconderijos: cabanas de tábua e zinco na Crista e na Mata, e um pedaço de casco no Fundo.
// Lugares, medidas e paredes vêm de shared/cabanas.js; aqui é só o que se vê. Uma chamada de desenho por tipo.
import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { CABANAS, MEDIDAS } from '../../shared/cabanas.js';
import { altura, gerador } from '../../shared/terreno.js';
import { COURO, PANO, anel, caixa, cilindro, criarTinta, haste, juntar, peca, reta } from './pecas.js';

const { largo, fundo, altura: ALTO, parede, entrada } = MEDIDAS;
const MADEIRA = COURO; // nesta tinta, o tipo do couro vira tábua
const TABUAS = ['#6b5540', '#5c4a39', '#75604a', '#4f4234', '#665a4b'];
const VIGA = '#43352a';
const ZINCO = ['#77736a', '#6a5a4a', '#7d4f33', '#5f6362'];
const LONA = '#4d5540';
const FERRO = '#33363a';
const CASCO = ['#a89a80', '#8d8068', '#8c4f30', '#6d6353'];
const QUEIMADO = '#1d1916';
const LUZ = '#ffb052';

const U = largo / 2;
const W = fundo / 2;
const PORTA = entrada / 2;
const ENTERRA = 1.5; // m: o vale inclina, e ninguém pode ver por baixo da parede

/** A lanterna ao lado da entrada: de longe, é ela que diz que ali há um abrigo. */
function lanterna(por, x, y, z) {
  por(haste([x, y + 0.22, z + 0.3], [x, y + 0.22, z], 0.014, 0.014, 6), FERRO, [0, 0, 0]);
  por(cilindro(0.075, 0.095, 0.05, 10), FERRO, [x, y + 0.15, z]);
  por(cilindro(0.06, 0.06, 0.16, 10), LUZ, [x, y + 0.05, z], { luz: 1.5 });
  por(cilindro(0.085, 0.085, 0.03, 10), FERRO, [x, y - 0.045, z]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    por(cilindro(0.006, 0.006, 0.18, 4), FERRO, [x + Math.cos(a) * 0.075, y + 0.05, z + Math.sin(a) * 0.075]);
  }
}

// Eixos da peça: x é o lado, y para cima, e a entrada olha para -Z.
function geometriaDaCabana() {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  const acaso = gerador(907);
  const sorte = (de, ate) => de + acaso() * (ate - de);
  const madeira = { tipo: MADEIRA };
  // O telhado cai para trás: por dentro ele começa onde a parede acaba.
  const teto = (z) => ALTO + 0.12 - (z / W) * 0.2;

  /** Tábuas em pé, desiguais, de (x0, z0) a (x1, z1), com um forro escuro que não deixa ver através. */
  function tabuas(x0, z0, x1, z1) {
    const comprido = Math.hypot(x1 - x0, z1 - z0);
    const quantas = Math.max(1, Math.round(comprido / 0.27));
    const vira = -Math.atan2(z1 - z0, x1 - x0);
    const [nx, nz] = [Math.sin(vira), Math.cos(vira)]; // para fora ou para dentro: tanto faz, há tábua dos dois lados
    const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    const alto = Math.min(teto(z0), teto(z1)) + ENTERRA;
    por(reta(comprido, alto - 0.08, 0.05), '#2c231b', [mx, alto / 2 - ENTERRA, mz], { gira: [0, vira, 0], ...madeira });
    for (const lado of [-1, 1]) {
      for (let i = 0; i < quantas; i++) {
        const t = (i + 0.5) / quantas;
        const falta = acaso() < 0.09 ? sorte(0.3, 0.9) : 0; // uma ou outra quebrou em cima
        const h = alto + sorte(-0.06, 0.02) - falta;
        por(reta(comprido / quantas - sorte(0.008, 0.03), h, 0.04), TABUAS[Math.floor(acaso() * TABUAS.length)],
          [x0 + (x1 - x0) * t + nx * lado * 0.07, h / 2 - ENTERRA, z0 + (z1 - z0) * t + nz * lado * 0.07],
          { gira: [0, vira, sorte(-0.012, 0.012)], ...madeira });
      }
      for (const y of [0.55, 1.75]) {
        por(reta(comprido, 0.11, 0.05), VIGA, [mx + nx * lado * 0.115, y + sorte(-0.04, 0.04), mz + nz * lado * 0.115], { gira: [0, vira, sorte(-0.015, 0.015)], ...madeira });
      }
    }
  }
  const [u, w] = [U - parede / 2, W - parede / 2];
  tabuas(-u, w, u, w);
  tabuas(-u, -w, -u, w);
  tabuas(u, -w, u, w);
  tabuas(-u, -w, -PORTA, -w);
  tabuas(PORTA, -w, u, -w);

  // Esteios de tronco nos cantos e nos lados da entrada, e a verga em cima dela.
  const esteio = (x, z, raio) => p.push(peca(haste([x, -ENTERRA, z], [x + sorte(-0.03, 0.03), teto(z) + 0.02, z], raio, raio * 0.85, 10), VIGA, madeira));
  for (const s of [-1, 1]) {
    esteio(s * u, -w, 0.13);
    esteio(s * u, w, 0.13);
    esteio(s * (PORTA + 0.06), -w, 0.1);
  }
  p.push(peca(haste([-U - 0.1, teto(-w) - 0.06, -w], [U + 0.1, teto(-w) - 0.02, -w], 0.09, 0.08, 10), VIGA, madeira));
  p.push(peca(haste([-U - 0.1, teto(w) - 0.02, w], [U + 0.1, teto(w) - 0.05, w], 0.09, 0.08, 10), VIGA, madeira));

  // Caibros, forro inteiro e chapas de zinco sobrepostas por cima: do alto, não se vê nada lá dentro.
  const cai = Math.atan2(0.4, fundo);
  for (let i = 0; i < 5; i++) {
    const x = -u + (i / 4) * 2 * u;
    p.push(peca(haste([x, teto(-W - 0.45), -W - 0.45], [x, teto(W + 0.3), W + 0.3], 0.05, 0.045, 8), VIGA, madeira));
  }
  por(reta(largo + 0.3, 0.04, fundo + 0.6), '#30271f', [0, teto(-0.05) + 0.07, -0.05], { gira: [cai, 0, 0], ...madeira });
  for (let i = 0; i < 6; i++) {
    const x = -U - 0.05 + (i + 0.5) * ((largo + 0.1) / 6);
    const c = ZINCO[Math.floor(acaso() * ZINCO.length)];
    const [sobra, torta, y] = [sorte(-0.12, 0.14), sorte(-0.03, 0.03), 0.115 + (i % 2) * 0.022];
    const comprido = fundo + 0.85 + sobra;
    por(reta(1.0, 0.012, comprido), c, [x, teto(-0.1) + y, -0.1 - sobra / 2], { gira: [cai, torta, 0] });
    // As ondas do zinco
    for (let k = 0; k < 7; k++) {
      const g = cilindro(0.03, 0.03, comprido, 6);
      g.scale(1, 1, 0.6);
      g.rotateX(Math.PI / 2);
      g.translate(-0.45 + k * 0.15, 0.008, 0);
      por(g, c, [x, teto(-0.1) + y, -0.1 - sobra / 2], { gira: [cai, torta, 0] });
    }
  }
  // Remendo de lona amarrado, e o que segura o zinco no vento.
  por(reta(1.9, 0.02, 1.5), LONA, [-1.2, teto(0.5) + 0.18, 0.5], { gira: [cai, 0.2, 0.01], tipo: PANO });
  for (const [x, z, a] of [[0.9, -0.7, 0.3], [1.6, 0.9, 1.2]]) {
    por(anel(0.27, 0.09, 18), '#191a1b', [x, teto(z) + 0.24, z], { gira: [Math.PI / 2 + cai, 0, a] });
  }
  p.push(peca(haste([-2.3, teto(-1.2) + 0.2, -1.2], [2.4, teto(-1) + 0.2, -1], 0.05, 0.04, 8), VIGA, madeira));

  // Cortina rasgada, presa de um lado da entrada: diz "aqui se entra", sem fechar nada.
  for (let i = 0; i < 5; i++) {
    const comprida = sorte(0.9, 1.9);
    por(reta(0.16, comprida, 0.016), i % 2 ? LONA : '#5a5440', [-PORTA + 0.1 + i * 0.12, teto(-w) - 0.1 - comprida / 2, -w + 0.02 + (i % 2) * 0.03], { gira: [sorte(-0.05, 0.05), sorte(-0.3, 0.3), sorte(-0.04, 0.04)], tipo: PANO });
  }
  // Prateleira no fundo, rente à parede.
  por(reta(1.7, 0.035, 0.2), VIGA, [0.5, 1.45, w - 0.2], madeira);
  for (const [x, r, h, c] of [[-0.1, 0.05, 0.13, '#7d4f33'], [0.08, 0.045, 0.1, '#77736a'], [0.7, 0.06, 0.2, '#5d6a4a'], [1.1, 0.05, 0.12, '#8a4f2c']]) {
    por(cilindro(r, r, h, 12), c, [x, 1.47 + h / 2, w - 0.2]);
  }
  lanterna(por, PORTA + 0.42, 1.85, -W - 0.3);
  return juntar(p);
}

/** Um gomo da nave caída, emborcado: costelas, chapas curvas e o avesso queimado. */
function geometriaDoCasco() {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  const acaso = gerador(911);
  const sorte = (de, ate) => de + acaso() * (ate - de);
  // Do chão atrás, por cima, até a aba da frente. [z, y]
  const ARCO = [[W - 0.02, -ENTERRA], [W + 0.02, 1.1], [W - 0.2, 2.05], [W - 0.8, 2.62], [0, 2.86], [-W + 0.4, 2.86], [-W - 0.45, 2.66]];
  const GOMOS = 5;
  const cor = () => CASCO[Math.floor(acaso() * CASCO.length)];
  for (let f = 0; f < ARCO.length - 1; f++) {
    const [[z0, y0], [z1, y1]] = [ARCO[f], ARCO[f + 1]];
    const comprido = Math.hypot(z1 - z0, y1 - y0);
    const gira = [-Math.atan2(y1 - y0, z1 - z0), 0, 0];
    const meio = [(z0 + z1) / 2, (y0 + y1) / 2];
    por(reta(largo - 0.1, 0.05, comprido + 0.06), QUEIMADO, [0, meio[1] - 0.05, meio[0] - (f < 2 ? 0.07 : 0)], { gira, tipo: PANO });
    for (let i = 0; i < GOMOS; i++) {
      const x = -U + (i + 0.5) * (largo / GOMOS);
      por(reta(largo / GOMOS - 0.02, 0.06, comprido + 0.03), cor(), [x, meio[1] + sorte(0, 0.025), meio[0]], { gira });
      if (acaso() < 0.3 && f > 0) por(reta(0.5, 0.05, comprido * 0.6), CASCO[2], [x + sorte(-0.2, 0.2), meio[1] + 0.05, meio[0]], { gira });
    }
  }
  for (let i = 0; i <= GOMOS; i++) {
    const x = -U + 0.06 + i * ((largo - 0.12) / GOMOS);
    for (let f = 0; f < ARCO.length - 1; f++) {
      const dentro = ([z, y]) => [x, y - 0.1, z * 0.955];
      p.push(peca(haste(dentro(ARCO[f]), dentro(ARCO[f + 1]), 0.05, 0.05, 8), FERRO));
    }
    // As pontas das costelas passam do rasgo.
    const [z, y] = ARCO.at(-1);
    p.push(peca(haste([x, y - 0.1, z * 0.955], [x + sorte(-0.1, 0.1), y - sorte(0.25, 0.5), z - sorte(0.15, 0.4)], 0.045, 0.02, 7), FERRO));
  }
  /** Anteparas: dos lados e nas sobras da frente. */
  const antepara = (x, z, comprido, vira, alto) => {
    por(reta(comprido, alto + ENTERRA, 0.1), QUEIMADO, [x, (alto - ENTERRA) / 2, z], { gira: [0, vira, 0], tipo: PANO });
    const n = Math.max(1, Math.round(comprido / 0.85));
    for (const lado of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const ao = (-0.5 + (i + 0.5) / n) * comprido;
        const [c, s] = [Math.cos(vira), Math.sin(vira)];
        for (const [de, ate] of [[-ENTERRA, 1.1], [1.13, alto]]) {
          por(reta(comprido / n - 0.03, ate - de, 0.05), lado > 0 ? cor() : CASCO[3], [x + ao * c + s * lado * 0.09, (de + ate) / 2, z - ao * s + c * lado * 0.09], { gira: [0, vira, 0] });
        }
      }
    }
  };
  const [u, w] = [U - parede / 2, W - parede / 2];
  for (const s of [-1, 1]) {
    antepara(s * u, 0.05, fundo - 0.55, Math.PI / 2, 2.55);
    antepara(s * u, -w + 0.2, 0.6, Math.PI / 2, 2.68);
    antepara((s * (PORTA + U)) / 2, -w, U - PORTA, 0, 2.66);
    p.push(peca(haste([s * PORTA, -ENTERRA, -w], [s * PORTA, 2.75, -w], 0.08, 0.08, 10), FERRO));
  }
  // Cabos arrancados que caem do teto, rentes ao batente.
  for (let i = 0; i < 4; i++) {
    const x = -PORTA + 0.12 + i * 0.1;
    p.push(peca(haste([x, 2.7, -w], [x + sorte(-0.06, 0.06), sorte(1.2, 2), -w - 0.05], 0.018, 0.012, 6), i % 2 ? '#7a4a2c' : QUEIMADO));
  }
  lanterna(por, PORTA + 0.42, 1.85, -W - 0.3);
  return juntar(p);
}

// Tábua: veio em pé, nós, musgo embaixo e onde a água pousa. Do lado de dentro chega pouco céu.
const TABUA = /* glsl */ `
  vec2 deitado = vec2((vLocal.x + vLocal.z) * 2.6, vLocal.y * .13);
  vec4 v1 = texture2D(uRuido, deitado), v2 = texture2D(uRuido, deitado * vec2(4.3, 2.1) + .37);
  if (gTipo > 1.5 && gLuz <= 0.) {
    float veio = v1.g * .55 + v2.b * .45;
    diffuseColor.rgb = vColor.rgb * (.42 + 1.05 * veio) * (1. - .5 * smoothstep(.62, .8, v2.g));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))) * vec3(1.12, 1.08, 1.), .35); // o sol a deixou cinza
    gRugoso = .93;
    gMetal = 0.;
  }
  if (gLuz <= 0.) {
    float acima = vMundo.y - alturaDoVale(vMundo.z);
    vec4 m = texture2D(uRuido, vMundo.xz * .21 + vMundo.y * .17);
    float musgo = smoothstep(.62, .8, m.g * .6 + m.a * .4 + .42 * exp(-max(acima, 0.) * 2.2) + .2 * max(vNormalMundo.y, 0.)) * (1. - noFundo(vMundo.z));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.055, .075, .02) * (.6 + .9 * v2.g), musgo * .85);
    gRugoso = mix(gRugoso, 1., musgo);
    gMetal *= 1. - musgo;
    vec3 q = abs(vLocal) - vec3(2.36, 2.75, 1.66);
    gFresta *= mix(.3, 1., smoothstep(-.12, .02, max(q.x, max(q.y, q.z))));
  }`;

/** @param {{scene: import('three').Scene}} opcoes */
export function criarCabanas({ scene }) {
  const tinta = criarTinta('cabanas', { metal: 0.35, ferrugem: 1, detalhe: 1.4, relevo: 0.005, corroi: 0.05, corMais: TABUA });
  const malhas = Object.entries({ cabana: geometriaDaCabana, casco: geometriaDoCasco }).map(([tipo, geometria]) => {
    const lista = CABANAS.filter((c) => c.tipo === tipo);
    const malha = new InstancedMesh(geometria(), tinta, lista.length);
    const giro = new Quaternion();
    lista.forEach(({ x, z, rotY }, i) => malha.setMatrixAt(i, new Matrix4().compose(
      new Vector3(x, altura(z), z), giro.setFromAxisAngle(new Vector3(0, 1, 0), rotY), new Vector3(1, 1, 1),
    )));
    malha.castShadow = malha.receiveShadow = true;
    malha.computeBoundingSphere();
    scene.add(malha);
    return malha;
  });
  return {
    malhas,
    destruir() {
      for (const malha of malhas) {
        scene.remove(malha);
        malha.dispose();
        malha.geometry.dispose();
      }
      tinta.dispose();
    },
  };
}
