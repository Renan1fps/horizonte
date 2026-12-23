// Sucata, cristais, cápsulas e iscas: uma chamada de desenho por tipo.
import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { altura, gerador } from '../../shared/terreno.js';
import { criarMaterial } from '../shaders/atmosfera.js';
import { anel, caixa, cilindro, criarTinta, esfera, juntar, peca } from './pecas.js';

function sucata() {
  const p = [];
  const por = (g, c, em, gira) => p.push(peca(g, c, { em, gira }));
  por(caixa(0.42, 0.2, 0.3, 0.03), '#8a4a2b', [0, 0.1, 0], [0.1, 0.3, 0.08]);
  por(cilindro(0.1, 0.1, 0.34, 12), '#8d8f90', [0.2, 0.14, 0.16], [1.3, 0.4, 0]);
  por(anel(0.15, 0.035, 18), '#b98a45', [-0.12, 0.23, 0.06], [1.2, 0.2, 0]);
  por(cilindro(0.02, 0.02, 0.6, 6), '#50545a', [-0.1, 0.22, -0.1], [0.5, 0, 0.9]);
  por(caixa(0.16, 0.16, 0.05, 0.02), '#c9b88f', [0.1, 0.27, -0.06], [0.5, 0.7, 0.2]);
  return juntar(p);
}

function cristal() {
  const p = [];
  const sorteio = gerador(9);
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * Math.PI * 2;
    const h = i === 6 ? 0.75 : 0.28 + sorteio() * 0.3;
    const r = i === 6 ? 0 : 0.15;
    const g = cilindro(0.055, 0.08, h, 6);
    const inclina = i === 6 ? 0.05 : 0.45;
    const gira = [Math.cos(a) * inclina, a, -Math.sin(a) * inclina];
    p.push(peca(g, i % 2 ? '#6fd0d6' : '#a6ecec', { em: [Math.sin(a) * r, h * 0.45, Math.cos(a) * r], gira }));
    p.push(peca(cilindro(0, 0.055, 0.12, 6), '#d8ffff', {
      em: [Math.sin(a) * (r + Math.sin(inclina) * h * 0.55), h * 0.95 + 0.04, Math.cos(a) * (r + Math.sin(inclina) * h * 0.55)], gira,
    }));
  }
  p.push(peca(esfera(0.24, 10), '#1c1a1c', { escala: [1, 0.35, 1] }));
  return juntar(p);
}

function capsula() {
  const p = [];
  const por = (g, c, em, resto) => p.push(peca(g, c, { em, ...resto }));
  por(cilindro(0.11, 0.11, 0.4, 16), '#e9e2d2', [0, 0.27, 0]);
  por(esfera(0.11, 14), '#e9e2d2', [0, 0.47, 0]);
  por(cilindro(0.125, 0.125, 0.09, 16), '#2f7f9a', [0, 0.3, 0]);
  por(cilindro(0.128, 0.128, 0.025, 16), '#9fe8ff', [0, 0.38, 0], { luz: 1.4 });
  por(cilindro(0.045, 0.045, 0.1, 10), '#55585a', [0, 0.6, 0]);
  por(anel(0.06, 0.014, 14), '#c8452a', [0, 0.65, 0]);
  por(cilindro(0.13, 0.14, 0.07, 16), '#33363a', [0, 0.035, 0]);
  return juntar(p);
}

function isca() {
  const p = [];
  p.push(peca(esfera(0.13, 14), '#a5502c', { em: [0, 0.13, 0] }));
  p.push(peca(anel(0.132, 0.02, 20), '#ff7a3a', { em: [0, 0.13, 0], gira: [Math.PI / 2, 0, 0], luz: 3 }));
  p.push(peca(cilindro(0.03, 0.05, 0.1, 8), '#33363a', { em: [0, 0.29, 0] }));
  return juntar(p);
}

/** Um brilho leve que pulsa, só para quem está a até 10 m. */
const criarTintaDeItem = () => criarMaterial({ vertexColors: true }, {
  nome: 'item',
  cor: 'diffuseColor.rgb = min(vColor.rgb, vec3(1.));',
  brilho: /* glsl */ `
    float forte = max(vColor.r, max(vColor.g, vColor.b));
    float perto = 1. - smoothstep(6., 10., distance(vMundo, cameraPosition));
    vec3 olhar = normalize(vMundo - cameraPosition);
    float f = 1. - saturate(-dot(olhar, inverseTransformDirection(normal, viewMatrix)));
    float pulso = .75 + .25 * sin(uVento * 2.2 + vMundo.x);
    outgoingLight += diffuseColor.rgb * perto * pulso * (.22 + f * f * 1.1);
    outgoingLight += diffuseColor.rgb * step(1.001, forte) * forte;`,
});

export function criarObjetos({ scene }) {
  const tinta = criarTintaDeItem();
  const tintaDaIsca = criarTinta('isca');
  const tipos = Object.fromEntries(
    Object.entries({ sucata, cristal, capsula, isca }).map(([nome, modelo]) => [nome, {
      geometria: modelo(), material: nome === 'isca' ? tintaDaIsca : tinta, malha: null, chave: null,
    }]),
  );
  const matriz = new Matrix4();
  const giro = new Quaternion();
  const EIXO = new Vector3(0, 1, 0);
  const UM = new Vector3(1, 1, 1);
  const lugar = new Vector3();

  function tirar(tipo) {
    if (!tipo.malha) return;
    scene.remove(tipo.malha);
    tipo.malha.dispose();
    tipo.malha = null;
  }

  function mostrar(nome, lista) {
    const tipo = tipos[nome];
    const chave = lista.map(({ id, x, z }) => `${id}:${x}:${z}`).join();
    if (chave === tipo.chave) return;
    tipo.chave = chave;
    if (lista.length === 0) {
      tirar(tipo);
      return;
    }
    if (!tipo.malha || tipo.malha.instanceMatrix.count < lista.length) {
      tirar(tipo);
      tipo.malha = new InstancedMesh(tipo.geometria, tipo.material, lista.length + 4);
      tipo.malha.castShadow = tipo.malha.receiveShadow = true;
      scene.add(tipo.malha);
    }
    lista.forEach(({ x, z }, i) => {
      giro.setFromAxisAngle(EIXO, x * 7.3 + z * 3.1);
      tipo.malha.setMatrixAt(i, matriz.compose(lugar.set(x, altura(z), z), giro, UM));
    });
    tipo.malha.count = lista.length;
    tipo.malha.instanceMatrix.needsUpdate = true;
    tipo.malha.computeBoundingSphere();
  }

  return {
    atualizar({ mundo, estado }) {
      mostrar('sucata', mundo.itens.filter(({ tipo }) => tipo === 'sucata'));
      mostrar('cristal', mundo.itens.filter(({ tipo }) => tipo === 'cristal'));
      mostrar('capsula', mundo.capsulas);
      mostrar('isca', estado.iscas);
    },
    destruir() {
      for (const tipo of Object.values(tipos)) {
        tirar(tipo);
        tipo.geometria.dispose();
      }
      tinta.dispose();
      tintaDaIsca.dispose();
    },
  };
}
